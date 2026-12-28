// What one staff member did on one day, for the owner or manager.
import { z } from 'zod';
import { businessDate, type Ctx, parse } from './http';

const AUDITED = ['invoice.cancel', 'expense.add', 'menu.save', 'menu.archive', 'settings.save', 'staff.add', 'staff.remove', 'stock.purchase', 'stock.waste', 'stock.count'];

export async function staffWork(c: Ctx, member: { user_id: string; role: string }) {
  const { date } = parse(z.object({ date: z.iso.date().optional() }), c.query), day = date ?? (await businessDate(c));
  const [from, to] = Object.values((await c.t.query(`SELECT $1::date::timestamp AT TIME ZONE $2 AS a,($1::date+1)::timestamp AT TIME ZONE $2 AS b`, [day, c.outlet.timezone])).rows[0]) as [Date, Date];
  const args = [c.outlet.id, member.user_id, from, to];
  const one = async (sql: string, more: unknown[] = []) => (await c.t.query(sql, [...args, ...more])).rows[0];
  // Practice orders from Launchpad are not work.
  const taken = await one(`SELECT count(DISTINCT o.id)::int AS orders,coalesce(sum(i.quantity) FILTER (WHERE i.status<>'cancelled'),0)::int AS dishes,coalesce(sum(i.quantity*i.unit_paise) FILTER (WHERE i.status<>'cancelled'),0)::float8 AS "orderValue"
    FROM orders o JOIN checks k ON k.id=o.check_id JOIN order_items i ON i.order_id=o.id WHERE o.outlet_id=$1 AND o.created_by=$2 AND o.created_at>=$3 AND o.created_at<$4 AND o.status='accepted' AND NOT k.practice`);
  const billed = await one(`SELECT count(*) FILTER (WHERE status='issued')::int AS bills,coalesce(sum(total_paise) FILTER (WHERE status='issued'),0)::float8 AS billed,coalesce(sum(discount_paise) FILTER (WHERE status='issued'),0)::float8 AS discounts
    FROM invoices WHERE outlet_id=$1 AND created_by=$2 AND created_at>=$3 AND created_at<$4`);
  const kitchen = await one(`SELECT count(DISTINCT e.ref) FILTER (WHERE e.type='kitchen.ready')::int AS cooked,count(DISTINCT e.ref) FILTER (WHERE e.type='kitchen.served')::int AS served
    FROM order_events e JOIN orders o ON o.id=e.ref JOIN checks k ON k.id=o.check_id WHERE e.outlet_id=$1 AND e.user_id=$2 AND e.at>=$3 AND e.at<$4 AND NOT k.practice`);
  const cancelled = `FROM audit_logs a JOIN order_items i ON i.id=(a.detail->>'item')::uuid AND i.outlet_id=$1 JOIN orders o ON o.id=i.order_id JOIN checks k ON k.id=o.check_id LEFT JOIN restaurant_tables t ON t.id=k.table_id
    WHERE a.organization_id=$5 AND a.user_id=$2 AND a.created_at>=$3 AND a.created_at<$4 AND a.action='item.cancel' AND NOT k.practice`;
  const { n } = await one(`SELECT count(*)::int AS n ${cancelled}`, [c.org]);
  const place = `'KOT '||o.kot_no||', '||CASE k.channel WHEN 'dine_in' THEN 'Table '||t.name WHEN 'delivery' THEN 'Delivery' ELSE 'Takeaway' END`;
  const activity = (await c.t.query(`SELECT * FROM (
      SELECT o.created_at AS at,'order.taken' AS what,${place} AS detail,(SELECT sum(i.quantity*i.unit_paise)::float8 FROM order_items i WHERE i.order_id=o.id AND i.status<>'cancelled') AS amount
        FROM orders o JOIN checks k ON k.id=o.check_id LEFT JOIN restaurant_tables t ON t.id=k.table_id WHERE o.outlet_id=$1 AND o.created_by=$2 AND o.created_at>=$3 AND o.created_at<$4 AND NOT k.practice
      UNION ALL SELECT e.at,e.type,${place},NULL FROM order_events e JOIN orders o ON o.id=e.ref JOIN checks k ON k.id=o.check_id LEFT JOIN restaurant_tables t ON t.id=k.table_id
        WHERE e.outlet_id=$1 AND e.user_id=$2 AND e.at>=$3 AND e.at<$4 AND NOT k.practice AND e.type IN ('order.accepted','order.rejected','kitchen.preparing','kitchen.ready','kitchen.served')
      UNION ALL SELECT e.at,e.type,'Table '||t.name,NULL FROM order_events e JOIN restaurant_tables t ON t.id=e.ref WHERE e.outlet_id=$1 AND e.user_id=$2 AND e.at>=$3 AND e.at<$4 AND e.type='table.assisted'
      UNION ALL SELECT v.created_at,'bill.made',v.number,v.total_paise::float8 FROM invoices v WHERE v.outlet_id=$1 AND v.created_by=$2 AND v.created_at>=$3 AND v.created_at<$4
      UNION ALL SELECT a.created_at,a.action,i.name||', '||${place}||': '||coalesce(a.detail->>'reason',''),NULL ${cancelled}
      UNION ALL SELECT a.created_at,a.action,coalesce(a.detail->>'number'||': '||(a.detail->>'reason'),''),CASE WHEN a.action='expense.add' THEN (a.detail->>'amount')::float8 END FROM audit_logs a
        WHERE a.organization_id=$5 AND a.user_id=$2 AND a.created_at>=$3 AND a.created_at<$4 AND a.detail->>'outlet'=$1::text AND a.action=ANY($6)
    ) x ORDER BY at DESC LIMIT 200`, [...args, c.org, AUDITED])).rows;
  return { date: day, totals: { ...taken, ...billed, ...kitchen, cancelledDishes: n }, activity };
}
