// Live service: orders, kitchen, billing, and what guests do from the table QR code.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { type BillTotals, billTotals, can, MAX_STAFF_DISCOUNT_PERCENT, normaliseMobile, PAY_MODES } from '@tablebloom/shared';
import { canSendBills, sendBill } from './alert';
import type { Config } from './config';
import { type Db, tx } from './db';
import { isDemo } from './demo';
import { allows, needsFeature, audit, businessDate, type Ctx, event, nextNumber, operationId, outletRoutes, parse, type Scope, text, uuid } from './http';
import { ApiError, rateLimit } from './security';
import { readMenu } from './setup';

const line = z.object({ itemId: uuid, quantity: z.number().int().min(1).max(50), variant: z.string().max(60).default(''), addons: z.array(z.string().max(60)).max(20).default([]) });
const lines = z.array(line).min(1, 'Add at least one dish').max(60);
const mobile = z.string().max(30).transform(normaliseMobile).refine((v) => v === '' || /^[6-9]\d{9}$/.test(v), 'Enter a 10-digit mobile number');
const guest = z.object({ name: z.string().trim().max(80).default(''), phone: mobile.default(''), address: z.string().trim().max(300).default('') });

type OrderInput = {
  operationId: string; lines: z.output<typeof lines>; note: string; source: 'staff' | 'qr';
  checkId?: string; tableId?: string; channel: 'dine_in' | 'takeaway' | 'delivery'; guest?: z.output<typeof guest>;
};
type Option = { name: string; pricePaise: number };

export async function placeOrder(c: Scope, o: OrderInput) {
  // Repeats of one request queue here, so the second finds the first order instead of making another.
  await c.t.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [c.outlet.id + o.operationId]);
  const before = (await c.t.query(`SELECT id,check_id AS "checkId",kot_no AS "kotNo",status FROM orders WHERE outlet_id=$1 AND operation_id=$2`, [c.outlet.id, o.operationId])).rows[0];
  if (before) {
    // The first attempt may have arrived although its reply was lost. If the cart changed since, dropping the changes silently would lose dishes.
    const key = (l: { itemId: string; quantity: number; variant: string; addons: string[] }) => [l.itemId, l.quantity, l.variant, ...[...new Set(l.addons)].sort()].join('|');
    const saved = (await c.t.query('SELECT menu_item_id AS "itemId",quantity,variant,addons FROM order_items WHERE order_id=$1', [before.id])).rows;
    if (saved.map(key).sort().join('\n') !== o.lines.map(key).sort().join('\n')) throw new ApiError(409, `An earlier version of this order was already received as number ${before.kotNo}. Check it, then send only what is missing.`, { orderId: before.id });
    return { ...before, duplicate: true };
  }

  const menu = new Map((await c.t.query('SELECT * FROM menu_items WHERE outlet_id=$1 AND id=ANY($2::uuid[]) AND available AND archived_at IS NULL', [c.outlet.id, o.lines.map((l) => l.itemId)])).rows.map((m) => [m.id, m]));
  const priced = o.lines.map((l) => {
    const m = menu.get(l.itemId);
    if (!m) throw new ApiError(409, 'A dish in this order is no longer available. Refresh the menu.');
    let unit: number = m.price_paise;
    if (m.variants.length) {
      const v = (m.variants as Option[]).find((x) => x.name === l.variant);
      if (!v) throw new ApiError(400, `Choose a size for ${m.name}`);
      unit = v.pricePaise;
    } else if (l.variant) throw new ApiError(400, `${m.name} has no sizes`);
    const addons = [...new Set(l.addons)].map((n) => (m.addons as Option[]).find((x) => x.name === n) ?? (() => { throw new ApiError(400, `${n} is not available with ${m.name}`); })());
    return { m, l, unit: unit + addons.reduce((n, a) => n + a.pricePaise, 0), addons: addons.map((a) => a.name) };
  });

  const check = await openCheck(c, o);
  const kot = await nextNumber(c, 'kot:' + (await businessDate(c)));
  const order = (await c.t.query(
    `INSERT INTO orders(organization_id,outlet_id,check_id,operation_id,kot_no,source,status,note,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,check_id AS "checkId",kot_no AS "kotNo",status`,
    [c.org, c.outlet.id, check, o.operationId, kot, o.source, o.source === 'qr' ? 'pending' : 'accepted', o.note, c.userId])).rows[0];
  for (const [i, p] of priced.entries()) {
    await c.t.query('INSERT INTO order_items(organization_id,outlet_id,order_id,menu_item_id,name,variant,addons,station,quantity,unit_paise,position) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [c.org, c.outlet.id, order.id, p.m.id, p.m.name, p.l.variant, JSON.stringify(p.addons), p.m.station, p.l.quantity, p.unit, i]);
  }
  await event(c, 'order.new', order.id);
  return order;
}

async function openCheck(c: Scope, o: OrderInput): Promise<string> {
  if (o.checkId) {
    const row = (await c.t.query(`SELECT id FROM checks WHERE id=$1 AND outlet_id=$2 AND status='open' FOR UPDATE`, [o.checkId, c.outlet.id])).rows[0];
    if (!row) throw new ApiError(409, 'This bill is already closed. Refresh and start a new order.');
    return row.id;
  }
  if (o.tableId) {
    // Holding the table row stops two people opening two bills for it at once.
    if (!(await c.t.query('SELECT 1 FROM restaurant_tables WHERE id=$1 AND outlet_id=$2 AND archived_at IS NULL FOR UPDATE', [o.tableId, c.outlet.id])).rowCount) throw new ApiError(404, 'Table not found');
    const row = (await c.t.query(`SELECT id FROM checks WHERE table_id=$1 AND status='open' FOR UPDATE`, [o.tableId])).rows[0];
    if (row) return row.id;
  }
  const g = o.guest;
  if (o.channel === 'dine_in' && !o.tableId) throw new ApiError(400, 'Choose a table');
  if (o.channel === 'delivery' && !(g?.phone && g.address)) throw new ApiError(400, 'Enter a mobile number and address for delivery');
  return (await c.t.query('INSERT INTO checks(organization_id,outlet_id,table_id,channel,guest_name,guest_phone,address) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',
    [c.org, c.outlet.id, o.tableId ?? null, o.channel, g?.name || null, g?.phone || null, g?.address || null])).rows[0].id;
}

const FROM = { preparing: ['new'], ready: ['new', 'preparing'], served: ['new', 'preparing', 'ready'] } as const;

/** Moves an order's dishes forward. Ingredients leave stock once, when a dish first leaves "new". */
async function advance(c: Scope, orderId: string, station: string | null, to: keyof typeof FROM, readyOnly = false) {
  const items = (await c.t.query(
    `SELECT i.id,i.status FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.id=$1 AND o.outlet_id=$2 AND o.status='accepted' AND ($3::text IS NULL OR i.station=$3) AND i.status=ANY($4) FOR UPDATE OF i`,
    [orderId, c.outlet.id, station, readyOnly ? ['ready'] : FROM[to]])).rows;
  if (!items.length) throw new ApiError(409, 'This ticket has already moved on.');
  await c.t.query('UPDATE order_items SET status=$2 WHERE id=ANY($1::uuid[])', [items.map((i) => i.id), to]);
  if (allows(c.outlet, 'advanced_inventory')) await c.t.query(
    `INSERT INTO stock_movements(organization_id,outlet_id,ingredient_id,kind,quantity,order_item_id,user_id)
     SELECT $1,$2,r.ingredient_id,'used',-(r.quantity*i.quantity),i.id,$4 FROM order_items i JOIN recipes r ON r.menu_item_id=i.menu_item_id WHERE i.id=ANY($3::uuid[]) AND NOT EXISTS (SELECT 1 FROM orders o JOIN checks k ON k.id=o.check_id WHERE o.id=i.order_id AND k.practice)
     ON CONFLICT (order_item_id,ingredient_id) DO NOTHING`, [c.org, c.outlet.id, items.filter((i) => i.status === 'new').map((i) => i.id), c.userId]);
  await event(c, `kitchen.${to}`, orderId);
}

/** Closes a visit that has nothing left to bill, so its table is free again. */
async function releaseIfEmpty(c: Scope, checkId: string) {
  await c.t.query(`UPDATE checks SET status='void',closed_at=now() WHERE id=$1 AND status='open' AND NOT EXISTS (
    SELECT 1 FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.check_id=$1 AND o.status<>'rejected' AND i.status<>'cancelled')`, [checkId]);
}

const INVOICE = `id,number,business_date::text AS "date",created_at AS "createdAt",snapshot,subtotal_paise AS subtotal,discount_paise AS discount,cgst_paise AS cgst,sgst_paise AS sgst,
  round_off_paise AS "roundOff",total_paise AS total,status,cancel_reason AS "cancelReason",offline_ref AS "offlineRef",
  (SELECT coalesce(json_agg(json_build_object('mode',p.mode,'amount',p.amount_paise) ORDER BY p.created_at,p.id),'[]') FROM payments p WHERE p.invoice_id=invoices.id) AS payments`;

interface Issue {
  check: { id: string; table_id: string | null; table_name: string | null; channel: string; address: string | null };
  items: { name: string; variant: string; addons: string[]; unitPaise: number; quantity: number }[];
  t: BillTotals; points: number; payments: { mode: string; amountPaise: number }[]; name: string | null; phone: string | null;
  operationId: string; date: string; offline?: { ref: string; at: string };
}
/** Numbers and stores a bill, its payments and the customer's points, and closes the visit. */
async function issue(c: Ctx, b: Issue) {
  const o = c.outlet, t = b.t, at = b.offline?.at ?? null;
  let customer: string | undefined, loyalty: { earned: number; used: number; balance: number } | undefined;
  if (b.points && !(b.phone && o.loyalty_bp)) throw new ApiError(400, 'Enter the guest’s mobile number to use points.');
  if (b.phone) {
    // This also locks the customer, so the same points cannot be used on two bills at once.
    customer = (await c.t.query(`INSERT INTO customers(organization_id,outlet_id,phone,name,spent_paise,last_visit) VALUES($1,$2,$3,$4,$5,coalesce($6::timestamptz,now())) ON CONFLICT (outlet_id,phone) DO UPDATE SET
      name=coalesce(excluded.name,customers.name),visits=customers.visits+1,spent_paise=customers.spent_paise+excluded.spent_paise,last_visit=greatest(customers.last_visit,excluded.last_visit) RETURNING id`, [c.org, o.id, b.phone, b.name || null, t.total, at])).rows[0].id;
    if (o.loyalty_bp) {
      const have = (await c.t.query('SELECT coalesce(sum(points),0)::int AS n FROM loyalty_transactions WHERE customer_id=$1', [customer])).rows[0].n;
      if (b.points > have) throw new ApiError(409, `This guest has ${Math.max(0, have)} points.`);
      const earned = Math.floor((t.taxable * o.loyalty_bp) / 1_000_000);
      loyalty = { earned, used: b.points, balance: have - b.points + earned };
    }
  }
  const [y, m] = b.date.split('-').map(Number) as [number, number];
  const fy = m >= 4 ? y : y - 1; // Indian financial year starts on 1 April
  const series = `${String(fy).slice(2)}-${String(fy + 1).slice(2)}`;
  const number = `${o.bill_prefix}/${series}/${String(await nextNumber(c, 'bill:' + series)).padStart(5, '0')}`;
  const snapshot = { restaurant: { name: o.name, address: o.address, phone: o.phone, gstin: o.gstin }, taxBp: o.tax_bp, table: b.check.table_name, channel: b.check.channel, guest: { name: b.name, phone: b.phone, address: b.check.address }, cashier: c.user.fullName, lines: b.items, loyalty };
  const { id } = (await c.t.query(
    `INSERT INTO invoices(organization_id,outlet_id,check_id,operation_id,number,business_date,snapshot,subtotal_paise,discount_paise,cgst_paise,sgst_paise,round_off_paise,total_paise,created_by,offline_ref,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,coalesce($16::timestamptz,now())) RETURNING id`,
    [c.org, o.id, b.check.id, b.operationId, number, b.date, JSON.stringify(snapshot), t.subtotal, t.discount, t.cgst, t.sgst, t.roundOff, t.total, c.userId, b.offline?.ref ?? null, at])).rows[0];
  for (const p of b.payments) await c.t.query('INSERT INTO payments(organization_id,outlet_id,invoice_id,mode,amount_paise) VALUES($1,$2,$3,$4,$5)', [c.org, o.id, id, p.mode, p.amountPaise]);
  if (loyalty) for (const [kind, points] of [['earned', loyalty.earned], ['used', -loyalty.used]] as const) if (points) await c.t.query('INSERT INTO loyalty_transactions(organization_id,outlet_id,customer_id,invoice_id,kind,points) VALUES($1,$2,$3,$4,$5,$6)', [c.org, o.id, customer, id, kind, points]);
  await c.t.query(`UPDATE checks SET status='closed',closed_at=now(),guest_name=$2,guest_phone=$3 WHERE id=$1`, [b.check.id, b.name, b.phone]);
  if (b.check.table_id) await c.t.query('UPDATE restaurant_tables SET assist=NULL WHERE id=$1', [b.check.table_id]);
  await audit(c, 'invoice.issue', { number, total: t.total, discount: t.discount, offline: b.offline?.ref });
  await event(c, 'check.settled', b.check.id);
  return (await c.t.query(`SELECT ${INVOICE} FROM invoices WHERE id=$1`, [id])).rows[0];
}

export function serviceRoutes(app: FastifyInstance, db: Db, cfg: Config) {
  const on = outletRoutes(app, db);

  // One full snapshot rather than a stream of changes: a screen that was offline is correct after a single request.
  on('GET', '/live', null, null, async (c) => {
    const version = (await c.t.query('SELECT coalesce(max(id),0)::text AS v FROM order_events WHERE outlet_id=$1', [c.outlet.id])).rows[0].v;
    if (c.query.since === version) return { version, changed: false };
    const q = (sql: string) => c.t.query(sql, [c.outlet.id]).then((r) => r.rows);
    // Changes when the menu does, so a screen knows to load it again.
    const menu = (await q(`SELECT coalesce((SELECT id FROM order_events WHERE outlet_id=$1 AND type LIKE 'menu.%' ORDER BY id DESC LIMIT 1),0)::text AS v`))[0].v;
    const tables = await q(`SELECT id,name,floor,seats,assist,CASE WHEN assist IS NOT NULL THEN (SELECT max(v.at) FROM order_events v WHERE v.outlet_id=$1 AND v.ref=restaurant_tables.id AND v.type='table.assist') END AS "assistAt" FROM restaurant_tables WHERE outlet_id=$1 AND archived_at IS NULL ORDER BY floor,length(name),name`);
    const checks = await q(`SELECT c.id,c.table_id AS "tableId",t.name AS "tableName",c.channel,c.guest_name AS "guestName",c.guest_phone AS "guestPhone",c.address,c.opened_at AS "openedAt",c.status,c.practice
      FROM checks c LEFT JOIN restaurant_tables t ON t.id=c.table_id WHERE c.outlet_id=$1 AND (c.status='open' OR EXISTS (
        SELECT 1 FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.check_id=c.id AND o.status='accepted' AND o.created_at>now()-interval '1 day' AND i.status IN ('new','preparing','ready')))`);
    const orders = (await c.t.query(`SELECT o.id,o.check_id AS "checkId",o.kot_no AS "kotNo",o.source,o.status,o.note,o.created_at AS "createdAt",e.accepted AS "acceptedAt",e.ready AS "readyAt",e.served AS "servedAt",u.full_name AS "by",
        (SELECT json_agg(json_build_object('id',i.id,'name',i.name,'variant',i.variant,'addons',i.addons,'station',i.station,'quantity',i.quantity,'unitPaise',i.unit_paise,'status',i.status) ORDER BY i.position) FROM order_items i WHERE i.order_id=o.id) AS items
      FROM orders o LEFT JOIN users u ON u.id=o.created_by
      CROSS JOIN LATERAL (SELECT min(at) FILTER (WHERE type='order.accepted') AS accepted,max(at) FILTER (WHERE type='kitchen.ready') AS ready,max(at) FILTER (WHERE type='kitchen.served') AS served FROM order_events v WHERE v.outlet_id=$1 AND v.ref=o.id) e
      WHERE o.outlet_id=$1 AND o.check_id=ANY($2::uuid[]) AND o.status<>'rejected' ORDER BY o.created_at,o.kot_no`, [c.outlet.id, checks.map((x) => x.id)])).rows;
    return { version, changed: true, now: new Date().toISOString(), menu, tables, checks, orders };
  });

  on('POST', '/orders', 'order', z.object({ operationId, checkId: uuid.optional(), tableId: uuid.optional(), channel: z.enum(['dine_in', 'takeaway', 'delivery']), guest: guest.optional(), lines, note: z.string().trim().max(300).default('') }),
    (c) => placeOrder(c, { ...c.body, source: 'staff' }));
  on('POST', '/orders/:id/decide', 'order', z.object({ accept: z.boolean() }), async (c) => {
    const o = (await c.t.query(`UPDATE orders SET status=$3 WHERE id=$1 AND outlet_id=$2 AND status='pending' RETURNING check_id`, [c.params.id, c.outlet.id, c.body.accept ? 'accepted' : 'rejected'])).rows[0];
    if (!o) throw new ApiError(409, 'Someone has already answered this order.');
    if (!c.body.accept) await releaseIfEmpty(c, o.check_id);
    await event(c, c.body.accept ? 'order.accepted' : 'order.rejected', c.params.id); return { ok: true };
  });
  on('POST', '/orders/:id/advance', null, z.object({ to: z.enum(['preparing', 'ready', 'served']), station: z.string().max(40).nullable().default(null),
    /** Leaves dishes that are still cooking where they are. */ readyOnly: z.boolean().default(false) }), async (c) => {
    if (!can(c.role, 'kitchen') && !(c.body.to === 'served' && can(c.role, 'order'))) throw new ApiError(403, 'Your role does not allow this. Ask a manager.');
    await advance(c, c.params.id!, c.body.station, c.body.to, c.body.readyOnly); return { ok: true };
  });
  on('POST', '/items/:id/cancel', 'order', z.object({ reason: text('a reason', 200) }), async (c) => {
    const i = (await c.t.query(`SELECT i.id,i.status,o.check_id FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.id=$1 AND i.outlet_id=$2`, [c.params.id, c.outlet.id])).rows[0];
    if (!i) throw new ApiError(404, 'Not found');
    if (!(await c.t.query(`SELECT 1 FROM checks WHERE id=$1 AND status='open' FOR UPDATE`, [i.check_id])).rowCount) throw new ApiError(409, 'This bill is already closed.');
    const row = (await c.t.query('SELECT status FROM order_items WHERE id=$1 FOR UPDATE', [i.id])).rows[0];
    if (row.status === 'cancelled') return { ok: true };
    if (row.status !== 'new' && !can(c.role, 'manage')) throw new ApiError(403, 'The kitchen has started this dish. A manager must cancel it.');
    // Food already started stays deducted from stock: it was used.
    await c.t.query(`UPDATE order_items SET status='cancelled',cancel_reason=$2 WHERE id=$1`, [i.id, c.body.reason]);
    await releaseIfEmpty(c, i.check_id);
    await audit(c, 'item.cancel', { item: i.id, was: row.status, reason: c.body.reason });
    await event(c, 'item.cancelled', i.id); return { ok: true };
  });
  on('POST', '/checks/:id/move', 'order', z.object({ tableId: uuid }), async (c) => {
    if (!(await c.t.query('SELECT 1 FROM restaurant_tables WHERE id=$1 AND outlet_id=$2 AND archived_at IS NULL FOR UPDATE', [c.body.tableId, c.outlet.id])).rowCount) throw new ApiError(404, 'Table not found');
    const from = (await c.t.query(`SELECT id,practice FROM checks WHERE id=$1 AND outlet_id=$2 AND status='open' AND channel='dine_in' FOR UPDATE`, [c.params.id, c.outlet.id])).rows[0];
    if (!from) throw new ApiError(409, 'This bill is already closed.');
    const target = (await c.t.query(`SELECT id,practice FROM checks WHERE table_id=$1 AND status='open' FOR UPDATE`, [c.body.tableId])).rows[0];
    if (target?.id === from.id) return { ok: true };
    if (target && target.practice !== from.practice) throw new ApiError(409, 'A practice order cannot share a bill with real guests.');
    if (target) { // Merge: both tables' orders end up on one bill.
      await c.t.query('UPDATE orders SET check_id=$2 WHERE check_id=$1', [from.id, target.id]);
      await c.t.query(`UPDATE checks SET status='void',closed_at=now() WHERE id=$1`, [from.id]);
    } else await c.t.query('UPDATE checks SET table_id=$2 WHERE id=$1', [from.id, c.body.tableId]);
    await audit(c, target ? 'check.merge' : 'check.move', { check: from.id, table: c.body.tableId });
    await event(c, 'check.moved', from.id); return { ok: true };
  });
  // Guests who have sat down but not ordered yet.
  on('POST', '/tables/:id/seat', 'order', null, async (c) => {
    if (!(await c.t.query('SELECT 1 FROM restaurant_tables WHERE id=$1 AND outlet_id=$2 AND archived_at IS NULL FOR UPDATE', [c.params.id, c.outlet.id])).rowCount) throw new ApiError(404, 'Table not found');
    if ((await c.t.query(`SELECT 1 FROM checks WHERE table_id=$1 AND status='open'`, [c.params.id])).rowCount) throw new ApiError(409, 'This table is already taken.');
    const { id } = (await c.t.query(`INSERT INTO checks(organization_id,outlet_id,table_id,channel) VALUES($1,$2,$3,'dine_in') RETURNING id`, [c.org, c.outlet.id, c.params.id])).rows[0];
    await event(c, 'table.seated', c.params.id); return { checkId: id };
  });
  on('POST', '/checks/:id/release', 'order', null, async (c) => {
    if (!(await c.t.query(`SELECT 1 FROM checks WHERE id=$1 AND outlet_id=$2 AND status='open' FOR UPDATE`, [c.params.id, c.outlet.id])).rowCount) throw new ApiError(409, 'This table is already free.');
    await releaseIfEmpty(c, c.params.id!);
    if ((await c.t.query(`SELECT 1 FROM checks WHERE id=$1 AND status='open'`, [c.params.id])).rowCount) throw new ApiError(409, 'This table has an order. Bill it, or cancel its dishes first.');
    await c.t.query('UPDATE restaurant_tables SET assist=NULL WHERE id=(SELECT table_id FROM checks WHERE id=$1)', [c.params.id]);
    await event(c, 'table.released', c.params.id); return { ok: true };
  });
  on('POST', '/tables/:id/assisted', 'order', null, async (c) => {
    await c.t.query('UPDATE restaurant_tables SET assist=NULL WHERE id=$1 AND outlet_id=$2', [c.params.id, c.outlet.id]);
    await event(c, 'table.assisted', c.params.id); return { ok: true };
  });

  on('POST', '/checks/:id/settle', 'bill', z.object({
    operationId, discountPaise: z.number().int().min(0), points: z.number().int().min(0).default(0), expectedTotalPaise: z.number().int().min(0),
    payments: z.array(z.object({ mode: z.enum(PAY_MODES), amountPaise: z.number().int().min(1) })).max(10), guest: guest.optional(),
  }), async (c) => {
    const b = c.body;
    const check = (await c.t.query(`SELECT c.*,t.name AS table_name FROM checks c LEFT JOIN restaurant_tables t ON t.id=c.table_id WHERE c.id=$1 AND c.outlet_id=$2 FOR UPDATE OF c`, [c.params.id, c.outlet.id])).rows[0];
    if (!check) throw new ApiError(404, 'Not found');
    if (check.status !== 'open' && !(check.practice && check.status === 'closed')) {
      const same = (await c.t.query(`SELECT ${INVOICE} FROM invoices WHERE check_id=$1 AND operation_id=$2`, [check.id, b.operationId])).rows[0];
      if (same) return { invoice: same, duplicate: true };
      throw new ApiError(409, 'This bill is already closed.');
    }
    if ((await c.t.query(`SELECT 1 FROM orders WHERE check_id=$1 AND status='pending'`, [check.id])).rowCount) throw new ApiError(409, 'Accept or reject the guest’s waiting order first.');
    const items = (await c.t.query(
      `SELECT i.name,i.variant,i.addons,i.unit_paise AS "unitPaise",sum(i.quantity)::int AS quantity FROM order_items i JOIN orders o ON o.id=i.order_id
       WHERE o.check_id=$1 AND o.status='accepted' AND i.status<>'cancelled' GROUP BY 1,2,3,4 ORDER BY min(o.created_at),1,2`, [check.id])).rows;
    if (!items.length) throw new ApiError(409, 'There is nothing to bill.');
    const subtotal = items.reduce((n, i) => n + i.unitPaise * i.quantity, 0);
    const off = b.discountPaise + b.points * 100; // one point is one rupee
    if (off > subtotal) throw new ApiError(400, 'The discount is more than the bill.');
    if (b.discountPaise * 100 > subtotal * MAX_STAFF_DISCOUNT_PERCENT && !can(c.role, 'manage')) throw new ApiError(403, `A manager must approve discounts above ${MAX_STAFF_DISCOUNT_PERCENT}%.`);
    const t = billTotals(subtotal, off, c.outlet.tax_bp);
    if (t.total !== b.expectedTotalPaise) throw new ApiError(409, 'The bill changed while you were billing. Check the new total and try again.');
    if (b.payments.reduce((n, p) => n + p.amountPaise, 0) !== t.total) throw new ApiError(400, 'Payments must add up to the bill total.');

    if (check.practice) {
      // The same checks as a real bill, and then nothing is stored: no number, payment, customer or points.
      if (b.points) throw new ApiError(400, 'Points cannot be used on a practice order.');
      if (check.status === 'open') {
        await c.t.query(`UPDATE checks SET status='closed',closed_at=now() WHERE id=$1`, [check.id]);
        await c.t.query('UPDATE restaurant_tables SET assist=NULL WHERE id=$1', [check.table_id]);
        await audit(c, 'practice.finish', { check: check.id }); await event(c, 'check.settled', check.id);
      }
      const o = c.outlet, { subtotal, discount, cgst, sgst, roundOff, total } = t;
      return { invoice: { id: check.id, number: 'PRACTICE', date: await businessDate(c), createdAt: new Date().toISOString(), subtotal, discount, cgst, sgst, roundOff, total, status: 'issued', cancelReason: null, offlineRef: null, practice: true,
        payments: b.payments.map((p) => ({ mode: p.mode, amount: p.amountPaise })),
        snapshot: { restaurant: { name: o.name, address: o.address, phone: o.phone, gstin: o.gstin }, taxBp: o.tax_bp, table: check.table_name, channel: check.channel, guest: { name: null, phone: null, address: null }, cashier: c.user.fullName, lines: items } } };
    }
    return { invoice: await issue(c, { check, items, t, points: b.points, payments: b.payments, name: b.guest?.name || check.guest_name, phone: b.guest?.phone || check.guest_phone, operationId: b.operationId, date: await businessDate(c) }) };
  });

  // A bill the cashier already made, printed and collected while offline. It must be stored as it happened, even if the menu has changed since.
  on('POST', '/offline-bills', 'bill', z.object({
    operationId, ref: z.string().regex(/^OFF-[A-Z0-9]{4}-\d{1,6}$/, 'Invalid offline number'), at: z.iso.datetime(), mode: z.enum(PAY_MODES), totalPaise: z.number().int().min(0), taxBp: z.number().int().min(0).max(2800), guest: guest.optional(),
    lines: z.array(line.extend({ unitPaise: z.number().int().min(0).max(10_000_000) })).min(1).max(60),
  }), async (c) => {
    const b = c.body;
    await c.t.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [c.outlet.id + b.operationId]);
    const before = (await c.t.query(`SELECT ${INVOICE} FROM invoices WHERE outlet_id=$1 AND operation_id=$2`, [c.outlet.id, b.operationId])).rows[0];
    if (before) return { invoice: before, duplicate: true };
    const age = Date.now() - Date.parse(b.at);
    if (age < -10 * 60_000 || age > 7 * 86_400_000) throw new ApiError(400, 'This offline bill is dated in the future or is over 7 days old. Check this device’s clock and ask a manager.');
    if (b.taxBp !== c.outlet.tax_bp) throw new ApiError(409, 'The GST rate changed after this bill was made. Ask a manager to enter it again.');
    const menu = new Map((await c.t.query('SELECT * FROM menu_items WHERE outlet_id=$1 AND id=ANY($2::uuid[])', [c.outlet.id, b.lines.map((l) => l.itemId)])).rows.map((m) => [m.id, m]));
    const t = billTotals(b.lines.reduce((n, l) => n + l.unitPaise * l.quantity, 0), 0, b.taxBp);
    if (t.total !== b.totalPaise) throw new ApiError(400, 'The total of this offline bill does not match its dishes.');
    const date = (await c.t.query('SELECT ($1::timestamptz AT TIME ZONE $2)::date::text AS d', [b.at, c.outlet.timezone])).rows[0].d;
    const check = (await c.t.query(`INSERT INTO checks(organization_id,outlet_id,channel,opened_at) VALUES($1,$2,'takeaway',$3) RETURNING *,NULL AS table_name`, [c.org, c.outlet.id, b.at])).rows[0];
    const order = (await c.t.query(`INSERT INTO orders(organization_id,outlet_id,check_id,operation_id,kot_no,source,status,note,created_by,created_at) VALUES($1,$2,$3,$4,$5,'staff','accepted',$6,$7,$8) RETURNING id`, [c.org, c.outlet.id, check.id, b.operationId, await nextNumber(c, 'kot:' + date), `Offline bill ${b.ref}`, c.userId, b.at])).rows[0];
    const changed: string[] = [];
    for (const [i, l] of b.lines.entries()) {
      const m = menu.get(l.itemId);
      if (!m) throw new ApiError(404, 'A dish on this offline bill is not on the menu.');
      const now = ((m.variants as Option[]).find((v) => v.name === l.variant)?.pricePaise ?? m.price_paise) + (m.addons as Option[]).filter((a) => l.addons.includes(a.name)).reduce((n, a) => n + a.pricePaise, 0);
      if (now !== l.unitPaise) changed.push(m.name);
      await c.t.query(`INSERT INTO order_items(organization_id,outlet_id,order_id,menu_item_id,name,variant,addons,station,quantity,unit_paise,position,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'served')`, [c.org, c.outlet.id, order.id, m.id, m.name, l.variant, JSON.stringify(l.addons), m.station, l.quantity, l.unitPaise, i]);
    }
    if (allows(c.outlet, 'advanced_inventory')) await c.t.query(`INSERT INTO stock_movements(organization_id,outlet_id,ingredient_id,kind,quantity,order_item_id,user_id) SELECT $1,$2,r.ingredient_id,'used',-(r.quantity*i.quantity),i.id,$4 FROM order_items i JOIN recipes r ON r.menu_item_id=i.menu_item_id WHERE i.order_id=$3`, [c.org, c.outlet.id, order.id, c.userId]);
    if (changed.length) await audit(c, 'offline.price-differs', { ref: b.ref, dishes: changed });
    const items = b.lines.map((l) => ({ name: menu.get(l.itemId)!.name as string, variant: l.variant, addons: l.addons, unitPaise: l.unitPaise, quantity: l.quantity }));
    return { invoice: await issue(c, { check, items, t, points: 0, payments: t.total ? [{ mode: b.mode, amountPaise: t.total }] : [], name: b.guest?.name || null, phone: b.guest?.phone || null, operationId: b.operationId, date, offline: { ref: b.ref, at: b.at } }), priceDiffers: changed };
  });

  on('GET', '/invoices', 'bill', null, async (c) => {
    const q = parse(z.object({ date: z.iso.date().optional() }), c.query);
    return { invoices: (await c.t.query(`SELECT ${INVOICE} FROM invoices WHERE outlet_id=$1 AND business_date=$2 ORDER BY created_at DESC LIMIT 500`, [c.outlet.id, q.date ?? (await businessDate(c))])).rows };
  });
  on('GET', '/bill-sending', 'bill', null, async (c) => ({ on: canSendBills(cfg) && !(await isDemo(c.t, c.org)) }), 'whatsapp');
  on('POST', '/invoices/:id/send', 'bill', z.object({ phone: mobile.refine((v) => v !== '', 'Enter a 10-digit mobile number') }), async (c) => {
    needsFeature(c.outlet, 'whatsapp');
    if (!canSendBills(cfg) || (await isDemo(c.t, c.org))) throw new ApiError(503, 'One-click sending is not set up. Use Send on WhatsApp.');
    const i = (await c.t.query(`SELECT number,status,snapshot,total_paise,cgst_paise+sgst_paise AS gst FROM invoices WHERE id=$1 AND outlet_id=$2`, [c.params.id, c.outlet.id])).rows[0];
    if (!i) throw new ApiError(404, 'Not found');
    if (i.status === 'cancelled') throw new ApiError(409, 'This bill is cancelled.');
    await rateLimit(db, cfg, 'bill-send', c.params.id!, 5, 60);
    await rateLimit(db, cfg, 'bill-send-outlet', c.outlet.id, 500, 24 * 60);
    try { await sendBill(cfg, c.body.phone, { restaurant: i.snapshot.restaurant.name, number: i.number, total: i.total_paise, gst: i.gst, lines: i.snapshot.lines }); } catch (e) {
      app.log.error({ reason: (e as Error).message }, 'bill was not sent');
      throw new ApiError(502, 'WhatsApp did not accept the bill. Use Send on WhatsApp instead.');
    }
    await audit(c, 'invoice.send', { number: i.number }); return { ok: true };
  });
  on('POST', '/invoices/:id/cancel', 'manage', z.object({ reason: text('a reason', 200) }), async (c) => {
    const i = (await c.t.query(`UPDATE invoices SET status='cancelled',cancel_reason=$3 WHERE id=$1 AND outlet_id=$2 AND status='issued' RETURNING number,total_paise,snapshot`, [c.params.id, c.outlet.id, c.body.reason])).rows[0];
    if (!i) throw new ApiError(409, 'This bill is already cancelled.');
    if (i.snapshot.guest.phone) await c.t.query('UPDATE customers SET visits=greatest(visits-1,0),spent_paise=spent_paise-$3 WHERE outlet_id=$1 AND phone=$2', [c.outlet.id, i.snapshot.guest.phone, i.total_paise]);
    await c.t.query(`INSERT INTO loyalty_transactions(organization_id,outlet_id,customer_id,invoice_id,kind,points) SELECT $1,$2,customer_id,$3,'reversed',-sum(points) FROM loyalty_transactions WHERE invoice_id=$3 GROUP BY customer_id HAVING sum(points)<>0`, [c.org, c.outlet.id, c.params.id]);
    await audit(c, 'invoice.cancel', { number: i.number, reason: c.body.reason });
    await event(c, 'invoice.cancelled', c.params.id); return { ok: true };
  });

  // Guests. The code on the table is the only credential, so guests see their table and the orders they know the ID of.
  async function atTable<T>(req: FastifyRequest, fn: (c: Scope & { table: { id: string; name: string } }) => Promise<T>): Promise<T> {
    const { token } = req.params as { token: string };
    const q = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? (await db.query('SELECT * FROM qr_codes WHERE token=$1', [token])).rows[0] : undefined;
    const gone = () => new ApiError(404, 'This table code is not valid. Please ask the staff.');
    if (!q) throw gone();
    return tx(db, async (t) => {
      await t.query(`SELECT set_config('app.org_id',$1,true),set_config('app.user_id','',true)`, [q.organization_id]);
      const outlet = (await t.query('SELECT * FROM outlets WHERE id=$1 AND deleted_at IS NULL', [q.outlet_id])).rows[0];
      const table = (await t.query('SELECT id,name FROM restaurant_tables WHERE id=$1 AND archived_at IS NULL', [q.table_id])).rows[0];
      if (!outlet || !table) throw gone();
      return fn({ t, org: q.organization_id, outlet, userId: null, table });
    });
  }
  /** A practice order works even while phone ordering is still off. */
  const practising = async (c: Scope, table: string) => !!(await c.t.query(`SELECT 1 FROM checks WHERE table_id=$1 AND status='open' AND practice`, [table])).rowCount;
  app.get('/v1/public/tables/:token', (req) => atTable(req, async (c) => {
    const practice = await practising(c, c.table.id);
    // Shows the owner which printed codes have been tested. Written at most once a minute.
    await c.t.query(`UPDATE qr_codes SET opened_at=now() WHERE table_id=$1 AND (opened_at IS NULL OR opened_at<now()-interval '1 minute')`, [c.table.id]);
    return { restaurant: { name: c.outlet.name, city: c.outlet.city, taxBp: c.outlet.tax_bp }, design: c.outlet.design, table: c.table.name, practice, ordering: c.outlet.qr_ordering || practice, ...(await readMenu(c, true)) };
  }));
  app.post('/v1/public/tables/:token/orders', async (req) => {
    const b = parse(z.object({ operationId, lines: lines.max(30, 'Order up to 30 different dishes at a time'), note: z.string().trim().max(300).default(''),
      guest: z.object({ name: text('your name', 80), phone: mobile.refine((v) => v !== '', 'Enter a 10-digit mobile number') }).optional() }), req.body);
    await rateLimit(db, cfg, 'guest-order', `${(req.params as { token: string }).token}`, 20, 60);
    return atTable(req, async (c) => {
      if (!c.outlet.qr_ordering && !(await practising(c, c.table.id))) throw new ApiError(403, 'Phone ordering is paused. Please order with the staff.');
      await c.t.query('SELECT 1 FROM restaurant_tables WHERE id=$1 FOR UPDATE', [c.table.id]);
      const waiting = (await c.t.query(`SELECT count(*)::int AS n FROM orders o JOIN checks k ON k.id=o.check_id WHERE k.table_id=$1 AND k.status='open' AND o.status='pending' AND o.operation_id<>$2`, [c.table.id, b.operationId])).rows[0].n;
      if (waiting >= 3) throw new ApiError(429, 'The staff still have to confirm your earlier orders. Please wait a moment.');
      const o = await placeOrder(c, { ...b, guest: undefined, tableId: c.table.id, channel: 'dine_in', source: 'qr' });
      // The first person to order is the guest on the bill. Staff can change it there.
      if (b.guest) await c.t.query(`UPDATE checks SET guest_name=$2,guest_phone=$3 WHERE id=$1 AND status='open' AND guest_name IS NULL AND guest_phone IS NULL`, [o.checkId, b.guest.name, b.guest.phone]);
      return { id: o.id, kotNo: o.kotNo, status: o.status };
    });
  });
  async function orderStatus(c: Scope, id: string) {
    const o = (await c.t.query(`SELECT o.id,o.kot_no AS "kotNo",o.status,(SELECT json_agg(json_build_object('name',i.name,'variant',i.variant,'quantity',i.quantity,'amount',i.unit_paise*i.quantity,'status',i.status) ORDER BY i.position) FROM order_items i WHERE i.order_id=o.id) AS items,
      EXISTS (SELECT 1 FROM feedback f WHERE f.order_id=o.id) AS rated FROM orders o WHERE o.id=$1 AND o.outlet_id=$2`, [parse(uuid, id), c.outlet.id])).rows[0];
    if (!o) throw new ApiError(404, 'Order not found');
    return o;
  }
  app.get('/v1/public/tables/:token/orders/:id', (req) => atTable(req, (c) => orderStatus(c, (req.params as { id: string }).id)));
  app.post('/v1/public/tables/:token/assist', async (req) => {
    const b = parse(z.object({ kind: z.enum(['waiter', 'water', 'bill']) }), req.body);
    await rateLimit(db, cfg, 'guest-assist', (req.params as { token: string }).token, 12, 60);
    return atTable(req, async (c) => { await c.t.query('UPDATE restaurant_tables SET assist=$2 WHERE id=$1', [c.table.id, b.kind]); await event(c, 'table.assist', c.table.id); return { ok: true }; });
  });
  async function feedback(c: Scope, id: string, body: unknown) {
      const b = parse(z.object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().max(500).default('') }), body);
      if ((await c.t.query('SELECT 1 FROM orders o JOIN checks k ON k.id=o.check_id WHERE o.id=$1 AND k.practice', [parse(uuid, id)])).rowCount) throw new ApiError(409, 'This was a practice order, so feedback is not kept.');
      const r = await c.t.query(`INSERT INTO feedback(organization_id,outlet_id,order_id,rating,comment) SELECT $1,$2,id,$4,$5 FROM orders WHERE id=$3 AND outlet_id=$2 AND status='accepted' ON CONFLICT (order_id) DO NOTHING`, [c.org, c.outlet.id, parse(uuid, id), b.rating, b.comment]);
      if (!r.rowCount) throw new ApiError(409, 'Feedback was already sent for this order.');
      return { ok: true };
  }
  app.post('/v1/public/tables/:token/orders/:id/feedback', (req) => atTable(req, (c) => feedback(c, (req.params as { id: string }).id, req.body)));

  // The feedback code on a table. It belongs to the latest visit there: one answer per visit, until two hours after the bill.
  async function visitAt(c: Scope & { table: { id: string } }) {
    return (await c.t.query(`SELECT o.id,EXISTS (SELECT 1 FROM feedback f JOIN orders x ON x.id=f.order_id WHERE x.check_id=k.id) AS rated FROM orders o JOIN checks k ON k.id=o.check_id
      WHERE k.table_id=$1 AND k.status<>'void' AND NOT k.practice AND o.status='accepted' AND (k.closed_at IS NULL OR k.closed_at>now()-interval '2 hours') ORDER BY k.opened_at DESC,o.created_at DESC LIMIT 1`, [c.table.id])).rows[0] as { id: string; rated: boolean } | undefined;
  }
  app.get('/v1/public/tables/:token/feedback', (req) => atTable(req, async (c) => {
    const v = await visitAt(c);
    return { restaurant: { name: c.outlet.name }, table: c.table.name, state: !v ? 'none' : v.rated ? 'rated' : 'open' };
  }));
  app.post('/v1/public/tables/:token/feedback', async (req) => {
    await rateLimit(db, cfg, 'guest-feedback', (req.params as { token: string }).token, 12, 60);
    return atTable(req, async (c) => {
      await c.t.query('SELECT 1 FROM restaurant_tables WHERE id=$1 FOR UPDATE', [c.table.id]); // two phones at one table answer one after the other
      const v = await visitAt(c);
      if (!v) throw new ApiError(409, 'You can send feedback after your order is confirmed.');
      if (v.rated) throw new ApiError(409, 'Feedback was already sent for this visit.');
      return feedback(c, v.id, req.body);
    });
  });

  // Online orders for pickup or delivery, from the restaurant's own link.
  on('GET', '/online-orders', 'order', null, async (c) => {
    const l = (await c.t.query('SELECT delivery FROM order_links WHERE outlet_id=$1', [c.outlet.id])).rows[0];
    return { slug: (await c.t.query('SELECT slug FROM outlets WHERE id=$1', [c.outlet.id])).rows[0].slug, on: !!l, delivery: !!l?.delivery };
  });
  on('POST', '/online-orders', 'manage', z.object({ on: z.boolean(), delivery: z.boolean() }), async (c) => {
    if (c.body.on) await c.t.query('INSERT INTO order_links(slug,organization_id,outlet_id,delivery) SELECT slug,organization_id,id,$2 FROM outlets WHERE id=$1 ON CONFLICT (outlet_id) DO UPDATE SET delivery=excluded.delivery', [c.outlet.id, c.body.delivery]);
    else await c.t.query('DELETE FROM order_links WHERE outlet_id=$1', [c.outlet.id]);
    await audit(c, 'online-orders.save', c.body); return { ok: true };
  });
  async function atLink<T>(req: FastifyRequest, fn: (c: Scope & { delivery: boolean }) => Promise<T>): Promise<T> {
    const l = (await db.query('SELECT * FROM order_links WHERE slug=$1', [(req.params as { slug: string }).slug])).rows[0];
    const closed = () => new ApiError(404, 'This restaurant is not taking online orders right now.');
    if (!l) throw closed();
    return tx(db, async (t) => {
      await t.query(`SELECT set_config('app.org_id',$1,true),set_config('app.user_id','',true)`, [l.organization_id]);
      const outlet = (await t.query('SELECT * FROM outlets WHERE id=$1 AND deleted_at IS NULL', [l.outlet_id])).rows[0];
      if (!outlet) throw closed();
      return fn({ t, org: l.organization_id, outlet, userId: null, delivery: l.delivery });
    });
  }
  app.get('/v1/public/order/:slug', (req) => atLink(req, async (c) => ({
    restaurant: { name: c.outlet.name, city: c.outlet.city, taxBp: c.outlet.tax_bp, phone: c.outlet.phone }, design: c.outlet.design, online: { delivery: c.delivery }, ordering: true, ...(await readMenu(c, true)),
  })));
  app.post('/v1/public/order/:slug/orders', async (req) => {
    const b = parse(z.object({
      operationId, lines: lines.max(30, 'Order up to 30 different dishes at a time'), note: z.string().trim().max(300).default(''), channel: z.enum(['takeaway', 'delivery'], 'Choose pickup or delivery'),
      guest: z.object({ name: text('your name', 80), phone: mobile.refine((v) => v !== '', 'Enter a 10-digit mobile number'), address: z.string().trim().max(300).default('') }),
    }), req.body);
    if (b.channel === 'delivery' && b.guest.address.length < 8) throw new ApiError(400, 'Enter your full address for delivery', { address: 'Enter your full address for delivery' });
    await rateLimit(db, cfg, 'online-order-phone', b.guest.phone, 8, 60);
    await rateLimit(db, cfg, 'online-order', (req.params as { slug: string }).slug, 120, 60);
    return atLink(req, async (c) => {
      if (b.channel === 'delivery' && !c.delivery) throw new ApiError(409, 'This restaurant does not deliver. Choose pickup.');
      // One person's requests queue here, so the limit below holds even when they arrive together.
      await c.t.query('SELECT pg_advisory_xact_lock(hashtextextended($1,2))', [c.outlet.id + b.guest.phone]);
      const waiting = (await c.t.query(`SELECT count(*)::int AS n FROM orders o JOIN checks k ON k.id=o.check_id WHERE k.outlet_id=$1 AND k.guest_phone=$2 AND k.status='open' AND o.status='pending' AND o.operation_id<>$3`, [c.outlet.id, b.guest.phone, b.operationId])).rows[0].n;
      if (waiting >= 2) throw new ApiError(429, 'The restaurant still has to confirm your earlier orders. Please wait a moment.');
      const o = await placeOrder(c, { ...b, guest: { ...b.guest, address: b.channel === 'delivery' ? b.guest.address : '' }, source: 'qr' });
      return { id: o.id, kotNo: o.kotNo, status: o.status };
    });
  });
  app.get('/v1/public/order/:slug/orders/:id', (req) => atLink(req, (c) => orderStatus(c, (req.params as { id: string }).id)));
  app.post('/v1/public/order/:slug/orders/:id/feedback', (req) => atLink(req, (c) => feedback(c, (req.params as { id: string }).id, req.body)));
}
