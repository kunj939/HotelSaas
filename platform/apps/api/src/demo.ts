// The restaurant TableBloom's team shows to owners. One exists at a time; making a new one replaces it.
import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { platformAdmin } from './admin';
import { type Db, scoped, type Tx } from './db';
import { nextNumber, businessDate, type Scope } from './http';
import { buildSample, type Sample, SAMPLE_STAFF } from './seed';
import { ApiError } from './security';
import { placeOrder } from './service';

// These addresses are only sign-in names. No mail is sent to them.
export const DEMO_DOMAIN = 'demo.tablebloom.in';
export const DEMO_SETTING = 'demo_organization';
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const newDemoPassword = () => 'demo-' + [...randomBytes(8)].map((b) => LETTERS[b % LETTERS.length]).join('');

/** The demo's password is shared with visitors, so it must not send messages to real people at TableBloom's cost. */
export const isDemo = async (t: Tx, org: string) => !!(await t.query('SELECT 1 FROM platform_settings WHERE key=$1 AND value=$2', [DEMO_SETTING, org])).rowCount;

type Dish = [name: string, quantity: number, status: 'new' | 'preparing' | 'ready' | 'served'];
const LIVE: { table: string; source: 'staff' | 'qr'; pending?: boolean; minutes: number; note?: string; dishes: Dish[] }[] = [
  { table: '2', source: 'staff', minutes: 38, dishes: [['Paneer Malai Tikka', 1, 'served'], ['Sweet Lassi', 2, 'served']] },
  { table: '2', source: 'staff', minutes: 9, dishes: [['Butter Chicken', 1, 'ready'], ['Garlic Naan', 4, 'preparing']] },
  { table: '5', source: 'qr', minutes: 6, note: 'Less spicy, please', dishes: [['Dal Makhani', 1, 'preparing'], ['Jeera Rice', 2, 'new']] },
  { table: '7', source: 'staff', minutes: 52, dishes: [['Channa Masala', 1, 'served'], ['Tandoori Roti', 4, 'served'], ['Gulab Jamun', 2, 'served']] },
  { table: '9', source: 'qr', pending: true, minutes: 1, dishes: [['Cold Coffee', 2, 'new'], ['Hara Bhara Kebab', 1, 'new']] },
];
const GUESTS: [string, string, number, number][] = [['Neha (sample)', '9000000001', 6, 742_000], ['Arjun (sample)', '9000000002', 4, 389_500], ['Farah (sample)', '9000000003', 3, 251_000], ['Dev (sample)', '9000000004', 1, 86_400]];
const OPINIONS: [number, string][] = [[5, 'Food came quickly and the naan was fresh.'], [4, 'Good taste. The lassi was a little sweet.'], [5, 'Ordering from the phone was easy.'], [3, 'We waited long for the bill.'], [5, '']];
const EXPENSES: [string, number, string, number][] = [['Rent', 4_500_000, 'Sample entry', 20], ['Gas', 380_000, 'Two cylinders', 9], ['Repairs', 145_000, 'Tandoor service', 4], ['Cleaning', 62_000, '', 1]];

/** Tables in the middle of service, guests, feedback and expenses, so no screen is empty in a demo. */
async function addLiveService(c: Scope) {
  const { t, org, outlet } = c, at = [org, outlet.id], day = await businessDate(c);
  const tables = new Map((await t.query('SELECT id,name FROM restaurant_tables WHERE outlet_id=$1', [outlet.id])).rows.map((r) => [r.name as string, r.id as string]));
  const menu = new Map((await t.query('SELECT id,name,station,price_paise,variants FROM menu_items WHERE outlet_id=$1', [outlet.id])).rows.map((r) => [r.name as string, r]));
  const checks = new Map<string, string>();
  for (const [n, o] of LIVE.entries()) {
    if (!checks.has(o.table)) checks.set(o.table, (await t.query(`INSERT INTO checks(organization_id,outlet_id,table_id,channel,opened_at) VALUES($1,$2,$3,'dine_in',now()-make_interval(mins=>$4::int)) RETURNING id`, [...at, tables.get(o.table), o.minutes])).rows[0].id);
    const order = (await t.query(`INSERT INTO orders(organization_id,outlet_id,check_id,operation_id,kot_no,source,status,note,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()-make_interval(mins=>$9::int)) RETURNING id`,
      [...at, checks.get(o.table), `sample-live-order-${n}`, await nextNumber(c, 'kot:' + day), o.source, o.pending ? 'pending' : 'accepted', o.note ?? '', o.minutes])).rows[0].id;
    for (const [i, [name, quantity, status]] of o.dishes.entries()) {
      const d = menu.get(name), size = d.variants.at(-1);
      await t.query('INSERT INTO order_items(organization_id,outlet_id,order_id,menu_item_id,name,variant,station,quantity,unit_paise,status,position) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
        [...at, order, d.id, name, size?.name ?? '', d.station, quantity, size?.pricePaise ?? d.price_paise, status, i]);
    }
    // The times a real kitchen would leave behind.
    const mark = (type: string, ago: number) => t.query('INSERT INTO order_events(organization_id,outlet_id,type,ref,at) VALUES($1,$2,$3,$4,now()-make_interval(mins=>$5::int))', [...at, type, order, ago]);
    const has = (s: Dish[2]) => o.dishes.some(([, , x]) => x === s);
    if (has('ready') || has('served')) await mark('kitchen.ready', Math.max(1, o.minutes - 8));
    if (has('served')) await mark('kitchen.served', Math.max(1, o.minutes - 10));
  }
  await t.query('INSERT INTO order_links(slug,organization_id,outlet_id,delivery) SELECT slug,organization_id,id,true FROM outlets WHERE id=$1', [outlet.id]);
  const online = await placeOrder(c, { operationId: 'sample-online-order', source: 'qr', channel: 'delivery', note: 'Please ring the bell', guest: { name: 'Neha (sample)', phone: '9000000001', address: '4 Sample Colony, Jaipur' }, lines: [{ itemId: menu.get('Butter Chicken').id, quantity: 1, variant: 'Full', addons: [] }, { itemId: menu.get('Garlic Naan').id, quantity: 3, variant: '', addons: [] }] });
  await t.query("UPDATE orders SET created_at=now()-interval '2 minutes' WHERE id=$1", [online.id]);
  await t.query(`UPDATE restaurant_tables SET assist='bill' WHERE id=$1`, [tables.get('7')]);
  await t.query(`INSERT INTO order_events(organization_id,outlet_id,type,ref,at) VALUES($1,$2,'table.assist',$3,now()-interval '3 minutes')`, [...at, tables.get('7')]);
  await t.query(`INSERT INTO checks(organization_id,outlet_id,table_id,channel,opened_at) VALUES($1,$2,$3,'dine_in',now()-interval '4 minutes')`, [...at, tables.get('4')]);
  for (const [i, g] of GUESTS.entries()) await t.query('INSERT INTO customers(organization_id,outlet_id,name,phone,visits,spent_paise,last_visit) VALUES($1,$2,$3,$4,$5,$6,now()-make_interval(days=>$7::int))', [...at, ...g, i * 3 + 1]);
  const past = (await t.query(`SELECT o.id,o.created_at FROM orders o JOIN checks c ON c.id=o.check_id WHERE o.outlet_id=$1 AND c.status='closed' ORDER BY o.created_at DESC LIMIT 60`, [outlet.id])).rows;
  for (const [i, [rating, comment]] of OPINIONS.entries()) { const o = past[i * 7 + 5]; if (o) await t.query('INSERT INTO feedback(organization_id,outlet_id,order_id,rating,comment,created_at) VALUES($1,$2,$3,$4,$5,$6)', [...at, o.id, rating, comment, o.created_at]); }
  for (const [category, amount, note, ago] of EXPENSES) await t.query('INSERT INTO expenses(organization_id,outlet_id,category,amount_paise,note,spent_on) VALUES($1,$2,$3,$4,$5,$6::date-$7::int)', [...at, category, amount, note, day, ago]);
}

/** Closes the previous demo: its logins, QR codes and website stop working and its address is free again. Its records stay. */
async function retire(t: Tx, org: string) {
  // Staff logins belong to one restaurant, so removing them affects nobody else.
  const members = (await t.query('SELECT user_id FROM memberships WHERE organization_id=$1', [org])).rows.map((r) => r.user_id as string);
  await t.query('DELETE FROM public_sites WHERE organization_id=$1', [org]);
  await t.query('DELETE FROM order_links WHERE organization_id=$1', [org]);
  await t.query(`UPDATE outlets SET deleted_at=now(),slug='old-demo-'||id WHERE organization_id=$1`, [org]);
  await t.query('UPDATE organizations SET deleted_at=now() WHERE id=$1', [org]);
  await t.query('DELETE FROM memberships WHERE organization_id=$1', [org]);
  await t.query('DELETE FROM users WHERE id=ANY($1::uuid[]) AND NOT is_platform_admin', [members]);
}

/** Makes the demo when there is none yet, with a password chosen in DEMO_PASSWORD. Used when the service starts. */
export async function ensureDemo(db: Db, password: string): Promise<boolean> {
  if (password.length < 10) throw new Error('DEMO_PASSWORD needs at least 10 characters');
  if ((await db.query('SELECT 1 FROM platform_settings WHERE key=$1', [DEMO_SETTING])).rowCount) return false;
  await createDemo(db, null, password);
  return true;
}

export async function createDemo(db: Db, adminId: string | null, password = newDemoPassword()) {
  // Held on its own connection until the end, so two presses cannot build two demos at once.
  const lock = await db.connect();
  try {
    if (!(await lock.query('SELECT pg_try_advisory_lock(727402) AS ok')).rows[0].ok) throw new ApiError(409, 'A demo restaurant is already being made. Try again in a minute.');
    const old = (await db.query('SELECT value FROM platform_settings WHERE key=$1', [DEMO_SETTING])).rows[0]?.value as string | undefined;
    if (old) await scoped(db, { userId: adminId ?? '', orgId: old }, (t) => retire(t, old));
    const sample: Sample = { slug: 'bloom-bistro', password, email: (role) => `${role}@${DEMO_DOMAIN}`, plan: 'premium', today: true };
    const { org, outletId } = await buildSample(db, sample, (id) => db.query('INSERT INTO platform_settings(key,value) VALUES($1,$2) ON CONFLICT (key) DO UPDATE SET value=excluded.value,updated_at=now()', [DEMO_SETTING, id]));
    const token = await scoped(db, { userId: adminId ?? '', orgId: org }, async (t) => {
      const outlet = (await t.query('SELECT * FROM outlets WHERE id=$1', [outletId])).rows[0];
      await addLiveService({ t, org, outlet, userId: null });
      await t.query(`INSERT INTO audit_logs(organization_id,user_id,action,detail) VALUES($1,$2,'demo.create',$3)`, [org, adminId, JSON.stringify({ replaced: old ?? null })]);
      return (await t.query(`SELECT q.token FROM qr_codes q JOIN restaurant_tables r ON r.id=q.table_id WHERE q.outlet_id=$1 AND r.name='12'`, [outletId])).rows[0].token as string;
    });
    return { name: 'Bloom Bistro', password: sample.password, logins: [['owner', 'Asha'], ...SAMPLE_STAFF].map(([role, name]) => ({ role: role!, name: name!, email: sample.email(role!) })), websitePath: `/restaurant/${sample.slug}`, orderPath: `/order/${sample.slug}`, guestPath: `/t/${token}` };
  } finally {
    await lock.query('SELECT pg_advisory_unlock(727402)').then(() => lock.release(), () => lock.release(true));
  }
}

export function demoRoutes(app: FastifyInstance, db: Db) {
  app.post('/v1/admin/demo-restaurant', async (req) => createDemo(db, (await platformAdmin(db, req)).id));
}
