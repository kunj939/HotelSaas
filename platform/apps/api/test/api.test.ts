import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { annualSaving, MIN_ANNUAL_PAISE, MIN_MONTHLY_PAISE, PLANS, planFeatures, type PlanPrices } from '@tablebloom/shared';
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
  expect(await migrate(db, MIGRATIONS)).toEqual(['0001_foundation.sql', '0002_operations.sql', '0003_growth.sql', '0004_plan_payments.sql', '0005_online_orders.sql', '0006_yearly_prices.sql', '0007_service_pulse.sql', '0008_launchpad.sql']);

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
      expect(p.annualPaise).toBeGreaterThanOrEqual(MIN_ANNUAL_PAISE);
    }
    expect(PLANS.map((p) => p.annualPaise)).toEqual([999_900, 1_499_900, 1_999_900]);
    expect(PLANS.map(annualSaving)).toEqual([198_900, 298_900, 998_900]);
  });
  it('seeds each plan with the features it inherits', async () => {
    const { rows } = await root.query(`SELECT feature FROM plan_features WHERE plan_code='premium'`);
    expect(rows.map((r) => r.feature).sort()).toEqual([...planFeatures('premium')].sort());
    expect(rows.map((r) => r.feature)).toContain('pos_billing');
  });
  it('is enforced by the database too', async () => {
    await expect(root.query(`UPDATE plans SET monthly_paise=59900 WHERE code='basic'`)).rejects.toThrow(/check constraint/);
    await expect(root.query(`UPDATE plans SET annual_paise=999800 WHERE code='basic'`)).rejects.toThrow(/check constraint/);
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

describe('demo alert on WhatsApp', () => {
  const env = { NODE_ENV: 'test', DATABASE_URL: 'unused', APP_SECRET: 'x'.repeat(32), WEB_ORIGINS: ORIGIN };
  const on = { ...env, WHATSAPP_TOKEN: 'secret-token', WHATSAPP_PHONE_ID: '1234', DEMO_ALERT_TO: '90000 00001' };
  const send = async (settings: NodeJS.ProcessEnv, answer: () => Promise<Response>, payload: object = lead) => {
    const calls = vi.fn((_url: string, _init: RequestInit) => answer());
    vi.stubGlobal('fetch', calls);
    const a = buildApp(loadConfig(settings), db);
    try { return { res: await a.inject({ method: 'POST', url: '/v1/demo-requests', payload, headers: { origin: ORIGIN } }), calls }; }
    finally { await a.close(); vi.unstubAllGlobals(); }
  };
  const ok = async () => new Response('{}', { status: 200 });

  it('sends the lead to the private number and does not reveal it', async () => {
    const { res, calls } = await send(on, ok, { ...lead, restaurantName: 'Bloom\n  Bistro' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ ok: true });
    expect(calls).toHaveBeenCalledTimes(1);
    const [url, init] = calls.mock.calls[0]!, body = JSON.parse(init.body as string);
    expect(url).toBe('https://graph.facebook.com/v27.0/1234/messages');
    expect(body.to).toBe('919000000001');
    expect(body.template.name).toBe('demo_request');
    expect(body.template.components[0].parameters.map((p: { text: string }) => p.text))
      .toEqual(['Bloom Bistro', 'Asha', '9876543210', 'Jaipur', 'Cafe', '2', 'Evening (4 to 7 pm)']);
  });
  it('keeps the request when WhatsApp refuses, is down or never answers', async () => {
    for (const answer of [async () => new Response('{"error":{"code":190}}', { status: 401 }), () => Promise.reject(new Error('offline')), () => new Promise<Response>(() => {})]) {
      await root.query('TRUNCATE rate_events, demo_leads');
      expect((await send(on, answer)).res.statusCode).toBe(201);
      expect((await root.query('SELECT 1 FROM demo_leads')).rowCount).toBe(1);
    }
  });
  it('sends nothing for bots, for refused requests or when it is not set up', async () => {
    expect((await send(on, ok, { ...lead, website: 'http://spam.test' })).calls).not.toHaveBeenCalled();
    expect((await send(on, ok, { ...lead, mobile: '12345' })).calls).not.toHaveBeenCalled();
    expect((await send({ ...on, DEMO_ALERT_TO: '' }, ok)).calls).not.toHaveBeenCalled();
  });
});

describe('plan payments by UPI', () => {
  const buy = { plan: 'growth', months: 12, restaurantName: 'Bloom Bistro', ownerName: 'Asha', mobile: '98765 43210', email: 'Asha@Bloom.test', city: 'Jaipur', utr: ' 4123 4567 8901 ', amountPaise: 1 };
  const as = (cookie: string) => (url: string, payload: object) => post(url, payload, { cookie });
  const waiting = async () => (await root.query(`SELECT id FROM plan_payments WHERE status='pending'`)).rows[0].id as string;
  const newcomer = { name: 'Paid Place', city: 'Pune', slug: 'paid-place', ownerName: 'Ravi', ownerEmail: 'ravi@paid.test', password: 'long-enough-pass', tables: 1, plan: 'basic' };
  let admin: ReturnType<typeof as>, adminCookie: string;
  beforeAll(async () => { adminCookie = await signIn('admin@tb.test'); admin = as(adminCookie); });
  beforeEach(async () => { await root.query('TRUNCATE plan_payments, platform_settings'); expect((await admin('/v1/admin/payment-settings', { id: 'TableBloom@okaxis', name: '' })).statusCode).toBe(200); });

  it('takes no payment until the team has set a UPI ID', async () => {
    expect((await get('/v1/payment-info')).json()).toMatchObject({ payu: null, upi: { id: 'tablebloom@okaxis', name: 'TableBloom' }, prices: { basic: { monthlyPaise: 99_900 } } });
    await admin('/v1/admin/payment-settings', { id: '', name: '' });
    expect((await get('/v1/payment-info')).json()).toMatchObject({ payu: null, upi: null });
    expect((await post('/v1/plan-payments', buy)).statusCode).toBe(503);
    expect((await admin('/v1/admin/payment-settings', { id: 'not a upi id', name: '' })).statusCode).toBe(400);
  });
  it('takes the amount from the price list and counts a reference once', async () => {
    expect((await post('/v1/plan-payments', buy)).statusCode).toBe(201);
    expect((await root.query('SELECT amount_paise,reference,status FROM plan_payments')).rows).toEqual([{ amount_paise: 1_499_900, reference: '412345678901', status: 'pending' }]);
    expect((await post('/v1/plan-payments', buy)).statusCode).toBe(409);
    expect((await admin(`/v1/admin/payments/${await waiting()}/reject`, {})).statusCode).toBe(200);
    expect((await post('/v1/plan-payments', buy)).statusCode).toBe(201);
    expect((await post('/v1/plan-payments', { ...buy, utr: '12', months: 6 })).json().fields).toHaveProperty('utr');
  });
  it('hides payments and settings from everyone but the team', async () => {
    await post('/v1/plan-payments', buy);
    const cookie = await signIn('owner@a.test'), owner = as(cookie), id = await waiting();
    expect((await get('/v1/admin/payments')).statusCode).toBe(401);
    expect((await get('/v1/admin/payments', cookie)).statusCode).toBe(404);
    expect((await owner('/v1/admin/payment-settings', { id: 'thief@okaxis', name: '' })).statusCode).toBe(404);
    expect((await owner(`/v1/admin/payments/${id}/approve`, { organizationId: orgA, outletId: outletA1 })).statusCode).toBe(404);
    expect((await owner(`/v1/admin/payments/${id}/reject`, {})).statusCode).toBe(404);
    expect((await get('/v1/admin/payments', adminCookie)).json()).toMatchObject({ payments: [{ id, status: 'pending' }] });
  });
  it('gives a new restaurant 7 free days', async () => {
    const added = await admin('/v1/admin/restaurants', { ...newcomer, slug: 'free-week', ownerEmail: 'owner@free.test' });
    expect(added.statusCode).toBe(200);
    const { rows } = await root.query(`SELECT status,current_period_end-(now() AT TIME ZONE 'Asia/Kolkata')::date AS days FROM subscriptions WHERE organization_id=$1`, [added.json().organizationId]);
    expect(rows).toEqual([{ status: 'trial', days: 7 }]);
  });
  it('starts a paid plan after the free days for a new restaurant, and only once', async () => {
    await post('/v1/plan-payments', buy);
    const id = await waiting();
    const added = await admin('/v1/admin/restaurants', { ...newcomer, paymentId: id });
    expect(added.statusCode).toBe(200);
    const { rows } = await root.query(`SELECT plan_code,status,agreed_monthly_paise,current_period_end=((now() AT TIME ZONE 'Asia/Kolkata')::date+7+interval '12 months')::date AS year FROM subscriptions WHERE organization_id=$1`, [added.json().organizationId]);
    expect(rows).toEqual([{ plan_code: 'growth', status: 'active', agreed_monthly_paise: 124_992, year: true }]);
    // The second try fails as a whole: no restaurant is left behind.
    expect((await admin('/v1/admin/restaurants', { ...newcomer, slug: 'paid-again', ownerEmail: 'again@paid.test', paymentId: id })).statusCode).toBe(409);
    expect((await root.query(`SELECT 1 FROM users WHERE email='again@paid.test'`)).rowCount).toBe(0);
  });
  it('adds time after the days left, once, and only to an outlet of that restaurant', async () => {
    await root.query(`INSERT INTO subscriptions(organization_id,outlet_id,plan_code,status,agreed_monthly_paise,current_period_end) VALUES($1,$2,'basic','trial',99900,current_date+10)`, [orgA, outletA1]);
    await post('/v1/plan-payments', { ...buy, plan: 'basic', months: 1 });
    const url = `/v1/admin/payments/${await waiting()}/approve`;
    expect((await admin(url, { organizationId: orgA, outletId: outletB1 })).statusCode).toBe(404);
    const codes = (await Promise.all([1, 2].map(() => admin(url, { organizationId: orgA, outletId: outletA1 })))).map((r) => r.statusCode).sort();
    expect(codes).toEqual([200, 409]);
    const { rows } = await root.query(`SELECT status,current_period_end=(current_date+10+interval '1 month')::date AS right_day FROM subscriptions WHERE outlet_id=$1`, [outletA1]);
    expect(rows).toEqual([{ status: 'active', right_day: true }]);
  });
});

describe('prices and subscriptions set by the team', () => {
  const first = Object.fromEntries(PLANS.map((p) => [p.code, { monthlyPaise: p.monthlyPaise, annualPaise: p.annualPaise }])) as PlanPrices;
  const listed = async () => (await get('/v1/plans')).json().prices;
  let cookie: string, save: (body: object) => ReturnType<typeof post>;
  beforeAll(async () => { cookie = await signIn('admin@tb.test'); save = (body) => post('/v1/admin/plan-prices', body, { cookie }); });
  afterEach(async () => { expect((await save(first)).statusCode).toBe(200); });

  it('shows and charges a new price, and keeps it after a restart', async () => {
    expect(await listed()).toEqual(first);
    const next = { ...first, growth: { monthlyPaise: 179_900, annualPaise: 1_799_900 } };
    expect((await save(next)).json()).toEqual({ prices: next });
    await migrate(db, MIGRATIONS);
    expect(await listed()).toEqual(next);
    await root.query('TRUNCATE plan_payments, platform_settings');
    await post('/v1/admin/payment-settings', { id: 'tablebloom@okaxis', name: '' }, { cookie });
    expect((await post('/v1/plan-payments', { plan: 'growth', months: 12, restaurantName: 'New Price', ownerName: 'Asha', mobile: '9876543210', email: 'new@price.test', city: 'Jaipur', utr: '512345678901' })).statusCode).toBe(201);
    expect((await root.query('SELECT amount_paise FROM plan_payments')).rows).toEqual([{ amount_paise: 1_799_900 }]);
    expect((await root.query("SELECT detail FROM audit_logs WHERE action='plan-prices.save' ORDER BY id DESC LIMIT 1")).rows[0].detail).toMatchObject({ from: { growth: [149_900, 1_499_900] }, to: { growth: { monthlyPaise: 179_900 } } });
  });
  it('refuses a price that is too low, uneven or worse than paying monthly, and saves nothing', async () => {
    for (const [bad, field] of [[{ monthlyPaise: 99_800, annualPaise: 999_900 }, 'basic.monthlyPaise'], [{ monthlyPaise: 99_900, annualPaise: 999_800 }, 'basic.annualPaise'], [{ monthlyPaise: 99_950, annualPaise: 999_900 }, 'basic.monthlyPaise'], [{ monthlyPaise: 99_900, annualPaise: 1_200_000 }, 'basic.annualPaise']] as const) {
      const r = await save({ ...first, growth: { monthlyPaise: 200_000, annualPaise: 2_000_000 }, basic: bad });
      expect(r.statusCode).toBe(400); expect(Object.keys(r.json().fields)).toEqual([field]);
    }
    expect(await listed()).toEqual(first);
  });
  it('lists every outlet and changes one, for the team only', async () => {
    await root.query(`INSERT INTO subscriptions(organization_id,outlet_id,plan_code,status,agreed_monthly_paise,current_period_end) VALUES($1,$2,'basic','trial',99900,current_date+3),($3,$4,'basic','trial',99900,current_date+5) ON CONFLICT (outlet_id) DO NOTHING`, [orgA, outletA1, orgB, outletB1]);
    const url = `/v1/admin/subscriptions/${orgA}/${outletA1}`, to = { plan: 'premium', status: 'active', until: '2031-01-31', monthlyPaise: 200_000 };
    const owner = await signIn('owner@a.test');
    expect((await get('/v1/admin/subscriptions')).statusCode).toBe(401);
    expect((await get('/v1/admin/subscriptions', owner)).statusCode).toBe(404);
    expect((await post(url, to, { cookie: owner })).statusCode).toBe(404);
    expect((await post('/v1/admin/plan-prices', first, { cookie: owner })).statusCode).toBe(404);
    expect((await post(`/v1/admin/subscriptions/${orgA}/${outletB1}`, to, { cookie })).statusCode).toBe(404);
    expect((await post(url, { ...to, until: '31/01/2031' }, { cookie })).statusCode).toBe(400);
    expect((await post(url, to, { cookie })).statusCode).toBe(200);
    const list = (await get('/v1/admin/subscriptions', cookie)).json().subscriptions as { outletId: string }[];
    expect(list.find((s) => s.outletId === outletA1)).toMatchObject({ organizationId: orgA, demo: false, plan: 'premium', status: 'active', until: '2031-01-31', monthlyPaise: 200_000, owner: { email: 'owner@a.test' } });
    expect(list.find((s) => s.outletId === outletB1)).toMatchObject({ organizationId: orgB, plan: 'basic', status: 'trial' });
    expect(list.at(-1)!.outletId).toBe(outletA1);
    expect((await root.query("SELECT detail FROM audit_logs WHERE action='subscription.change'")).rows[0].detail).toMatchObject({ outlet: outletA1, to: { plan: 'premium' } });
  });
});

describe('plan payments through PayU', () => {
  const buyer = { plan: 'growth', months: 1, restaurantName: 'Bloom Bistro', ownerName: 'Asha D’Souza 2', mobile: '98765 43210', email: 'asha@bloom.test', city: 'Jaipur', amountPaise: 1 };
  const env = { NODE_ENV: 'test', DATABASE_URL: 'unused', APP_SECRET: 'x'.repeat(32), WEB_ORIGINS: ORIGIN, PAYU_KEY: 'key1', PAYU_SALT: 'salt1', PAYU_MODE: 'live' };
  const sha = (s: string) => createHash('sha512').update(s).digest('hex');
  let answer: (txnid: string) => object, asked: string[], shop: ReturnType<typeof buildApp>;
  const using = (extra: object = {}) => { shop = buildApp(loadConfig({ ...env, ...extra }), db); };
  const start = async () => (await shop.inject({ method: 'POST', url: '/v1/plan-payments/payu', payload: buyer, headers: { origin: ORIGIN } })).json() as { action: string; fields: Record<string, string> };
  // As PayU's page sends it: another website's origin and a form body claiming success.
  const comeBack = (txnid: string, query = '') => shop.inject({ method: 'POST', url: '/v1/payu/return' + query, headers: { origin: 'https://secure.payu.in', 'content-type': 'application/x-www-form-urlencoded' }, payload: new URLSearchParams({ txnid, status: 'success', amount: '1499.00' }).toString() });
  const statuses = async () => (await root.query('SELECT status FROM plan_payments ORDER BY created_at')).rows.map((r) => r.status);
  const says = (status: string, amt = '1499.00') => (txnid: string) => ({ status: 1, transaction_details: { [txnid]: { status, amt, mihpayid: 403993715 } } });
  beforeEach(async () => {
    await root.query('TRUNCATE plan_payments, platform_settings'); asked = []; using();
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const f = init.body as URLSearchParams, txnid = f.get('var1')!; asked.push(url);
      expect(f.get('hash')).toBe(sha(`key1|verify_payment|${txnid}|salt1`));
      return new Response(JSON.stringify(answer(txnid)));
    });
  });
  afterEach(async () => { vi.unstubAllGlobals(); await shop.close(); });

  it('signs the listed price and never sends the salt', async () => {
    const { action, fields: f } = await start();
    expect(action).toBe('https://secure.payu.in/_payment');
    expect(f).toMatchObject({ amount: '1499.00', productinfo: 'TableBloom Growth 1 month', firstname: 'Asha DSouza', phone: '9876543210', surl: ORIGIN + '/v1/payu/return' });
    expect(f.txnid).toMatch(/^TB[0-9a-f]{20}$/);
    expect(f.hash).toBe(sha(`key1|${f.txnid}|1499.00|TableBloom Growth 1 month|Asha DSouza|asha@bloom.test|||||||||||salt1`));
    expect(JSON.stringify(f)).not.toContain('salt1');
    expect(await statuses()).toEqual(['started']);
    expect((await get('/v1/payment-info')).json().payu).toBeNull();
    expect((await post('/v1/plan-payments/payu', buyer)).statusCode).toBe(503);
  });
  it('believes PayU, not the browser', async () => {
    const { txnid } = (await start()).fields;
    answer = says('failure');
    expect((await comeBack(txnid!)).headers.location).toBe('/buy?payment=failed');
    answer = says('success', '1.00');
    expect((await comeBack(txnid!)).headers.location).toBe('/buy?payment=pending');
    answer = () => ({ status: 0, transaction_details: {} });
    expect((await comeBack(txnid!)).headers.location).toBe('/buy?payment=pending');
    expect(await statuses()).toEqual(['failed']);
    // A late success is still recorded, once, and PayU is not asked again.
    answer = says('success');
    const done = await comeBack(txnid!); expect(done.statusCode).toBe(303); expect(done.headers.location).toBe('/buy?payment=success');
    const calls = asked.length; expect((await comeBack(txnid!, '?webhook=1')).json()).toEqual({ ok: true });
    expect(asked).toHaveLength(calls); expect(await statuses()).toEqual(['paid']);
    expect((await comeBack('TB' + '0'.repeat(20))).headers.location).toBe('/buy?payment=failed');
  });
  it('uses real payments only, and lets the team look up an unfinished one', async () => {
    const cookie = await signIn('admin@tb.test'), admin = (url: string, payload: object) => shop.inject({ method: 'POST', url, payload, headers: { origin: ORIGIN, cookie } });
    const place = (paymentId: string, n: string) => ({ name: 'PayU Place', city: 'Pune', slug: 'payu-place-' + n, ownerName: 'Ravi', ownerEmail: `ravi${n}@payu.test`, password: 'long-enough-pass', tables: 1, paymentId });
    const id = async () => (await root.query('SELECT id FROM plan_payments ORDER BY created_at DESC LIMIT 1')).rows[0].id as string;
    answer = says('success');
    await start(); const real = await id();
    expect((await admin('/v1/admin/restaurants', place(real, 'a'))).statusCode).toBe(409);
    expect((await admin(`/v1/admin/payments/${real}/check`, {})).json()).toEqual({ result: 'success' });
    expect((await admin(`/v1/admin/payments/${real}/reject`, {})).statusCode).toBe(409);
    expect((await admin('/v1/admin/restaurants', place(real, 'a'))).statusCode).toBe(200);
    await shop.close(); using({ PAYU_MODE: 'test' });
    const { action, fields } = await start(); expect(action).toBe('https://test.payu.in/_payment');
    await comeBack(fields.txnid!); expect(await statuses()).toEqual(['approved', 'paid']);
    expect((await admin('/v1/admin/restaurants', place(await id(), 'b'))).statusCode).toBe(409);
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
    for (const f of ['0008_launchpad.sql', '0007_service_pulse.sql', '0006_yearly_prices.sql', '0005_online_orders.sql', '0004_plan_payments.sql', '0003_growth.sql', '0002_operations.sql', '0001_foundation.sql']) await db.query(await readFile(path.join(MIGRATIONS, 'rollback', f), 'utf8'));
    expect(await migrate(db, MIGRATIONS)).toEqual(['0001_foundation.sql', '0002_operations.sql', '0003_growth.sql', '0004_plan_payments.sql', '0005_online_orders.sql', '0006_yearly_prices.sql', '0007_service_pulse.sql', '0008_launchpad.sql']);
  }, 30_000);
});
