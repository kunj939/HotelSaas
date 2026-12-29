// Creating a restaurant, its menu, tables, staff and settings.
import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ROLES, TRIAL_DAYS } from '@tablebloom/shared';
import { type Db, scoped } from './db';
import { audit, type Ctx, event, needsFeature, outletRoutes, parse, type Scope, text, uuid } from './http';
import { usePayment } from './payments';
import { TODAY } from './plans';
import { ApiError, hashPassword } from './security';
import { staffWork } from './staff';

const paise = z.number().int().min(0).max(10_000_000);
const option = z.object({ name: text('an option name', 60), pricePaise: paise });
const unique = (list: { name: string }[]) => new Set(list.map((o) => o.name)).size === list.length;
const itemSchema = z.object({
  id: uuid.optional(), categoryId: uuid, name: text('a dish name', 120), description: z.string().trim().max(400).default(''),
  foodType: z.enum(['veg', 'nonveg', 'egg']), pricePaise: paise, station: text('a kitchen station', 40), available: z.boolean().default(true),
  variants: z.array(option).max(10).refine(unique, 'Use each size name once').default([]),
  addons: z.array(option).max(20).refine(unique, 'Use each add-on name once').default([]),
});
const importRow = z.object({
  category: text('a category', 80), name: text('a dish name', 120), price: z.coerce.number('Enter a price').positive('Enter a price above 0').max(100_000),
  type: z.string().trim().toLowerCase().default('veg').transform((v) => v.replace(/[^a-z]/g, '') || 'veg').pipe(z.enum(['veg', 'nonveg', 'egg'], 'Use veg, nonveg or egg')),
  station: z.string().trim().max(40).default('').transform((v) => v || 'Main kitchen'),
});
export const newPassword = z.string().min(10, 'Use a password of at least 10 characters').max(72);
const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email'));

const MENU_ITEM = `id, category_id AS "categoryId", name, description, food_type AS "foodType", price_paise AS "pricePaise", variants, addons, station, available, photo_id AS photo`;
export async function readMenu(c: Scope, availableOnly = false) {
  const categories = (await c.t.query('SELECT id,name FROM menu_categories WHERE outlet_id=$1 ORDER BY position,name', [c.outlet.id])).rows;
  const items = (await c.t.query(`SELECT ${MENU_ITEM} FROM menu_items WHERE outlet_id=$1 AND archived_at IS NULL ${availableOnly ? 'AND available' : ''} ORDER BY name`, [c.outlet.id])).rows;
  return { categories, items };
}

export async function addTable(c: Scope, name: string, floor: string, seats: number) {
  const { id } = (await c.t.query('INSERT INTO restaurant_tables(organization_id,outlet_id,name,floor,seats) VALUES($1,$2,$3,$4,$5) RETURNING id', [c.org, c.outlet.id, name, floor, seats])).rows[0];
  await c.t.query('INSERT INTO qr_codes(token,organization_id,outlet_id,table_id) VALUES($1,$2,$3,$4)', [randomBytes(18).toString('base64url'), c.org, c.outlet.id, id]);
}

const restaurantSchema = z.object({
  name: text('a restaurant name', 120), city: text('a city', 80), slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use small letters, numbers and hyphens').max(90),
  ownerName: text('the owner’s name', 80), ownerEmail: email, password: newPassword, tables: z.number().int().min(0).max(200).default(10), plan: z.enum(['basic', 'growth', 'premium']).default('basic'),
  /** A checked UPI payment. It decides the plan and starts a paid subscription, which runs after the free days. */
  paymentId: uuid.optional(),
});
export async function createRestaurant(db: Db, actorId: string, input: z.input<typeof restaurantSchema>) {
  const b = parse(restaurantSchema, input);
  const hash = await hashPassword(b.password);
  const orgId = (await db.query('SELECT gen_random_uuid() AS id')).rows[0].id as string;
  return scoped(db, { userId: actorId, orgId }, async (t) => {
    await t.query('INSERT INTO organizations(id,name) VALUES($1,$2)', [orgId, b.name]);
    const outlet = (await t.query('INSERT INTO outlets(organization_id,slug,name,city) VALUES($1,$2,$3,$4) RETURNING *', [orgId, b.slug, b.name, b.city])).rows[0];
    const user = (await t.query('INSERT INTO users(email,full_name,password_hash) VALUES($1,$2,$3) RETURNING id', [b.ownerEmail, b.ownerName, hash])).rows[0];
    await t.query(`INSERT INTO memberships(organization_id,user_id,role,all_outlets) VALUES($1,$2,'owner',true)`, [orgId, user.id]);
    await t.query(`INSERT INTO subscriptions(organization_id,outlet_id,plan_code,status,agreed_monthly_paise,current_period_end) SELECT $1,$2,code,'trial',monthly_paise,${TODAY}+$4::int FROM plans WHERE code=$3`, [orgId, outlet.id, b.plan, TRIAL_DAYS]);
    if (b.paymentId) {
      const p = await usePayment(t, b.paymentId, orgId, actorId);
      await t.query(`UPDATE subscriptions SET plan_code=$2,status='active',agreed_monthly_paise=$3,current_period_end=(current_period_end+make_interval(months=>$4::int))::date WHERE outlet_id=$1`, [outlet.id, p.plan, Math.round(p.amountPaise / p.months), p.months]);
    }
    const c: Scope = { t, org: orgId, outlet, userId: user.id };
    for (let i = 1; i <= b.tables; i++) await addTable(c, String(i), 'Main floor', 4);
    await audit(c, 'restaurant.create', { slug: b.slug });
    return { organizationId: orgId, outletId: outlet.id as string };
  }).catch((e: { code?: string }) => { throw e.code === '23505' ? new ApiError(409, 'That menu address or owner email is already used.') : e; });
}

const clash = (message: string) => (e: { code?: string }) => { throw e.code === '23505' ? new ApiError(409, message) : e; };

export function setupRoutes(app: FastifyInstance, db: Db) {
  const on = outletRoutes(app, db);

  on('GET', '/menu', null, null, (c) => readMenu(c));
  on('POST', '/menu/categories', 'manage', z.object({ name: text('a category name', 80) }), async (c) =>
    (await c.t.query(`INSERT INTO menu_categories(organization_id,outlet_id,name,position) SELECT $1,$2,$3,coalesce(max(position),0)+1 FROM menu_categories WHERE outlet_id=$2 RETURNING id`, [c.org, c.outlet.id, c.body.name]).catch(clash('That category already exists.'))).rows[0]);
  on('POST', '/menu/items', 'manage', itemSchema, async (c) => {
    const b = c.body;
    if (!(await c.t.query('SELECT 1 FROM menu_categories WHERE id=$1 AND outlet_id=$2', [b.categoryId, c.outlet.id])).rowCount) throw new ApiError(400, 'Choose a category');
    const v = [c.outlet.id, b.categoryId, b.name, b.description, b.foodType, b.pricePaise, b.station, b.available, JSON.stringify(b.variants), JSON.stringify(b.addons)];
    const { rows } = b.id
      ? await c.t.query('UPDATE menu_items SET category_id=$2,name=$3,description=$4,food_type=$5,price_paise=$6,station=$7,available=$8,variants=$9,addons=$10 WHERE outlet_id=$1 AND id=$11 AND archived_at IS NULL RETURNING id', [...v, b.id])
      : await c.t.query('INSERT INTO menu_items(outlet_id,category_id,name,description,food_type,price_paise,station,available,variants,addons,organization_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id', [...v, c.org]);
    if (!rows[0]) throw new ApiError(404, 'Dish not found');
    await audit(c, 'menu.save', { item: rows[0].id, pricePaise: b.pricePaise });
    await event(c, 'menu.changed', rows[0].id);
    return rows[0];
  });
  on('POST', '/menu/items/:id/available', 'order', z.object({ available: z.boolean() }), async (c) => {
    const { rowCount } = await c.t.query('UPDATE menu_items SET available=$3 WHERE outlet_id=$1 AND id=$2 AND available<>$3', [c.outlet.id, c.params.id, c.body.available]);
    // The other screens load the menu again, and Service Pulse knows since when the dish is sold out.
    if (rowCount) await event(c, c.body.available ? 'menu.available' : 'menu.soldout', c.params.id);
    return { ok: true };
  });
  on('POST', '/menu/items/:id/archive', 'manage', null, async (c) => {
    await c.t.query('UPDATE menu_items SET archived_at=now() WHERE outlet_id=$1 AND id=$2', [c.outlet.id, c.params.id]);
    await audit(c, 'menu.archive', { item: c.params.id });
    await event(c, 'menu.changed', c.params.id);
    return { ok: true };
  });
  // Every row is checked first. Nothing is saved unless all of them are valid.
  on('POST', '/menu/import', 'manage', z.object({ rows: z.array(z.record(z.string(), z.unknown())).min(1, 'The file has no dishes').max(1000, 'Import up to 1000 dishes at a time') }), async (c) => {
    const errors: Record<string, string> = {}, good: z.output<typeof importRow>[] = [];
    c.body.rows.forEach((row, i) => {
      const r = importRow.safeParse(row);
      if (r.success) good.push(r.data); else errors[`Row ${i + 2}`] = r.error.issues.map((x) => x.message).join(', ');
    });
    if (Object.keys(errors).length) throw new ApiError(400, `${Object.keys(errors).length} rows need fixing. Nothing was imported.`, errors);
    const ids = new Map<string, string>();
    for (const name of new Set(good.map((r) => r.category))) {
      ids.set(name, (await c.t.query(`INSERT INTO menu_categories(organization_id,outlet_id,name,position) SELECT $1,$2,$3,coalesce(max(position),0)+1 FROM menu_categories WHERE outlet_id=$2 ON CONFLICT (outlet_id,name) DO UPDATE SET name=excluded.name RETURNING id`, [c.org, c.outlet.id, name])).rows[0].id);
    }
    for (const r of good) await c.t.query('INSERT INTO menu_items(organization_id,outlet_id,category_id,name,food_type,price_paise,station) VALUES($1,$2,$3,$4,$5,$6,$7)', [c.org, c.outlet.id, ids.get(r.category), r.name, r.type, Math.round(r.price * 100), r.station]);
    await audit(c, 'menu.import', { count: good.length });
    await event(c, 'menu.changed');
    return { imported: good.length };
  });

  on('GET', '/tables', null, null, async (c) => ({
    tables: (await c.t.query(`SELECT t.id,t.name,t.floor,t.seats,q.token FROM restaurant_tables t JOIN qr_codes q ON q.table_id=t.id WHERE t.outlet_id=$1 AND t.archived_at IS NULL ORDER BY t.floor, length(t.name), t.name`, [c.outlet.id])).rows,
  }));
  on('POST', '/tables', 'manage', z.object({ name: text('a table name', 20), floor: text('a floor', 40), seats: z.number().int().min(1).max(100) }), async (c) => {
    await addTable(c, c.body.name, c.body.floor, c.body.seats).catch(clash('That table name is already used.'));
    await event(c, 'tables'); return { ok: true };
  });
  on('POST', '/tables/:id/archive', 'manage', null, async (c) => {
    await c.t.query('SELECT 1 FROM restaurant_tables WHERE id=$1 AND outlet_id=$2 FOR UPDATE', [c.params.id, c.outlet.id]);
    if ((await c.t.query(`SELECT 1 FROM checks WHERE table_id=$1 AND status='open'`, [c.params.id])).rowCount) throw new ApiError(409, 'Settle this table first.');
    await c.t.query('UPDATE restaurant_tables SET archived_at=now() WHERE id=$1 AND outlet_id=$2', [c.params.id, c.outlet.id]);
    await event(c, 'tables'); return { ok: true };
  });
  // A new code makes every printed copy of the old one stop working.
  on('POST', '/tables/:id/new-code', 'manage', null, async (c) => {
    await c.t.query('UPDATE qr_codes SET token=$1,opened_at=NULL WHERE table_id=$2 AND outlet_id=$3', [randomBytes(18).toString('base64url'), c.params.id, c.outlet.id]);
    await audit(c, 'table.new-code', { table: c.params.id }); return { ok: true };
  });

  on('GET', '/settings', null, null, async ({ t, outlet: o }) => ({ design: o.design,
    // A restaurant that already bills guests needs no setup reminder.
    launched: (await t.query('SELECT launched_at IS NOT NULL OR EXISTS (SELECT 1 FROM invoices WHERE outlet_id=$1) AS yes FROM outlets WHERE id=$1', [o.id])).rows[0].yes,
     name: o.name, city: o.city, address: o.address, phone: o.phone, gstin: o.gstin, taxBp: o.tax_bp, qrOrdering: o.qr_ordering, billPrefix: o.bill_prefix, receiptMm: o.receipt_mm, loyaltyBp: o.loyalty_bp, timezone: o.timezone, plan: o.plan ?? 'basic' }));
  on('POST', '/settings', 'manage', z.object({
    name: text('a restaurant name', 120), address: z.string().trim().max(300), phone: z.string().trim().max(30),
    gstin: z.string().trim().toUpperCase().refine((v) => v === '' || /^[0-9]{2}[A-Z0-9]{13}$/.test(v), 'GSTIN must be 15 letters and numbers'),
    taxBp: z.number().int().min(0).max(2800), qrOrdering: z.boolean(), billPrefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,3}$/, 'Use 1 to 3 letters or numbers'), receiptMm: z.union([z.literal(58), z.literal(80)]),
  }), async (c) => {
    const b = c.body;
    await c.t.query('UPDATE outlets SET name=$2,address=$3,phone=$4,gstin=$5,tax_bp=$6,qr_ordering=$7,bill_prefix=$8,receipt_mm=$9 WHERE id=$1', [c.outlet.id, b.name, b.address || null, b.phone || null, b.gstin || null, b.taxBp, b.qrOrdering, b.billPrefix, b.receiptMm]);
    await audit(c, 'settings.save', { taxBp: b.taxBp }); return { ok: true };
  });

  on('GET', '/staff', 'manage', null, async (c) => ({
    staff: (await c.t.query(`SELECT m.id,u.full_name AS name,u.email,m.role,m.user_id=$2 AS "isYou",
      (SELECT max(s.created_at) FROM sessions s WHERE s.user_id=u.id AND s.expires_at>now()) AS "lastSignIn" FROM memberships m JOIN users u ON u.id=m.user_id
      WHERE m.organization_id=$1 AND (m.all_outlets OR EXISTS (SELECT 1 FROM membership_outlets x WHERE x.membership_id=m.id AND x.outlet_id=$3)) ORDER BY u.full_name`, [c.org, c.userId, c.outlet.id])).rows,
  }));
  on('POST', '/staff', 'manage', z.object({ name: text('a name', 80), email, password: newPassword, role: z.enum(ROLES) }), async (c) => {
    const b = c.body;
    if (['owner', 'manager'].includes(b.role) && c.role !== 'owner') throw new ApiError(403, 'Only an owner can add an owner or manager.');
    if (b.role === 'captain') needsFeature(c.outlet, 'captain_ordering');
    const u = (await c.t.query('INSERT INTO users(email,full_name,password_hash) VALUES($1,$2,$3) RETURNING id', [b.email, b.name, await hashPassword(b.password)]).catch(clash('That email already has a TableBloom login.'))).rows[0];
    const m = (await c.t.query('INSERT INTO memberships(organization_id,user_id,role,all_outlets) VALUES($1,$2,$3,$4) RETURNING id', [c.org, u.id, b.role, b.role === 'owner'])).rows[0];
    if (b.role !== 'owner') await c.t.query('INSERT INTO membership_outlets VALUES($1,$2,$3)', [c.org, m.id, c.outlet.id]);
    await audit(c, 'staff.add', { user: u.id, role: b.role }); return { ok: true };
  });
  on('GET', '/staff/:id/work', 'manage', null, async (c) => staffWork(c, await staffMember(c)));
  on('POST', '/staff/:id/remove', 'manage', null, async (c) => {
    const m = await staffMember(c);
    await c.t.query('DELETE FROM memberships WHERE id=$1 AND organization_id=$2', [m.id, c.org]);
    await c.t.query('DELETE FROM sessions WHERE user_id=$1', [m.user_id]);
    await audit(c, 'staff.remove', { user: m.user_id }); return { ok: true };
  });
  on('POST', '/staff/:id/password', 'manage', z.object({ password: newPassword }), async (c) => {
    const m = await staffMember(c);
    await c.t.query('UPDATE users SET password_hash=$2 WHERE id=$1', [m.user_id, await hashPassword(c.body.password)]);
    await c.t.query('DELETE FROM sessions WHERE user_id=$1', [m.user_id]);
    await audit(c, 'staff.password', { user: m.user_id }); return { ok: true };
  });
}

/** The staff member in the address, if the caller may manage them. */
async function staffMember(c: Ctx): Promise<{ id: string; user_id: string; role: string }> {
  const m = (await c.t.query(`SELECT m.* FROM memberships m WHERE m.id=$1 AND m.organization_id=$2
    AND (m.all_outlets OR EXISTS (SELECT 1 FROM membership_outlets x WHERE x.membership_id=m.id AND x.outlet_id=$3))`, [c.params.id, c.org, c.outlet.id])).rows[0];
  if (!m) throw new ApiError(404, 'Not found');
  if (m.user_id === c.userId) throw new ApiError(400, 'Use Account to change your own login.');
  if (['owner', 'manager'].includes(m.role) && c.role !== 'owner') throw new ApiError(403, 'Only an owner can change an owner or manager.');
  return m;
}
