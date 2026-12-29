import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { billTotals } from '@tablebloom/shared';
import { billValues } from '../src/alert';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { createPool, type Db, migrate, scoped } from '../src/db';
import { ensureDemo } from '../src/demo';
import { DEMO_PASSWORD, seedDemo } from '../src/seed';
import { createRestaurant } from '../src/setup';

const ORIGIN = 'http://localhost:3000', MIGRATIONS = path.join(import.meta.dirname, '..', 'migrations');
let server: EmbeddedPostgres, dir: string, root: pg.Pool, db: Db, app: ReturnType<typeof buildApp>, base: string, org: string;
const cookies: Record<string, string> = {};
/* eslint-disable @typescript-eslint/no-explicit-any */
let menu: Record<string, any>, tables: any[], n = 0;
const op = () => `operation-${String(++n).padStart(8, '0')}`;

const freePort = () => new Promise<number>((resolve) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as any).port; s.close(() => resolve(p)); }); });
async function call(who: string, url: string, payload?: object, full = false): Promise<{ status: number; body: any }> {
  const r = await app.inject({ method: payload ? 'POST' : 'GET', url: full ? url : base + url, payload, headers: { origin: ORIGIN, cookie: cookies[who] ?? '' } });
  return { status: r.statusCode, body: r.json() };
}
const ok = async (...a: Parameters<typeof call>) => { const r = await call(...a); expect(r.body).not.toHaveProperty('error'); expect(r.status).toBe(200); return r.body; };
const order = (table: number, dishes: [string, number, string?][], extra: object = {}) => ({ operationId: op(), tableId: tables[table].id, channel: 'dine_in', lines: dishes.map(([d, quantity, variant]) => ({ itemId: menu[d].id, quantity, variant })), ...extra });
const live = () => ok('owner', '/live');
const checkAt = async (table: number) => (await live()).checks.find((c: any) => c.tableId === tables[table].id && c.status === 'open');
const pay = (total: number, mode = 'cash') => ({ operationId: op(), discountPaise: 0, expectedTotalPaise: total, payments: [{ mode, amountPaise: total }] });

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'tb-pg-'));
  const port = await freePort();
  server = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: 'postgres', port, persistent: false, onLog: () => {}, initdbFlags: ['--encoding=UTF8', '--locale=C'] });
  await server.initialise(); await server.start();
  const boot = new pg.Client(`postgres://postgres:postgres@127.0.0.1:${port}/postgres`);
  await boot.connect(); await boot.query(`CREATE ROLE tb LOGIN PASSWORD 'tb'`); await boot.query('CREATE DATABASE tb OWNER tb'); await boot.end();
  root = new pg.Pool({ connectionString: `postgres://postgres:postgres@127.0.0.1:${port}/tb`, max: 2 });
  db = createPool(`postgres://tb:tb@127.0.0.1:${port}/tb`);
  await migrate(db, MIGRATIONS);
  await seedDemo(db);
  await createRestaurant(db, '00000000-0000-0000-0000-000000000000', { name: 'Rival', city: 'Pune', slug: 'rival', ownerName: 'Zed', ownerEmail: 'owner@rival.test', password: DEMO_PASSWORD, tables: 1 });
  app = buildApp(loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'unused', APP_SECRET: 'x'.repeat(32), WEB_ORIGINS: ORIGIN }), db);
  for (const who of ['owner', 'cashier', 'captain', 'chef', 'rival']) {
    const r = await app.inject({ method: 'POST', url: '/v1/auth/login', headers: { origin: ORIGIN }, payload: { email: who === 'rival' ? 'owner@rival.test' : `${who}@bloom.test`, password: DEMO_PASSWORD } });
    cookies[who] = `tb_session=${r.cookies[0]!.value}`;
  }
  org = (await call('owner', '/v1/me', undefined, true)).body.organizations[0].id;
  const outlet = (await call('owner', `/v1/organizations/${org}/outlets`, undefined, true)).body.outlets[0].id;
  base = `/v1/organizations/${org}/outlets/${outlet}`;
  menu = Object.fromEntries((await ok('owner', '/menu')).items.map((i: any) => [i.name, i]));
  tables = (await ok('owner', '/tables')).tables;
}, 90_000);
afterAll(async () => {
  await app?.close(); await db?.end(); await root?.end(); await server?.stop();
  if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}, 30_000);

describe('demo restaurant for the team', () => {
  const press = (who: string) => call(who, '/v1/admin/demo-restaurant', {}, true);
  const signIn = async (who: string, email: string, password: string) => {
    const r = await app.inject({ method: 'POST', url: '/v1/auth/login', headers: { origin: ORIGIN }, payload: { email, password } });
    if (r.statusCode === 200) cookies[who] = `tb_session=${r.cookies[0]!.value}`;
    return r.statusCode;
  };
  it('is made once at start with the chosen password', async () => {
    await expect(ensureDemo(db, 'short')).rejects.toThrow(/at least 10/);
    expect(await ensureDemo(db, 'chosen-for-demo-1')).toBe(true);
    expect(await ensureDemo(db, 'another-password-2')).toBe(false);
    expect(await signIn('demo-owner', 'owner@demo.tablebloom.in', 'chosen-for-demo-1')).toBe(200);
  }, 60_000);
  it('has work on every screen, uses a new password, and replaces the last one without touching others', async () => {
    expect((await press('owner')).status).toBe(404);
    expect(await signIn('team', 'admin@bloom.test', DEMO_PASSWORD)).toBe(200);
    const first = (await press('team')).body;
    expect(first.password).not.toBe(DEMO_PASSWORD); expect(first.password).toMatch(/^demo-[a-z2-9]{8}$/);
    for (const l of first.logins) expect(await signIn('demo-' + l.role, l.email, first.password)).toBe(200);
    const demoOrg = (await call('demo-owner', '/v1/me', undefined, true)).body.organizations;
    expect(demoOrg).toHaveLength(1);
    const outlet = (await call('demo-owner', `/v1/organizations/${demoOrg[0].id}/outlets`, undefined, true)).body.outlets[0];
    const at = async (p: string) => { const r = await call('demo-owner', `/v1/organizations/${demoOrg[0].id}/outlets/${outlet.id}${p}`, undefined, true); expect(r.status).toBe(200); return r.body; };
    const now = await at('/live');
    expect(now.checks.filter((c: any) => c.status === 'open')).toHaveLength(6);
    expect(now.orders.filter((o: any) => o.status === 'pending')).toHaveLength(2);
    expect((await call('x', '/v1/public/order/bloom-bistro', undefined, true)).body.online).toEqual({ delivery: true });
    expect((await at('/customers')).customers).toHaveLength(4);
    expect((await at('/expenses')).expenses).toHaveLength(4);
    const today = (await root.query(`SELECT count(*)::int AS n FROM invoices i JOIN outlets o ON o.id=i.outlet_id WHERE i.outlet_id=$1 AND business_date=(now() AT TIME ZONE o.timezone)::date`, [outlet.id])).rows[0].n;
    expect(today).toBe(6);
    expect((await call('x', `/v1/public/tables/${first.guestPath.split('/').pop()}`, undefined, true)).status).toBe(200);
    expect((await call('demo-owner', base + '/live', undefined, true)).status).toBe(404);

    const second = (await press('team')).body;
    expect(second.password).not.toBe(first.password);
    expect((await call('demo-owner', '/v1/me', undefined, true)).status).toBe(401);
    expect(await signIn('demo-owner', first.logins[0].email, first.password)).toBe(401);
    expect(await signIn('demo-owner', first.logins[0].email, second.password)).toBe(200);
    expect((await call('x', `/v1/public/tables/${first.guestPath.split('/').pop()}`, undefined, true)).status).toBe(404);
    expect((await root.query('SELECT count(*)::int AS n FROM organizations WHERE deleted_at IS NULL')).rows[0].n).toBe(3);
    expect((await call('owner', '/live')).status).toBe(200);
  }, 60_000);
});

describe('orders and billing', () => {
  it('prices on the server, bills with GST and frees the table', async () => {
    await ok('captain', '/orders', order(0, [['Paneer Lababdar', 1, 'Half'], ['Garlic Naan', 2]]));
    await ok('captain', '/orders', order(0, [['Garlic Naan', 1]]));
    const check = await checkAt(0);
    const total = billTotals(17000 + 18000, 0, 500).total;
    const { invoice } = await ok('cashier', `/checks/${check.id}/settle`, { ...pay(total), payments: [{ mode: 'cash', amountPaise: 10000 }, { mode: 'upi', amountPaise: total - 10000 }], guest: { name: 'Neha', phone: '98765 43210' } });
    expect(invoice).toMatchObject({ subtotal: 35000, cgst: 875, sgst: 875, total: 36800, roundOff: 50 });
    expect(invoice.number).toMatch(/^BB\/\d\d-\d\d\/00001$/);
    expect(invoice.number.length).toBeLessThanOrEqual(16);
    expect(invoice.snapshot.lines).toContainEqual({ name: 'Garlic Naan', variant: '', addons: [], unitPaise: 6000, quantity: 3 });
    expect(await checkAt(0)).toBeUndefined();
    expect((await ok('owner', '/customers')).customers[0]).toMatchObject({ name: 'Neha', phone: '9876543210', visits: 1, spent: 36800 });
  });
  it('sends a bill to the guest in one click, only when it is set up', async () => {
    await ok('captain', '/orders', order(15, [['Garlic Naan', 2]]));
    const total = billTotals(12000, 0, 500).total;
    const { invoice } = await ok('cashier', `/checks/${(await checkAt(15)).id}/settle`, pay(total));
    expect(await ok('cashier', '/bill-sending')).toEqual({ on: false });
    expect((await call('cashier', `/invoices/${invoice.id}/send`, { phone: '9000000001' })).status).toBe(503);

    const plain = app, sent: any[] = []; let status = 200;
    app = buildApp(loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'unused', APP_SECRET: 'x'.repeat(32), WEB_ORIGINS: ORIGIN, WHATSAPP_TOKEN: 't', WHATSAPP_PHONE_ID: '12', WHATSAPP_BILL_TEMPLATE: 'guest_bill' }), db);
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => { sent.push(JSON.parse(init.body as string)); return new Response('{}', { status }); });
    try {
      expect(await ok('cashier', '/bill-sending')).toEqual({ on: true });
      const send = (who: string, phone: string) => call(who, `/invoices/${invoice.id}/send`, { phone });
      expect((await send('cashier', '+91 90000 00001')).status).toBe(200);
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ to: '919000000001', template: { name: 'guest_bill' } });
      expect(sent[0].template.components[0].parameters.map((p: any) => p.text)).toEqual(['Bloom Bistro', invoice.number, '2 x Garlic Naan ₹120', '₹126 including GST ₹6']);
      expect((await send('cashier', '')).status).toBe(400);
      expect((await send('chef', '9000000001')).status).toBe(403);
      expect((await send('rival', '9000000001')).status).toBe(404);
      expect(sent).toHaveLength(1);
      status = 400; expect((await send('cashier', '9000000001')).status).toBe(502);
      // The shared demo login must not send real messages.
      await db.query("INSERT INTO platform_settings(key,value) VALUES('demo_organization',$1) ON CONFLICT (key) DO UPDATE SET value=excluded.value", [org]);
      expect(await ok('cashier', '/bill-sending')).toEqual({ on: false });
      expect((await send('cashier', '9000000001')).status).toBe(503);
    } finally { vi.unstubAllGlobals(); await app.close(); app = plain; await db.query("DELETE FROM platform_settings WHERE key='demo_organization'"); }
    const long = billValues({ restaurant: 'A', number: '1', total: 100, gst: 0, lines: Array.from({ length: 60 }, () => ({ name: 'Paneer Lababdar', variant: 'Full', quantity: 1, unitPaise: 28000 })) });
    expect(long[2]!.length).toBeLessThan(620); expect(long[2]).toMatch(/ and \d+ more$/);
  });
  it('makes one order and one bill when requests repeat at the same moment', async () => {
    const o = order(1, [['Dal Makhani', 1]]);
    const made = await Promise.all([1, 2, 3, 4].map(() => ok('captain', '/orders', o)));
    expect(new Set(made.map((m) => m.id)).size).toBe(1);
    const p = pay(24200), id = (await checkAt(1)).id;
    const bills = await Promise.all([1, 2, 3].map(() => ok('cashier', `/checks/${id}/settle`, p)));
    expect(new Set(bills.map((b) => b.invoice.number)).size).toBe(1);
    expect((await call('cashier', `/checks/${id}/settle`, pay(24200))).status).toBe(409);
  });
  it('puts two waiters’ orders for one table on one bill', async () => {
    await Promise.all([order(2, [['Jeera Rice', 1]]), order(2, [['Masala Chai', 2]])].map((o) => ok('captain', '/orders', o)));
    const s = await live();
    expect(s.checks.filter((c: any) => c.tableId === tables[2].id)).toHaveLength(1);
  });
  it('keeps the ordered price when the menu changes, and refuses a stale total', async () => {
    const m = menu['Hara Bhara Kebab'];
    await ok('captain', '/orders', order(3, [['Hara Bhara Kebab', 1]]));
    await ok('owner', '/menu/items', { ...m, pricePaise: 99900 });
    const { id } = await checkAt(3);
    expect((await call('cashier', `/checks/${id}/settle`, pay(99900))).status).toBe(409);
    expect((await ok('cashier', `/checks/${id}/settle`, pay(billTotals(21000, 0, 500).total))).invoice.subtotal).toBe(21000);
  });
  it('limits discounts, unequal payments and cancelled food', async () => {
    await ok('captain', '/orders', order(4, [['Butter Chicken', 1, 'Full'], ['Sweet Lassi', 1]]));
    const c = await checkAt(4), o = (await live()).orders.find((x: any) => x.checkId === c.id);
    const big = billTotals(45000, 9000, 500).total;
    expect((await call('cashier', `/checks/${c.id}/settle`, { ...pay(big), discountPaise: 9000 })).status).toBe(403);
    expect((await call('cashier', `/checks/${c.id}/settle`, { ...pay(47300), payments: [{ mode: 'cash', amountPaise: 1 }] })).status).toBe(400);
    await ok('chef', `/orders/${o.id}/advance`, { to: 'preparing', station: 'Beverages' });
    const lassi = o.items.find((i: any) => i.name === 'Sweet Lassi');
    expect((await call('captain', `/items/${lassi.id}/cancel`, { reason: 'Changed mind' })).status).toBe(403);
    await ok('owner', `/items/${lassi.id}/cancel`, { reason: 'Changed mind' });
    expect((await ok('cashier', `/checks/${c.id}/settle`, pay(37800))).invoice.subtotal).toBe(36000);
  });
  it('merges one table into another', async () => {
    await ok('captain', '/orders', order(5, [['Gulab Jamun', 1]])); await ok('captain', '/orders', order(6, [['Gulab Jamun', 2]]));
    await ok('captain', `/checks/${(await checkAt(5)).id}/move`, { tableId: tables[6].id });
    expect(await checkAt(5)).toBeUndefined();
    expect((await ok('cashier', `/checks/${(await checkAt(6)).id}/settle`, pay(25200))).invoice.subtotal).toBe(24000);
  });
  it('does not silently drop dishes added after a lost reply', async () => {
    const first = order(10, [['Garlic Naan', 1]]);
    const o = await ok('captain', '/orders', first);
    expect((await ok('captain', '/orders', first)).id).toBe(o.id);
    const changed = await call('captain', '/orders', { ...first, lines: [...first.lines, { itemId: menu['Dal Makhani'].id, quantity: 1 }] });
    expect(changed.status).toBe(409);
    expect(changed.body.fields.orderId).toBe(o.id);
    await ok('cashier', `/checks/${o.checkId}/settle`, pay(6300));
  });
  it('requires contact details for delivery, and bills takeaway without a table', async () => {
    const lines = [{ itemId: menu['Gulab Jamun'].id, quantity: 1 }];
    expect((await call('cashier', '/orders', { operationId: op(), channel: 'delivery', lines })).status).toBe(400);
    const o = await ok('cashier', '/orders', { operationId: op(), channel: 'takeaway', lines });
    await ok('cashier', `/checks/${o.checkId}/settle`, pay(8400));
    // Paid first, still cooking: the kitchen must keep the ticket.
    expect((await live()).orders.some((x: any) => x.id === o.id)).toBe(true);
  });
});

describe('online orders', () => {
  const at = '/v1/public/order/bloom-bistro-demo', who = { name: 'Neha', phone: '+91 98123 45678', address: '' };
  const send = (extra: object = {}, url = at) => call('nobody', url + '/orders', { operationId: op(), channel: 'takeaway', guest: who, lines: [{ itemId: menu['Garlic Naan'].id, quantity: 2 }], ...extra }, true);
  it('works only while a manager has it on, and offers delivery only if chosen', async () => {
    expect((await call('nobody', at, undefined, true)).status).toBe(404);
    expect((await call('cashier', '/online-orders', { on: true, delivery: true })).status).toBe(403);
    await ok('owner', '/online-orders', { on: true, delivery: false });
    expect(await ok('captain', '/online-orders')).toEqual({ slug: 'bloom-bistro-demo', on: true, delivery: false });
    const page = (await call('nobody', at, undefined, true)).body;
    expect(page).toMatchObject({ online: { delivery: false }, ordering: true }); expect(page.items.length).toBeGreaterThan(5);
    expect((await send({ channel: 'delivery', guest: { ...who, address: '4 Sample Colony' } })).status).toBe(409);
    await ok('owner', '/online-orders', { on: true, delivery: true });
    expect((await send({ channel: 'delivery' })).body.fields).toHaveProperty('address');
    expect((await send({ guest: { ...who, phone: '12345' } })).status).toBe(400);
  });
  it('waits for staff, is priced on the server, and reaches the bill', async () => {
    const id = op(), first = await send({ operationId: id, channel: 'delivery', guest: { ...who, address: '4 Sample Colony' }, total: 1 });
    expect(first.body).toMatchObject({ status: 'pending' });
    expect((await send({ operationId: id, channel: 'delivery', guest: { ...who, address: '4 Sample Colony' } })).body.id).toBe(first.body.id);
    const now = await live(), o = now.orders.find((x: any) => x.id === first.body.id), check = now.checks.find((c: any) => c.id === o.checkId);
    expect(check).toMatchObject({ channel: 'delivery', guestName: 'Neha', guestPhone: '9812345678', address: '4 Sample Colony', tableId: null });
    await ok('captain', `/orders/${o.id}/decide`, { accept: true });
    expect((await call('nobody', `${at}/orders/${o.id}`, undefined, true)).body).toMatchObject({ status: 'accepted', items: [{ name: 'Garlic Naan', amount: 12000 }] });
    const { invoice } = await ok('cashier', `/checks/${check.id}/settle`, pay(billTotals(12000, 0, 500).total));
    expect(invoice.snapshot).toMatchObject({ channel: 'delivery', guest: { phone: '9812345678', address: '4 Sample Colony' } });
  });
  it('stops one number from flooding the screen, and never mixes restaurants', async () => {
    const guest = { ...who, phone: '9811111111' }, codes = (await Promise.all([1, 2, 3, 4].map(() => send({ guest })))).map((r) => r.status).sort();
    expect(codes).toEqual([200, 200, 429, 429]);
    for (const o of (await live()).orders.filter((x: any) => x.status === 'pending')) await ok('captain', `/orders/${o.id}/decide`, { accept: false });
    expect((await live()).checks.filter((c: any) => c.guestPhone === '9811111111')).toHaveLength(0);
    const rivalOrg = (await call('rival', '/v1/me', undefined, true)).body.organizations[0].id, rivalOutlet = (await call('rival', `/v1/organizations/${rivalOrg}/outlets`, undefined, true)).body.outlets[0].id;
    expect((await call('rival', `/v1/organizations/${rivalOrg}/outlets/${rivalOutlet}/online-orders`, { on: true, delivery: false }, true)).status).toBe(200);
    expect((await send({}, '/v1/public/order/rival')).status).toBe(409);
    await ok('owner', '/online-orders', { on: false, delivery: false });
    expect((await send()).status).toBe(404);
  });
});

describe('kitchen and stock', () => {
  it('routes by station and uses ingredients once', async () => {
    const paneer = async () => (await ok('owner', '/stock')).ingredients.find((i: any) => i.name === 'Paneer').quantity;
    const before = await paneer();
    const o = await ok('captain', '/orders', order(7, [['Paneer Lababdar', 2, 'Full'], ['Garlic Naan', 1]]));
    await ok('chef', `/orders/${o.id}/advance`, { to: 'preparing', station: 'Main kitchen' });
    expect((await live()).orders.find((x: any) => x.id === o.id).items.map((i: any) => i.status)).toEqual(['preparing', 'new']);
    await ok('chef', `/orders/${o.id}/advance`, { to: 'ready' }); await ok('captain', `/orders/${o.id}/advance`, { to: 'served' });
    expect(await paneer()).toBe(before - 300);
    expect((await call('chef', `/orders/${o.id}/advance`, { to: 'ready' })).status).toBe(409);
  });
  it('records a stock count as a difference and blocks edits to the ledger', async () => {
    const curd = (await ok('owner', '/stock')).ingredients.find((i: any) => i.name === 'Curd');
    await ok('owner', '/stock/movements', { ingredientId: curd.id, kind: 'count', quantity: 3333 });
    expect((await ok('owner', '/stock')).ingredients.find((i: any) => i.name === 'Curd').quantity).toBe(3333);
    const changed = await scoped(db, { userId: '', orgId: org }, (t) => t.query('UPDATE stock_movements SET quantity=0'));
    expect(changed.rowCount).toBe(0);
  });
  it('says nothing changed until something does', async () => {
    const { version } = await live();
    expect(await ok('chef', `/live?since=${version}`)).toEqual({ version, changed: false });
    await ok('captain', '/orders', order(8, [['Masala Chai', 1]]));
    expect((await ok('chef', `/live?since=${version}`)).changed).toBe(true);
  });
});

describe('guest QR', () => {
  const url = (i: number, more = '') => `/v1/public/tables/${tables[i].token}${more}`;
  const guestOrder = () => ({ operationId: op(), lines: [{ itemId: menu['Cold Coffee'].id, quantity: 1 }] });
  it('waits for staff before the kitchen may start or the bill may close', async () => {
    const o = await ok('', url(9, '/orders'), guestOrder(), true);
    expect(o.status).toBe('pending');
    expect((await call('chef', `/orders/${o.id}/advance`, { to: 'preparing' })).status).toBe(409);
    expect((await call('cashier', `/checks/${(await checkAt(9)).id}/settle`, pay(12600))).status).toBe(409);
    await ok('captain', `/orders/${o.id}/decide`, { accept: true });
    expect((await ok('', url(9, `/orders/${o.id}`), undefined, true)).status).toBe('accepted');
    await ok('', url(9, `/orders/${o.id}/feedback`), { rating: 5 }, true);
    expect((await call('', url(9, `/orders/${o.id}/feedback`), { rating: 1 }, true)).status).toBe(409);
  });
  it('puts the first guest on the bill, checks the number and never shows it to other phones', async () => {
    const send = (guest?: object) => call('', url(14, '/orders'), { ...guestOrder(), ...(guest && { guest }) }, true);
    expect((await send({ name: 'Ravi', phone: '12345' })).status).toBe(400); expect((await send({ name: '', phone: '9822222222' })).status).toBe(400);
    const first = await send({ name: 'Ravi', phone: '+91 98222 22222' }), second = await send({ name: 'Asha', phone: '9833333333' });
    expect([first.status, second.status]).toEqual([200, 200]);
    const check = await checkAt(14); expect(check).toMatchObject({ guestName: 'Ravi', guestPhone: '9822222222' });
    for (const path of ['', `/orders/${first.body.id}`, '/feedback']) expect(JSON.stringify((await call('', url(14, path), undefined, true)).body)).not.toMatch(/9822222222|Ravi/);
    for (const o of [first, second]) await ok('captain', `/orders/${o.body.id}/decide`, { accept: false });
    expect(await checkAt(14)).toBeUndefined();
  });
  it('takes one answer per visit from the feedback code on the table', async () => {
    const state = async () => (await ok('', url(13, '/feedback'), undefined, true)).state;
    expect(await state()).toBe('none');
    expect((await call('', url(13, '/feedback'), { rating: 4 }, true)).status).toBe(409);
    await ok('captain', '/orders', order(13, [['Garlic Naan', 1]])); await ok('captain', '/orders', order(13, [['Garlic Naan', 1]]));
    await ok('cashier', `/checks/${(await checkAt(13)).id}/settle`, pay(12600));
    expect(await state()).toBe('open');
    expect((await call('', url(13, '/feedback'), { rating: 6 }, true)).status).toBe(400);
    const codes = (await Promise.all([1, 2].map(() => call('', url(13, '/feedback'), { rating: 4, comment: 'Good naan' }, true)))).map((r) => r.status).sort();
    expect(codes).toEqual([200, 409]); expect(await state()).toBe('rated');
    expect((await ok('owner', '/customers')).feedback[0]).toMatchObject({ rating: 4, comment: 'Good naan', table: tables[13].name });
    await ok('captain', '/orders', order(13, [['Garlic Naan', 1]])); expect(await state()).toBe('open');
    await ok('cashier', `/checks/${(await checkAt(13)).id}/settle`, pay(6300));
  });
  it('frees the table when the only order is rejected, and limits waiting orders', async () => {
    const o = await ok('', url(10, '/orders'), guestOrder(), true);
    await ok('captain', `/orders/${o.id}/decide`, { accept: false });
    expect(await checkAt(10)).toBeUndefined();
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await call('', url(10, '/orders'), guestOrder(), true)).status);
    expect(codes).toEqual([200, 200, 200, 429]);
  });
  it('stops an old printed code after a new one is made, and when ordering is paused', async () => {
    const old = url(11);
    await ok('owner', `/tables/${tables[11].id}/new-code`, {});
    expect((await call('', old, undefined, true)).status).toBe(404);
    const s = await ok('owner', '/settings');
    await ok('owner', '/settings', { ...s, address: '', phone: '', gstin: '', qrOrdering: false });
    expect((await call('', url(12, '/orders'), guestOrder(), true)).status).toBe(403);
    await ok('owner', '/settings', { ...s, address: '', phone: '', gstin: '', qrOrdering: true });
  });
});

describe('growth features', () => {
  const guest = { name: 'Ila', phone: '9811122233' };
  const bill = async (dishes: [string, number, string?][], total: number, extra: object = {}) => {
    const o = await ok('cashier', '/orders', { operationId: op(), channel: 'takeaway', lines: dishes.map(([d, quantity, variant]) => ({ itemId: menu[d].id, quantity, variant })) });
    return { path: `/checks/${o.checkId}/settle`, body: { ...pay(total), guest, ...extra } };
  };
  const points = async () => (await ok('cashier', '/loyalty/balance?phone=9811122233')).points;
  it('earns points, takes them once, and reverses them with the bill', async () => {
    const a = await bill([['Paneer Lababdar', 1, 'Full'], ['Garlic Naan', 2]], 42000);
    expect((await ok('cashier', a.path, a.body)).invoice.snapshot.loyalty).toEqual({ earned: 20, used: 0, balance: 20 }); // 5% of 400
    const b = await bill([['Jeera Rice', 1]], 0), c = await bill([['Jeera Rice', 1]], 0);
    const total = billTotals(14000, 2000, 500).total; // 20 points take 20 rupees off
    const both = await Promise.all([b, c].map((x) => call('cashier', x.path, { ...x.body, ...pay(total), points: 20 })));
    expect(both.map((x) => x.status).sort()).toEqual([200, 409]);
    expect(await points()).toBe(6);
    const used = both.find((x) => x.status === 200)!.body.invoice;
    expect(used).toMatchObject({ discount: 2000, total });
    await ok('owner', `/invoices/${used.id}/cancel`, { reason: 'Test' });
    expect(await points()).toBe(20);
  });
  it('refuses points without a mobile number', async () => {
    const a = await bill([['Jeera Rice', 1]], billTotals(14000, 100, 500).total);
    expect((await call('cashier', a.path, { ...a.body, guest: undefined, points: 1 })).status).toBe(400);
  });
  it('adds a supplier bill to stock once and tracks what is owed', async () => {
    const find = async () => { const s = await ok('owner', '/stock'); return s.ingredients.find((i: any) => i.name === 'Paneer'); };
    const { id } = await ok('owner', '/suppliers', { name: 'New Dairy', phone: '' }), before = await find();
    const p = { operationId: op(), billNo: '77', date: '2026-01-05', lines: [{ ingredientId: before.id, quantity: 1000, costPaise: 40000 }] };
    await Promise.all([1, 2, 3].map(() => ok('owner', `/suppliers/${id}/purchases`, p)));
    expect((await find()).quantity).toBe(before.quantity + 1000);
    await ok('owner', `/suppliers/${id}/payments`, { operationId: op(), amountPaise: 15000, date: '2026-01-06' });
    expect((await ok('owner', '/suppliers')).suppliers.find((s: any) => s.id === id)).toMatchObject({ bought: 40000, paid: 15000 });
    expect((await call('cashier', '/suppliers')).status).toBe(403);
  });
  it('stores an offline bill once, on its own day, at the price the guest paid', async () => {
    const at = new Date(Date.now() - 3 * 86_400_000).toISOString();
    const b = { operationId: op(), ref: 'OFF-AB12-1', at, mode: 'cash', taxBp: 500, totalPaise: 21000, lines: [{ itemId: menu['Sweet Lassi'].id, quantity: 2, unitPaise: 10000 }] };
    const curd = async () => (await ok('owner', '/stock')).ingredients.find((i: any) => i.name === 'Curd').quantity, before = await curd();
    const all = await Promise.all([1, 2, 3].map(() => ok('cashier', '/offline-bills', b)));
    expect(new Set(all.map((x) => x.invoice.number)).size).toBe(1);
    expect(all[0].invoice).toMatchObject({ offlineRef: 'OFF-AB12-1', total: 21000, payments: [{ mode: 'cash', amount: 21000 }] });
    expect(new Date(all[0].invoice.createdAt).toISOString()).toBe(at);
    expect(await curd()).toBe(before - 400);
    expect(all.find((x) => !x.duplicate).priceDiffers).toEqual(['Sweet Lassi']);
    expect((await call('cashier', '/offline-bills', { ...b, operationId: op(), totalPaise: 100 })).status).toBe(400);
    expect((await call('cashier', '/offline-bills', { ...b, operationId: op(), at: '2020-01-01T00:00:00.000Z' })).status).toBe(400);
    expect((await call('captain', '/offline-bills', b)).status).toBe(403);
  });
  it('shows a published website and hides it again', async () => {
    const { slug } = await ok('owner', '/site'), url = `/v1/public/sites/${slug}`;
    await ok('owner', '/site', { published: true, about: 'Hello', hours: '9 to 5' });
    const s = await ok('', url, undefined, true);
    expect(s.restaurant).toMatchObject({ name: 'Bloom Bistro', about: 'Hello', hours: '9 to 5' });
    expect(Object.keys(s.restaurant)).not.toContain('gstin');
    await ok('owner', '/site', { published: false, about: 'Hello', hours: '' });
    expect((await call('', url, undefined, true)).status).toBe(404);
  });
  it('gives a dish cost only when every ingredient has a price', async () => {
    const from = new Date(Date.now() - 27 * 86_400_000).toISOString().slice(0, 10);
    const r = await ok('owner', `/analytics?from=${from}`), d = (n: string) => r.dishes.find((x: any) => x.name === n);
    expect(d('Garlic Naan').cost).toBeGreaterThan(0); expect(d('Dal Makhani').cost).toBeNull();
    const f = await ok('owner', '/forecast');
    expect(f.days).toHaveLength(7); expect(f.days.every((x: any) => x.basedOn >= 3 && x.sales > 0)).toBe(true);
    expect((await ok('owner', '/insights')).insights.some((i: any) => i.title.includes('due to suppliers'))).toBe(true);
  });
  it('locks what the plan does not include, opens it on a bigger plan, and never touches billing or saved data', async () => {
    const id = (await call('rival', '/v1/me', undefined, true)).body.organizations[0].id;
    const at = `/v1/organizations/${id}/outlets/${(await call('rival', `/v1/organizations/${id}/outlets`, undefined, true)).body.outlets[0].id}`;
    const go = (p: string, body?: object) => call('rival', at + p, body, true), plan = (p: string, status = 'active') => root.query("UPDATE subscriptions SET plan_code=$2,status=$3,current_period_end=current_date-30 WHERE organization_id=$1", [id, p, status]);
    const growth: [string, object?][] = [['/suppliers'], ['/suppliers', { name: 'Farm' }], ['/expenses'], ['/expenses', { category: 'Gas', amountPaise: 100, date: '2026-01-05' }], ['/loyalty', { percentBp: 500 }], ['/loyalty/balance'], ['/site'], ['/site', { published: true, about: '', hours: '' }], ['/bill-sending'], ['/staff', { name: 'Cap', email: 'cap@rival.test', password: 'long-enough-1', role: 'captain' }]];
    const premium: [string, object?][] = [['/overview'], ['/analytics'], ['/forecast'], ['/insights'], ['/new-outlet', { name: 'Two', city: 'Pune', tables: 0, billPrefix: 'R2', copyMenu: false }]];
    const blocked = async (list: [string, object?][], name: string) => { for (const [p, b] of list) { const r = await go(p, b); expect([p, r.status, r.body.error]).toEqual([p, 403, expect.stringContaining(`part of the ${name} plan`)]); } };
    await plan('basic'); await blocked(growth, 'Growth'); await blocked(premium, 'Premium');
    expect((await go('/settings')).body).toMatchObject({ plan: 'basic', loyaltyBp: 0 });
    // Everything a Basic restaurant needs still works, even after its plan has ended.
    for (const p of ['/live', '/menu', '/tables', '/stock', '/customers', '/reports', '/invoices', '/staff']) expect([p, (await go(p)).status]).toEqual([p, 200]);
    const category = (await go('/menu/categories', { name: 'Food' })).body.id, dish = (await go('/menu/items', { categoryId: category, name: 'Thali', foodType: 'veg', pricePaise: 40000, station: 'Main kitchen' })).body.id;
    const rice = (await go('/stock/ingredients', { name: 'Rice', unit: 'g', lowLevel: 0 })).body.id, recipe = { itemId: dish, lines: [{ ingredientId: rice, quantity: 100 }] };
    expect((await go('/stock/recipes', recipe)).status).toBe(403);
    const stock = async () => (await go('/stock')).body.ingredients[0].quantity;
    const sell = async () => {
      const o = (await go('/orders', { operationId: op(), channel: 'takeaway', lines: [{ itemId: dish, quantity: 1 }] })).body; expect((await go(`/orders/${o.id}/advance`, { to: 'preparing' })).status).toBe(200);
      const r = await go(`/checks/${o.checkId}/settle`, { ...pay(42000), guest: { name: 'Ila', phone: '9811122234' } }); expect(r.status).toBe(200); return r.body.invoice.snapshot.loyalty;
    };
    expect(await sell()).toBeUndefined();

    await plan('growth'); await blocked(premium, 'Premium');
    for (const [p, b] of growth) expect([p, (await go(p, b)).status]).toEqual([p, 200]);
    expect((await go('/stock/recipes', recipe)).status).toBe(200);
    expect(await sell()).toEqual({ earned: 20, used: 0, balance: 20 }); expect(await stock()).toBe(-100);
    expect((await call('', '/v1/public/sites/rival', undefined, true)).status).toBe(200);
    // A cancelled plan keeps its features.
    await plan('growth', 'cancelled'); expect((await go('/suppliers')).body.suppliers).toHaveLength(1);

    await plan('basic'); await blocked([['/suppliers'], ['/expenses']], 'Growth');
    expect(await sell()).toBeUndefined(); expect(await stock()).toBe(-100);
    expect((await call('', '/v1/public/sites/rival', undefined, true)).status).toBe(404);
    // Back on Growth, everything saved is still there.
    await plan('growth'); expect((await go('/suppliers')).body.suppliers).toHaveLength(1); expect((await go('/loyalty/balance?phone=9811122234')).body.points).toBe(20);
    await plan('premium'); for (const [p, b] of premium) expect([p, (await go(p, b)).status]).toEqual([p, 200]);
  });
  it('adds an outlet with a copied menu, kept apart from the first and compared in one report', async () => {
    const add = { name: 'Bloom Express', city: 'Jaipur', tables: 3, billPrefix: 'BX', copyMenu: true };
    expect((await call('owner', '/new-outlet', { ...add, billPrefix: 'BB' })).status).toBe(409);
    expect((await call('cashier', '/new-outlet', add)).status).toBe(403);
    const { id } = await ok('owner', '/new-outlet', add), other = `/v1/organizations/${org}/outlets/${id}`;
    expect((await root.query(`SELECT status,current_period_end-(now() AT TIME ZONE 'Asia/Kolkata')::date AS days FROM subscriptions WHERE outlet_id=$1`, [id])).rows).toEqual([{ status: 'trial', days: 7 }]);
    expect((await ok('owner', other + '/menu', undefined, true)).items.length).toBe((await ok('owner', '/menu')).items.length);
    expect((await call('cashier', other + '/menu', undefined, true)).status).toBe(404);
    const o = (await ok('owner', '/overview')).outlets, r = await ok('owner', '/reports');
    expect(o.map((x: any) => x.name).sort()).toEqual(['Bloom Bistro', 'Bloom Express']);
    expect(o.find((x: any) => x.name === 'Bloom Bistro').netSales).toBe(r.netSales);
    expect(o.find((x: any) => x.name === 'Bloom Express').bills).toBe(0);
  });
});

describe('access', () => {
  it('keeps other restaurants out of every outlet route', async () => {
    for (const p of ['/menu', '/live', '/tables', '/invoices', '/reports', '/stock', '/customers', '/staff', '/settings', '/expenses', '/suppliers', '/site', '/overview', '/analytics', '/forecast', '/insights', '/loyalty/balance']) {
      expect([p, (await call('rival', p)).status]).toEqual([p, 404]);
      expect([p, (await call('', p)).status]).toEqual([p, 401]);
    }
    expect((await call('rival', '/orders', order(0, [['Gulab Jamun', 1]]))).status).toBe(404);
  });
  it('limits each role', async () => {
    const denied: [string, string, object?][] = [['chef', '/orders', order(0, [['Gulab Jamun', 1]])], ['captain', '/invoices'], ['cashier', '/reports'], ['cashier', '/staff'], ['chef', '/stock'], ['captain', '/menu/categories', { name: 'X' }]];
    for (const [who, p, b] of denied) expect([who, p, (await call(who, p, b)).status]).toEqual([who, p, 403]);
  });
  it('adds staff who can sign in, and ends their access at once', async () => {
    await ok('owner', '/staff', { name: 'Tara', email: 'tara@bloom.test', password: 'long-enough-1', role: 'waiter' });
    const r = await app.inject({ method: 'POST', url: '/v1/auth/login', headers: { origin: ORIGIN }, payload: { email: 'tara@bloom.test', password: 'long-enough-1' } });
    cookies.tara = `tb_session=${r.cookies[0]!.value}`;
    await ok('tara', '/live');
    await ok('owner', `/staff/${(await ok('owner', '/staff')).staff.find((s: any) => s.name === 'Tara').id}/remove`, {});
    expect((await call('tara', '/live')).status).toBe(401);
  });
});

describe('what staff did', () => {
  const find = async (name: string) => (await ok('owner', '/staff')).staff.find((s: any) => s.name === name);
  it('shows the owner the orders a waiter took today, and nothing on another day', async () => {
    await ok('owner', '/staff', { name: 'Omkar', email: 'omkar@bloom.test', password: 'long-enough-1', role: 'waiter' });
    expect((await find('Omkar')).lastSignIn).toBeNull();
    const r = await app.inject({ method: 'POST', url: '/v1/auth/login', headers: { origin: ORIGIN }, payload: { email: 'omkar@bloom.test', password: 'long-enough-1' } });
    cookies.omkar = `tb_session=${r.cookies[0]!.value}`;
    const { id, lastSignIn } = await find('Omkar');
    expect(lastSignIn).not.toBeNull();
    const placed = await ok('omkar', '/orders', { ...order(0, [['Gulab Jamun', 2]]), tableId: undefined, channel: 'takeaway' });
    const day = await ok('owner', `/staff/${id}/work`);
    expect(day.totals).toMatchObject({ orders: 1, dishes: 2, orderValue: menu['Gulab Jamun'].pricePaise * 2, bills: 0, cancelledDishes: 0 });
    expect(day.activity).toHaveLength(1);
    expect(day.activity[0]).toMatchObject({ what: 'order.taken', detail: `KOT ${placed.kotNo}, Takeaway` });

    const item = (await live()).orders.find((o: any) => o.id === placed.id).items[0].id;
    await ok('omkar', `/items/${item}/cancel`, { reason: 'Guest left' });
    const after = await ok('owner', `/staff/${id}/work`);
    expect(after.totals).toMatchObject({ dishes: 0, orderValue: 0, cancelledDishes: 1 });
    expect(after.activity.find((a: any) => a.what === 'item.cancel').detail).toContain('Guest left');

    const old = await ok('owner', `/staff/${id}/work?date=2020-01-01`);
    expect(old.totals.orders).toBe(0); expect(old.activity).toEqual([]);
  });
  it('counts what the kitchen and the cashier did', async () => {
    const chef = await ok('owner', `/staff/${(await find('Ravi')).id}/work`), cashier = await ok('owner', `/staff/${(await find('Meera')).id}/work`);
    expect(chef.totals.cooked).toBeGreaterThan(0);
    expect(cashier.totals.bills).toBeGreaterThan(0); expect(cashier.totals.billed).toBeGreaterThan(0);
  });
  it('is closed to staff, other restaurants and bad dates', async () => {
    const { id } = await find('Omkar');
    expect((await call('omkar', `/staff/${id}/work`)).status).toBe(403);
    expect((await call('rival', `/staff/${id}/work`)).status).toBe(404);
    expect((await call('', `/staff/${id}/work`)).status).toBe(401);
    expect((await call('owner', `/staff/${id}/work?date=soon`)).status).toBe(400);
  });
});

describe('menu import and reports', () => {
  it('imports all rows or none', async () => {
    const bad = await call('owner', '/menu/import', { rows: [{ category: 'New', name: 'Good', price: '50' }, { category: 'New', name: 'Bad', price: 'free' }] });
    expect(bad.status).toBe(400); expect(Object.keys(bad.body.fields)).toEqual(['Row 3']);
    expect((await ok('owner', '/menu')).items.some((i: any) => i.name === 'Good')).toBe(false);
    expect((await ok('owner', '/menu/import', { rows: [{ category: 'New', name: 'Good', price: '49.50', type: 'Non-Veg' }] })).imported).toBe(1);
    expect((await ok('owner', '/menu')).items.find((i: any) => i.name === 'Good')).toMatchObject({ pricePaise: 4950, foodType: 'nonveg' });
  });
  it('matches collections to invoices and leaves out cancelled bills', async () => {
    const issued = (await ok('owner', '/invoices')).invoices.filter((i: any) => i.status === 'issued');
    const r = await ok('owner', '/reports');
    expect(r.collected).toBe(issued.reduce((s: number, i: any) => s + i.total, 0));
    expect(r.modes.reduce((s: number, m: any) => s + m.amount, 0)).toBe(r.collected);
    await ok('owner', `/invoices/${issued[0].id}/cancel`, { reason: 'Wrong table' });
    const after = await ok('owner', '/reports');
    expect([after.collected, after.cancelledBills]).toEqual([r.collected - issued[0].total, r.cancelledBills + 1]);
  });
  it('rolls back and reapplies the migration', async () => {
    const back = async (f: string) => db.query(await readFile(path.join(MIGRATIONS, 'rollback', f), 'utf8'));
    // Newest first, with a day's records in the tables.
    const files = ['0002_operations.sql', '0003_growth.sql', '0004_plan_payments.sql', '0005_online_orders.sql', '0006_yearly_prices.sql', '0007_service_pulse.sql', '0008_launchpad.sql'];
    await back(files.at(-1)!); expect(await migrate(db, MIGRATIONS)).toEqual(files.slice(-1));
    for (const f of [...files].reverse()) await back(f);
    expect(await migrate(db, MIGRATIONS)).toEqual(files);
  }, 30_000);
});

describe('service pulse', () => {
  let at: string, dish: any, seats: any[];
  const place = (path: string, body?: object, who = 'pulse') => call(who, at + path, body, true);
  const good = async (path: string, body?: object) => { const r = await place(path, body); expect(r.body).not.toHaveProperty('error'); expect(r.status).toBe(200); return r.body; };
  const guestOrder = (token: string, operationId: string, quantity = 2) => call('nobody', `/v1/public/tables/${token}/orders`, { operationId, lines: [{ itemId: dish.id, quantity }] }, true);
  const serve = async (table: number, minutes = 12) => {
    const o = await good('/orders', { operationId: op(), tableId: seats[table].id, channel: 'dine_in', lines: [{ itemId: dish.id, quantity: 1 }] });
    await good(`/orders/${o.id}/advance`, { to: 'preparing' }); await good(`/orders/${o.id}/advance`, { to: 'ready' });
    await root.query("UPDATE order_events SET at=(SELECT created_at FROM orders WHERE id=$1)+make_interval(mins=>$2::int) WHERE ref=$1 AND type='kitchen.ready'", [o.id, minutes]);
    await good(`/orders/${o.id}/advance`, { to: 'served' });
    return (await good(`/checks/${o.checkId}/settle`, pay(10_500))).invoice;
  };
  beforeAll(async () => {
    const made = await createRestaurant(db, '00000000-0000-0000-0000-000000000000', { name: 'Pulse Cafe', city: 'Pune', slug: 'pulse-cafe', ownerName: 'Pia', ownerEmail: 'owner@pulse.test', password: DEMO_PASSWORD, tables: 4, plan: 'basic' });
    at = `/v1/organizations/${made.organizationId}/outlets/${made.outletId}`;
    const r = await app.inject({ method: 'POST', url: '/v1/auth/login', headers: { origin: ORIGIN }, payload: { email: 'owner@pulse.test', password: DEMO_PASSWORD } });
    cookies.pulse = `tb_session=${r.cookies[0]!.value}`;
    const { id: categoryId } = await good('/menu/categories', { name: 'All' });
    dish = await good('/menu/items', { categoryId, name: 'Thali', foodType: 'veg', pricePaise: 10_000, station: 'Main kitchen' });
    seats = (await good('/tables')).tables;
  }, 30_000);
  it('starts empty, without inventing a comparison', async () => {
    const p = await good('/pulse');
    expect(p.today).toEqual({ bills: 0, collected: 0, prep: { orders: 0, minutes: null } });
    expect([p.before, p.days, p.top, p.modes, p.lowStock, p.soldOut, p.margins]).toEqual([null, [], [], [], [], [], null]);
  });
  it('carries one guest order through kitchen, bill and report exactly once', async () => {
    const id = op(), first = await guestOrder(seats[0].token, id), again = await guestOrder(seats[0].token, id);
    expect(again.body.id).toBe(first.body.id);
    let l = await good('/live');
    expect(l.orders.map((o: any) => [o.id, o.status])).toEqual([[first.body.id, 'pending']]);
    expect((await good('/pulse')).today.collected).toBe(0);
    await good(`/orders/${first.body.id}/decide`, { accept: true });
    for (const to of ['preparing', 'ready', 'served']) await good(`/orders/${first.body.id}/advance`, { to });
    l = await good('/live'); const o = l.orders[0];
    for (const t of [o.acceptedAt, o.readyAt, o.servedAt]) expect(Date.parse(t)).toBeGreaterThan(Date.now() - 60_000);
    const bill = pay(21_000, 'upi'), invoice = (await good(`/checks/${o.checkId}/settle`, bill)).invoice;
    expect((await good(`/checks/${o.checkId}/settle`, bill)).invoice.id).toBe(invoice.id);
    const p = await good('/pulse'), r = await good('/reports');
    expect([p.today.bills, p.today.collected, p.today.prep.orders]).toEqual([1, 21_000, 1]);
    expect([r.bills, r.collected]).toEqual([1, 21_000]);
    expect(p.modes).toEqual([{ mode: 'upi', amount: 21_000 }]); expect(p.top).toEqual([{ name: 'Thali', quantity: 2, amount: 20_000 }]);
    expect((await good('/live')).checks).toEqual([]);
  });
  it('measures the kitchen and compares with the same weekday up to the same time', async () => {
    const old = [await serve(1, 10), await serve(1, 20)];
    expect((await good('/pulse')).today.prep).toMatchObject({ orders: 3 });
    // Move both a week back; one of them to later in the day than now, which must not count.
    for (const [i, v] of old.entries()) {
      const shift = i ? "interval '7 days'-interval '1 second'*(86399-extract(epoch FROM (now() AT TIME ZONE 'Asia/Kolkata')::time))" : "interval '7 days'";
      await root.query(`UPDATE invoices SET business_date=business_date-7,created_at=now()-(${shift}) WHERE id=$1`, [v.id]);
      await root.query(`UPDATE orders SET created_at=now()-(${shift}) WHERE check_id=(SELECT check_id FROM invoices WHERE id=$1)`, [v.id]);
      await root.query("UPDATE order_events e SET at=o.created_at+make_interval(mins=>$2::int) FROM orders o JOIN invoices i ON i.check_id=o.check_id WHERE i.id=$1 AND e.ref=o.id AND e.type='kitchen.ready'", [v.id, i ? 20 : 10]);
    }
    const p = await good('/pulse');
    expect(p.before).toEqual({ bills: 1, collected: 10_500, prep: { orders: 1, minutes: 10 } });
    expect([p.today.bills, p.days.length, p.days[0].bills, p.days.at(-1).bills]).toEqual([1, 8, 2, 1]);
  });
  it('serves only the dishes that are ready, not those still cooking', async () => {
    const o = await good('/orders', { operationId: op(), tableId: seats[2].id, channel: 'dine_in', lines: [{ itemId: dish.id, quantity: 1 }, { itemId: dish.id, quantity: 2 }] });
    const items = async () => (await good('/live')).orders.find((x: any) => x.id === o.id).items;
    await root.query("UPDATE order_items SET status='ready' WHERE id=$1", [(await items())[0].id]);
    await good(`/orders/${o.id}/advance`, { to: 'served', readyOnly: true });
    expect((await items()).map((i: any) => i.status)).toEqual(['served', 'new']);
    expect((await place(`/orders/${o.id}/advance`, { to: 'served', readyOnly: true })).status).toBe(409);
    for (const i of await items()) await good(`/items/${i.id}/cancel`, { reason: 'Test' });
  });
  it('leaves a cancelled bill out and tells the screens', async () => {
    const v = await serve(2), before = await good('/live');
    expect((await good('/pulse')).today.bills).toBe(2);
    await good(`/invoices/${v.id}/cancel`, { reason: 'Test' });
    expect((await good('/pulse')).today.collected).toBe(21_000);
    expect((await good(`/live?since=${before.version}`)).changed).toBe(true);
  });
  it('warns about stock and sold-out dishes with the time they began', async () => {
    const milk = await good('/stock/ingredients', { name: 'Milk', unit: 'ml', lowLevel: 1000 });
    expect((await good('/pulse')).lowStock).toEqual([]); // nothing was ever entered
    for (const [kind, quantity] of [['purchase', 3000], ['wastage', 2500], ['wastage', 100]] as const) await good('/stock/movements', { ingredientId: milk.id, kind, quantity });
    const [low] = (await good('/pulse')).lowStock;
    expect(low).toMatchObject({ name: 'Milk', quantity: 400, lowLevel: 1000, dishes: [] });
    expect(Date.parse(low.since)).toBe((await root.query('SELECT at FROM stock_movements WHERE ingredient_id=$1 ORDER BY id OFFSET 1 LIMIT 1', [milk.id])).rows[0].at.getTime());
    await good('/stock/movements', { ingredientId: milk.id, kind: 'purchase', quantity: 5000 }); expect((await good('/pulse')).lowStock).toEqual([]);
    const { menu: version } = await good('/live');
    await good(`/menu/items/${dish.id}/available`, { available: false });
    const [out] = (await good('/pulse')).soldOut; expect(out.name).toBe('Thali'); expect(Date.parse(out.since)).toBeGreaterThan(Date.now() - 60_000);
    expect((await good('/live')).menu).not.toBe(version);
    await good(`/menu/items/${dish.id}/available`, { available: true }); expect((await good('/pulse')).soldOut).toEqual([]);
  });
  it('seats guests before they order, and frees only an empty table', async () => {
    const { checkId } = await good(`/tables/${seats[3].id}/seat`, {});
    expect((await place(`/tables/${seats[3].id}/seat`, {})).status).toBe(409);
    expect((await good('/live')).checks).toMatchObject([{ id: checkId, status: 'open' }]);
    const o = await good('/orders', { operationId: op(), tableId: seats[3].id, channel: 'dine_in', lines: [{ itemId: dish.id, quantity: 1 }] });
    expect(o.checkId).toBe(checkId);
    expect((await place(`/checks/${checkId}/release`, {})).status).toBe(409);
    const item = (await good('/live')).orders[0].items[0]; await good(`/items/${item.id}/cancel`, { reason: 'Left' });
    const again = await good(`/tables/${seats[3].id}/seat`, {}); await good(`/checks/${again.checkId}/release`, {});
    expect((await good('/live')).checks).toEqual([]);
  });
  it('is only for people who may see reports, in their own restaurant', async () => {
    for (const who of ['rival', 'owner']) for (const path of ['/pulse', '/live']) expect((await place(path, undefined, who)).status).toBe(404);
    expect((await place(`/tables/${seats[0].id}/seat`, {}, 'rival')).status).toBe(404);
    expect((await call('owner', `/tables/${seats[0].id}/seat`, {})).status).toBe(404); // another restaurant's table through your own address
    for (const who of ['cashier', 'captain', 'chef']) expect((await call(who, '/pulse')).status).toBe(403);
  });
  it('shows margins only with the Premium plan and only for dishes with a full cost', async () => {
    expect((await good('/pulse')).margins).toBeNull();
    await root.query("UPDATE subscriptions SET plan_code='premium' WHERE outlet_id=$1", [at.split('/').at(-1)]);
    const milk = (await good('/stock')).ingredients[0].id; await good('/stock/recipes', { itemId: dish.id, lines: [{ ingredientId: milk, quantity: 200 }] });
    expect((await good('/pulse')).margins).toMatchObject({ dishes: [], unknown: 1 });
    const { id: dairy } = await good('/suppliers', { name: 'Dairy' });
    await good(`/suppliers/${dairy}/purchases`, { operationId: op(), date: (await good('/pulse')).date, lines: [{ ingredientId: milk, quantity: 1000, costPaise: 6000 }] });
    expect((await good('/pulse')).margins).toMatchObject({ unknown: 0, dishes: [{ name: 'Thali', quantity: 4, sales: 40_000, cost: 4800 }] }); // 200 ml at 6 paise, four times
  });
});

describe('passwords and the TableBloom team', () => {
  const login = (email: string, password: string) => app.inject({ method: 'POST', url: '/v1/auth/login', headers: { origin: ORIGIN }, payload: { email, password } });
  const start = async (who: string, email: string, password: string) => { const r = await login(email, password); expect(r.statusCode).toBe(200); cookies[who] = `tb_session=${r.cookies[0]!.value}`; };
  const cafe = { name: 'New Cafe', city: 'Pune', slug: 'new-cafe', ownerName: 'Ravi', ownerEmail: 'ravi@cafe.test', password: 'first-password', tables: 3, plan: 'growth' };
  let cafeId = '';
  it('lets only the TableBloom team add and list restaurants', async () => {
    await start('admin', 'admin@bloom.test', DEMO_PASSWORD);
    for (const url of ['/v1/admin/restaurants', '/v1/admin/demo-requests']) expect((await call('owner', url, undefined, true)).status).toBe(404);
    expect((await call('owner', '/v1/admin/restaurants', cafe, true)).status).toBe(404);
    cafeId = (await ok('admin', '/v1/admin/restaurants', cafe, true)).organizationId;
    expect((await call('admin', '/v1/admin/restaurants', { ...cafe, slug: 'other' }, true)).status).toBe(409);
    const list = (await ok('admin', '/v1/admin/restaurants', undefined, true)).restaurants;
    expect(list[0]).toMatchObject({ id: cafeId, name: 'New Cafe', city: 'Pune', plan: 'Growth', outlets: 1, owners: [{ name: 'Ravi', email: 'ravi@cafe.test' }] });
    expect(list.map((r: any) => r.name)).toContain('Rival');
    // Being on the team does not open a restaurant's own data.
    expect((await call('admin', '/menu')).status).toBe(404);
  });
  it('changes a password, signing out other devices but not this one', async () => {
    await start('ravi', cafe.ownerEmail, cafe.password); cookies.old = cookies.ravi!;
    expect((await call('ravi', '/v1/auth/password', { current: 'wrong-password', password: 'second-password' }, true)).status).toBe(400);
    expect((await call('ravi', '/v1/auth/password', { current: cafe.password, password: 'short' }, true)).status).toBe(400);
    const r = await app.inject({ method: 'POST', url: '/v1/auth/password', headers: { origin: ORIGIN, cookie: cookies.ravi! }, payload: { current: cafe.password, password: 'second-password' } });
    expect(r.statusCode).toBe(200); cookies.ravi = `tb_session=${r.cookies[0]!.value}`;
    await ok('ravi', '/v1/me', undefined, true);
    expect((await call('old', '/v1/me', undefined, true)).status).toBe(401);
    expect((await login(cafe.ownerEmail, cafe.password)).statusCode).toBe(401);
  });
  it('lets the team reset an owner, and only an owner of that restaurant', async () => {
    const url = `/v1/admin/restaurants/${cafeId}/owner-password`, body = { email: cafe.ownerEmail, password: 'third-password' };
    expect((await call('owner', url, body, true)).status).toBe(404);
    expect((await call('admin', url, { ...body, email: 'owner@bloom.test' }, true)).status).toBe(404);
    await ok('admin', url, body, true);
    expect((await call('ravi', '/v1/me', undefined, true)).status).toBe(401);
    await start('ravi', cafe.ownerEmail, 'third-password');
  });
  it('lets a manager reset staff, but not an owner, themselves or another restaurant', async () => {
    const staff = (await ok('owner', '/staff')).staff, id = (email: string) => staff.find((s: any) => s.email === email).id;
    await start('manager', 'manager@bloom.test', DEMO_PASSWORD);
    const set = (who: string, email: string) => call(who, `/staff/${id(email)}/password`, { password: 'reset-password' });
    expect((await set('manager', 'owner@bloom.test')).status).toBe(403);
    expect((await set('manager', 'manager@bloom.test')).status).toBe(400);
    expect((await set('chef', 'captain@bloom.test')).status).toBe(403);
    expect((await set('rival', 'captain@bloom.test')).status).toBe(404);
    expect((await set('manager', 'captain@bloom.test')).status).toBe(200);
    expect((await call('captain', '/v1/me', undefined, true)).status).toBe(401);
    await start('captain', 'captain@bloom.test', 'reset-password');
  });
});
