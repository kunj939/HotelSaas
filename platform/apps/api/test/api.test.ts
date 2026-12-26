import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MIN_MONTHLY_PAISE, PLANS, planFeatures } from '@tablebloom/shared';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { createPool, type Db, migrate, scoped } from '../src/db';
import { hashPassword } from '../src/security';

const ORIGIN = 'http://localhost:3000';
const MIGRATIONS = path.join(import.meta.dirname, '..', 'migrations');
let server: EmbeddedPostgres, dir: string, root: pg.Pool, db: Db, app: ReturnType<typeof buildApp>;
let orgA: string, orgB: string, outletA1: string, outletB1: string;

const freePort = () => new Promise<number>((resolve, reject) => {
  const s = createServer().once('error', reject).listen(0, '127.0.0.1', () => {
    const { port } = s.address() as { port: number };
    s.close(() => resolve(port));
  });
});

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'tb-pg-'));
  const port = await freePort();
  server = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: 'postgres', port, persistent: false, onLog: () => {}, initdbFlags: ['--encoding=UTF8', '--locale=C'] });
  await server.initialise();
  await server.start();
  const boot = new pg.Client(`postgres://postgres:postgres@127.0.0.1:${port}/postgres`);
  await boot.connect();
  // A plain role that owns its database, like the one Render provides. A superuser would bypass row-level security.
  await boot.query(`CREATE ROLE tb LOGIN PASSWORD 'tb'`);
  await boot.query('CREATE DATABASE tb OWNER tb');
  await boot.end();
  root = new pg.Pool({ connectionString: `postgres://postgres:postgres@127.0.0.1:${port}/tb`, max: 2 });
  db = createPool(`postgres://tb:tb@127.0.0.1:${port}/tb`);
  expect(await migrate(db, MIGRATIONS)).toEqual(['0001_foundation.sql', '0002_operations.sql', '0003_growth.sql']);

  const org = async (name: string) => (await root.query('INSERT INTO organizations(name) VALUES($1) RETURNING id', [name])).rows[0].id as string;
  const outlet = async (o: string, slug: string) => (await root.query('INSERT INTO outlets(organization_id,slug,name) VALUES($1,$2,$2) RETURNING id', [o, slug])).rows[0].id as string;
  const user = async (email: string, hash: string, admin = false) =>
    (await root.query('INSERT INTO users(email,full_name,password_hash,is_platform_admin) VALUES($1,$1,$2,$3) RETURNING id', [email, hash, admin])).rows[0].id as string;
  const hash = await hashPassword('correct-password');
  orgA = await org('A'); orgB = await org('B');
  outletA1 = await outlet(orgA, 'a-one'); await outlet(orgA, 'a-two'); outletB1 = await outlet(orgB, 'b-one');
  // The same hash with PHP's $2y$ prefix, as it is stored in the MySQL users table.
  const owner = await user('owner@a.test', hash.replace(/^\$2[ab]\$/, '$2y$'));
  const waiter = await user('waiter@a.test', hash), other = await user('owner@b.test', hash);
  await user('admin@tb.test', hash, true);
  await root.query(`INSERT INTO memberships(organization_id,user_id,role,all_outlets) VALUES($1,$2,'owner',true),($3,$4,'owner',true)`, [orgA, owner, orgB, other]);
  const m = (await root.query(`INSERT INTO memberships(organization_id,user_id,role) VALUES($1,$2,'waiter') RETURNING id`, [orgA, waiter])).rows[0].id;
  await root.query('INSERT INTO membership_outlets VALUES($1,$2,$3)', [orgA, m, outletA1]);
  app = buildApp(loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'unused', APP_SECRET: 'x'.repeat(32), WEB_ORIGINS: ORIGIN }), db);
}, 60_000);

afterAll(async () => {
  await app?.close(); await db?.end(); await root?.end(); await server?.stop();
  if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}, 30_000);

beforeEach(() => root.query('TRUNCATE rate_events, demo_leads'));

const post = (url: string, payload: object, headers: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url, payload, headers: { origin: ORIGIN, ...headers } });
async function signIn(email: string) {
  const r = await post('/v1/auth/login', { email, password: 'correct-password' });
  expect(r.statusCode).toBe(200);
  return `tb_session=${r.cookies.find((c) => c.name === 'tb_session')!.value}`;
}
const get = (url: string, cookie = '') => app.inject({ url, headers: { cookie } });
const lead = { restaurantName: 'Bloom Bistro', ownerName: 'Asha', mobile: '+91 98765 43210', city: 'Jaipur', restaurantType: 'Cafe', outlets: '2', preferredTime: 'Evening (4 to 7 pm)', consent: true };

describe('plans', () => {
  it('never sells below the minimum, monthly or annually', () => {
    for (const p of PLANS) {
      expect(p.monthlyPaise).toBeGreaterThanOrEqual(MIN_MONTHLY_PAISE);
      expect(p.annualPaise / 12).toBeGreaterThanOrEqual(MIN_MONTHLY_PAISE);
    }
    expect(PLANS.map((p) => p.annualPaise)).toEqual([1_198_800, 1_798_800, 2_998_800]);
  });
  it('seeds each plan with the features it inherits', async () => {
    const { rows } = await root.query(`SELECT feature FROM plan_features WHERE plan_code='premium'`);
    expect(rows.map((r) => r.feature).sort()).toEqual([...planFeatures('premium')].sort());
    expect(rows.map((r) => r.feature)).toContain('pos_billing');
  });
  it('is enforced by the database too', async () => {
    await expect(root.query(`UPDATE plans SET monthly_paise=59900 WHERE code='basic'`)).rejects.toThrow(/check constraint/);
  });
});

describe('demo requests', () => {
  it('stores a valid lead with a normalised mobile and consent', async () => {
    expect((await post('/v1/demo-requests', lead)).statusCode).toBe(201);
    const { rows } = await root.query('SELECT mobile,outlets,consent_version FROM demo_leads');
    expect(rows).toEqual([{ mobile: '9876543210', outlets: 2, consent_version: '2026-12' }]);
  });
  it('names the fields that are wrong', async () => {
    const r = await post('/v1/demo-requests', { ...lead, mobile: '12345', consent: false });
    expect(r.statusCode).toBe(400);
    expect(Object.keys(r.json().fields).sort()).toEqual(['consent', 'mobile']);
  });
  it('drops bot submissions silently', async () => {
    expect((await post('/v1/demo-requests', { ...lead, website: 'http://spam.test' })).statusCode).toBe(201);
    expect((await root.query('SELECT 1 FROM demo_leads')).rowCount).toBe(0);
  });
  it('limits repeats for one mobile, even when they arrive together', async () => {
    const codes = (await Promise.all(Array.from({ length: 6 }, () => post('/v1/demo-requests', lead)))).map((r) => r.statusCode);
    expect(codes.filter((c) => c === 201)).toHaveLength(3);
    expect(codes.filter((c) => c === 429)).toHaveLength(3);
  });
  it('rejects writes from other websites', async () => {
    expect((await post('/v1/demo-requests', lead, { origin: 'https://evil.test' })).statusCode).toBe(403);
  });
});

describe('caller address', () => {
  it('ignores a spoofed X-Forwarded-For entry behind one proxy', async () => {
    const proxied = buildApp(loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'unused', APP_SECRET: 'x'.repeat(32), TRUST_PROXY_HOPS: '1' }), db);
    proxied.get('/ip', async (req) => ({ ip: req.ip }));
    const r = await proxied.inject({ url: '/ip', headers: { 'x-forwarded-for': '1.1.1.1, 203.0.113.9' } });
    expect(r.json().ip).toBe('203.0.113.9');
    await proxied.close();
  });
});

describe('sign-in', () => {
  it('accepts a PHP $2y$ password hash and sets a private cookie', async () => {
    const r = await post('/v1/auth/login', { email: 'OWNER@a.test', password: 'correct-password' });
    expect(r.statusCode).toBe(200);
    expect(r.headers['set-cookie']).toMatch(/HttpOnly.*SameSite=Lax/);
  });
  it('gives the same answer for a wrong password and an unknown email', async () => {
    const a = await post('/v1/auth/login', { email: 'owner@a.test', password: 'nope' });
    const b = await post('/v1/auth/login', { email: 'nobody@a.test', password: 'nope' });
    expect([a.statusCode, a.body]).toEqual([401, b.body]);
  });
  it('locks an email after 8 attempts', async () => {
    for (let i = 0; i < 8; i++) await post('/v1/auth/login', { email: 'owner@a.test', password: 'nope' });
    expect((await post('/v1/auth/login', { email: 'owner@a.test', password: 'correct-password' })).statusCode).toBe(429);
  });
  it('ends the session on the server at sign-out', async () => {
    const cookie = await signIn('owner@a.test');
    expect((await get('/v1/me', cookie)).json().organizations).toEqual([{ id: orgA, name: 'A', role: 'owner' }]);
    await post('/v1/auth/logout', {}, { cookie });
    expect((await get('/v1/me', cookie)).statusCode).toBe(401);
  });
});

describe('tenant isolation', () => {
  it('shows an owner every outlet of their own organization only', async () => {
    const cookie = await signIn('owner@a.test');
    const r = await get(`/v1/organizations/${orgA}/outlets`, cookie);
    expect(r.json().outlets.map((o: { slug: string }) => o.slug)).toEqual(['a-one', 'a-two']);
    expect((await get(`/v1/organizations/${orgB}/outlets`, cookie)).statusCode).toBe(404);
  });
  it('limits staff to their assigned outlets', async () => {
    const r = await get(`/v1/organizations/${orgA}/outlets`, await signIn('waiter@a.test'));
    expect(r.json().outlets.map((o: { slug: string }) => o.slug)).toEqual(['a-one']);
  });
  it('hides platform leads from restaurant owners', async () => {
    await post('/v1/demo-requests', lead);
    expect((await get('/v1/admin/demo-requests', await signIn('owner@a.test'))).statusCode).toBe(404);
    expect((await get('/v1/admin/demo-requests', await signIn('admin@tb.test'))).json().leads).toHaveLength(1);
  });
  it('blocks other tenants in the database even if a query forgets its filter', async () => {
    const userId = '00000000-0000-0000-0000-000000000000';
    await scoped(db, { userId, orgId: orgA }, async (t) => {
      expect((await t.query('SELECT slug FROM outlets ORDER BY slug')).rows.map((r) => r.slug)).toEqual(['a-one', 'a-two']);
      expect((await t.query(`UPDATE outlets SET name='x' WHERE id=$1`, [outletB1])).rowCount).toBe(0);
    });
    await expect(scoped(db, { userId, orgId: orgA }, (t) => t.query(`INSERT INTO outlets(organization_id,slug,name) VALUES($1,'sneaky','x')`, [orgB])))
      .rejects.toThrow(/row-level security/);
    // The tenant must not survive on the pooled connection.
    expect((await db.query('SELECT 1 FROM outlets')).rowCount).toBe(0);
  });
  it('refuses to link a membership to another tenant outlet', async () => {
    const m = (await root.query('SELECT id FROM memberships WHERE organization_id=$1 LIMIT 1', [orgA])).rows[0].id;
    await expect(root.query('INSERT INTO membership_outlets VALUES($1,$2,$3)', [orgA, m, outletB1])).rejects.toThrow(/foreign key/);
  });
});

describe('migrations', () => {
  it('can run again, and can be rolled back and reapplied', async () => {
    expect(await migrate(db, MIGRATIONS)).toEqual([]);
    for (const f of ['0003_growth.sql', '0002_operations.sql', '0001_foundation.sql']) await db.query(await readFile(path.join(MIGRATIONS, 'rollback', f), 'utf8'));
    expect(await migrate(db, MIGRATIONS)).toEqual(['0001_foundation.sql', '0002_operations.sql', '0003_growth.sql']);
  });
});
