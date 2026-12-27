import cookie from '@fastify/cookie';
import Fastify from 'fastify';
import { z } from 'zod';
import { CONSENT_VERSION, demoRequestSchema } from '@tablebloom/shared';
import type { Config } from './config';
import { type Db, scoped, type Tx } from './db';
import { parse, uuid } from './http';
import { adminRoutes } from './admin';
import { alertDemo } from './alert';
import { demoRoutes } from './demo';
import { growthRoutes } from './growth';
import { launchpadRoutes } from './launchpad';
import { officeRoutes } from './office';
import { paymentRoutes, PAYU_RETURN } from './payments';
import { planRoutes } from './plans';
import { pulseRoutes } from './pulse';
import { serviceRoutes } from './service';
import { newPassword, setupRoutes } from './setup';
import { ApiError, checkPassword, endSession, hashPassword, rateLimit, requireActor, startSession } from './security';

const loginSchema = z.object({ email: z.string().trim().toLowerCase().min(3).max(190), password: z.string().min(1).max(200) });

interface Membership { id: string; role: string; allOutlets: boolean }

/** The caller's membership, or 404. "Not found" is deliberate: it does not confirm another tenant exists. */
async function membership(t: Tx, orgId: string, userId: string): Promise<Membership> {
  const { rows } = await t.query(
    `SELECT m.id, m.role, m.all_outlets AS "allOutlets" FROM memberships m JOIN organizations o ON o.id=m.organization_id
     WHERE m.organization_id=$1 AND m.user_id=$2 AND o.deleted_at IS NULL`, [orgId, userId]);
  if (!rows[0]) throw new ApiError(404, 'Not found');
  return rows[0];
}

export function buildApp(cfg: Config, db: Db) {
  const app = Fastify({
    // Trust exactly the proxies we run behind; addresses further left in X-Forwarded-For are caller-supplied.
    trustProxy: (_address: string, hop: number) => hop < cfg.TRUST_PROXY_HOPS,
    bodyLimit: 64 * 1024,
    logger: cfg.NODE_ENV === 'test' ? false : { redact: ['req.headers.cookie', 'req.headers.authorization'] },
  });
  app.register(cookie);

  app.addHook('onRequest', async (req, reply) => {
    reply.header('x-content-type-options', 'nosniff').header('cache-control', 'no-store');
    const origin = req.headers.origin;
    const allowed = origin !== undefined && cfg.WEB_ORIGINS.includes(origin);
    if (allowed) {
      reply.header('access-control-allow-origin', origin).header('access-control-allow-credentials', 'true')
        .header('access-control-allow-headers', 'content-type').header('access-control-allow-methods', 'GET,POST').header('vary', 'Origin');
    }
    if (req.method === 'OPTIONS') return reply.code(204).send();
    // Browsers always send Origin on cross-site writes, so this blocks CSRF together with the SameSite cookie.
    if (req.method !== 'GET' && req.method !== 'HEAD' && !allowed && req.routeOptions.url !== PAYU_RETURN) throw new ApiError(403, 'This website is not allowed to do that.');
  });

  app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    if (err instanceof ApiError) return reply.code(err.status).send({ error: err.message, fields: err.fields });
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: 'The request could not be read.' });
    req.log.error(err);
    return reply.code(500).send({ error: 'Something went wrong on our side. Please try again.' });
  });
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'Not found' }));

  // Render restarts the service when its health check fails, so this one must not depend on the database.
  app.get('/health', async () => ({ ok: true }));
  app.get('/ready', async (_req, reply) => {
    try { await db.query('SELECT 1'); return { ok: true }; } catch { return reply.code(503).send({ ok: false }); }
  });

  app.post('/v1/demo-requests', async (req, reply) => {
    const b = parse(demoRequestSchema, req.body);
    // Answer a bot as if it had worked, and store nothing.
    if (b.website) return reply.code(201).send({ ok: true });
    await rateLimit(db, cfg, 'demo-ip', req.ip, 10, 60);
    await rateLimit(db, cfg, 'demo-mobile', b.mobile, 3, 24 * 60);
    await db.query(
      `INSERT INTO demo_leads(restaurant_name,owner_name,mobile,city,restaurant_type,outlets,preferred_time,consent_version) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
      [b.restaurantName, b.ownerName, b.mobile, b.city, b.restaurantType, b.outlets, b.preferredTime, CONSENT_VERSION]);
    // The request is saved, so the visitor neither waits for WhatsApp nor sees its errors.
    void alertDemo(cfg, b).catch((e: Error) => req.log.error({ reason: e.message }, 'demo alert was not sent'));
    return reply.code(201).send({ ok: true });
  });

  paymentRoutes(app, cfg, db);
  planRoutes(app, db);
  demoRoutes(app, db);

  app.post('/v1/auth/login', async (req, reply) => {
    const b = parse(loginSchema, req.body);
    await rateLimit(db, cfg, 'login-ip', req.ip, 30, 15);
    await rateLimit(db, cfg, 'login-email', b.email, 8, 15);
    const u = (await db.query('SELECT id,password_hash FROM users WHERE email=$1 AND active', [b.email])).rows[0];
    if (!(await checkPassword(b.password, u?.password_hash))) throw new ApiError(401, 'Incorrect email or password.');
    await startSession(db, cfg, reply, u.id);
    await db.query(`INSERT INTO audit_logs(user_id,action) VALUES($1,'auth.login')`, [u.id]);
    return { ok: true };
  });

  app.post('/v1/auth/logout', async (req, reply) => { await endSession(db, req, reply); return { ok: true }; });

  app.post('/v1/auth/password', async (req, reply) => {
    const user = await requireActor(db, req);
    const b = parse(z.object({ current: z.string().min(1).max(200), password: newPassword }), req.body);
    await rateLimit(db, cfg, 'password', user.id, 8, 15);
    const row = (await db.query('SELECT password_hash FROM users WHERE id=$1', [user.id])).rows[0];
    if (!(await checkPassword(b.current, row?.password_hash))) throw new ApiError(400, 'The current password is not correct.');
    await db.query('UPDATE users SET password_hash=$2 WHERE id=$1', [user.id, await hashPassword(b.password)]);
    // Signs out every device, then gives this one a new session.
    await db.query('DELETE FROM sessions WHERE user_id=$1', [user.id]);
    await startSession(db, cfg, reply, user.id);
    await db.query(`INSERT INTO audit_logs(user_id,action) VALUES($1,'auth.password')`, [user.id]);
    return { ok: true };
  });

  app.get('/v1/me', async (req) => {
    const user = await requireActor(db, req);
    const organizations = await scoped(db, { userId: user.id }, async (t) => (await t.query(
      `SELECT o.id,o.name,m.role FROM memberships m JOIN organizations o ON o.id=m.organization_id
       WHERE m.user_id=$1 AND o.deleted_at IS NULL ORDER BY o.name`, [user.id])).rows);
    return { user, organizations };
  });

  app.get<{ Params: { orgId: string } }>('/v1/organizations/:orgId/outlets', async (req) => {
    const user = await requireActor(db, req);
    const orgId = parse(uuid, req.params.orgId);
    return scoped(db, { userId: user.id, orgId }, async (t) => {
      const m = await membership(t, orgId, user.id);
      const { rows } = await t.query(
        `SELECT o.id,o.name,o.slug,o.city,s.plan_code AS plan,s.status AS "subscriptionStatus",s.current_period_end::text AS "currentPeriodEnd"
         FROM outlets o LEFT JOIN subscriptions s ON s.outlet_id=o.id
         WHERE o.organization_id=$1 AND o.deleted_at IS NULL
           AND ($2 OR EXISTS (SELECT 1 FROM membership_outlets mo WHERE mo.membership_id=$3 AND mo.outlet_id=o.id))
         ORDER BY o.name`, [orgId, m.allOutlets, m.id]);
      return { role: m.role, outlets: rows };
    });
  });

  adminRoutes(app, db);
  setupRoutes(app, db);
  serviceRoutes(app, db, cfg);
  officeRoutes(app, db);
  growthRoutes(app, db);
  pulseRoutes(app, db);
  launchpadRoutes(app, db, cfg);
  return app;
}
