// Suppliers, loyalty, the public website, several outlets, dish profit, forecast and insights.
import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { hasFeature, normaliseMobile, TRIAL_DAYS } from '@tablebloom/shared';
import { type Db, tx } from './db';
import { forecast } from './forecast';
import { audit, businessDate, type Ctx, event, operationId, outletRoutes, parse, type Scope, text, uuid } from './http';
import { TODAY } from './plans';
import { ApiError } from './security';
import { addTable, readMenu } from './setup';

const money = z.number().int().min(1, 'Enter an amount').max(1_000_000_000);
const day = z.iso.date('Choose a date');

async function range(c: Ctx) {
  const today = await businessDate(c);
  return parse(z.object({ from: z.iso.date().default(today), to: z.iso.date().default(today) }).refine((r) => r.from <= r.to, 'The start date is after the end date'), c.query);
}

/** Average price paid per unit, from supplier bills. An ingredient never bought with a price has no row. */
const COST = `cost AS (SELECT ingredient_id,sum(cost_paise)::float8/sum(quantity) AS unit FROM stock_movements WHERE outlet_id=$1 AND cost_paise IS NOT NULL AND quantity>0 GROUP BY 1)`;

export async function dishProfit(c: Scope, from: string, to: string): Promise<{ name: string; quantity: number; sales: number; cost: number | null }[]> {
  // One ingredient without a price makes the whole dish's cost unknown; a partial cost would look like profit.
  return (await c.t.query(`WITH ${COST}, dish AS (
      SELECT r.menu_item_id,CASE WHEN bool_and(k.unit IS NOT NULL) THEN sum(r.quantity*k.unit) END AS cost FROM recipes r LEFT JOIN cost k ON k.ingredient_id=r.ingredient_id WHERE r.outlet_id=$1 GROUP BY 1)
    SELECT m.name,sum(i.quantity)::int AS quantity,sum(i.quantity*i.unit_paise)::float8 AS sales,round(sum(i.quantity)*d.cost)::float8 AS cost
    FROM invoices v JOIN orders o ON o.check_id=v.check_id AND o.status='accepted' JOIN order_items i ON i.order_id=o.id AND i.status<>'cancelled' JOIN menu_items m ON m.id=i.menu_item_id LEFT JOIN dish d ON d.menu_item_id=m.id
    WHERE v.outlet_id=$1 AND v.status='issued' AND v.business_date BETWEEN $2 AND $3 GROUP BY m.id,m.name,d.cost ORDER BY 3 DESC,1`, [c.outlet.id, from, to])).rows;
}

async function plan(c: Scope) {
  const today = await businessDate(c);
  const q = (sql: string) => c.t.query(sql, [c.outlet.id, today]).then((r) => r.rows);
  const recent = `v.outlet_id=$1 AND v.status='issued' AND v.business_date BETWEEN $2::date-56 AND $2::date-1`;
  const history = await q(`SELECT v.business_date::text AS date,count(*)::int AS bills,sum(v.subtotal_paise-v.discount_paise)::float8 AS sales FROM invoices v WHERE ${recent} GROUP BY 1`);
  const sold = await q(`SELECT v.business_date::text AS date,i.menu_item_id AS "itemId",sum(i.quantity)::int AS quantity FROM invoices v JOIN orders o ON o.check_id=v.check_id AND o.status='accepted' JOIN order_items i ON i.order_id=o.id AND i.status<>'cancelled' WHERE ${recent} GROUP BY 1,2`);
  const days = forecast(today, history as never, sold as never);
  const names = new Map((await c.t.query('SELECT id,name FROM menu_items WHERE outlet_id=$1 AND archived_at IS NULL', [c.outlet.id])).rows.map((m) => [m.id as string, m.name as string]));
  const recipes = (await c.t.query('SELECT menu_item_id,ingredient_id,quantity FROM recipes WHERE outlet_id=$1', [c.outlet.id])).rows;
  const need = new Map<string, number>();
  for (const d of days) for (const r of recipes) if (names.has(r.menu_item_id)) need.set(r.ingredient_id, (need.get(r.ingredient_id) ?? 0) + (d.dishes.get(r.menu_item_id) ?? 0) * r.quantity);
  const stock = (await c.t.query(`SELECT i.id,i.name,i.unit,coalesce(sum(m.quantity),0)::float8 AS "inStock" FROM ingredients i LEFT JOIN stock_movements m ON m.ingredient_id=i.id WHERE i.outlet_id=$1 GROUP BY i.id ORDER BY i.name`, [c.outlet.id])).rows;
  return {
    days: days.map(({ dishes, ...d }) => ({ ...d, dishes: [...dishes].filter(([id]) => names.has(id)).map(([id, n]) => ({ name: names.get(id)!, quantity: Math.round(n) })).filter((x) => x.quantity > 0).sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name)).slice(0, 12) })),
    ingredients: stock.map((i) => ({ ...i, needed: Math.round(need.get(i.id) ?? 0) })).filter((i) => i.needed > 0) as { id: string; name: string; unit: string; inStock: number; needed: number }[],
  };
}

export function growthRoutes(app: FastifyInstance, db: Db) {
  const on = outletRoutes(app, db);

  // Suppliers
  on('GET', '/suppliers', 'stock', null, async (c) => ({
    suppliers: (await c.t.query(`SELECT s.id,s.name,s.phone,(SELECT coalesce(sum(total_paise),0) FROM purchases p WHERE p.supplier_id=s.id)::float8 AS bought,(SELECT coalesce(sum(amount_paise),0) FROM supplier_payments p WHERE p.supplier_id=s.id)::float8 AS paid FROM suppliers s WHERE s.outlet_id=$1 ORDER BY s.name`, [c.outlet.id])).rows,
    purchases: (await c.t.query(`SELECT p.id,s.name AS supplier,p.bill_no AS "billNo",p.bought_on::text AS date,p.total_paise AS total,
      (SELECT json_agg(json_build_object('name',i.name,'unit',i.unit,'quantity',m.quantity,'cost',m.cost_paise) ORDER BY i.name) FROM stock_movements m JOIN ingredients i ON i.id=m.ingredient_id WHERE m.purchase_id=p.id) AS lines
      FROM purchases p JOIN suppliers s ON s.id=p.supplier_id WHERE p.outlet_id=$1 ORDER BY p.bought_on DESC,p.created_at DESC LIMIT 50`, [c.outlet.id])).rows,
  }), 'supplier_management');
  on('POST', '/suppliers', 'stock', z.object({ name: text('a supplier name', 80), phone: z.string().trim().max(30).default('') }), async (c) => {
    const r = await c.t.query('INSERT INTO suppliers(organization_id,outlet_id,name,phone) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id', [c.org, c.outlet.id, c.body.name, c.body.phone]);
    if (!r.rowCount) throw new ApiError(409, 'That supplier already exists.');
    return r.rows[0];
  }, 'supplier_management');
  const supplier = async (c: Ctx) => { if (!(await c.t.query('SELECT 1 FROM suppliers WHERE id=$1 AND outlet_id=$2', [c.params.id, c.outlet.id])).rowCount) throw new ApiError(404, 'Supplier not found'); };
  on('POST', '/suppliers/:id/purchases', 'stock', z.object({
    operationId, billNo: z.string().trim().max(40).default(''), date: day,
    lines: z.array(z.object({ ingredientId: uuid, quantity: z.number().int().min(1, 'Enter a quantity').max(100_000_000), costPaise: money })).min(1, 'Add at least one ingredient').max(60),
  }), async (c) => {
    const b = c.body;
    await supplier(c);
    const p = (await c.t.query('INSERT INTO purchases(organization_id,outlet_id,supplier_id,operation_id,bill_no,bought_on,total_paise,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (outlet_id,operation_id) DO NOTHING RETURNING id',
      [c.org, c.outlet.id, c.params.id, b.operationId, b.billNo, b.date, b.lines.reduce((n, l) => n + l.costPaise, 0), c.userId])).rows[0];
    if (!p) return { duplicate: true };
    for (const l of b.lines) {
      // The same lock as a stock count, so a count made at this moment cannot lose the delivery.
      if (!(await c.t.query('SELECT 1 FROM ingredients WHERE id=$1 AND outlet_id=$2 FOR UPDATE', [l.ingredientId, c.outlet.id])).rowCount) throw new ApiError(404, 'Ingredient not found');
      await c.t.query(`INSERT INTO stock_movements(organization_id,outlet_id,ingredient_id,kind,quantity,cost_paise,purchase_id,note,user_id) VALUES($1,$2,$3,'purchase',$4,$5,$6,$7,$8)`, [c.org, c.outlet.id, l.ingredientId, l.quantity, l.costPaise, p.id, b.billNo && `Bill ${b.billNo}`, c.userId]);
    }
    await audit(c, 'purchase.add', { purchase: p.id }); await event(c, 'stock.changed'); return { id: p.id };
  }, 'supplier_management');
  on('POST', '/suppliers/:id/payments', 'stock', z.object({ operationId, amountPaise: money, date: day }), async (c) => {
    await supplier(c);
    await c.t.query('INSERT INTO supplier_payments(organization_id,outlet_id,supplier_id,operation_id,amount_paise,paid_on,user_id) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (outlet_id,operation_id) DO NOTHING', [c.org, c.outlet.id, c.params.id, c.body.operationId, c.body.amountPaise, c.body.date, c.userId]);
    await audit(c, 'supplier.pay', { supplier: c.params.id, amount: c.body.amountPaise }); return { ok: true };
  }, 'supplier_management');

  // Loyalty
  on('POST', '/loyalty', 'manage', z.object({ percentBp: z.number().int().min(0).max(2000, 'Give back at most 20%') }), async (c) => {
    await c.t.query('UPDATE outlets SET loyalty_bp=$2 WHERE id=$1', [c.outlet.id, c.body.percentBp]);
    await audit(c, 'loyalty.save', c.body); return { ok: true };
  }, 'crm_loyalty');
  on('GET', '/loyalty/balance', 'bill', null, async (c) => {
    const phone = normaliseMobile(String(c.query.phone ?? ''));
    const r = (await c.t.query('SELECT c.name,coalesce(sum(l.points),0)::int AS points FROM customers c LEFT JOIN loyalty_transactions l ON l.customer_id=c.id WHERE c.outlet_id=$1 AND c.phone=$2 GROUP BY c.id', [c.outlet.id, phone])).rows[0];
    return { name: r?.name ?? null, points: Math.max(0, r?.points ?? 0) };
  }, 'crm_loyalty');

  // Website
  on('GET', '/site', 'manage', null, async (c) => {
    const o = (await c.t.query('SELECT slug,about,opening_hours AS hours,EXISTS (SELECT 1 FROM public_sites p WHERE p.outlet_id=outlets.id) AS published FROM outlets WHERE id=$1', [c.outlet.id])).rows[0];
    return o;
  }, 'restaurant_website');
  on('POST', '/site', 'manage', z.object({ published: z.boolean(), about: z.string().trim().max(1000), hours: z.string().trim().max(300) }), async (c) => {
    await c.t.query('UPDATE outlets SET about=$2,opening_hours=$3 WHERE id=$1', [c.outlet.id, c.body.about, c.body.hours]);
    if (c.body.published) await c.t.query('INSERT INTO public_sites(slug,organization_id,outlet_id) SELECT slug,organization_id,id FROM outlets WHERE id=$1 ON CONFLICT DO NOTHING', [c.outlet.id]);
    else await c.t.query('DELETE FROM public_sites WHERE outlet_id=$1', [c.outlet.id]);
    await audit(c, 'site.save', { published: c.body.published }); return { ok: true };
  }, 'restaurant_website');
  app.get('/v1/public/sites/:slug', async (req) => {
    const s = (await db.query('SELECT * FROM public_sites WHERE slug=$1', [(req.params as { slug: string }).slug])).rows[0];
    if (!s) throw new ApiError(404, 'Not found');
    return tx(db, async (t) => {
      await t.query(`SELECT set_config('app.org_id',$1,true),set_config('app.user_id','',true)`, [s.organization_id]);
      const o = (await t.query('SELECT o.*,p.plan_code FROM outlets o JOIN subscriptions p ON p.outlet_id=o.id WHERE o.id=$1 AND o.deleted_at IS NULL', [s.outlet_id])).rows[0];
      if (!o || !hasFeature(o.plan_code, 'restaurant_website')) throw new ApiError(404, 'Not found');
      return { restaurant: { name: o.name, city: o.city, address: o.address, phone: o.phone, about: o.about, hours: o.opening_hours }, design: o.design, ordering: !!(await t.query('SELECT 1 FROM order_links WHERE outlet_id=$1', [o.id])).rowCount, ...(await readMenu({ t, org: s.organization_id, outlet: o, userId: null }, true)) };
    });
  });

  // Several outlets
  on('GET', '/overview', 'reports', null, async (c) => {
    const q = await range(c);
    return { ...q, outlets: (await c.t.query(`SELECT o.id,o.name,o.city,count(v.id)::int AS bills,coalesce(sum(v.total_paise),0)::float8 AS collected,coalesce(sum(v.subtotal_paise-v.discount_paise),0)::float8 AS "netSales",
        (SELECT coalesce(sum(amount_paise),0) FROM expenses e WHERE e.outlet_id=o.id AND e.spent_on BETWEEN $3 AND $4)::float8 AS expenses,
        (SELECT round(avg(rating),1) FROM feedback f WHERE f.outlet_id=o.id AND (f.created_at AT TIME ZONE o.timezone)::date BETWEEN $3 AND $4)::float8 AS rating
      FROM outlets o JOIN memberships m ON m.organization_id=o.organization_id AND m.user_id=$2 LEFT JOIN invoices v ON v.outlet_id=o.id AND v.status='issued' AND v.business_date BETWEEN $3 AND $4
      WHERE o.organization_id=$1 AND o.deleted_at IS NULL AND (m.all_outlets OR EXISTS (SELECT 1 FROM membership_outlets x WHERE x.membership_id=m.id AND x.outlet_id=o.id))
      GROUP BY o.id ORDER BY "netSales" DESC,o.name`, [c.org, c.userId, q.from, q.to])).rows };
  }, 'multi_outlet_reporting');
  on('POST', '/new-outlet', 'manage', z.object({ name: text('an outlet name', 120), city: text('a city', 80), tables: z.number().int().min(0).max(200), billPrefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,3}$/, 'Use 1 to 3 letters or numbers for the bill prefix'), copyMenu: z.boolean() }), async (c) => {
    const b = c.body;
    if (c.role !== 'owner') throw new ApiError(403, 'Only an owner can add an outlet.');
    await c.t.query('SELECT 1 FROM organizations WHERE id=$1 FOR UPDATE', [c.org]);
    // Outlets often share one GSTIN, and a bill number must not repeat within it.
    if ((await c.t.query('SELECT 1 FROM outlets WHERE organization_id=$1 AND bill_prefix=$2', [c.org, b.billPrefix])).rowCount) throw new ApiError(409, 'Another outlet already uses that bill prefix.');
    const slug = `${`${b.name} ${b.city}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'outlet'}-${randomBytes(3).toString('hex')}`;
    const outlet = (await c.t.query('INSERT INTO outlets(organization_id,slug,name,city,tax_bp,receipt_mm,bill_prefix) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *', [c.org, slug, b.name, b.city, c.outlet.tax_bp, c.outlet.receipt_mm, b.billPrefix])).rows[0];
    await c.t.query(`INSERT INTO subscriptions(organization_id,outlet_id,plan_code,status,agreed_monthly_paise,current_period_end) SELECT $1,$2,p.code,'trial',p.monthly_paise,${TODAY}+$4::int FROM plans p JOIN subscriptions s ON s.plan_code=p.code WHERE s.outlet_id=$3 LIMIT 1`, [c.org, outlet.id, c.outlet.id, TRIAL_DAYS]);
    if (b.copyMenu) {
      await c.t.query('INSERT INTO menu_categories(organization_id,outlet_id,name,position) SELECT organization_id,$2,name,position FROM menu_categories WHERE outlet_id=$1', [c.outlet.id, outlet.id]);
      await c.t.query(`INSERT INTO menu_items(organization_id,outlet_id,category_id,name,description,food_type,price_paise,variants,addons,station)
        SELECT i.organization_id,$2,n.id,i.name,i.description,i.food_type,i.price_paise,i.variants,i.addons,i.station FROM menu_items i JOIN menu_categories k ON k.id=i.category_id JOIN menu_categories n ON n.outlet_id=$2 AND n.name=k.name WHERE i.outlet_id=$1 AND i.archived_at IS NULL`, [c.outlet.id, outlet.id]);
    }
    for (let i = 1; i <= b.tables; i++) await addTable({ ...c, outlet }, String(i), 'Main floor', 4);
    await audit(c, 'outlet.add', { added: outlet.id }); return { id: outlet.id };
  }, 'multi_outlet_reporting');

  // Profit, forecast and insights
  on('GET', '/analytics', 'reports', null, async (c) => {
    const q = await range(c), v = [c.outlet.id, q.from, q.to];
    const [sum] = (await c.t.query(`SELECT coalesce(sum(subtotal_paise-discount_paise),0)::float8 AS "netSales",coalesce(sum(discount_paise),0)::float8 AS discounts FROM invoices WHERE outlet_id=$1 AND status='issued' AND business_date BETWEEN $2 AND $3`, v)).rows;
    const [spent] = (await c.t.query('SELECT coalesce(sum(amount_paise),0)::float8 AS n FROM expenses WHERE outlet_id=$1 AND spent_on BETWEEN $2 AND $3', v)).rows;
    const [waste] = (await c.t.query(`WITH ${COST} SELECT coalesce(round(sum(-m.quantity*k.unit)),0)::float8 AS n FROM stock_movements m JOIN cost k ON k.ingredient_id=m.ingredient_id WHERE m.outlet_id=$1 AND m.kind='wastage' AND (m.at AT TIME ZONE $4)::date BETWEEN $2 AND $3`, [...v, c.outlet.timezone])).rows;
    return { ...q, ...sum, expenses: spent!.n, wastage: waste!.n, dishes: await dishProfit(c, q.from, q.to),
      channels: (await c.t.query(`SELECT snapshot->>'channel' AS channel,count(*)::int AS bills,sum(subtotal_paise-discount_paise)::float8 AS sales FROM invoices WHERE outlet_id=$1 AND status='issued' AND business_date BETWEEN $2 AND $3 GROUP BY 1 ORDER BY 3 DESC`, v)).rows };
  }, 'advanced_analytics');
  on('GET', '/forecast', 'reports', null, (c) => plan(c), 'demand_forecasting');
  on('GET', '/insights', 'reports', null, async (c) => ({ insights: await insights(c) }), 'ai_insights');
}

/** Fixed rules over the restaurant's own records. Every line states the figures behind it. */
async function insights(c: Scope) {
  const today = await businessDate(c), v = [c.outlet.id, today];
  const one = async (sql: string) => (await c.t.query(sql, v)).rows[0];
  const rs = (p: number) => '₹' + Math.round(p / 100).toLocaleString('en-IN');
  const out: { title: string; detail: string }[] = [];
  const add = (title: string, detail: string) => out.push({ title, detail });

  const short = (await plan(c)).ingredients.filter((i) => i.needed > i.inStock);
  for (const i of short.slice(0, 5)) add(`Buy ${i.name.toLowerCase()} this week`, `About ${i.needed.toLocaleString('en-IN')} ${i.unit} is expected to be used in the next 7 days, and ${i.inStock.toLocaleString('en-IN')} ${i.unit} is in stock.`);

  const w = await one(`SELECT coalesce(sum(subtotal_paise-discount_paise) FILTER (WHERE business_date>=$2::date-7),0)::float8 AS now,coalesce(sum(subtotal_paise-discount_paise) FILTER (WHERE business_date<$2::date-7),0)::float8 AS before,coalesce(sum(discount_paise) FILTER (WHERE business_date>=$2::date-7),0)::float8 AS off FROM invoices WHERE outlet_id=$1 AND status='issued' AND business_date BETWEEN $2::date-14 AND $2::date-1`);
  if (w.before > 0) {
    const change = Math.round((w.now / w.before - 1) * 100);
    if (Math.abs(change) >= 10) add(`Sales ${change > 0 ? 'rose' : 'fell'} ${Math.abs(change)}% in a week`, `The last 7 full days made ${rs(w.now)}. The 7 days before made ${rs(w.before)}.`);
  }
  if (w.off * 10 > w.now + w.off && w.off > 0) add('Discounts are high', `${rs(w.off)} was given away in the last 7 days, more than 10% of the menu value sold.`);

  const from = (await one(`SELECT ($2::date-30)::text AS d,$1::uuid`)).d as string;
  const dishes = await dishProfit(c, from, today);
  for (const d of dishes.filter((x) => x.cost !== null && x.quantity >= 5 && x.cost > x.sales * 0.45).slice(0, 3)) add(`${d.name} has a high food cost`, `Ingredients take ${Math.round((d.cost! / d.sales) * 100)}% of its price, from ${d.quantity} sold in 30 days. Check the recipe, the price or the supplier.`);
  if (dishes.length) {
    const idle = (await c.t.query(`SELECT m.name FROM menu_items m WHERE m.outlet_id=$1 AND m.archived_at IS NULL AND NOT (m.name=ANY($2::text[])) ORDER BY 1`, [c.outlet.id, dishes.map((d) => d.name)])).rows;
    if (idle.length) add(`${idle.length} ${idle.length === 1 ? 'dish' : 'dishes'} did not sell in 30 days`, idle.slice(0, 6).map((i) => i.name).join(', ') + (idle.length > 6 ? ' and more.' : '.'));
  }
  const due = await one(`SELECT (SELECT coalesce(sum(total_paise),0) FROM purchases WHERE outlet_id=$1 AND $2::date IS NOT NULL)::float8-(SELECT coalesce(sum(amount_paise),0) FROM supplier_payments WHERE outlet_id=$1)::float8 AS n`);
  if (due.n > 0) add(`${rs(due.n)} is due to suppliers`, 'See the balance for each one under Stock, Suppliers.');
  const low = await one(`SELECT count(*)::int AS n FROM feedback WHERE outlet_id=$1 AND rating<=2 AND created_at>$2::date-7`);
  if (low.n) add(`${low.n} low ${low.n === 1 ? 'rating' : 'ratings'} this week`, 'Read the comments under Customers.');
  const cancelled = await one(`SELECT count(*) FILTER (WHERE status='cancelled')::int AS n,count(*)::int AS bills FROM invoices WHERE outlet_id=$1 AND business_date>$2::date-7`);
  if (cancelled.n >= 3 && cancelled.n * 20 > cancelled.bills) add(`${cancelled.n} bills were cancelled this week`, `That is out of ${cancelled.bills}. The reason is saved on each bill.`);
  return out;
}
