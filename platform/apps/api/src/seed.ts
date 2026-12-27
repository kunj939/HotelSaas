// Bloom Bistro, a made-up restaurant. seedDemo is for local use and refused in production, because its password is public.
// The team's demo on the live site is built from the same data in demo.ts, with a new password each time.
import { billTotals } from '@tablebloom/shared';
import { type Db, scoped } from './db';
import { nextNumber } from './http';
import { addTable, createRestaurant } from './setup';
import { hashPassword } from './security';

export const DEMO_PASSWORD = 'bloom-demo-1234';
export interface Sample { slug: string; password: string; email: (role: string) => string; plan: 'basic' | 'premium'; /** Adds bills for the last few hours. */ today: boolean }
const LOCAL: Sample = { slug: 'bloom-bistro-demo', password: DEMO_PASSWORD, email: (role) => `${role}@bloom.test`, plan: 'premium', today: false };
export const SAMPLE_STAFF = [['manager', 'Kabir'], ['cashier', 'Meera'], ['captain', 'Imran'], ['chef', 'Ravi']] as const;
const MENU: [string, string, number, string, string, [string, number][]?][] = [
  ['Starters', 'Paneer Malai Tikka', 260, 'Tandoor', 'veg'], ['Starters', 'Chicken Tikka', 320, 'Tandoor', 'nonveg'], ['Starters', 'Hara Bhara Kebab', 210, 'Main kitchen', 'veg'],
  ['Main course', 'Paneer Lababdar', 280, 'Main kitchen', 'veg', [['Half', 170], ['Full', 280]]], ['Main course', 'Dal Makhani', 230, 'Main kitchen', 'veg'], ['Main course', 'Channa Masala', 190, 'Main kitchen', 'veg'], ['Main course', 'Butter Chicken', 360, 'Main kitchen', 'nonveg', [['Half', 220], ['Full', 360]]],
  ['Breads and rice', 'Garlic Naan', 60, 'Tandoor', 'veg'], ['Breads and rice', 'Tandoori Roti', 25, 'Tandoor', 'veg'], ['Breads and rice', 'Jeera Rice', 140, 'Main kitchen', 'veg'],
  ['Beverages', 'Sweet Lassi', 90, 'Beverages', 'veg'], ['Beverages', 'Cold Coffee', 120, 'Beverages', 'veg'], ['Beverages', 'Masala Chai', 40, 'Beverages', 'veg'],
  ['Desserts', 'Chocolate Brownie', 150, 'Desserts', 'veg'], ['Desserts', 'Gulab Jamun', 80, 'Desserts', 'veg'],
];
const STOCK: [string, 'g' | 'ml' | 'pcs', number, number][] = [['Paneer', 'g', 5000, 1500], ['Tomato gravy', 'g', 6000, 2000], ['Butter', 'g', 2000, 500], ['Cream', 'g', 1200, 400], ['Flour', 'g', 10000, 3000], ['Curd', 'g', 4000, 1000]];
const RECIPES: Record<string, Record<string, number>> = { 'Paneer Lababdar': { Paneer: 150, 'Tomato gravy': 80, Butter: 20, Cream: 10 }, 'Paneer Malai Tikka': { Paneer: 180, Cream: 30 }, 'Garlic Naan': { Flour: 90, Butter: 8 }, 'Sweet Lassi': { Curd: 200 } };

const COSTS: Record<string, [string, number]> = { Paneer: ['Shree Dairy', 160_000], Butter: ['Shree Dairy', 110_000], Cream: ['Shree Dairy', 60_000], Curd: ['Shree Dairy', 32_000], 'Tomato gravy': ['City Vegetables', 54_000], Flour: ['City Vegetables', 45_000] };

/** Sample suppliers, points, a website and four weeks of past bills. Runs once, also on a sample restaurant made by an older version. */
async function seedGrowth(db: Db, sample: Sample) {
  const user = (await db.query('SELECT id FROM users WHERE email=$1', [sample.email('owner')])).rows[0].id as string;
  const org = await scoped(db, { userId: user }, async (t) => (await t.query('SELECT organization_id AS id FROM memberships WHERE user_id=$1 LIMIT 1', [user])).rows[0]?.id as string);
  await scoped(db, { userId: user, orgId: org }, async (t) => {
    const outlet = (await t.query('SELECT * FROM outlets WHERE slug=$1', [sample.slug])).rows[0];
    if (!outlet || (await t.query('SELECT 1 FROM suppliers WHERE outlet_id=$1', [outlet.id])).rowCount) return;
    const at = [org, outlet.id];
    await t.query(`UPDATE outlets SET loyalty_bp=500,about='A sample restaurant that serves North Indian food, breads from the tandoor and cold drinks.',opening_hours='Every day, 11 am to 11 pm' WHERE id=$1`, [outlet.id]);
    await t.query('INSERT INTO public_sites(slug,organization_id,outlet_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [outlet.slug, ...at]);
    const stock = new Map((await t.query('SELECT id,name FROM ingredients WHERE outlet_id=$1', [outlet.id])).rows.map((i) => [i.name as string, i.id as string]));
    for (const name of ['Shree Dairy', 'City Vegetables']) {
      const lines = Object.entries(COSTS).filter(([i, [s]]) => s === name && stock.has(i));
      const s = (await t.query('INSERT INTO suppliers(organization_id,outlet_id,name) VALUES($1,$2,$3) RETURNING id', [...at, name])).rows[0].id;
      if (!lines.length) continue;
      const p = (await t.query('INSERT INTO purchases(organization_id,outlet_id,supplier_id,operation_id,bill_no,bought_on,total_paise) VALUES($1,$2,$3,$4,$5,current_date-3,$6) RETURNING id', [...at, s, `sample-purchase-${name}`, 'S-101', lines.reduce((n, [, [, c]]) => n + c, 0)])).rows[0].id;
      const packs: Record<string, number> = { Paneer: 5000, Butter: 2000, Cream: 2000, Curd: 4000, 'Tomato gravy': 6000, Flour: 10000 };
      for (const [i, [, cost]] of lines) await t.query(`INSERT INTO stock_movements(organization_id,outlet_id,ingredient_id,kind,quantity,cost_paise,purchase_id,note) VALUES($1,$2,$3,'purchase',$4,$5,$6,'Bill S-101')`, [...at, stock.get(i), packs[i], cost, p]);
    }
    const dishes = (await t.query('SELECT id,name,station,price_paise,variants FROM menu_items WHERE outlet_id=$1 AND archived_at IS NULL ORDER BY name', [outlet.id])).rows;
    if (dishes.length < 3) return;
    let n = 0;
    const bill = async (day: string, when: string, b: number, kot: number) => {
      n++;
      const picks = [0, 1, 2].map((k) => dishes[(n * (k + 2) + k * 5 + b) % dishes.length]!).filter((d, i, a) => a.indexOf(d) === i);
      const lines = picks.map((d, i) => ({ d, variant: (d.variants.at(-1)?.name ?? '') as string, unit: (d.variants.at(-1)?.pricePaise ?? d.price_paise) as number, quantity: 1 + ((n + i) % 2) }));
      const tot = billTotals(lines.reduce((x, l) => x + l.unit * l.quantity, 0), 0, outlet.tax_bp);
      const check = (await t.query(`INSERT INTO checks(organization_id,outlet_id,channel,status,opened_at,closed_at) VALUES($1,$2,'takeaway','closed',$3::timestamp AT TIME ZONE $4,$3::timestamp AT TIME ZONE $4) RETURNING id`, [...at, when, outlet.timezone])).rows[0].id;
      const order = (await t.query(`INSERT INTO orders(organization_id,outlet_id,check_id,operation_id,kot_no,source,status,created_at) VALUES($1,$2,$3,$4,$5,'staff','accepted',$6::timestamp AT TIME ZONE $7) RETURNING id`, [...at, check, `sample-order-${String(n).padStart(6, '0')}`, kot, when, outlet.timezone])).rows[0].id;
      for (const [i, l] of lines.entries()) await t.query(`INSERT INTO order_items(organization_id,outlet_id,order_id,menu_item_id,name,variant,station,quantity,unit_paise,status,position) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'served',$10)`, [...at, order, l.d.id, l.d.name, l.variant, l.d.station, l.quantity, l.unit, i]);
      const snapshot = { restaurant: { name: outlet.name, address: outlet.address, phone: outlet.phone, gstin: outlet.gstin }, taxBp: outlet.tax_bp, table: null, channel: 'takeaway', guest: { name: null, phone: null, address: null }, cashier: 'Sample data', lines: lines.map((l) => ({ name: l.d.name, variant: l.variant, addons: [], unitPaise: l.unit, quantity: l.quantity })) };
      const inv = (await t.query(`INSERT INTO invoices(organization_id,outlet_id,check_id,operation_id,number,business_date,snapshot,subtotal_paise,discount_paise,cgst_paise,sgst_paise,round_off_paise,total_paise,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,0,$9,$10,$11,$12,$13::timestamp AT TIME ZONE $14) RETURNING id`,
        [...at, check, `sample-bill-${String(n).padStart(6, '0')}`, `SAMPLE/${n}`, day, JSON.stringify(snapshot), tot.subtotal, tot.cgst, tot.sgst, tot.roundOff, tot.total, when, outlet.timezone])).rows[0].id;
      await t.query('INSERT INTO payments(organization_id,outlet_id,invoice_id,mode,amount_paise) VALUES($1,$2,$3,$4,$5)', [...at, inv, n % 3 ? 'upi' : 'cash', tot.total]);
    };
    for (let ago = 28; ago >= 1; ago--) {
      const day = (await t.query(`SELECT ((now() AT TIME ZONE $1)::date-$2::int)::text AS d,extract(dow FROM (now() AT TIME ZONE $1)::date-$2::int)::int AS w`, [outlet.timezone, ago])).rows[0];
      for (let b = 0; b < (day.w === 0 || day.w === 6 ? 9 : 5) + (ago % 2); b++) await bill(day.d, `${day.d} ${[12, 13, 14, 19, 20, 20, 21, 21, 22, 13][b]}:${10 + (((n + 1) * 7) % 45)}`, b, b + 1);
    }
    if (sample.today) for (let b = 0; b < 6; b++) {
      // Never earlier than midnight, so these always count as today.
      const at = (await t.query(`SELECT to_char(x,'YYYY-MM-DD') AS d,to_char(x,'YYYY-MM-DD HH24:MI:SS') AS w FROM (SELECT greatest(date_trunc('day',now() AT TIME ZONE $1),(now() AT TIME ZONE $1)-make_interval(mins=>$2::int)) AS x) y`, [outlet.timezone, (6 - b) * 24])).rows[0];
      await bill(at.d, at.w, b, await nextNumber({ t, org, outlet, userId: null }, 'kot:' + at.d));
    }
  });
}

export async function seedDemo(db: Db): Promise<boolean> {
  await db.query(`INSERT INTO users(email,full_name,password_hash,is_platform_admin) VALUES('admin@bloom.test','TableBloom team',$1,true) ON CONFLICT DO NOTHING`, [await hashPassword(DEMO_PASSWORD)]);
  if ((await db.query(`SELECT 1 FROM users WHERE email='owner@bloom.test'`)).rowCount) { await seedGrowth(db, LOCAL); return false; }
  await buildSample(db, LOCAL);
  return true;
}

/** `created` runs as soon as the restaurant exists, so a caller can find it again if a later step fails. */
export async function buildSample(db: Db, sample: Sample, created?: (org: string) => Promise<unknown>) {
  const { organizationId: org, outletId } = await createRestaurant(db, '00000000-0000-0000-0000-000000000000', { name: 'Bloom Bistro', city: 'Jaipur', slug: sample.slug, ownerName: 'Asha', ownerEmail: sample.email('owner'), password: sample.password, tables: 12, plan: sample.plan });
  await created?.(org);
  const hash = await hashPassword(sample.password);
  await scoped(db, { userId: '', orgId: org }, async (t) => {
    const outlet = (await t.query(`UPDATE outlets SET address='12 Sample Road, Jaipur',bill_prefix='BB' WHERE id=$1 RETURNING *`, [outletId])).rows[0];
    for (let i = 13; i <= 20; i++) await addTable({ t, org, outlet, userId: null }, String(i), 'Terrace', 4);
    const cats = new Map<string, string>(), items = new Map<string, string>(), stock = new Map<string, string>();
    for (const [cat, name, price, station, type, sizes] of MENU) {
      if (!cats.has(cat)) cats.set(cat, (await t.query('INSERT INTO menu_categories(organization_id,outlet_id,name,position) VALUES($1,$2,$3,$4) RETURNING id', [org, outletId, cat, cats.size])).rows[0].id);
      items.set(name, (await t.query('INSERT INTO menu_items(organization_id,outlet_id,category_id,name,food_type,price_paise,station,variants) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
        [org, outletId, cats.get(cat), name, type, price * 100, station, JSON.stringify((sizes ?? []).map(([n, p]) => ({ name: n, pricePaise: p * 100 })))])).rows[0].id);
    }
    for (const [name, unit, quantity, low] of STOCK) {
      stock.set(name, (await t.query('INSERT INTO ingredients(organization_id,outlet_id,name,unit,low_level) VALUES($1,$2,$3,$4,$5) RETURNING id', [org, outletId, name, unit, low])).rows[0].id);
      await t.query(`INSERT INTO stock_movements(organization_id,outlet_id,ingredient_id,kind,quantity,note) VALUES($1,$2,$3,'count',$4,'Opening stock')`, [org, outletId, stock.get(name), quantity]);
    }
    for (const [dish, r] of Object.entries(RECIPES)) for (const [i, q] of Object.entries(r)) await t.query('INSERT INTO recipes VALUES($1,$2,$3,$4,$5)', [org, outletId, items.get(dish), stock.get(i), q]);
    for (const [role, name] of SAMPLE_STAFF) {
      const u = (await t.query('INSERT INTO users(email,full_name,password_hash) VALUES($1,$2,$3) RETURNING id', [sample.email(role), name, hash])).rows[0].id;
      const m = (await t.query('INSERT INTO memberships(organization_id,user_id,role) VALUES($1,$2,$3) RETURNING id', [org, u, role])).rows[0].id;
      await t.query('INSERT INTO membership_outlets VALUES($1,$2,$3)', [org, m, outletId]);
    }
  });
  await seedGrowth(db, sample);
  return { org, outletId };
}
