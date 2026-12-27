import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { brandColors, contrast, csvDraft, draftProblems, type DraftRow, printedPrice, TEMPLATES } from '@tablebloom/shared';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { createPool, type Db, migrate } from '../src/db';
import { fileType } from '../src/launchpad';
import { DEMO_PASSWORD, seedDemo } from '../src/seed';
import { createRestaurant } from '../src/setup';
// @ts-expect-error plain JavaScript, shared with the browser tests
import { dish, MENU, standIn } from './claude-standin.mjs';

/* eslint-disable @typescript-eslint/no-explicit-any */
const ORIGIN = 'http://localhost:3000';
let server: EmbeddedPostgres, dir: string, root: pg.Pool, db: Db, app: ReturnType<typeof buildApp>, claude: any, n = 0;
let answer: (body: any, n: number) => any = () => ({ json: MENU });
const cookies: Record<string, string> = {}, bases: Record<string, string> = {};
const op = () => `launch-op-${String(++n).padStart(8, '0')}`;
const JPG = (seed: number) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`photo ${seed}`)]), PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('logo')]);
const PDF = Buffer.from('%PDF-1.7 a menu');

const make = (more: Record<string, string> = {}) => buildApp(loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'unused', APP_SECRET: 'x'.repeat(32), WEB_ORIGINS: ORIGIN, ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_STANDIN_URL: claude.url, ...more }), db);
const at = (who: string) => bases[who === 'rival' ? 'rival' : 'bloom'];
async function call(who: string, url: string, payload?: object, on = app) { const r = await on.inject({ method: payload ? 'POST' : 'GET', url: url.startsWith('/v1') ? url : at(who) + url, payload, headers: { origin: ORIGIN, cookie: cookies[who] ?? '' } }); return { status: r.statusCode, body: r.json() as any }; }
const ok = async (...a: Parameters<typeof call>) => { const r = await call(...a); expect(r.body).not.toHaveProperty('error'); expect(r.status).toBe(200); return r.body; };
async function send(who: string, url: string, data: Buffer, type = 'image/jpeg', on = app) { const r = await on.inject({ method: 'POST', url: at(who) + url, payload: data, headers: { origin: ORIGIN, cookie: cookies[who] ?? '', 'content-type': type } }); return { status: r.statusCode, body: r.json() as any }; }
const draft = async (who = 'owner') => (await ok(who, '/menu-import')).draft;
async function settled(who = 'owner') { for (let i = 0; i < 200; i++) { const d = await draft(who); if (d && d.files.every((f: any) => ['done', 'failed'].includes(f.status))) return d; await new Promise((r) => setTimeout(r, 25)); } throw new Error('files were not read in time'); }
const discard = async (who = 'owner') => { const d = await draft(who); if (d) await ok(who, '/menu-import/discard', { importId: d.id }); };

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'tb-pg-'));
  const port = await new Promise<number>((resolve) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as any).port; s.close(() => resolve(p)); }); });
  server = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: 'postgres', port, persistent: false, onLog: () => {}, initdbFlags: ['--encoding=UTF8', '--locale=C'] });
  await server.initialise(); await server.start();
  const boot = new pg.Client(`postgres://postgres:postgres@127.0.0.1:${port}/postgres`);
  await boot.connect(); await boot.query(`CREATE ROLE tb LOGIN PASSWORD 'tb'`); await boot.query('CREATE DATABASE tb OWNER tb'); await boot.end();
  root = new pg.Pool({ connectionString: `postgres://postgres:postgres@127.0.0.1:${port}/tb`, max: 2 });
  db = createPool(`postgres://tb:tb@127.0.0.1:${port}/tb`);
  await migrate(db, path.join(import.meta.dirname, '..', 'migrations'));
  await seedDemo(db);
  await createRestaurant(db, '00000000-0000-0000-0000-000000000000', { name: 'Rival', city: 'Pune', slug: 'rival', ownerName: 'Zed', ownerEmail: 'owner@rival.test', password: DEMO_PASSWORD, tables: 1 });
  claude = await standIn(0, (b: any, i: number) => answer(b, i));
  app = make();
  for (const who of ['owner', 'manager', 'cashier', 'captain', 'chef', 'rival']) {
    const r = await app.inject({ method: 'POST', url: '/v1/auth/login', headers: { origin: ORIGIN }, payload: { email: who === 'rival' ? 'owner@rival.test' : `${who}@bloom.test`, password: DEMO_PASSWORD } });
    cookies[who] = `tb_session=${r.cookies[0]!.value}`;
    if (who === 'owner' || who === 'rival') { const org = (await call(who, '/v1/me')).body.organizations[0].id; bases[who === 'rival' ? 'rival' : 'bloom'] = `/v1/organizations/${org}/outlets/${(await call(who, `/v1/organizations/${org}/outlets`)).body.outlets[0].id}`; }
  }
}, 90_000);
afterAll(async () => { await app?.close(); await claude?.close(); await db?.end(); await root?.end(); await server?.stop(); if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }, 30_000);

describe('rules', () => {
  const row = (more: Partial<DraftRow>): DraftRow => ({ id: randomUUID(), fileId: null, page: null, category: 'Mains', name: 'Dal', description: '', pricePaise: 100, foodType: 'veg', station: '', variants: [], addons: [], unsure: [], keepBoth: false, ...more });
  it('reads printed prices and never guesses one', () => {
    expect(['₹1,250', 'Rs. 120/-', '99.50', '1,25,000', '120'].map(printedPrice)).toEqual([125000, 12000, 9950, null, 12000]);
    expect(['', 'MP', 'As per size', '120-150', '0', '-5', '12.345'].map(printedPrice)).toEqual(Array(7).fill(null));
  });
  it('flags what is missing, unclear or listed twice', () => {
    const rows = [row({ name: 'Paneer Tikka' }), row({ name: 'paneer  tikka' }), row({ name: 'Soup', pricePaise: null, foodType: null }), row({ name: 'Naan', unsure: ['price'] }), row({ name: 'Rice', variants: [{ name: 'Half', pricePaise: null }] }), row({ name: 'Lassi' }), row({ name: 'Tea', keepBoth: true })];
    const p = draftProblems(rows, ['LASSI', 'tea']), kinds = rows.map((r) => (p.get(r.id) ?? []).map((x) => x.kind));
    expect(kinds).toEqual([['twice'], ['twice'], ['fix', 'fix'], ['look'], ['fix'], ['twice'], []]);
  });
  it('takes sizes and add-ons from a CSV file and leaves a bad price empty', () => {
    const [a, b] = csvDraft('category,name,price,type,sizes,addons\nMains,Biryani,,non-veg,Half=170; Full=300,Raita=40\nMains,Fish,market price,,,\n', 'f', randomUUID);
    expect(a).toMatchObject({ foodType: 'nonveg', variants: [{ name: 'Half', pricePaise: 17000 }, { name: 'Full', pricePaise: 30000 }], addons: [{ name: 'Raita', pricePaise: 4000 }] });
    expect(b).toMatchObject({ pricePaise: null, foodType: null });
  });
  it('keeps every brand colour readable', () => {
    for (const c of ['#ffff00', '#ffffff', '#f4511e', '#000000', '#7fffd4', ...Object.values(TEMPLATES).map((t) => t.color)]) { const b = brandColors(c, '#fbf7f0'); expect(contrast(b.on, b.fill)).toBeGreaterThan(4.4); expect(contrast(b.text, '#fbf7f0')).toBeGreaterThan(4.5); }
  });
  it('knows a file by its first bytes', () => {
    expect([JPG(1), PNG, PDF, Buffer.from('a,b\n'), Buffer.from('<svg onload=x>'), Buffer.from([0, 1, 2, 3])].map(fileType)).toEqual(['image/jpeg', 'image/png', 'application/pdf', 'text/csv', 'text/csv', null]);
  });
});

describe('menu import', () => {
  it('reads a photo and a PDF, flags doubts, keeps corrections and publishes only when nothing is open', async () => {
    answer = (b) => ({ json: b.messages[0].content[0].type === 'document' ? { tax_note: null, dishes: [dish('Garlic Naan', 65, { category: 'Breads', page: 2 }), dish('Jaljeera', 70, { category: 'Drinks', page: 3, food_type: null })] } : MENU });
    expect((await send('owner', '/menu-import/files?name=wall.jpg', JPG(1))).status).toBe(200);
    expect((await send('owner', '/menu-import/files?name=menu.pdf', PDF, 'application/pdf')).status).toBe(200);
    let d = await settled();
    expect(d.files.map((f: any) => [f.name, f.status, f.dishes, f.taxNote])).toEqual([['wall.jpg', 'done', 4, 'GST 5% extra'], ['menu.pdf', 'done', 2, null]]);
    const get = (name: string): DraftRow => d.rows.find((r: DraftRow) => r.name === name);
    expect(get('Rajma Chawal')).toMatchObject({ pricePaise: 16000, description: 'Kidney beans, rice, onion', unsure: [] });
    expect(get('Chef Special Thali').pricePaise).toBeNull();
    expect(get('Mutton Rogan Josh')).toMatchObject({ foodType: 'nonveg', variants: [{ name: 'Half', pricePaise: 26000 }, { name: 'Full', pricePaise: 48000 }] });
    expect(get('Jaljeera')).toMatchObject({ page: 3, foodType: null, fileId: d.files[1].id });

    // What was asked: the configured model, the file itself, no sampling settings, and the key only in the header.
    const q = claude.asked.at(-1);
    expect(q.body).toMatchObject({ model: 'claude-opus-5-6', fallbacks: 'default', stream: true, output_config: { effort: 'medium', format: { type: 'json_schema' } } });
    expect(q.beta).toContain('server-side-fallback'); expect(q.key).toBe('Bearer test-key'); expect(JSON.stringify(q.body)).not.toContain('test-key');

    const before = (await ok('owner', '/menu')).items.length, publish = { importId: d.id, approved: true };
    const early = await call('owner', '/menu-import/publish', publish); expect(early.status).toBe(409); expect(early.body.error).toContain('4 dishes still need');
    // Corrections are saved, and sending them twice changes nothing.
    const fixes = { importId: d.id, save: [{ ...get('Chef Special Thali'), pricePaise: 32000 }, { ...get('Kadhai Mushroom'), pricePaise: 25000, unsure: [] }, { ...get('Jaljeera'), foodType: 'veg' }], remove: [get('Garlic Naan').id] };
    for (let i = 0; i < 2; i++) expect(await ok('owner', '/menu-import/rows', fixes)).toEqual({ dishes: 5 });
    // The draft is in the database: another server process sees it.
    const other = make(); d = (await ok('owner', '/menu-import', undefined, other)).draft; await other.close();
    expect(get('Kadhai Mushroom').pricePaise).toBe(25000); expect((await ok('owner', '/menu')).items.length).toBe(before);

    expect((await call('manager', '/menu-import/publish', publish)).status).toBe(403);
    expect((await call('owner', '/menu-import/publish', { importId: d.id, approved: false })).status).toBe(400);
    const both = await Promise.all([ok('owner', '/menu-import/publish', publish), ok('owner', '/menu-import/publish', publish)]);
    expect(both.map((x) => x.published)).toEqual([5, 5]);
    const items = (await ok('owner', '/menu')).items; expect(items.length).toBe(before + 5);
    expect(items.find((i: any) => i.name === 'Mutton Rogan Josh')).toMatchObject({ pricePaise: 26000, addons: [{ name: 'Extra gravy', pricePaise: 4000 }], station: 'Main kitchen' });
    expect((await root.query('SELECT count(*)::int AS n FROM menu_import_files')).rows[0].n).toBe(0);
    expect(await draft()).toBeNull();
  });
  it('shows a failed file, reads it again on request and never adds its dishes twice', async () => {
    answer = () => ({ status: 529 });
    const { id } = (await send('owner', '/menu-import/files?name=a.jpg', JPG(2))).body;
    let d = await settled(); expect(d.files[0]).toMatchObject({ status: 'failed', error: expect.stringContaining('busy') }); expect(d.rows).toEqual([]);
    answer = () => ({ json: { tax_note: null, dishes: [dish('Test Kulcha', 80)] } });
    await Promise.all([ok('owner', `/menu-import/files/${id}/retry`, {}), ok('owner', `/menu-import/files/${id}/retry`, {})]);
    d = await settled(); expect(d.rows.map((r: any) => r.name)).toEqual(['Test Kulcha']);
    expect((await send('owner', '/menu-import/files?name=again.jpg', JPG(2))).body).toMatchObject({ id, duplicate: true });
    // A cut-off, refused or broken answer is a failure, not half a menu.
    for (const [i, a] of [{ json: MENU, stop: 'max_tokens' }, { json: MENU, stop: 'refusal' }, { json: '{"dishes": [' }, { json: { dishes: [], tax_note: null } }].entries()) { answer = () => a; await send('owner', '/menu-import/files', JPG(10 + i)); }
    d = await settled(); expect(d.files.slice(1).map((f: any) => f.status)).toEqual(['failed', 'failed', 'failed', 'failed']); expect(d.rows).toHaveLength(1);
    await ok('owner', `/menu-import/files/${id}/remove`, {}); expect((await draft()).rows).toEqual([]);
    await discard();
  });
  it('picks up files a restarted server left behind, and ignores a reader that is too late', async () => {
    let free = () => {}; const wait = new Promise<void>((r) => { free = r; });
    answer = () => ({ json: { tax_note: null, dishes: [dish('Slow Dish', 10)] }, wait });
    const { id } = (await send('owner', '/menu-import/files', JPG(3))).body;
    for (let i = 0; i < 100 && (await draft()).files[0].status !== 'reading'; i++) await new Promise((r) => setTimeout(r, 20));
    await root.query(`UPDATE menu_import_files SET started_at=now()-interval '1 hour' WHERE id=$1`, [id]);
    answer = () => ({ json: { tax_note: null, dishes: [dish('Quick Dish', 20)] } });
    const d = await settled(); free(); await new Promise((r) => setTimeout(r, 200));
    expect(d.rows.map((r: any) => r.name)).toEqual(['Quick Dish']); expect((await draft()).rows).toHaveLength(1);
    await discard();
  });
  it('stops at the daily limit and the monthly cost limit, before asking', async () => {
    const asked = () => claude.asked.length; answer = () => ({ json: MENU });
    for (const [more, words] of [[{ MENU_AI_FILES_PER_DAY: '0' }, 'one day'], [{ MENU_AI_MONTHLY_USD: '1' }, 'paused for this month']] as const) {
      const tight = make(more), before = asked();
      await send('owner', '/menu-import/files', JPG(20), 'image/jpeg', tight);
      const d = await settled(); expect(d.files[0].error).toContain(words); expect(asked()).toBe(before); await discard(); await tight.close();
    }
    // Real use is recorded at its real price: 2000 in and 1000 out on Opus 5.6.
    expect((await root.query('SELECT cost_micros::int AS c FROM ai_usage WHERE output_tokens IS NOT NULL LIMIT 1')).rows[0].c).toBe(28_000);
  });
  it('works from CSV without the AI service, and says so for photos', async () => {
    const off = make({ ANTHROPIC_API_KEY: '' });
    expect((await ok('owner', '/menu-import', undefined, off)).ai).toBe(false);
    const no = await send('owner', '/menu-import/files', JPG(30), 'image/jpeg', off); expect([no.status, no.body.error]).toEqual([503, expect.stringContaining('CSV')]);
    expect((await send('owner', '/menu-import/files?name=m.csv', Buffer.from('category,name,price,type\nTea,Tulsi Green Tea,40,veg\nTea,Butter Chicken,420,nonveg\n'), 'text/csv', off)).status).toBe(200);
    const d = await draft(); expect(draftProblems(d.rows, (await ok('owner', '/menu-import')).onMenu).size).toBe(1);
    await discard(); await off.close();
  });
  it('refuses other kinds of files and files that are too large', async () => {
    expect((await send('owner', '/menu-import/files', Buffer.from([0, 1, 2, 3]))).status).toBe(400);
    expect((await send('owner', '/media?kind=logo', Buffer.from('<svg onload="alert(1)"/>'), 'image/png')).status).toBe(400);
    expect((await send('owner', '/media?kind=logo', PDF, 'image/png')).status).toBe(400);
    expect((await send('owner', '/media?kind=logo', Buffer.concat([JPG(1), Buffer.alloc(4 * 1024 * 1024)]))).status).toBe(413);
    expect((await send('nobody', '/media?kind=logo', JPG(1))).status).toBe(401);
    expect((await call('owner', '/settings', { junk: 'x'.repeat(70_000) })).status).toBe(413);
  });
});

describe('design and pictures', () => {
  it('shows one design on the website and the guest menu, from the same menu', async () => {
    const logo = (await send('owner', '/media?kind=logo', PNG, 'image/png')).body.id, photo = (await send('owner', '/media?kind=dish', JPG(40))).body.id;
    const item = (await ok('owner', '/menu')).items.find((i: any) => i.name === 'Dal Makhani');
    await ok('owner', `/menu/items/${item.id}/photo`, { photoId: photo });
    const design = { template: 'dining', color: '#5b1f2b', layout: 'photos', logo, hero: null };
    expect((await call('owner', '/design', { ...design, color: 'red' })).status).toBe(400);
    expect((await call('owner', '/design', { ...design, hero: photo })).status).toBe(404);
    await ok('owner', '/design', design);
    const { slug } = await ok('owner', '/site'); await ok('owner', '/site', { published: true, about: 'Hi', hours: '9 to 5' });
    const token = (await ok('owner', '/tables')).tables[0].token, site = await ok('', `/v1/public/sites/${slug}`), guest = await ok('', `/v1/public/tables/${token}`);
    expect(site.design).toEqual(design); expect(guest.design).toEqual(design); expect(site.items).toEqual(guest.items);
    expect(guest.items.find((i: any) => i.id === item.id).photo).toBe(photo);
    const r = await app.inject({ url: `/v1/public/media/${photo}` });
    expect([r.statusCode, r.headers['content-type'], r.headers['x-content-type-options']]).toEqual([200, 'image/jpeg', 'nosniff']); expect(r.headers['cache-control']).toContain('immutable'); expect(r.rawPayload.equals(JPG(40))).toBe(true);
    // A replaced photo is deleted.
    await ok('owner', `/menu/items/${item.id}/photo`, { photoId: null }); expect((await app.inject({ url: `/v1/public/media/${photo}` })).statusCode).toBe(404);
  });
});

describe('tables, practice and launch', () => {
  const table = async (name: string) => (await ok('owner', '/tables')).tables.find((t: any) => t.name === name);
  it('adds tables with their own codes, and a new code replaces the old one', async () => {
    const profile = { name: 'Rival', city: 'Pune', address: '1 MG Road', phone: '9811100000', hours: '10 to 10', type: 'Cafe', tables: 4 };
    expect(await ok('rival', '/launchpad/profile', profile)).toEqual({ added: 3 }); expect(await ok('rival', '/launchpad/profile', profile)).toEqual({ added: 0 });
    const list = (await ok('rival', '/tables')).tables; expect(new Set(list.map((t: any) => t.token)).size).toBe(4); expect(list.every((t: any) => t.token.length === 24)).toBe(true);
    expect((await ok('', `/v1/public/tables/${list[2].token}`)).table).toBe('3');
    expect((await ok('rival', '/launchpad')).tables.map((t: any) => !!t.openedAt)).toEqual([false, false, true, false]);
    await ok('rival', `/tables/${list[2].id}/new-code`, {}); expect((await call('', `/v1/public/tables/${list[2].token}`)).status).toBe(404); expect((await ok('rival', '/launchpad')).tables[2].openedAt).toBeNull();
    expect((await ok('', `/v1/public/tables/${(await ok('rival', '/tables')).tables[2].token}`)).table).toBe('3');
  });
  it('runs one order through guest, kitchen and cashier without touching sales, stock or customers', async () => {
    const t = await table('6'), real = await table('7'), item = (await ok('owner', '/menu')).items.find((i: any) => i.name === 'Dal Makhani'), line = { itemId: item.id, quantity: 1 };
    const facts = async () => (await root.query(`SELECT (SELECT count(*) FROM invoices)::int AS bills,(SELECT count(*) FROM payments)::int AS paid,(SELECT count(*) FROM stock_movements)::int AS stock,(SELECT count(*) FROM customers)::int AS guests,(SELECT sum(value) FROM counters WHERE key LIKE 'bill:%')::int AS numbers`)).rows[0];
    const before = await facts(), report = await ok('owner', '/reports'), pulse = await ok('owner', '/pulse');
    await ok('owner', '/orders', { operationId: op(), tableId: real.id, channel: 'dine_in', lines: [line] });
    expect((await call('owner', '/practice', { tableId: real.id })).status).toBe(409);
    const { checkId } = await ok('owner', '/practice', { tableId: t.id }); expect((await ok('owner', '/practice', { tableId: t.id })).checkId).toBe(checkId);
    // It works while phone ordering is still off, and only at that table.
    await root.query('UPDATE outlets SET qr_ordering=false WHERE slug<>$1', ['rival']);
    expect((await ok('', `/v1/public/tables/${t.token}`))).toMatchObject({ practice: true, ordering: true }); expect((await ok('', `/v1/public/tables/${real.token}`)).ordering).toBe(false);
    const o = await ok('', `/v1/public/tables/${t.token}/orders`, { operationId: op(), lines: [line], guest: { name: 'Practice', phone: '9811199999' } });
    expect((await call('', `/v1/public/tables/${real.token}/orders`, { operationId: op(), lines: [line] })).status).toBe(403);
    await root.query('UPDATE outlets SET qr_ordering=true');
    expect((await ok('owner', '/launchpad')).practice).toMatchObject({ status: 'open', ordered: true, accepted: false, cooked: false });
    const live = await ok('chef', '/live'); expect(live.checks.find((c: any) => c.id === checkId).practice).toBe(true);
    await ok('captain', `/orders/${o.id}/decide`, { accept: true });
    for (const to of ['preparing', 'ready', 'served']) await ok('chef', `/orders/${o.id}/advance`, { to });
    expect((await call('owner', `/checks/${checkId}/move`, { tableId: real.id })).status).toBe(409);
    expect((await call('', `/v1/public/tables/${t.token}/orders/${o.id}/feedback`, { rating: 5 })).status).toBe(409);
    const total = Math.round((item.pricePaise * 1.05) / 100) * 100, pay = { operationId: op(), discountPaise: 0, expectedTotalPaise: total, payments: [{ mode: 'cash', amountPaise: total }] };
    expect((await call('cashier', `/checks/${checkId}/settle`, { ...pay, expectedTotalPaise: 100 })).status).toBe(409);
    for (let i = 0; i < 2; i++) expect((await ok('cashier', `/checks/${checkId}/settle`, pay)).invoice).toMatchObject({ number: 'PRACTICE', practice: true, total });
    expect((await ok('owner', '/launchpad')).practice).toMatchObject({ status: 'closed', ordered: true, accepted: true, cooked: true });
    expect(await facts()).toEqual(before); expect((await ok('owner', '/reports')).collected).toBe(report.collected); expect((await ok('owner', '/pulse')).today).toEqual(pulse.today);
  });
  it('ends a practice order at any point and frees the table', async () => {
    const t = await table('6'); await ok('owner', '/practice', { tableId: t.id });
    const item = (await ok('owner', '/menu')).items.find((i: any) => i.name === 'Dal Makhani');
    await ok('', `/v1/public/tables/${t.token}/orders`, { operationId: op(), lines: [{ itemId: item.id, quantity: 1 }] });
    await ok('owner', '/practice/stop', {}); const live = await ok('owner', '/live');
    expect(live.checks.some((c: any) => c.tableId === t.id)).toBe(false); expect(live.orders.some((o: any) => o.status === 'pending')).toBe(false);
  });
  it('goes live only for the owner, after every step', async () => {
    const go = { confirmed: true, website: false };
    const no = await call('owner', '/launchpad/launch', go); expect(no.status).toBe(409); expect(no.body.error).toMatch(/profile.*preview check.*printer check/);
    await ok('owner', '/launchpad/profile', { name: 'Bloom Bistro', city: 'Jaipur', address: '1 MI Road', phone: '9811122233', hours: '11 to 11', type: 'Cafe', tables: 1 });
    for (const step of ['preview', 'prices', 'tables', 'printer']) await ok('manager', '/launchpad/confirm', { step, done: true });
    expect((await call('manager', '/launchpad/launch', go)).status).toBe(403); expect((await call('owner', '/launchpad/launch', { website: false })).status).toBe(400);
    await ok('owner', '/launchpad/launch', { ...go, website: true });
    const l = await ok('owner', '/launchpad'); expect(l.launchedAt).toBeTruthy(); expect(l.site.published).toBe(true); expect(l.checks.prices.by).toBe('Kabir');
    // The website still belongs to the Growth plan.
    expect((await ok('rival', '/launchpad')).site).toEqual({ allowed: false, published: false });
  });
});

describe('access', () => {
  it('keeps two restaurants apart', async () => {
    answer = () => ({ json: MENU });
    const mine = (await send('owner', '/menu-import/files', JPG(50))).body.id, d = await settled(), photo = (await send('owner', '/media?kind=dish', JPG(51))).body.id;
    const t = (await ok('owner', '/tables')).tables[0], rows = { importId: d.id, save: [d.rows[0]], remove: [] };
    for (const [p, b] of [['/launchpad'], ['/menu-import'], [`/menu-import/files/${mine}`], ['/practice', { tableId: t.id }], ['/menu-import/rows', rows]] as [string, object?][]) { expect([p, (await call('rival', bases.bloom + p, b)).status]).toEqual([p, 404]); expect([p, (await call('', bases.bloom + p, b)).status]).toEqual([p, 401]); }
    // The other restaurant's own address does not reach these records either.
    expect((await call('rival', `/menu-import/files/${mine}`)).status).toBe(404); expect((await call('rival', '/practice', { tableId: t.id })).status).toBe(404);
    await ok('rival', '/menu-import/start', {}); expect((await call('rival', '/menu-import/rows', rows)).status).toBe(409); expect((await call('rival', '/menu-import/publish', { importId: d.id, approved: true })).status).toBe(404);
    await ok('rival', '/menu-import/discard', { importId: d.id }); expect((await draft()).rows).toHaveLength(4); expect((await draft('rival')).rows).toEqual([]);
    const cat = (await ok('rival', '/menu/categories', { name: 'Food' })).id, item = (await ok('rival', '/menu/items', { categoryId: cat, name: 'Thali', foodType: 'veg', pricePaise: 100, station: 'Main kitchen' })).id;
    expect((await call('rival', `/menu/items/${item}/photo`, { photoId: photo })).status).toBe(404); expect((await call('rival', '/design', { template: 'cafe', color: '#112233', layout: 'list', logo: photo, hero: null })).status).toBe(404);
    // Row-level security holds even for a query that forgets the restaurant.
    expect((await db.query('SELECT (SELECT count(*) FROM media)::int+(SELECT count(*) FROM menu_import_files)::int+(SELECT count(*) FROM menu_imports)::int AS n')).rows[0].n).toBe(0);
    const src = await app.inject({ url: `${bases.bloom}/menu-import/files/${mine}`, headers: { cookie: cookies.owner! } }); expect([src.statusCode, src.headers['content-type'], src.headers['cache-control']]).toEqual([200, 'image/jpeg', 'private, max-age=600']);
  });
  it('lets only owners and managers set up', async () => {
    for (const who of ['cashier', 'captain', 'chef']) for (const [p, b] of [['/launchpad'], ['/menu-import'], ['/menu-import/start', {}], ['/practice/stop', {}], ['/launchpad/confirm', { step: 'prices', done: true }]] as [string, object?][]) expect([who, p, (await call(who, p, b)).status]).toEqual([who, p, 403]);
  });
});
