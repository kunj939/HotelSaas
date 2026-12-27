// Service Pulse: the day's money, kitchen speed, stock warnings and trends. Tables and orders come from /live.
import type { FastifyInstance } from 'fastify';
import type { Db } from './db';
import { dishProfit } from './growth';
import { allows, type Ctx, outletRoutes } from './http';

export function pulseRoutes(app: FastifyInstance, db: Db) {
  outletRoutes(app, db)('GET', '/pulse', 'reports', null, pulse);
}

async function pulse(c: Ctx) {
  // The outlet's own clock. `past` is the same weekday a week earlier, counted only up to the same time of day.
  const at = (await c.t.query(`SELECT now() AS now,(n)::date::text AS today,((n)::date-7)::text AS past,(n)::time::text AS time FROM (SELECT now() AT TIME ZONE $1 AS n) x`, [c.outlet.timezone])).rows[0] as { now: Date; today: string; past: string; time: string };
  const rows = (sql: string, ...v: unknown[]) => c.t.query(sql, [c.outlet.id, ...v]).then((r) => r.rows);

  const first = (await rows(`SELECT min(business_date)::text AS d FROM invoices WHERE outlet_id=$1`))[0]!.d as string | null;
  const sales = async (day: string) => (await rows(`SELECT count(*)::int AS bills,coalesce(sum(total_paise),0)::float8 AS collected FROM invoices
    WHERE outlet_id=$1 AND status='issued' AND business_date=$2 AND (created_at AT TIME ZONE $3)::time<=$4::time`, day, c.outlet.timezone, at.time))[0] as { bills: number; collected: number };
  // From accepted to the last "ready". An order never marked ready says nothing about the kitchen, so it is left out.
  const prep = async (day: string) => (await rows(`SELECT count(*)::int AS orders,round(avg(extract(epoch FROM e.ready-coalesce(e.accepted,o.created_at)))/60)::int AS minutes FROM orders o
    CROSS JOIN LATERAL (SELECT max(at) FILTER (WHERE type='kitchen.ready') AS ready,min(at) FILTER (WHERE type='order.accepted') AS accepted FROM order_events v WHERE v.outlet_id=$1 AND v.ref=o.id) e
    WHERE o.outlet_id=$1 AND o.status='accepted' AND NOT EXISTS (SELECT 1 FROM checks k WHERE k.id=o.check_id AND k.practice) AND e.ready IS NOT NULL AND o.created_at BETWEEN (($2::date+time '00:00') AT TIME ZONE $3) AND (($2::date+$4::time) AT TIME ZONE $3)
      AND NOT EXISTS (SELECT 1 FROM order_items i WHERE i.order_id=o.id AND i.status IN ('new','preparing'))`, day, c.outlet.timezone, at.time))[0] as { orders: number; minutes: number | null };

  const lowStock = await rows(`WITH l AS (SELECT m.ingredient_id,m.id,m.at,sum(m.quantity) OVER (PARTITION BY m.ingredient_id ORDER BY m.id) AS left_now FROM stock_movements m WHERE m.outlet_id=$1)
    SELECT i.id,i.name,i.unit,i.low_level AS "lowLevel",s.quantity,
      (SELECT min(l.at) FROM l WHERE l.ingredient_id=i.id AND l.id>coalesce((SELECT max(b.id) FROM l b WHERE b.ingredient_id=i.id AND b.left_now>i.low_level),0)) AS since,
      CASE WHEN $2 THEN (SELECT coalesce(json_agg(d.name ORDER BY d.name),'[]') FROM recipes r JOIN menu_items d ON d.id=r.menu_item_id AND d.archived_at IS NULL WHERE r.ingredient_id=i.id) ELSE '[]' END AS dishes
    FROM ingredients i CROSS JOIN LATERAL (SELECT coalesce(sum(quantity),0)::float8 AS quantity FROM stock_movements m WHERE m.ingredient_id=i.id) s
    WHERE i.outlet_id=$1 AND s.quantity<=i.low_level AND EXISTS (SELECT 1 FROM l WHERE l.ingredient_id=i.id) ORDER BY s.quantity<=0 DESC,i.name`, allows(c.outlet, 'advanced_inventory'));

  const from = (await rows(`SELECT ($2::date-29)::text AS d,$1::uuid`, at.today))[0]!.d as string;
  const dishes = allows(c.outlet, 'advanced_analytics') ? await dishProfit(c, from, at.today) : null;
  const known = dishes?.filter((d) => d.cost !== null && d.sales > 0);

  return {
    now: at.now, date: at.today, comparedWith: at.past,
    today: { ...(await sales(at.today)), prep: await prep(at.today) },
    // Null until the restaurant has a bill that old: a comparison with nothing would look like growth.
    before: first && first <= at.past ? { ...(await sales(at.past)), prep: await prep(at.past) } : null,
    modes: await rows(`SELECT p.mode,sum(p.amount_paise)::float8 AS amount FROM payments p JOIN invoices i ON i.id=p.invoice_id WHERE i.outlet_id=$1 AND i.business_date=$2 AND i.status='issued' GROUP BY 1 ORDER BY 2 DESC`, at.today),
    top: await rows(`SELECT l->>'name' AS name,sum((l->>'quantity')::int)::int AS quantity,sum((l->>'quantity')::int*(l->>'unitPaise')::int)::float8 AS amount FROM invoices,jsonb_array_elements(snapshot->'lines') l WHERE outlet_id=$1 AND business_date=$2 AND status='issued' GROUP BY 1 ORDER BY 2 DESC,3 DESC,1 LIMIT 5`, at.today),
    days: first ? await rows(`SELECT d::date::text AS date,count(i.id)::int AS bills,coalesce(sum(i.total_paise),0)::float8 AS amount FROM generate_series(greatest($2::date-13,$3::date),$2::date,interval '1 day') d LEFT JOIN invoices i ON i.outlet_id=$1 AND i.business_date=d::date AND i.status='issued' GROUP BY d ORDER BY d`, at.today, first) : [],
    lowStock,
    soldOut: await rows(`SELECT m.id,m.name,(SELECT max(v.at) FROM order_events v WHERE v.outlet_id=$1 AND v.ref=m.id AND v.type='menu.soldout') AS since FROM menu_items m WHERE m.outlet_id=$1 AND NOT m.available AND m.archived_at IS NULL ORDER BY m.name`),
    margins: dishes && known ? { from, dishes: known.slice(0, 5).map((d) => ({ name: d.name, quantity: d.quantity, sales: d.sales, cost: d.cost! })), unknown: dishes.length - known.length,
      low: known.filter((d) => d.quantity >= 5 && d.cost! > d.sales * 0.45).map((d) => ({ name: d.name, quantity: d.quantity, share: Math.round((d.cost! / d.sales) * 100) })).slice(0, 2) } : null,
  };
}
