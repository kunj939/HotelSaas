// Full-stack browser check: Chrome, the built website, the built API and a throwaway PostgreSQL.
// Build first with API_ORIGIN=http://127.0.0.1:4100, then:
//   node e2e/run.mjs        env: SHOTS=<folder for screenshots>, ONLY=<pattern> to run some checks by name
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { chromium } from 'playwright-core';
import { dish, MENU, standIn } from '../apps/api/test/claude-standin.mjs';

const root = path.join(import.meta.dirname, '..');
const shots = process.env.SHOTS;
const WEB = 'http://127.0.0.1:3100', API = 'http://127.0.0.1:4100', PG = 54329;
const children = [], results = [];
// A stand-in for PayU: a page with Pay and Cancel buttons, and the lookup the API makes afterwards.
const PAYU = 'http://127.0.0.1:4199', payments = new Map(), sha = (s) => createHash('sha512').update(s).digest('hex');
const payu = createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  const f = Object.fromEntries(new URLSearchParams(body));
  if (req.url === '/_payment') {
    const good = f.hash === sha([f.key, f.txnid, f.amount, f.productinfo, f.firstname, f.email, ...Array(10).fill(''), 'e2e-salt'].join('|'));
    payments.set(f.txnid, { amt: f.amount, mihpayid: '4039937155', status: 'pending' });
    res.setHeader('content-type', 'text/html');
    return res.end(good ? `<link rel="icon" href="data:,"><form method="post"><input type="hidden" name="txnid" value="${f.txnid}"><button formaction="/settle?to=${f.surl}&as=success">Pay</button><button formaction="/settle?to=${f.furl}&as=failure">Cancel</button></form>` : 'bad hash');
  }
  if (req.url.startsWith('/settle')) { const q = new URL(req.url, PAYU).searchParams; payments.get(f.txnid).status = q.get('as'); res.statusCode = 307; res.setHeader('location', q.get('to')); return res.end(); }
  res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ status: 1, transaction_details: { [f.var1]: payments.get(f.var1) } }));
});
let server, dir, browser, db, reader;

const start = (args, cwd, env) => {
  const p = spawn(process.execPath, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  p.log = ''; p.stdout.on('data', (d) => { p.log += d; }); p.stderr.on('data', (d) => { p.log += d; });
  children.push(p); return p;
};
const finished = (p) => new Promise((ok, no) => p.on('exit', (c) => (c ? no(new Error(p.log)) : ok())));
async function up(url, p) {
  for (let i = 0; i < 100; i++) {
    if (p.exitCode !== null) throw new Error(`Exited early: ${p.log}`);
    try { if ((await fetch(url)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`No answer from ${url}: ${p.log}`);
}
// At most five checks at once: more browsers than that slow a laptop until pages time out.
let free = 5, pictures = Promise.resolve(); const queue = [];
const only = process.env.ONLY && new RegExp(process.env.ONLY);
async function check(name, fn) {
  if (only && !only.test(name)) return;
  if (free > 0) free--; else await new Promise((r) => queue.push(r));
  try { await run(name, fn); } finally { const next = queue.shift(); if (next) next(); else free++; }
}
async function run(name, fn) {
  try { await fn(); results.push([true, name]); } catch (e) { results.push([false, name, e.message.slice(0, 900)]); }
}
async function signIn(p, who) {
  await p.goto(`${WEB}/login`);
  await p.getByLabel('Email').fill(`${who}@bloom.test`); await p.getByLabel('Password').fill('bloom-demo-1234');
  await p.getByRole('button', { name: 'Sign in' }).click(); await p.waitForURL('**/app');
}
const hello = async (p, name, phone) => { await p.getByLabel('Your name').fill(name); await p.getByLabel('Mobile number').fill(phone); await p.getByRole('button', { name: 'See the menu' }).click(); };
const shot = async (p, name, opts) => { if (shots) await p.screenshot({ path: path.join(shots, `${name}.png`), ...opts }); };
// Screens that are not used all day sit under More.
const view = async (p, name) => {
  const nav = p.getByRole('navigation', { name: 'Dashboard' }), b = nav.getByRole('button', { name }); await nav.waitFor();
  if (!(await b.count())) await nav.getByRole('button', { name: 'More' }).click();
  await b.click();
};
async function page(width, fn, height = 900, expected) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(`${m.text()} ${m.location().url}`); });
  try { await fn(p); assert.deepEqual(errors.filter((e) => !expected?.test(e)), [], 'browser errors'); } catch (e) { if (shots) await p.screenshot({ path: path.join(shots, `failed-${width}.png`) }).catch(() => {}); throw e; } finally { await ctx.close(); }
}

try {
  dir = await mkdtemp(path.join(tmpdir(), 'tb-e2e-'));
  server = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: 'postgres', port: PG, persistent: false, onLog: () => {}, initdbFlags: ['--encoding=UTF8', '--locale=C'] });
  await server.initialise(); await server.start();
  const boot = new pg.Client(`postgres://postgres:postgres@127.0.0.1:${PG}/postgres`);
  await boot.connect(); await boot.query(`CREATE ROLE tb LOGIN PASSWORD 'tb'`); await boot.query('CREATE DATABASE tb OWNER tb'); await boot.end();
  const env = { NODE_ENV: 'production', DATABASE_URL: `postgres://tb:tb@127.0.0.1:${PG}/tb`, APP_SECRET: 'e2e-only-'.repeat(5), WEB_ORIGINS: WEB, PORT: '4100', PAYU_KEY: 'e2e', PAYU_SALT: 'e2e-salt', PAYU_MODE: 'live', PAYU_STANDIN_URL: PAYU, ANTHROPIC_API_KEY: 'e2e-key', ANTHROPIC_STANDIN_URL: 'http://127.0.0.1:4198' };
  // Reads nothing: it answers a photo with one fixed menu and a PDF with another.
  reader = await standIn(4198, (body) => { const pdf = JSON.stringify(body.messages).includes('application/pdf'); return { json: pdf ? { tax_note: null, dishes: [dish('Filter Coffee', 50, { category: 'Drinks', page: 1 }), dish('Rajma Chawal', 165, { page: 2 })] } : MENU }; });
  await new Promise((ok) => payu.listen(4199, '127.0.0.1', ok));
  await finished(start(['dist/cli.js', 'migrate'], path.join(root, 'apps/api'), env));
  await finished(start(['dist/cli.js', 'seed-demo'], path.join(root, 'apps/api'), { ...env, NODE_ENV: 'development' }));
  const api = start(['dist/server.js'], path.join(root, 'apps/api'), env);
  const webDir = path.join(root, 'apps/web');
  const web = start([createRequire(path.join(webDir, 'x.js')).resolve('next/dist/bin/next'), 'start', '-p', '3100', '-H', '127.0.0.1'], webDir, { API_ORIGIN: API });
  await Promise.all([up(`${API}/ready`, api), up(WEB, web)]);
  db = new pg.Client(env.DATABASE_URL); await db.connect();
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'chrome' });

  const PAGES = ['/', '/pricing', '/buy', '/demo', '/sandbox', '/help', '/login', '/privacy', '/terms', '/products/restaurant-pos', '/solutions/cafes'];
  await Promise.all([
    ...[360, 390, 430, 768, 1024, 1366, 1440, 1920].map((w) => check(`no sideways scroll, one h1, no errors at ${w}px`, () => page(w, async (p) => {
      for (const url of PAGES) {
        assert.equal((await p.goto(WEB + url)).status(), 200, url);
        const r = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, h1: document.querySelectorAll('h1').length }));
        assert.deepEqual(r, { over: 0, h1: 1 }, url);
      }
      // Full-page pictures are taken one at a time; several at once stall the browser.
      if (shots) await (pictures = pictures.then(async () => {
        await p.goto(WEB); await p.screenshot({ path: path.join(shots, `home-${w}.png`) });
        // Scroll through once so lazy images are loaded in the full-page picture.
        await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } scrollTo(0, 0); });
        await p.waitForLoadState('networkidle'); await p.screenshot({ path: path.join(shots, `home-full-${w}.png`), fullPage: true });
      }));
    }))),
    check('every picture on the public pages loads', () => page(1440, async (p) => {
      for (const url of ['/', '/pricing', '/demo', '/login', '/products/restaurant-website', '/solutions/fine-dining']) {
        await p.goto(WEB + url);
        for (const i of await p.locator('main img:visible').all()) { await i.scrollIntoViewIfNeeded(); await i.evaluate((n) => n.decode()); }
      }
    })),
    check('hero phone never covers what the counter screen says', () => page(1280, async (p) => {
      for (const w of [768, 1024, 1280, 1366, 1440, 1920]) {
        await p.setViewportSize({ width: w, height: 900 }); await p.goto(WEB);
        const phone = await p.locator('[data-part=phone]').boundingBox();
        for (const [n, text] of [[1, 'Main hall'], [7, 'Average bill'], [7, 'Sales by hour, pm']]) {
          await p.getByRole('button', { name: new RegExp(`^Scene ${n}`) }).click();
          const box = await p.getByRole('region', { name: 'Sample order' }).getByText(text).locator('visible=true').boundingBox();
          assert.ok(box.x >= phone.x + phone.width + 8, `${text} at ${w}px`);
        }
      }
    })),
    check('contact email is on the contact, help and privacy pages', () => page(1280, async (p) => {
      for (const url of ['/demo', '/help', '/privacy']) { await p.goto(WEB + url); await p.getByRole('main').getByRole('link', { name: 'support@tablebloom.in' }).waitFor(); }
    })),
    check('hero demo carries one order from guest to owner', () => page(1280, async (p) => {
      await p.goto(WEB);
      const stage = p.getByRole('region', { name: 'Sample order' });
      await stage.getByText('₹43,524').waitFor();
      for (const b of ['Place order', 'Accept order', 'Send to kitchen', 'Mark ready', 'Make the bill', 'Record UPI, ₹609']) await stage.getByRole('button', { name: b }).click();
      await stage.getByText('Bill 120, table 12').waitFor(); await stage.getByText('₹44,133').locator('visible=true').waitFor(); // 43,524 + 609
      await p.getByRole('button', { name: 'Replay the sample order' }).waitFor();
    })),
    check('opening scene: the camera walks in, the screen comes apart, and each part comes into focus', async () => {
      for (const [w, h] of [[1440, 900], [1024, 768], [768, 1024], [390, 844], [360, 640]]) await page(w, async (p) => {
        await p.emulateMedia({ reducedMotion: 'no-preference' }); await p.goto(WEB); await p.locator('.scene.moving').waitFor();
        const line = p.getByRole('main').getByRole('link', { name: 'Book a free demo' }).first(), b = await line.boundingBox(), t = await p.getByRole('heading', { level: 1 }).boundingBox();
        assert.ok(b.y + b.height <= h && t.y >= 60 && t.x + t.width <= w, `headline and button are on the first screen at ${w}`); await shot(p, `scene-${w}-0`);
        const at = async (x) => { await p.evaluate((y) => { const s = document.getElementById('scene'); scrollTo({ top: (s.offsetHeight - innerHeight) * y, behavior: 'instant' }); }, x); await p.waitForTimeout(1100); };
        for (const [n, x] of [[1, 0.16], [2, 0.36], [3, 0.5], [4, 0.58], [5, 0.76], [6, 0.97]]) {
          await at(x); await shot(p, `scene-${w}-${n}`); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `no sideways scroll at ${w}`);
          if (n > 3) { const on = p.locator('.scene-list li[data-on]'); assert.equal(await on.locator('b').innerText(), { 4: 'Order', 5: 'Kitchen', 6: 'Sales' }[n]); const c = await on.boundingBox(); assert.ok(c.y >= 76 && c.y + c.height <= h, `caption ${n} is on the screen at ${w}`); }
        }
      }, h);
    }),
    check('every page keeps its width and its title while the camera moves', async () => {
      for (const w of [360, 1440]) await page(w, async (p) => {
        await p.emulateMedia({ reducedMotion: 'no-preference' });
        for (const url of [...PAGES, '/products/qr-ordering', '/solutions/quick-service', '/solutions/fine-dining']) {
          await p.goto(WEB + url); const h = await p.getByRole('heading', { level: 1 }).boundingBox(); assert.ok(h.y >= 60 && h.x + h.width <= w && h.y + h.height < 900, `title of ${url} at ${w}`);
          for (const y of [300, 800, 1500]) { await p.evaluate((top) => scrollTo({ top, behavior: 'instant' }), y); await p.waitForTimeout(60); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${url} at ${w}, scrolled ${y}`); }
        }
      });
    }),
    check('hero demo plays, pauses and can be stepped by hand; still when motion is reduced', () => page(390, async (p) => {
      await p.goto(WEB); const scene = (n) => p.getByRole('button', { name: new RegExp(`^Scene ${n}`) });
      await p.locator('#how-it-works').scrollIntoViewIfNeeded(); await p.waitForTimeout(4200);
      assert.equal(await scene(1).getAttribute('aria-current'), 'step', 'must not move on its own with reduced motion');
      await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await p.emulateMedia({ reducedMotion: 'no-preference' }); await p.locator('.scene.moving').waitFor(); await p.getByRole('link', { name: 'See how it works' }).click();
      await p.locator('button[aria-label^="Scene 2"][aria-current=step]').waitFor(); await p.getByRole('button', { name: 'Pause the sample order' }).click();
      await p.waitForTimeout(4200); assert.equal(await scene(2).getAttribute('aria-current'), 'step', 'paused');
      await scene(6).click(); await p.getByRole('region', { name: 'Sample order' }).getByRole('button', { name: 'Record UPI, ₹609' }).waitFor();
    })),
    check('product tabs change by keyboard and link to their page; sandbox search, roles and guide', () => page(1280, async (p) => {
      await p.goto(WEB); const tabs = p.getByRole('tablist', { name: 'Products' });
      await tabs.getByRole('tab', { name: 'POS Billing' }).focus(); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
      await p.getByRole('tabpanel', { name: 'Kitchen Display' }).getByRole('link', { name: 'See Kitchen Display' }).click(); await p.waitForURL('**/products/kitchen-display');
      await p.goto(`${WEB}/sandbox`); await p.getByLabel('Search dishes').fill('naan');
      assert.equal(await p.getByRole('button', { name: /^Add / }).count(), 1); await p.getByRole('button', { name: 'Drinks' }).click();
      await p.getByRole('button', { name: 'Add Cold Coffee' }).click(); await p.getByRole('button', { name: 'Place order' }).click();
      await p.getByRole('button', { name: 'Open Kitchen' }).click(); assert.equal(await p.getByRole('button', { name: 'Kitchen', exact: true }).getAttribute('aria-pressed'), 'true');
      for (const [role, tab] of [['Owner', 'Reports'], ['Cashier', /Billing/], ['Customer', 'Orders']]) { await p.getByRole('button', { name: role, exact: true }).click(); assert.equal(await p.getByRole('tab', { name: tab }).getAttribute('aria-selected'), 'true'); }
    })),
    check('sandbox: order, cook, bill, report', () => page(1280, async (p) => {
      await p.goto(`${WEB}/sandbox`);
      await p.getByRole('button', { name: 'Place order' }).click();
      await p.getByRole('tab', { name: /Kitchen/ }).click();
      const ticket = p.getByRole('listitem').filter({ hasText: 'Table 7' });
      for (const b of ['Start cooking', 'Mark ready', 'Mark served']) await ticket.getByRole('button', { name: b }).click();
      if (shots) await p.screenshot({ path: path.join(shots, 'kitchen.png') });
      await p.getByRole('tab', { name: /Billing/ }).click();
      await p.getByRole('button', { name: /Table 7/ }).click();
      await p.getByText('₹294', { exact: true }).waitFor(); // 280 + 5% GST
      if (shots) await p.screenshot({ path: path.join(shots, 'billing.png') });
      await p.getByRole('button', { name: 'Record payment' }).click();
      await p.getByRole('tab', { name: 'Reports' }).click();
      await p.getByText('Paneer Lababdar').waitFor();
      if (shots) await p.screenshot({ path: path.join(shots, 'reports.png') });
    })),
    check('price cards open PayU; a paid plan starts, a cancelled one does not', () => page(360, (buyer) => page(1280, async (team) => {
      await buyer.goto(`${WEB}/pricing`); await buyer.getByRole('link', { name: 'Buy Basic' }).click(); await buyer.waitForURL('**/buy?plan=basic');
      await buyer.getByRole('button', { name: 'Pay ₹999' }).click(); await buyer.getByText('Enter a valid email').waitFor();
      const pay = async (how) => {
        await buyer.getByLabel('Restaurant name').fill('PayU Cafe'); await buyer.getByLabel('Your name').fill('Meera'); await buyer.getByLabel('Mobile number').fill('9876500002'); await buyer.getByLabel('Email').fill('meera@payu.test'); await buyer.getByLabel('City').fill('Pune');
        assert.equal(await buyer.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'payment page at 360'); await shot(buyer, 'buy-payu-360', { fullPage: true });
        await buyer.getByRole('button', { name: 'Pay ₹999' }).click(); await buyer.waitForURL(PAYU + '/_payment'); await buyer.getByRole('button', { name: how }).click(); await buyer.waitForURL('**/buy?payment=*');
      };
      await pay('Cancel'); await buyer.getByText('The payment was not completed.').waitFor();
      await pay('Pay'); await buyer.getByRole('heading', { name: 'Payment received.' }).waitFor(); await shot(buyer, 'buy-paid-360');
      await buyer.setViewportSize({ width: 1280, height: 900 }); await buyer.goto(`${WEB}/buy?plan=growth`); await buyer.getByRole('button', { name: 'Pay ₹1,499' }).waitFor(); await shot(buyer, 'buy-payu-1280');
      await team.goto(`${WEB}/login`); await team.getByLabel('Email').fill('admin@bloom.test'); await team.getByLabel('Password').fill('bloom-demo-1234'); await team.getByRole('button', { name: 'Sign in' }).click();
      await team.waitForURL('**/admin'); await team.getByRole('button', { name: 'Payments' }).click();
      const rows = team.getByRole('row').filter({ hasText: 'PayU Cafe' }); await rows.filter({ hasText: 'Failed' }).getByRole('button', { name: 'Check with PayU' }).waitFor();
      const paid = rows.filter({ hasText: '4039937155' }); await paid.getByText('Paid, confirmed by PayU').waitFor(); await shot(team, 'admin-payu', { fullPage: true });
      await paid.getByRole('button', { name: 'Approve, add restaurant' }).click(); const d = team.getByRole('dialog'); assert.equal(await d.getByLabel('Owner email').inputValue(), 'meera@payu.test');
      await d.getByRole('button', { name: 'Add restaurant' }).click(); await team.getByRole('dialog', { name: 'Give these to the owner' }).waitFor(); await team.getByRole('button', { name: 'Close' }).click(); await paid.getByText('Approved', { exact: true }).waitFor();
    }))),
    check('price cards open UPI payment; the team approves it and the plan starts', () => page(1280, (team) => page(360, async (buyer) => {
      const fits = async (p, n) => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, n);
      // Shows the page as it is when PayU is not set up.
      await buyer.route('**/v1/payment-info', async (r) => { const a = await r.fetch(); await r.fulfill({ json: { ...(await a.json()), payu: null } }); });
      await buyer.goto(`${WEB}/pricing`); await buyer.getByRole('link', { name: 'Buy Growth' }).click(); await buyer.waitForURL('**/buy?plan=growth');
      await buyer.getByText('Online payment is not open yet.').waitFor();
      await team.goto(`${WEB}/login`); await team.getByLabel('Email').fill('admin@bloom.test'); await team.getByLabel('Password').fill('bloom-demo-1234'); await team.getByRole('button', { name: 'Sign in' }).click();
      await team.waitForURL('**/admin'); await team.getByRole('button', { name: 'Payments' }).click();
      await team.getByLabel('UPI ID').fill('sample@okaxis'); await team.getByRole('button', { name: 'Save UPI details' }).click(); await team.getByText('Saved.').waitFor();
      await buyer.reload(); await buyer.getByRole('img', { name: 'UPI QR code to pay ₹1,499' }).locator('svg').waitFor();
      await buyer.getByRole('radio', { name: '1 year' }).check();
      assert.match(await buyer.getByRole('link', { name: 'Open UPI app' }).getAttribute('href'), /^upi:\/\/pay\?pa=sample%40okaxis&pn=TableBloom&am=14999\.00&cu=INR/);
      await fits(buyer, 'payment page at 360'); await shot(buyer, 'buy-360', { fullPage: true });
      await buyer.getByRole('button', { name: 'Send payment details' }).click(); await buyer.getByText('Enter the UPI reference number from your payment receipt').waitFor();
      await buyer.getByLabel('UPI reference number').fill('4123 4567 8901'); await buyer.getByLabel('Restaurant name').fill('Paid Cafe'); await buyer.getByLabel('Your name').fill('Ravi'); await buyer.getByLabel('Mobile number').fill('9876500001'); await buyer.getByLabel('Email').fill('owner@paid.test'); await buyer.getByLabel('City').fill('Pune');
      await buyer.getByRole('button', { name: 'Send payment details' }).click(); await buyer.getByText('We have your payment details.').waitFor();
      await buyer.setViewportSize({ width: 1280, height: 900 }); await buyer.goto(`${WEB}/buy?plan=premium`); await buyer.getByRole('img', { name: 'UPI QR code to pay ₹2,499' }).locator('svg').waitFor(); await shot(buyer, 'buy-1280', { fullPage: true });
      await team.getByRole('button', { name: 'Restaurants' }).click(); await team.getByRole('button', { name: 'Payments' }).click();
      const row = team.getByRole('row').filter({ hasText: 'Paid Cafe' }); await row.getByText('412345678901').waitFor(); await shot(team, 'admin-payments', { fullPage: true });
      await team.setViewportSize({ width: 360, height: 800 }); await fits(team, 'admin payments at 360'); await shot(team, 'admin-payments-360'); await team.setViewportSize({ width: 1280, height: 900 });
      await row.getByRole('button', { name: 'Approve for existing' }).click(); const x = team.getByRole('dialog'); await x.getByRole('option', { name: /Bloom Bistro/ }).waitFor({ state: 'attached' }); await x.getByRole('button', { name: 'Close' }).click();
      await row.getByRole('button', { name: 'Approve, add restaurant' }).click(); const d = team.getByRole('dialog');
      assert.equal(await d.getByLabel('Owner email').inputValue(), 'owner@paid.test'); await shot(team, 'admin-approve'); await d.getByRole('button', { name: 'Add restaurant' }).click();
      await team.getByRole('dialog', { name: 'Give these to the owner' }).waitFor(); await team.getByRole('button', { name: 'Close' }).click(); await row.getByText('Approved', { exact: true }).waitFor();
      assert.deepEqual((await db.query(`SELECT status,plan_code FROM plan_payments WHERE method='upi'`)).rows, [{ status: 'approved', plan_code: 'growth' }]);
    }))),
    check('demo form explains mistakes, then saves the lead', () => page(390, async (p) => {
      await p.goto(`${WEB}/demo`);
      await p.getByRole('button', { name: 'Request a demo' }).click();
      await p.getByText('Enter a 10-digit Indian mobile number').waitFor();
      assert.equal(await p.evaluate(() => document.activeElement?.id), 'restaurantName');
      await p.getByLabel('Restaurant name').fill('E2E Cafe'); await p.getByLabel('Your name').fill('Asha');
      await p.getByLabel('Mobile number').fill('+91 98765 43210'); await p.getByLabel('City').fill('Jaipur');
      await p.getByLabel('Restaurant type').selectOption('Cafe'); await p.getByLabel('Best time to call').selectOption({ index: 2 });
      await p.getByRole('checkbox').check();
      assert.equal(await p.locator('[id$="-error"]').count(), 0, 'corrected fields must not keep their errors');
      if (shots) await p.screenshot({ path: path.join(shots, 'demo-390.png'), fullPage: true });
      await p.getByRole('button', { name: 'Request a demo' }).click();
      await p.getByText('Your request is saved.').waitFor();
      assert.deepEqual((await db.query('SELECT restaurant_name,mobile FROM demo_leads')).rows, [{ restaurant_name: 'E2E Cafe', mobile: '9876543210' }]);
    })),
    check('mega menu works by keyboard; mobile menu navigates', async () => {
      await page(1280, async (p) => {
        await p.goto(WEB);
        const b = p.getByRole('button', { name: 'Products' });
        await b.focus(); await p.keyboard.press('Enter');
        await p.locator('#menu-Products').getByRole('link', { name: /Kitchen Display/ }).waitFor();
        if (shots) await p.screenshot({ path: path.join(shots, 'menu.png') });
        await p.keyboard.press('Escape'); assert.equal(await b.getAttribute('aria-expanded'), 'false');
      });
      await page(390, async (p) => {
        await p.goto(WEB); await p.getByRole('button', { name: 'Menu', exact: true }).click();
        await p.locator('#mobile-menu').getByRole('link', { name: 'Pricing' }).click();
        await p.waitForURL('**/pricing'); await p.locator('#mobile-menu').waitFor({ state: 'detached' });
      });
    }),
  ]);
  await check('restaurant service: guest phone, floor, kitchen, bill, print, report, stock', () => page(1280, (cashier) => page(1280, (chef) => page(390, (guest) => page(1280, async (owner) => {
    // Row-level security hides tables from the app's own role, so the test reads the printed code as the superuser.
    const admin = new pg.Client(`postgres://postgres:postgres@127.0.0.1:${PG}/tb`); await admin.connect();
    const token = (await admin.query("SELECT q.token FROM qr_codes q JOIN restaurant_tables t ON t.id=q.table_id WHERE t.name='7'")).rows[0].token; await admin.end();
    await Promise.all([signIn(cashier, 'cashier'), signIn(chef, 'chef'), signIn(owner, 'owner'), guest.goto(`${WEB}/t/${token}`)]);
    const tabs = async (p) => (await p.getByRole('navigation', { name: 'Dashboard' }).getByRole('button').allInnerTexts()).map((x) => x.trim());
    await chef.getByRole('heading', { name: 'Kitchen' }).waitFor();
    assert.ok(!(await tabs(chef)).includes('Bills') && !(await tabs(cashier)).includes('Staff'), 'roles must hide other screens');

    await hello(guest, 'Ravi', '12345'); await guest.getByRole('alert').filter({ hasText: 'Enter a 10-digit mobile number' }).waitFor(); await shot(guest, 'guest-hello'); await hello(guest, 'Ravi', '98222 22222');
    await guest.getByRole('button', { name: 'Add Paneer Lababdar' }).click();
    await guest.getByRole('radio', { name: /Full/ }).check(); await guest.getByRole('button', { name: 'Add', exact: true }).last().click();
    await guest.getByRole('button', { name: 'Add Garlic Naan' }).click(); await guest.getByRole('button', { name: 'One more Garlic Naan' }).click();
    await shot(guest, 'guest-menu'); await guest.getByRole('navigation', { name: 'Menu sections' }).getByRole('button', { name: 'Desserts' }).click(); await guest.getByRole('button', { name: 'Add Gulab Jamun' }).click({ trial: true });
    await guest.getByRole('button', { name: 'View order, 3 items' }).click(); await shot(guest, 'guest-cart');
    await guest.getByRole('button', { name: 'Place order, ₹400' }).click();
    await guest.getByText('Waiting for the restaurant to confirm').waitFor();
    await guest.goto(`${WEB}/t/${token}`); await guest.getByText('Waiting for the restaurant to confirm').waitFor(); await guest.getByText('Ordering as Ravi').waitFor(); // scanning again
    await guest.getByRole('button', { name: 'Water' }).click(); await guest.getByText('Water has been requested.').waitFor();

    const alert = cashier.getByRole('region', { name: 'Guest orders' });
    await alert.getByText('Table 7 ordered by phone').waitFor(); await alert.getByRole('link', { name: '9822222222' }).waitFor(); await cashier.getByText('Table 7: wants water').waitFor();
    await shot(cashier, 'app-floor');
    assert.equal(await chef.getByRole('listitem').filter({ hasText: 'Table 7' }).count(), 0, 'kitchen must not see an unaccepted order');
    await alert.getByRole('button', { name: 'Accept' }).click();
    const calls = cashier.getByRole('region', { name: 'Guest requests' });
    await calls.getByRole('button', { name: 'Done' }).click(); await calls.waitFor({ state: 'detached' });

    // Staff add a dish to the same bill.
    await cashier.getByRole('button', { name: /^Table 7/ }).click();
    await cashier.keyboard.press('/'); await cashier.keyboard.type('dal');
    await cashier.getByRole('button', { name: /Dal Makhani/ }).click();
    await cashier.getByRole('button', { name: 'Send to kitchen, ₹230' }).click(); await cashier.getByText(/KOT \d+ sent to the kitchen/).waitFor();
    await cashier.getByRole('button', { name: 'Print KOT' }).first().click();
    assert.match(await cashier.locator('#print-area').textContent(), /Table 7KOT.*2 x Garlic Naan/);

    const tickets = chef.getByRole('listitem').filter({ hasText: 'Table 7' });
    await tickets.nth(1).waitFor(); await shot(chef, 'app-kitchen');
    for (const b of ['Start cooking', 'Mark ready', 'Mark served']) for (let left = 2; left > 0; left--) {
      const hit = chef.getByRole('button', { name: b }); await hit.first().click();
      await chef.waitForFunction(([n, c]) => [...document.querySelectorAll('button')].filter((x) => x.textContent === n).length === c, [b, left - 1]);
    }
    await guest.getByText('Served', { exact: true }).waitFor();
    await guest.getByRole('button', { name: '5 out of 5' }).click(); await guest.getByRole('button', { name: 'Send feedback' }).click(); await guest.getByText('Thank you.').waitFor();
    await shot(guest, 'guest-served', { fullPage: true });

    await shot(cashier, 'app-pos');
    await cashier.getByRole('button', { name: 'Bill ₹662' }).click(); // 400 + 230 = 630, plus 5% GST = 661.50, rounded
    const dialog = cashier.getByRole('dialog');
    await dialog.getByRole('button', { name: 'split' }).click();
    await dialog.getByLabel('Cash', { exact: true }).fill('300'); assert.ok(await dialog.getByRole('button', { name: 'Record ₹662' }).isDisabled(), 'an unbalanced split must not be saved');
    await dialog.getByLabel('UPI', { exact: true }).fill('362'); await dialog.getByLabel('Mobile (optional)').fill('9876500000');
    await shot(cashier, 'app-settle');
    await dialog.getByRole('button', { name: 'Record ₹662' }).click();
    await cashier.getByText('Payment of ₹662 recorded.').waitFor();
    const wa = new URL(await cashier.getByRole('link', { name: 'Send on WhatsApp' }).getAttribute('href'));
    assert.equal(wa.pathname, '/919876500000'); assert.match(wa.searchParams.get('text'), /2 x Garlic Naan: ₹120[^]*Total: ₹662[^]*Points balance: 31/);
    await shot(cashier, 'app-bill-done');
    await cashier.getByRole('button', { name: 'Print bill' }).click();
    await cashier.emulateMedia({ media: 'print' });
    assert.equal(await cashier.locator('#screen').isVisible(), false, 'only the bill may print');
    const slip = await cashier.locator('#print-area .slip').boundingBox();
    assert.ok(Math.abs(slip.width - 302.4) < 2, `80 mm slip is ${slip.width}px`);
    if (shots) await cashier.locator('#print-area .slip').screenshot({ path: path.join(shots, 'app-receipt.png') });
    await cashier.emulateMedia({ media: null });
    await view(cashier, 'Bills'); await cashier.getByRole('cell', { name: '₹662' }).waitFor();

    await view(owner, 'Reports'); await owner.getByText('Net sales').waitFor();
    assert.match((await owner.locator('dl').innerText()).replace(/\s+/g, ' '), /Net sales ₹630 Collected with tax ₹662 Bills 1/);
    const download = owner.waitForEvent('download'); await owner.getByRole('button', { name: 'Download CSV' }).click();
    assert.match(await readFile(await (await download).path(), 'utf8'), /"Garlic Naan","2","120"/);
    await shot(owner, 'app-reports');
    await view(owner, 'Stock'); await owner.getByRole('listitem').filter({ hasText: /^Paneer9.85 kg/ }).waitFor(); await shot(owner, 'app-stock'); // 5000 g counted, 5000 g bought, 150 g used
    await view(owner, 'Customers'); await owner.getByRole('cell', { name: '9876500000' }).waitFor(); await owner.getByText('5 of 5').waitFor();
  })))));
  await check('back office: import, sold out, table QR, recipe, expense, staff, settings', () => page(1280, async (p) => {
    await signIn(p, 'owner'); await view(p, 'Menu');
    await p.getByRole('button', { name: 'Import CSV' }).click();
    const file = (text) => p.getByLabel('CSV file').setInputFiles({ name: 'menu.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
    await file('category,name,price,type,station\nSoups,"Tomato, basil soup",110,veg,Main kitchen\n'); await p.getByText('1 dish imported').waitFor(); await p.getByText('Tomato, basil soup').waitFor();
    const lassi = p.getByRole('listitem').filter({ hasText: 'Sweet Lassi' });
    await lassi.getByRole('button', { name: 'Mark sold out' }).click(); await lassi.getByRole('button', { name: 'Make available' }).waitFor(); await shot(p, 'app-menu');
    await view(p, 'Tables and QR'); await p.getByLabel('Table name').fill('99'); await p.getByRole('button', { name: 'Add table' }).click(); await p.getByText('Table 99').waitFor();
    await p.locator('li svg').first().waitFor(); await p.getByRole('button', { name: 'Print all QR cards' }).click(); assert.equal(await p.locator('#print-area .qr-card svg').count(), 21); await shot(p, 'app-qr');
    await p.getByRole('button', { name: 'Feedback QR' }).first().click(); const fb = p.getByRole('dialog', { name: /^Feedback, table/ }); await fb.locator('svg').waitFor(); await shot(p, 'app-feedback-qr');
    const guest = await p.context().newPage(); await guest.goto(await fb.getByRole('link', { name: 'Open' }).getAttribute('href')); await guest.getByRole('heading', { name: 'Bloom Bistro' }).waitFor(); await guest.setViewportSize({ width: 360, height: 800 }); await shot(guest, 'feedback-360'); await guest.close();
    await fb.getByRole('button', { name: 'Close' }).click(); await p.getByRole('navigation', { name: 'Dashboard' }).getByRole('button', { name: 'More' }).click(); await shot(p, 'app-more'); await p.keyboard.press('Escape');
    await view(p, 'Stock'); await p.getByLabel('Dish').selectOption({ label: 'Dal Makhani' }); await p.getByLabel(/^Butter/).fill('25'); await p.getByRole('button', { name: 'Save recipe' }).click(); await p.getByText('Recipe saved').waitFor();
    await view(p, 'Expenses'); await p.getByLabel('Category').fill('Gas'); await p.getByLabel('Amount in rupees').fill('1850.50'); await p.getByRole('button', { name: 'Add expense' }).click(); await p.getByRole('cell', { name: '₹1,850.50' }).waitFor();
    await view(p, 'Staff'); await p.getByRole('button', { name: 'Add staff' }).click(); await p.getByLabel('Name', { exact: true }).fill('Neha'); await p.getByLabel('Email for sign-in').fill('neha@bloom.test'); await p.getByLabel('Starting password').fill('neha-first-pass'); await shot(p, 'staff-add'); await p.getByRole('button', { name: 'Create login' }).click();
    const card = p.getByRole('dialog', { name: 'Login for Neha' }); await card.getByText('neha-first-pass').waitFor(); await shot(p, 'staff-login'); await card.getByRole('button', { name: 'Close' }).click();
    const neha = p.getByRole('row').filter({ hasText: 'neha@bloom.test' }); await neha.getByText('Signed out').waitFor(); await shot(p, 'staff-list');
    await neha.getByRole('button', { name: 'See work' }).click(); await p.getByText('No work recorded on this day.').waitFor(); await shot(p, 'staff-work'); await p.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await neha.getByRole('button', { name: 'Open screen' }).click(); await p.getByText('You see what Neha sees (waiter).').waitFor(); await p.getByRole('heading', { name: 'Tables', exact: true }).waitFor();
    assert.deepEqual((await p.getByRole('navigation', { name: 'Dashboard' }).getByRole('button').allInnerTexts()).map((x) => x.trim().replace(/\s*\d+$/, '')), ['Tables'], 'only the screens of a waiter'); await shot(p, 'staff-screen');
    await p.setViewportSize({ width: 360, height: 800 }); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'staff screen at 360'); await shot(p, 'staff-screen-360'); await p.setViewportSize({ width: 1280, height: 800 });
    await p.getByRole('button', { name: 'Back to my screens' }).click(); await neha.waitFor();
    await view(p, 'Settings'); await p.getByLabel('Receipt paper').selectOption('58'); await p.getByRole('button', { name: 'Save settings' }).click(); await p.getByText('Settings saved').waitFor();
    await view(p, 'Bills'); await p.getByRole('button', { name: 'View' }).click(); await p.getByRole('button', { name: 'Reprint' }).click();
    assert.match(await p.locator('#print-area').textContent(), /DUPLICATE COPY/); await p.emulateMedia({ media: 'print' });
    assert.ok(Math.abs((await p.locator('#print-area .slip').boundingBox()).width - 219.2) < 2, '58 mm slip');
  }));
  await check('loses the internet: reopens, bills, prints and sends once', () => page(1280, async (p) => {
    await signIn(p, 'cashier'); await p.getByRole('heading', { name: 'Tables' }).waitFor();
    await p.waitForFunction(async () => { const c = await caches.open('tb-app-v1'); return !!(await c.match('/app')) && (await c.keys()).length > 5; });
    await p.context().setOffline(true);
    await p.reload(); await p.getByRole('button', { name: 'Make a bill offline' }).click();
    await p.getByRole('button', { name: /Gulab Jamun/ }).click(); await p.getByRole('button', { name: /Jeera Rice/ }).click();
    await shot(p, 'app-offline');
    await p.getByRole('button', { name: 'Save and print, ₹231' }).click(); // 80 + 140, plus 5% GST
    assert.match(await p.locator('#print-area').textContent(), /OFF-[A-Z0-9]{4}-1.*Total₹231/);
    await p.reload(); await p.getByText('1 bill only on this device').waitFor();
    await p.context().setOffline(false);
    await p.getByText('Every bill has reached the server.').waitFor({ timeout: 15000 });
    await view(p, /^Bills$/); await p.getByRole('cell', { name: '₹231' }).first().waitFor(); assert.equal(await p.getByRole('cell', { name: '₹231' }).count(), 1, 'sent exactly once');
  }, 900, /ERR_INTERNET_DISCONNECTED|ERR_FAILED|Failed to fetch/));
  await check('growth: supplier bill, points, profit, forecast, insights, website, second outlet', () => page(1280, async (p) => {
    const tab = (n) => p.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: n }).click();
    await signIn(p, 'owner'); await view(p, 'Stock'); await tab('Suppliers');
    await p.getByLabel('Supplier name').fill('Fresh Farm'); await p.getByRole('button', { name: 'Add supplier' }).click();
    const farm = p.getByRole('row').filter({ hasText: 'Fresh Farm' }); await farm.getByRole('button', { name: 'Enter bill' }).click();
    await p.getByLabel('Ingredient').selectOption({ label: 'Curd' }); await p.getByLabel('Quantity in g').fill('2000'); await p.getByLabel('Price in rupees').fill('150');
    await p.getByRole('button', { name: 'Save bill of ₹150' }).click(); await farm.getByRole('cell', { name: '₹150' }).first().waitFor(); await shot(p, 'app-suppliers');
    await view(p, /^Tables$/); await p.getByRole('button', { name: 'New order' }).click();
    await p.getByRole('button', { name: /Dal Makhani/ }).click(); await p.getByRole('button', { name: /Send to kitchen/ }).click();
    await p.getByRole('button', { name: /^Bill ₹/ }).click(); const d = p.getByRole('dialog');
    await d.getByLabel('Mobile (optional)').fill('9876500000'); await d.getByText('Use 31 points for ₹31 off').click(); await shot(p, 'app-points');
    await d.getByRole('button', { name: 'Record ₹209' }).click(); await p.getByText('Payment of ₹209 recorded.').waitFor(); // (230 - 31) + 5%
    await view(p, 'Reports');
    for (const [t, text] of [['Profit', 'Food cost, where known'], ['Forecast', 'Ingredients for the week'], ['Insights', /due to suppliers/]]) { await tab(t); await p.getByText(text).first().waitFor(); await shot(p, `app-${t.toLowerCase()}`, { fullPage: true }); }
    await view(p, 'Settings'); await tab('Website'); const link = p.getByRole('link', { name: 'Open website' }); await link.waitFor(); const url = await link.getAttribute('href');
    await view(p, 'Reports'); await tab('Outlets'); await p.getByRole('button', { name: 'Add outlet' }).click();
    const f = p.getByRole('dialog'); await f.getByLabel('Outlet name').fill('Bloom Express'); await f.getByLabel('City').fill('Jaipur'); await f.getByLabel('Bill prefix').fill('BX'); await f.getByRole('button', { name: 'Add outlet' }).click();
    await p.getByLabel('Outlet', { exact: true }).waitFor(); await view(p, 'Reports'); await tab('Outlets'); await p.getByRole('cell', { name: 'All outlets' }).waitFor(); assert.equal(await p.getByRole('navigation', { name: 'Dashboard' }).evaluate((n) => n.firstElementChild.scrollWidth - n.firstElementChild.clientWidth), 0, 'every tab must be visible at 1280px'); await shot(p, 'app-outlets');
    await p.goto(url); await p.getByRole('heading', { level: 1, name: 'Bloom Bistro' }).waitFor(); await p.getByText('Every day, 11 am to 11 pm').waitFor(); await shot(p, 'restaurant-site', { fullPage: true });
    await p.setViewportSize({ width: 360, height: 800 }); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  }));
  await check('team adds a restaurant from a demo request; its owner changes the password', () => page(1280, (team) => page(360, async (owner) => {
    const enter = async (p, email, password) => { await p.goto(`${WEB}/login`); await p.getByLabel('Email').fill(email); await p.getByLabel('Password').fill(password); await p.getByRole('button', { name: 'Sign in' }).click(); };
    const fits = async (p, n) => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, n);
    await enter(team, 'admin@bloom.test', 'bloom-demo-1234'); await team.waitForURL('**/admin'); await team.getByRole('cell', { name: /Bloom Bistro/ }).waitFor(); await shot(team, 'admin-restaurants');
    await team.setViewportSize({ width: 360, height: 800 }); await fits(team, 'admin at 360'); await team.setViewportSize({ width: 1280, height: 900 });
    await team.getByRole('button', { name: 'Demo requests' }).click(); await team.getByRole('row').filter({ hasText: 'E2E Cafe' }).getByRole('button', { name: 'Add restaurant' }).click();
    const d = team.getByRole('dialog'); assert.equal(await d.getByLabel('Website address, after /restaurant/').inputValue(), 'e2e-cafe');
    await d.getByLabel('Owner email').fill('owner@e2e.test'); await d.getByLabel('Starting password').fill('starting-pass-1'); await shot(team, 'admin-add'); await d.getByRole('button', { name: 'Add restaurant' }).click();
    await team.getByRole('dialog', { name: 'Give these to the owner' }).getByText('starting-pass-1').waitFor(); await shot(team, 'admin-login'); await team.getByRole('button', { name: 'Close' }).click();
    assert.equal(await team.getByLabel('Status of E2E Cafe').inputValue(), 'won');
    await enter(owner, 'owner@e2e.test', 'starting-pass-1'); await owner.getByRole('button', { name: 'Account' }).click();
    await owner.getByLabel('Current password').fill('starting-pass-1'); await owner.getByLabel('New password, at least 10 characters').fill('my-own-password'); await owner.getByLabel('New password again').fill('my-own-password'); await fits(owner, 'account at 360'); await shot(owner, 'account-360');
    await owner.getByRole('button', { name: 'Change password' }).click(); await owner.getByText('Password changed.').waitFor();
    await owner.getByRole('button', { name: 'Sign out' }).click(); await owner.waitForURL('**/login');
    await enter(owner, 'owner@e2e.test', 'starting-pass-1'); await owner.getByText('Incorrect email or password.').waitFor();
    await enter(owner, 'owner@e2e.test', 'my-own-password'); await owner.getByRole('heading', { name: 'Service Pulse' }).waitFor();
    const plan = owner.getByRole('region', { name: 'Your plan' }); await plan.getByText(/^Your free trial ends on .+, 7 days left\.$/).waitFor(); await fits(owner, 'trial notice at 360'); await shot(owner, 'trial-360');
    assert.equal(await plan.getByRole('link', { name: 'Choose a plan' }).getAttribute('href'), '/buy?plan=basic'); await owner.setViewportSize({ width: 1280, height: 800 }); await shot(owner, 'trial-1280');
    // A sleeping server: the first two answers are the host's 502 page.
    await owner.getByRole('button', { name: 'Account' }).click(); await owner.getByRole('button', { name: 'Sign out' }).click(); await owner.waitForURL('**/login');
    let asleep = 2; await owner.route('**/v1/auth/login', (r) => (asleep-- > 0 ? r.fulfill({ status: 502, body: 'Bad gateway' }) : r.continue()));
    await enter(owner, 'owner@e2e.test', 'my-own-password'); await owner.getByText('The server is starting.').waitFor(); await shot(owner, 'login-waking'); await owner.waitForURL('**/app', { timeout: 15_000 });
  }, 800, /status of (401|502)/)));
  await check('online order link: turned on, ordered from a phone, accepted at the counter', () => page(1280, (staff) => page(360, async (guest) => {
    const fits = async (p, n) => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, n);
    await signIn(staff, 'owner'); await view(staff, /^Tables/); await staff.getByRole('button', { name: 'Online order link' }).click(); const d = staff.getByRole('dialog');
    await d.getByLabel('Take online orders').click(); await d.getByText('/order/bloom-bistro-demo').waitFor(); await d.getByLabel('Offer delivery too').click(); await d.getByText('at pickup or on delivery').waitFor(); await shot(staff, 'online-link');
    await d.getByRole('button', { name: 'Close' }).click();
    await guest.goto(`${WEB}/order/bloom-bistro-demo`); await guest.getByText('Order for pickup or delivery').waitFor(); await guest.getByRole('button', { name: 'Add Garlic Naan' }).click(); await guest.getByRole('button', { name: /^View order/ }).click();
    await guest.getByText('Delivery', { exact: true }).click(); await guest.getByLabel('Your name').fill('Kavya'); await guest.getByLabel('Mobile number').fill('123'); await guest.getByLabel('Delivery address').fill('7 Sample Lane, Jaipur');
    await guest.getByRole('button', { name: 'Place order, ₹60' }).click(); await guest.getByRole('alert').filter({ hasText: 'Enter a 10-digit mobile number' }).waitFor();
    await guest.getByLabel('Mobile number').fill('9000000009'); await fits(guest, 'online order at 360'); await shot(guest, 'online-order-360');
    await guest.getByRole('button', { name: 'Place order, ₹60' }).click(); await guest.getByText('Waiting for the restaurant to confirm').waitFor();
    const card = staff.getByRole('region', { name: 'Guest orders' }); await card.getByText('Delivery, Kavya ordered online').waitFor(); await card.getByText('7 Sample Lane, Jaipur').waitFor(); await shot(staff, 'floor-1280');
    await card.getByRole('button', { name: 'Accept' }).click(); await guest.getByText('Confirmed').waitFor(); await staff.getByRole('button', { name: /^Delivery, Kavya In the kitchen/ }).waitFor();
    await staff.getByRole('group', { name: 'Show' }).getByRole('button', { name: /^In the kitchen/ }).click(); assert.equal(await staff.getByRole('button', { name: /^Table 1 Free/ }).count(), 0, 'the filter hides free tables');
    await staff.getByRole('group', { name: 'Show' }).getByRole('button', { name: /^All/ }).click(); await staff.setViewportSize({ width: 360, height: 800 }); await fits(staff, 'tables at 360'); await shot(staff, 'floor-360');
    await staff.getByRole('button', { name: 'New order' }).click(); assert.equal(await staff.getByLabel('Guest address').count(), 0, 'takeaway needs no address');
    await staff.getByRole('group', { name: 'Order type' }).getByRole('button', { name: 'Delivery' }).click(); await staff.getByLabel('Guest address').waitFor(); await fits(staff, 'new delivery at 360'); await shot(staff, 'pos-360');
    await staff.getByRole('button', { name: 'Veg only' }).click(); await staff.getByRole('button', { name: /Butter Chicken/ }).waitFor({ state: 'detached' });
    await staff.getByRole('button', { name: /Garlic Naan/ }).click(); await staff.getByRole('button', { name: 'Send to kitchen, ₹60' }).click(); await staff.getByText('Enter a mobile number for delivery').waitFor(); assert.equal(await staff.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Guest phone');
    await staff.setViewportSize({ width: 1440, height: 900 }); await fits(staff, 'new delivery at 1440'); await shot(staff, 'pos-delivery-1440');
    await staff.getByRole('button', { name: 'Remove one Garlic Naan' }).click();
    await guest.goto(`${WEB}/order/not-a-restaurant`); await guest.getByText('This restaurant is not taking online orders right now.').waitFor();
  }, 900, /status of (400|404)/)));
  await check('a waiter call rings on any screen, repeats, and stops when answered', () => page(390, (staff) => page(360, async (guest) => {
    const admin = new pg.Client(`postgres://postgres:postgres@127.0.0.1:${PG}/tb`); await admin.connect();
    const token = (await admin.query("SELECT q.token FROM qr_codes q JOIN restaurant_tables t ON t.id=q.table_id WHERE t.name='8'")).rows[0].token; await admin.end();
    await staff.addInitScript(() => { window.notes = 0; const start = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...x) { window.notes++; return start.apply(this, x); }; });
    const notes = () => staff.evaluate(() => window.notes);
    await signIn(staff, 'cashier'); await view(staff, 'Bills'); await staff.getByRole('button', { name: 'Sound on' }).waitFor(); assert.equal(await notes(), 0, 'silent before a call');
    await guest.goto(`${WEB}/t/${token}`); await guest.getByRole('button', { name: 'Just look at the menu' }).click(); await guest.getByRole('button', { name: 'Add Garlic Naan' }).click(); await guest.getByRole('button', { name: /^View order/ }).click(); await guest.getByRole('button', { name: 'Place order, ₹60' }).click(); await guest.getByRole('heading', { name: 'Who is this order for?' }).waitFor(); await guest.getByRole('button', { name: 'Back to the menu' }).click(); await guest.getByRole('button', { name: 'Call waiter' }).click();
    await staff.getByText('Table 8 wants a waiter').waitFor(); assert.equal(await notes(), 4, 'rings once at first');
    await staff.waitForFunction(() => window.notes === 8, null, { timeout: 20000 });
    assert.equal(await staff.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'header at 390'); await shot(staff, 'bell-390');
    await view(staff, /^Tables/); await staff.getByRole('region', { name: 'Guest requests' }).getByRole('button', { name: 'Done' }).click(); await staff.getByRole('region', { name: 'Guest requests' }).waitFor({ state: 'detached' });
    const last = await notes(); await staff.waitForTimeout(13000); assert.equal(await notes(), last, 'stops when answered');
    await staff.getByRole('button', { name: 'Sound on' }).click(); await staff.reload(); await staff.getByRole('button', { name: 'Sound off' }).waitFor();
  })));
  await check('Service Pulse: one guest order from the phone to a paid bill', () => page(1280, (owner) => page(390, async (guest) => {
    const admin = new pg.Client(`postgres://postgres:postgres@127.0.0.1:${PG}/tb`); await admin.connect();
    const token = (await admin.query("SELECT q.token FROM qr_codes q JOIN restaurant_tables t ON t.id=q.table_id WHERE t.name='11'")).rows[0].token; await admin.end();
    await signIn(owner, 'owner'); await owner.getByRole('heading', { level: 1, name: 'Service Pulse' }).waitFor(); await owner.getByRole('status').filter({ hasText: 'Live' }).waitFor();
    const floor = owner.getByRole('region', { name: 'Floor plan' }), actions = owner.getByRole('region', { name: 'Action center' }), tile = floor.getByRole('button', { name: /^Table 11/ }), panel = owner.getByRole('dialog', { name: 'Table 11' });
    const collected = async () => Number((await owner.getByRole('region', { name: 'Today' }).locator('dd').first().innerText()).replace(/[^0-9]/g, ''));
    await owner.waitForFunction(() => /₹/.test(document.querySelector('[aria-label=Today] dd')?.textContent)); const before = await collected();
    await tile.filter({ hasText: 'Available' }).focus(); await owner.keyboard.press('Enter'); await panel.getByRole('button', { name: 'Seat guests' }).click(); await panel.getByText('Guests are seated. No order yet.').waitFor();
    await owner.keyboard.press('Escape'); await panel.waitFor({ state: 'detached' }); assert.match(await owner.evaluate(() => document.activeElement.textContent), /^Table 11Occupied/, 'focus returns to the table');
    await guest.goto(`${WEB}/t/${token}`); await hello(guest, 'Tara', '9000000011'); await guest.getByRole('button', { name: 'Add Garlic Naan' }).click(); await guest.getByRole('button', { name: /^View order/ }).click(); await guest.getByRole('button', { name: 'Place order, ₹60' }).click(); await guest.getByText('Waiting for the restaurant to confirm').waitFor();
    await tile.filter({ hasText: 'Order received' }).waitFor(); assert.equal(await actions.getByRole('listitem').filter({ hasText: 'Table 11: guest order not accepted' }).count(), 1, 'shown once');
    await actions.getByRole('button', { name: 'Accept Table 11: guest order not accepted' }).click(); await guest.getByText('Confirmed').waitFor(); await actions.getByRole('listitem').filter({ hasText: 'Table 11: guest order not accepted' }).waitFor({ state: 'detached' });
    await tile.click(); assert.equal(await panel.getByRole('region', { name: /^KOT/ }).count(), 1, 'one order');
    for (const [press, state] of [['Start cooking', 'Cooking'], ['Mark ready', 'Ready'], ['Mark served', 'Bill pending']]) { await panel.getByRole('button', { name: press }).click(); await panel.locator('h2 + p').filter({ hasText: state }).waitFor(); }
    assert.equal(await collected(), before, 'an unpaid bill is not a collection');
    await panel.getByRole('button', { name: 'Open bill' }).click(); await owner.getByRole('button', { name: 'Record ₹63' }).click(); await owner.getByText('Payment of ₹63 recorded.').waitFor(); await owner.getByRole('button', { name: 'Back to tables' }).click();
    await tile.filter({ hasText: 'Available' }).waitFor(); await owner.waitForFunction((n) => Number(document.querySelector('[aria-label=Today] dd')?.textContent.replace(/[^0-9]/g, '')) === n, before + 63);
    await owner.context().setOffline(true); await owner.getByRole('status').filter({ hasText: 'Offline. Last updated' }).waitFor(); await shot(owner, 'pulse-offline'); await owner.context().setOffline(false); await owner.getByRole('status').filter({ hasText: 'Live' }).waitFor();
  }), 900, /ERR_INTERNET_DISCONNECTED/));
  // Meta is not reachable here, so its two answers are filled in; the API side is covered by the API tests.
  await check('a bill goes to the guest in one click, or through WhatsApp', () => page(360, async (p) => {
    let sent; await p.route('**/bill-sending', (r) => r.fulfill({ json: { on: true } })); await p.route('**/invoices/*/send', (r) => { sent = r.request().postDataJSON(); return r.fulfill({ json: { ok: true } }); });
    // Today's list answers late, after yesterday's: it must not replace what was asked for last.
    let first = true; await p.route('**/invoices?date=*', async (r) => { if (first) { first = false; await new Promise((ok) => setTimeout(ok, 1500)); } await r.continue(); });
    await signIn(p, 'cashier'); await view(p, 'Bills'); const y = new Date(Date.now() - 86_400_000); await p.getByLabel('Date').fill(`${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`);
    await p.getByRole('row').filter({ hasText: 'SAMPLE/' }).first().waitFor(); await p.waitForTimeout(2000);
    await p.getByRole('row').filter({ hasText: 'SAMPLE/' }).first().getByRole('button', { name: 'View' }).click(); const d = p.getByRole('dialog');
    assert.ok(await d.getByRole('button', { name: 'Send bill' }).isDisabled(), 'needs a number first');
    await d.getByLabel('Send bill to mobile').fill('90000 00001'); assert.match(await d.getByRole('link', { name: 'Send on WhatsApp' }).getAttribute('href'), /^https:\/\/wa\.me\/919000000001\?text=/);
    await d.getByRole('button', { name: 'Send bill' }).click(); await d.getByText('Bill sent to 9000000001 on WhatsApp.').waitFor(); assert.deepEqual(sent, { phone: '9000000001' });
    assert.equal(await d.evaluate((e) => e.scrollWidth - e.clientWidth), 0, 'bill dialog at 360'); await shot(p, 'send-bill-360');
  }, 1400));
  await check('team makes a demo restaurant and its owner sees a busy day', () => page(1280, (team) => page(1280, async (owner) => {
    const enter = async (p, email, password) => { await p.goto(`${WEB}/login`); await p.getByLabel('Email').fill(email); await p.getByLabel('Password').fill(password); await p.getByRole('button', { name: 'Sign in' }).click(); };
    await enter(team, 'admin@bloom.test', 'bloom-demo-1234'); await team.waitForURL('**/admin'); await team.getByRole('button', { name: 'Demo restaurant' }).click();
    await team.getByRole('button', { name: 'Make a new demo restaurant' }).click(); const d = team.getByRole('dialog', { name: 'Your demo restaurant is ready' }); await d.waitFor({ timeout: 40_000 }); await shot(team, 'admin-demo');
    const text = await d.locator('pre').innerText(), password = /Password for every login: (\S+)/.exec(text)[1];
    await enter(owner, 'owner@demo.tablebloom.in', password); await owner.waitForURL('**/app');
    await owner.getByRole('region', { name: 'Floor plan' }).getByRole('button', { name: /^Table 2 Ready/ }).waitFor(); await owner.getByRole('region', { name: 'Owner insights' }).waitFor(); await shot(owner, 'pulse-1280', { fullPage: true });
    for (const w of [360, 768, 1440]) { await owner.setViewportSize({ width: w, height: 900 }); await owner.waitForTimeout(200); await shot(owner, `pulse-${w}`, { fullPage: true }); }
    await owner.setViewportSize({ width: 1280, height: 900 }); await owner.getByRole('region', { name: 'Floor plan' }).getByRole('button', { name: /^Table 2 Ready/ }).click(); await owner.getByRole('dialog', { name: 'Table 2' }).waitFor(); await shot(owner, 'pulse-drawer'); await owner.keyboard.press('Escape'); await owner.getByRole('dialog').waitFor({ state: 'detached' });
    await view(owner, /^Tables/); await owner.getByRole('button', { name: /^Table 2 Ready/ }).waitFor(); await shot(owner, 'demo-tables');
    await owner.getByRole('button', { name: /^Table 2 Ready/ }).click(); await owner.getByRole('button', { name: /^Bill ₹/ }).waitFor(); await shot(owner, 'pos-table-1280'); await owner.getByRole('button', { name: 'All tables' }).click();
    await view(owner, 'Kitchen'); await owner.getByText('Dal Makhani').first().waitFor(); await shot(owner, 'demo-kitchen');
    await view(owner, 'Reports'); await owner.getByText('Net sales').first().waitFor(); await shot(owner, 'demo-reports');
    await owner.goto(/Guest menu, table 12: (\S+)/.exec(text)[1]); await hello(owner, 'Asha', '9000000002'); await owner.getByText('Paneer Lababdar').first().waitFor();
    await owner.goto(/Restaurant website: (\S+)/.exec(text)[1]); await owner.getByRole('heading', { level: 1, name: 'Bloom Bistro' }).waitFor();
  })));
  // The last two depend on each other, and on nothing the screens check does, so both groups run together.
  await Promise.all([...[360, 768, 1280].map((w) => check(`every app screen fits at ${w}px`, () => page(w, async (p) => {
    // Measure only after the screen's own data has arrived. The live-update stream never ends, so it is not counted.
    let open = 0, last = Date.now(); const own = (r) => ['fetch', 'xhr'].includes(r.resourceType()) && !/stream|events/.test(r.url());
    p.on('request', (r) => { if (own(r)) { open++; last = Date.now(); } }); for (const e of ['requestfinished', 'requestfailed']) p.on(e, (r) => { if (own(r)) { open--; last = Date.now(); } });
    const settled = async () => { await p.waitForTimeout(120); for (let i = 0; i < 100 && (open > 0 || Date.now() - last < 120); i++) await p.waitForTimeout(50); assert.ok(open <= 0, 'data must finish loading'); };
    await signIn(p, 'owner');
    for (const v of ['Pulse', 'Kitchen', 'Bills', 'Reports', 'Menu', 'Stock', 'Customers', 'Expenses', 'Staff', 'Tables and QR', 'Launchpad', 'Settings', /^Tables$/]) {
      await view(p, v); await settled();
      const fits = async (n) => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, n);
      await fits(String(v)); if (w === 360 && typeof v === 'string') await shot(p, `phone-${v.toLowerCase().replaceAll(' ', '-')}`);
      const me = await p.getByRole('button', { name: 'Account' }).boundingBox(), head = await p.getByRole('banner').boundingBox(); assert.ok(me.y >= 0 && me.y + me.height <= head.height && me.x + me.width <= w, `${v}: the account button is inside the header`);
      if (w === 360 && v === 'Bills') { const total = await p.getByRole('cell', { name: /₹/ }).first().boundingBox(); assert.ok(total.x + total.width <= 360, 'the bill total is on the screen'); }
      if (v === 'Menu') { const find = p.getByLabel('Find a dish'); await find.fill('naan'); await p.getByText('Garlic Naan').waitFor(); await p.getByText('Masala Chai').waitFor({ state: 'detached' }); await find.fill('zzz'); await p.getByText('No dish found.').waitFor(); await find.fill(''); }
      for (const t of (await p.getByRole('navigation', { name: 'Sections' }).getByRole('button').all()).slice(1)) { await t.click(); await settled(); await fits(`${v}: ${await t.innerText()}`); }
    }
    await p.getByRole('button', { name: /^Table 3/ }).click(); await p.getByRole('button', { name: /Garlic Naan/ }).first().click();
    if (w < 1024) await p.getByRole('button', { name: 'View order, 1 not sent' }).click();
    await p.getByRole('button', { name: 'Send to kitchen, ₹60' }).waitFor();
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'order screen'); await shot(p, `app-pos-${w}`);
    if (w === 1280) { // An unsent order survives a reload.
      await p.reload(); await p.getByRole('button', { name: /^Table 3/ }).click(); await p.getByRole('button', { name: 'Send to kitchen, ₹60' }).waitFor();
    }
  }))), (async () => {
  await check('team changes a price and a subscription; the website and payment page follow', () => page(1280, (team) => page(360, async (buyer) => {
    const fits = async (p, n) => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, n);
    await buyer.goto(`${WEB}/pricing`); await buyer.getByText('₹2,499', { exact: true }).first().waitFor();
    assert.equal((await fetch(`${WEB}/admin/refresh`, { method: 'POST' })).status, 404, 'only the team may refresh');
    await team.goto(`${WEB}/login`); await team.getByLabel('Email').fill('admin@bloom.test'); await team.getByLabel('Password').fill('bloom-demo-1234'); await team.getByRole('button', { name: 'Sign in' }).click(); await team.waitForURL('**/admin');
    await team.getByRole('button', { name: 'Prices' }).click(); const premium = team.getByRole('group', { name: 'Premium' }), month = premium.getByLabel('One month'); await month.waitFor(); await shot(team, 'admin-prices');
    const save = team.getByRole('button', { name: 'Save prices' }); assert.ok(await save.isDisabled(), 'nothing to save yet');
    await month.fill('500'); await save.click(); await premium.getByText('The lowest price is ₹999').waitFor();
    await month.fill('2799'); await premium.getByText('A year saves ₹13,589').waitFor(); team.once('dialog', (d) => { assert.match(d.message(), /Premium: ₹2,799 a month, ₹19,999 a year/); void d.accept(); });
    await save.click(); await team.getByText('Done. The website shows these prices.').waitFor({ timeout: 20_000 });
    await buyer.waitForTimeout(1500);
    for (const [url, text] of [['/pricing', '₹2,799'], ['/help', 'Premium is ₹2,799'], ['/', '₹2,799']]) assert.ok((await (await fetch(WEB + url)).text()).includes(text), `${url} shows the new price`);
    await buyer.goto(`${WEB}/buy?plan=premium`); await buyer.getByRole('button', { name: 'Pay ₹2,799' }).waitFor();
    await team.setViewportSize({ width: 360, height: 800 }); await fits(team, 'prices at 360'); await shot(team, 'admin-prices-360', { fullPage: true });
    await team.getByRole('button', { name: 'Subscriptions' }).click(); await team.getByRole('row').filter({ hasText: 'E2E Cafe' }).waitFor(); await fits(team, 'subscriptions at 360'); await shot(team, 'admin-subscriptions-360');
    await team.setViewportSize({ width: 1280, height: 900 }); await shot(team, 'admin-subscriptions');
    // The Basic restaurant sees which plan has a feature. After the change it can use it.
    await buyer.goto(`${WEB}/login`); await buyer.getByLabel('Email').fill('owner@e2e.test'); await buyer.getByLabel('Password').fill('my-own-password'); await buyer.getByRole('button', { name: 'Sign in' }).click(); await buyer.waitForURL('**/app');
    const section = (n) => buyer.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: n });
    await view(buyer, 'Stock'); await buyer.getByText('Recipe-based stock is part of the Growth plan.').waitFor(); await fits(buyer, 'locked recipes at 360'); await shot(buyer, 'locked-stock-360', { fullPage: true });
    await section('Suppliers').click(); await buyer.getByText('Supplier management is part of the Growth plan.').waitFor(); await buyer.getByRole('link', { name: 'See the Growth plan' }).waitFor(); await fits(buyer, 'locked suppliers at 360'); await shot(buyer, 'locked-360');
    await view(buyer, 'Expenses'); await buyer.getByText('Expense management is part of the Growth plan.').waitFor();
    await view(buyer, 'Reports'); await buyer.getByText('Net sales').first().waitFor(); for (const t of ['Profit', 'Forecast', 'Insights', 'Outlets']) { await section(t).click(); await buyer.getByText('is part of the Premium plan.').waitFor(); }
    await buyer.setViewportSize({ width: 1280, height: 900 }); await shot(buyer, 'locked-reports'); await buyer.setViewportSize({ width: 360, height: 800 });
    const row = team.getByRole('row').filter({ hasText: 'E2E Cafe' }); await row.getByText('Trial', { exact: true }).waitFor(); await row.getByRole('button', { name: 'Change' }).click();
    const d = team.getByRole('dialog'), was = await d.getByLabel('Ends on').inputValue(); await team.waitForLoadState('networkidle'); await d.getByLabel('Plan').selectOption('premium'); assert.equal(await d.getByLabel('Agreed price per month, in rupees').inputValue(), '2799');
    await d.getByRole('button', { name: 'Add 1 year' }).click(); assert.equal((await d.getByLabel('Ends on').inputValue()).slice(0, 4), String(Number(was.slice(0, 4)) + 1)); await shot(team, 'admin-subscription-edit');
    await d.getByRole('button', { name: 'Save subscription' }).click(); await d.waitFor({ state: 'detached' }); await row.getByText('Paying', { exact: true }).waitFor(); await row.getByText('₹2,799 / month').waitFor();
    await buyer.reload(); await view(buyer, 'Stock'); await section('Suppliers').click(); await buyer.getByRole('button', { name: 'Add supplier' }).waitFor(); await view(buyer, 'Reports'); await section('Outlets').click(); await buyer.getByRole('button', { name: 'Add outlet' }).waitFor();
    await team.getByRole('button', { name: /^On trial/ }).click(); await row.waitFor({ state: 'detached' });
  })));
  await check('Launchpad: a new restaurant goes from a menu photo and PDF to live', () => page(1280, (owner) => page(390, async (guest) => {
    const q = async (sql) => { const c = new pg.Client(`postgres://postgres:postgres@127.0.0.1:${PG}/tb`); await c.connect(); try { return (await c.query(sql)).rows; } finally { await c.end(); } }, mine = "outlet_id=(SELECT id FROM outlets WHERE name LIKE 'E2E Cafe%' LIMIT 1)";
    const step = async (n) => { await owner.getByRole('navigation', { name: 'Setup steps' }).getByRole('button', { name: n }).click(); }, title = (n) => owner.getByRole('heading', { level: 2, name: n }).waitFor();
    const fits = async (n) => { for (const w of [360, 390, 430, 768, 1024, 1366, 1440, 1920]) { await owner.setViewportSize({ width: w, height: 900 }); await owner.waitForTimeout(60); assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${n} at ${w}`); if (w === 390 || w === 1440) await shot(owner, `launch-${n}-${w}`, { fullPage: w === 390 }); } await owner.setViewportSize({ width: 1280, height: 900 }); };
    // A real picture and a real PDF, drawn here.
    const paper = await owner.context().browser().newPage(); await paper.setContent('<body style="font:28px serif;padding:40px"><h1>E2E Cafe</h1><h2>Mains</h2><p>Rajma Chawal . . . 160</p><p>Kadhai Mushroom . . . 24?</p><p>Chef Special Thali</p><p>Mutton Rogan Josh . . . Half 260, Full 480</p>');
    const photo = await paper.screenshot({ type: 'png' }), pdf = await paper.pdf({ format: 'A5' }); await paper.close();

    await owner.goto(`${WEB}/login`); await owner.getByLabel('Email').fill('owner@e2e.test'); await owner.getByLabel('Password').fill('my-own-password'); await owner.getByRole('button', { name: 'Sign in' }).click(); await owner.waitForURL('**/app');
    await owner.getByRole('region', { name: 'Setup' }).waitFor(); await shot(owner, 'launch-banner'); await owner.getByRole('button', { name: 'Open Launchpad' }).click(); await title('About your restaurant');
    await owner.getByLabel('Restaurant type').selectOption({ index: 1 }); await owner.getByLabel('Address').fill('12 Sample Road'); await owner.getByLabel('City').fill('Jaipur'); await owner.getByLabel('Phone for guests').fill('9876500099'); await owner.getByLabel('Opening hours').fill('Every day, 9 am to 10 pm'); await owner.getByLabel('Number of tables').fill('12'); await fits('profile');
    await owner.getByRole('button', { name: 'Save and continue' }).click(); await title('Bring in your menu');

    await owner.getByLabel('Menu files').setInputFiles([{ name: 'menu.png', mimeType: 'image/png', buffer: photo }, { name: 'drinks.pdf', mimeType: 'application/pdf', buffer: pdf }]);
    await owner.getByText('4 dishes found').waitFor(); await owner.getByText('2 dishes found').waitFor(); await owner.getByText('4 need your attention').waitFor(); await fits('import');
    const sent = reader.asked.map((a) => JSON.stringify(a.body.messages)); assert.equal(sent.length, 2); assert.ok(sent.some((s) => s.includes('"image/jpeg"')) && sent.some((s) => s.includes('application/pdf')));
    assert.ok(!sent.join().includes('E2E Cafe') && !sent.join().includes('owner@'), 'nothing about the restaurant is sent beside the file');
    await owner.getByRole('button', { name: 'Review 6 dishes' }).click(); await title('Check every dish');
    await owner.getByRole('region', { name: 'Original menu' }).getByRole('img').evaluate((i) => i.decode()); await owner.getByText('“GST 5% extra”').waitFor();
    assert.equal(await owner.getByLabel('Price of Chef Special Thali').inputValue(), '', 'a missing price stays empty'); await fits('review');
    await owner.getByLabel('File', { exact: true }).selectOption({ label: 'drinks.pdf' }); await owner.locator('iframe[title^="Original: drinks.pdf"]').waitFor(); await owner.waitForTimeout(600); await shot(owner, 'launch-review-pdf');
    await owner.getByRole('button', { name: 'Publish menu' }).click(); await owner.getByRole('dialog', { name: 'Not ready to publish' }).getByRole('button', { name: 'Show what is left' }).click();
    await owner.getByLabel('Price of Chef Special Thali').fill('320'); await owner.getByLabel('Price of Kadhai Mushroom').fill('245');
    await owner.getByLabel('Price of Rajma Chawal').first().fill('170'); await owner.getByRole('listitem').filter({ hasText: 'Listed twice' }).last().getByRole('button', { name: 'More about Rajma Chawal' }).click(); await owner.getByRole('button', { name: 'Remove dish' }).click();
    await owner.getByLabel('Select Filter Coffee').waitFor({ state: 'detached' }).catch(() => {}); await owner.getByRole('button', { name: /^All/ }).click(); await owner.getByLabel('Select Filter Coffee').check(); await owner.getByLabel('Category for selected dishes').fill('Hot drinks'); await owner.getByRole('button', { name: 'Set', exact: true }).click();
    await owner.getByText('Draft saved').waitFor(); await owner.reload(); await title('Check every dish'); // everything typed is still there
    assert.deepEqual(await Promise.all(['Price of Chef Special Thali', 'Price of Kadhai Mushroom', 'Price of Rajma Chawal', 'Category of Filter Coffee'].map((l) => owner.getByLabel(l).inputValue())), ['320', '245', '170', 'Hot drinks']);
    assert.deepEqual(await q(`SELECT id FROM menu_items WHERE ${mine}`), [], 'a draft is not on the menu');
    await owner.getByRole('button', { name: 'Publish menu' }).click(); const pub = owner.getByRole('dialog', { name: 'Publish menu' }); assert.ok(await pub.getByRole('button', { name: 'Publish now' }).isDisabled(), 'needs approval'); await shot(owner, 'launch-publish'); await pub.getByRole('checkbox').check(); await pub.getByRole('button', { name: 'Publish now' }).click(); await title('Choose how guests see you');
    assert.deepEqual((await q(`SELECT name,price_paise::int p FROM menu_items WHERE ${mine} ORDER BY name`)).map((r) => [r.name, r.p]), [['Chef Special Thali', 32000], ['Filter Coffee', 5000], ['Kadhai Mushroom', 24500], ['Mutton Rogan Josh', 26000], ['Rajma Chawal', 17000]]);
    assert.deepEqual(await q('SELECT id FROM menu_import_files'), [], 'uploaded files are deleted');

    for (const n of ['Quick Service', 'Modern Cafe', 'Elegant Dining']) { await owner.getByRole('radio', { name: new RegExp(n) }).check(); for (const [b, k] of [['Website on a desktop', 'desktop'], ['Guest menu on a phone', 'phone']]) { await owner.getByRole('button', { name: b }).click(); await owner.getByRole('img', { name: `Preview on a ${k}: ${n}` }).getByText('Rajma Chawal').waitFor(); await shot(owner, `design-${n.split(' ')[0].toLowerCase()}-${k}`); } }
    await owner.getByLabel('Brand colour').fill('#ffd400'); await owner.getByLabel('Main photo', { exact: true }).setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: photo }); await owner.getByLabel('Logo', { exact: true }).setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: photo }); await owner.getByRole('button', { name: 'Remove Logo' }).waitFor(); await owner.getByRole('button', { name: 'Remove Main photo' }).waitFor();
    await owner.getByRole('button', { name: 'Use this design' }).click(); await owner.getByText('This design is in use').waitFor(); await fits('design');
    await owner.getByRole('button', { name: /^Food photos/ }).click(); await owner.getByRole('dialog').getByLabel('Rajma Chawal', { exact: true }).setInputFiles({ name: 'rajma.png', mimeType: 'image/png', buffer: photo }); await owner.getByRole('dialog').getByRole('button', { name: 'Remove Rajma Chawal' }).waitFor(); await owner.getByRole('dialog').getByRole('button', { name: 'Close' }).click(); await owner.getByRole('button', { name: 'Food photos, 1 of 5' }).waitFor();

    await owner.getByRole('button', { name: 'Continue' }).click(); await title('Print and test your table codes'); assert.equal(await owner.getByText('Not tested').count(), 12);
    await owner.getByRole('button', { name: 'Test table 1', exact: true }).click(); const test = owner.getByRole('dialog', { name: 'Test table 1', exact: true }), old = await test.getByRole('link', { name: 'Open on this device' }).getAttribute('href');
    await guest.goto(old); await guest.getByRole('heading', { level: 1, name: 'E2E Cafe' }).waitFor(); await guest.getByText('Table 1', { exact: true }).waitFor(); await shot(guest, 'guest-dining'); await test.getByText(/^Opened/).waitFor(); await test.getByRole('button', { name: 'Close' }).click();
    const card = owner.waitForEvent('download'); await owner.getByRole('button', { name: 'Download card for table 1', exact: true }).click(); const png = await readFile(await (await card).path()); assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1240, 1748]); if (shots) await writeFile(path.join(shots, 'table-card.png'), png);
    owner.once('dialog', (d) => void d.accept()); await owner.getByRole('button', { name: 'New code for table 1', exact: true }).click(); await owner.getByText('Table 1 has a new code').waitFor(); assert.equal(await owner.getByText('Not tested').count(), 12);
    await guest.goto(old); await guest.getByText('This table code is not valid.').waitFor(); await fits('codes');
    await owner.getByRole('button', { name: 'Print all cards' }).click(); assert.equal(await owner.locator('#print-area .qr-card svg').count(), 12); await owner.emulateMedia({ media: 'print' }); if (shots) await owner.locator('#print-area .qr-card').first().screenshot({ path: path.join(shots, 'table-card-print.png') }); await owner.emulateMedia({ media: null });

    await step(/Launch/); await title('Before you go live'); const live = owner.getByRole('region', { name: 'Go live' }), go = live.getByRole('button', { name: 'Go live' }); assert.ok(await go.isDisabled());
    for (const l of [/The pages look right/, /Every price is correct/, /Each card is on the right table/, /The slip printed clearly/]) { const box = owner.getByRole('checkbox', { name: l }); await box.click(); await owner.waitForFunction((s) => [...document.querySelectorAll('label')].some((x) => x.textContent.includes(s) && x.querySelector('input')?.checked), l.source); }
    await owner.getByRole('button', { name: 'Start practice' }).click(); const trial = owner.getByRole('list', { name: 'Practice order' }); await trial.waitFor(); await fits('practice');
    await guest.goto(await owner.getByRole('link', { name: 'Open here' }).getAttribute('href')); await guest.getByText('Practice order. Nothing is charged.').waitFor(); await hello(guest, 'Trial', '9000000044'); await guest.getByRole('button', { name: 'Add Rajma Chawal' }).click(); assert.equal(await guest.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'guest menu'); await shot(guest, 'guest-practice', { fullPage: true }); await guest.getByRole('button', { name: /^View order/ }).click(); await guest.getByRole('button', { name: /^Place order/ }).click(); await guest.getByText('Waiting for the restaurant to confirm').waitFor();
    await trial.getByRole('button', { name: 'Open Tables' }).click(); await owner.getByRole('region', { name: 'Guest orders' }).getByRole('button', { name: 'Accept' }).click(); await owner.getByRole('region', { name: 'Guest orders' }).waitFor({ state: 'detached' });
    await view(owner, 'Kitchen'); await owner.getByText('Table 1 (practice)').waitFor(); await shot(owner, 'practice-kitchen'); for (const b of ['Start cooking', 'Mark ready', 'Mark served']) await owner.getByRole('button', { name: b }).click();
    await view(owner, /^Tables$/); await owner.getByRole('button', { name: /^Table 1 .*practice/ }).click(); await owner.getByRole('button', { name: /^Bill ₹/ }).click(); await owner.getByRole('dialog').getByRole('button', { name: /^Record ₹/ }).click(); await owner.getByRole('heading', { name: 'Practice bill' }).waitFor(); await owner.getByText('Nothing was charged or saved').waitFor();
    await owner.getByRole('button', { name: 'Print bill' }).click(); assert.match(await owner.locator('#print-area').textContent(), /PRACTICE\. NOT A BILL/); assert.deepEqual(await q(`SELECT id FROM invoices WHERE ${mine}`), [], 'practice makes no bill');
    await view(owner, 'Launchpad'); await owner.getByText(/Table 1 finished a practice order/).waitFor(); await live.getByRole('checkbox', { name: /I am the owner/ }).check(); await fits('ready'); await go.click(); await live.getByText('You are live').waitFor(); await shot(owner, 'launch-live');
    const site = await live.getByRole('link', { name: 'Open website' }).getAttribute('href'); await owner.goto(WEB + site); await owner.getByRole('heading', { level: 1, name: 'E2E Cafe' }).waitFor(); await owner.getByText('Kadhai Mushroom').waitFor(); await owner.getByText('₹245').waitFor(); // the same menu and design as the phone
    for (const w of [360, 768, 1440]) { await owner.setViewportSize({ width: w, height: 900 }); assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `website at ${w}`); await shot(owner, `site-${w}`, { fullPage: true }); }
    await owner.goto(`${WEB}/app`); await owner.getByRole('heading', { name: 'Service Pulse' }).waitFor(); await owner.getByRole('region', { name: 'Today' }).waitFor(); assert.equal(await owner.getByRole('region', { name: 'Setup' }).count(), 0, 'the setup note is gone');
  }, 900, /status of 404/)));
  })()]);
  await check('website still renders with the API down', () => page(1280, async (p) => {
    api.kill(); await new Promise((r) => setTimeout(r, 300));
    await p.goto(WEB); await p.getByRole('heading', { level: 1 }).waitFor();
  }));
} catch (e) {
  results.push([false, 'setup', String(e.stack ?? e).slice(0, 2000)]);
} finally {
  await browser?.close(); await db?.end().catch(() => {}); payu.closeAllConnections(); payu.close(); await reader?.close();
  for (const c of children) c.kill();
  await server?.stop();
  if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
}
for (const [ok, name, why] of results) console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${why ? `\n     ${why}` : ''}`);
process.exit(results.every(([ok]) => ok) ? 0 : 1);
