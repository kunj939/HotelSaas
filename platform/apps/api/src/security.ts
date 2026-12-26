import { createHash, createHmac, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import bcrypt from 'bcryptjs';
import type { Config } from './config';
import { type Db, tx } from './db';

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string>) { super(message); }
}

export interface Actor { id: string; email: string; fullName: string; isPlatformAdmin: boolean }

export const COOKIE = 'tb_session';
const SESSION_HOURS = 12;
const sha256 = (s: string) => createHash('sha256').update(s).digest();
// Compared against when the email is unknown, so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync(randomBytes(16).toString('hex'), 10);

export const hashPassword = (password: string) => bcrypt.hash(password, 10);

/** PHP's password_hash() writes $2y$ bcrypt hashes. They verify here, so imported owners keep their passwords. */
export async function checkPassword(password: string, hash: string | undefined): Promise<boolean> {
  const ok = await bcrypt.compare(password, (hash ?? DUMMY_HASH).replace(/^\$2y\$/, '$2b$'));
  return ok && hash !== undefined;
}

export async function startSession(db: Db, cfg: Config, reply: FastifyReply, userId: string) {
  const token = randomBytes(32).toString('base64url');
  await db.query(`INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+make_interval(hours=>$3))`, [sha256(token), userId, SESSION_HOURS]);
  reply.setCookie(COOKIE, token, { path: '/', httpOnly: true, sameSite: 'lax', secure: cfg.NODE_ENV === 'production', maxAge: SESSION_HOURS * 3600 });
}

export async function endSession(db: Db, req: FastifyRequest, reply: FastifyReply) {
  const token = req.cookies[COOKIE];
  if (token) await db.query('DELETE FROM sessions WHERE token_hash=$1', [sha256(token)]);
  reply.clearCookie(COOKIE, { path: '/' });
}

export async function requireActor(db: Db, req: FastifyRequest): Promise<Actor> {
  const token = req.cookies[COOKIE];
  const row = token ? (await db.query(
    `SELECT u.id,u.email,u.full_name,u.is_platform_admin FROM sessions s JOIN users u ON u.id=s.user_id
     WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active`, [sha256(token)])).rows[0] : undefined;
  if (!row) throw new ApiError(401, 'Please sign in.');
  return { id: row.id, email: row.email, fullName: row.full_name, isPlatformAdmin: row.is_platform_admin };
}

/** Counts this attempt and rejects it once `max` were already made in the window. Safe across API instances. */
export async function rateLimit(db: Db, cfg: Config, bucket: string, key: string, max: number, minutes: number) {
  const hash = createHmac('sha256', cfg.APP_SECRET).update(`${bucket}:${key}`).digest();
  const allowed = await tx(db, async (t) => {
    await t.query('SELECT pg_advisory_xact_lock($1)', [hash.readInt32BE(0)]);
    const { rows } = await t.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM rate_events WHERE bucket=$1 AND key_hash=$2 AND at>now()-make_interval(mins=>$3)', [bucket, hash, minutes]);
    if (rows[0]!.n >= max) return false;
    await t.query('INSERT INTO rate_events(bucket,key_hash) VALUES($1,$2)', [bucket, hash]);
    return true;
  });
  if (Math.random() < 0.01) await db.query(`DELETE FROM rate_events WHERE at<now()-interval '1 day'`);
  if (!allowed) throw new ApiError(429, 'Too many attempts. Please wait a few minutes and try again.');
}
