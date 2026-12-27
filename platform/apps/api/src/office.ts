// Stock, recipes, expenses, customers and reports.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from './db';
import { audit, businessDate, event, outletRoutes, parse, text, uuid } from './http';
import { ApiError } from './security';

export function officeRoutes(app: FastifyInstance, db: Db) {
  const on = outletRoutes(app, db);

  on('GET', '/stock', 'stock', null, async (c) => ({
    ingredients: (await c.t.query(`SELECT i.id,i.name,i.unit,i.low_level AS "lowLevel",coalesce(sum(m.quantity),0)::float8 AS quantity FROM ingredients i LEFT JOIN stock_movements m ON m.ingredient_id=i.id WHERE i.outlet_id=$1 GROUP BY i.id ORDER BY i.name`, [c.outlet.id])).rows,
    recipes: (await c.t.query(`SELECT menu_item_id AS "itemId",ingredient_id AS "ingredientId",quantity FROM recipes WHERE outlet_id=$1`, [c.outlet.id])).rows,
    history: (await c.t.query(`SELECT m.id::text,m.kind,m.quantity,m.note,m.at,i.name,i.unit FROM stock_movements m JOIN ingredients i ON i.id=m.ingredient_id WHERE m.outlet_id=$1 ORDER BY m.id DESC LIMIT 50`, [c.outlet.id])).rows,
  }));
  on('POST', '/stock/ingredients', 'stock', z.object({ name: text('an ingredient', 80), unit: z.enum(['g', 'ml', 'pcs']), lowLevel: z.number().int().min(0).max(100_000_000) }), async (c) => {
    const r = await c.t.query('INSERT INTO ingredients(organization_id,outlet_id,name,unit,low_level) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id', [c.org, c.outlet.id, c.body.name, c.body.unit, c.body.lowLevel]);
    if (!r.rowCount) throw new ApiError(409, 'That ingredient already exists.');
    return r.rows[0];
  });
  on('POST', '/stock/movements', 'stock', z.object({ ingredientId: uuid, kind: z.enum(['purchase', 'wastage', 'count']), quantity: z.number().int().min(0).max(100_000_000), note: z.string().trim().max(200).default('') }), async (c) => {
    const b = c.body;
    // The lock stops a count and another entry from both starting from the same old figure.
    if (!(await c.t.query('SELECT 1 FROM ingredients WHERE id=$1 AND outlet_id=$2 FOR UPDATE', [b.ingredientId, c.outlet.id])).rowCount) throw new ApiError(404, 'Ingredient not found');
    if (b.kind !== 'count' && !b.quantity) throw new ApiError(400, 'Enter a quantity');
    const now = (await c.t.query('SELECT coalesce(sum(quantity),0)::float8 AS q FROM stock_movements WHERE ingredient_id=$1', [b.ingredientId])).rows[0].q;
    // A count records the difference, so the ledger still explains every change.
    const change = b.kind === 'purchase' ? b.quantity : b.kind === 'wastage' ? -b.quantity : b.quantity - now;
    await c.t.query('INSERT INTO stock_movements(organization_id,outlet_id,ingredient_id,kind,quantity,note,user_id) VALUES($1,$2,$3,$4,$5,$6,$7)', [c.org, c.outlet.id, b.ingredientId, b.kind, change, b.note, c.userId]);
    await audit(c, 'stock.' + b.kind, { ingredient: b.ingredientId, change });
    await event(c, 'stock.changed', b.ingredientId);
    return { quantity: now + change };
  });
  on('POST', '/stock/recipes', 'stock', z.object({ itemId: uuid, lines: z.array(z.object({ ingredientId: uuid, quantity: z.number().int().min(1).max(1_000_000) })).max(40) }), async (c) => {
    await c.t.query('DELETE FROM recipes WHERE menu_item_id=$1 AND outlet_id=$2', [c.body.itemId, c.outlet.id]);
    for (const l of c.body.lines) {
      await c.t.query('INSERT INTO recipes VALUES($1,$2,$3,$4,$5)', [c.org, c.outlet.id, c.body.itemId, l.ingredientId, l.quantity])
        .catch((e: { code?: string }) => { throw e.code === '23505' ? new ApiError(400, 'Use each ingredient once.') : e.code === '23503' ? new ApiError(404, 'Dish or ingredient not found') : e; });
    }
    return { ok: true };
  }, 'advanced_inventory');

  on('GET', '/expenses', 'reports', null, async (c) => ({ expenses: (await c.t.query(`SELECT id,category,amount_paise AS amount,note,spent_on::text AS date FROM expenses WHERE outlet_id=$1 ORDER BY spent_on DESC,created_at DESC LIMIT 200`, [c.outlet.id])).rows }), 'expense_management');
  on('POST', '/expenses', 'reports', z.object({ category: text('a category', 60), amountPaise: z.number().int().min(1, 'Enter an amount').max(1_000_000_000), note: z.string().trim().max(200).default(''), date: z.iso.date('Choose a date') }), async (c) => {
    const b = c.body;
    await c.t.query('INSERT INTO expenses(organization_id,outlet_id,category,amount_paise,note,spent_on,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)', [c.org, c.outlet.id, b.category, b.amountPaise, b.note, b.date, c.userId]);
    await audit(c, 'expense.add', { amount: b.amountPaise }); return { ok: true };
  }, 'expense_management');

  on('GET', '/customers', 'bill', null, async (c) => ({
    customers: (await c.t.query(`SELECT id,name,phone,visits,spent_paise::float8 AS spent,last_visit AS "lastVisit",(SELECT greatest(coalesce(sum(points),0),0)::int FROM loyalty_transactions l WHERE l.customer_id=customers.id) AS points FROM customers WHERE outlet_id=$1 ORDER BY last_visit DESC LIMIT 500`, [c.outlet.id])).rows,
    feedback: (await c.t.query(`SELECT f.id,f.rating,f.comment,f.created_at AS "createdAt",t.name AS "table" FROM feedback f JOIN orders o ON o.id=f.order_id JOIN checks k ON k.id=o.check_id LEFT JOIN restaurant_tables t ON t.id=k.table_id WHERE f.outlet_id=$1 ORDER BY f.created_at DESC LIMIT 100`, [c.outlet.id])).rows,
  }));

  on('GET', '/reports', 'reports', null, async (c) => {
    const today = await businessDate(c);
    const q = parse(z.object({ from: z.iso.date().default(today), to: z.iso.date().default(today) }).refine((r) => r.from <= r.to, 'The start date is after the end date'), c.query);
    const get = (sql: string, ...more: unknown[]) => c.t.query(sql, [c.outlet.id, q.from, q.to, ...more]).then((r) => r.rows);
    const where = `outlet_id=$1 AND business_date BETWEEN $2 AND $3 AND status='issued'`;
    const [sum] = await get(`SELECT count(*)::int AS bills,coalesce(sum(total_paise),0)::float8 AS collected,coalesce(sum(subtotal_paise-discount_paise),0)::float8 AS "netSales",coalesce(sum(discount_paise),0)::float8 AS discounts,coalesce(sum(cgst_paise+sgst_paise),0)::float8 AS tax FROM invoices WHERE ${where}`);
    const [cancelled] = await get(`SELECT count(*)::int AS bills FROM invoices WHERE outlet_id=$1 AND business_date BETWEEN $2 AND $3 AND status='cancelled'`);
    const [spent] = await get('SELECT coalesce(sum(amount_paise),0)::float8 AS n FROM expenses WHERE outlet_id=$1 AND spent_on BETWEEN $2 AND $3');
    return {
      ...q, ...sum, cancelledBills: cancelled!.bills, expenses: spent!.n,
      modes: await get(`SELECT p.mode,sum(p.amount_paise)::float8 AS amount FROM payments p JOIN invoices i ON i.id=p.invoice_id WHERE i.outlet_id=$1 AND i.business_date BETWEEN $2 AND $3 AND i.status='issued' GROUP BY 1 ORDER BY 2 DESC`),
      items: await get(`SELECT l->>'name' AS name,sum((l->>'quantity')::int)::int AS quantity,sum((l->>'quantity')::int*(l->>'unitPaise')::int)::float8 AS amount FROM invoices,jsonb_array_elements(snapshot->'lines') l WHERE ${where} GROUP BY 1 ORDER BY 2 DESC,1 LIMIT 20`),
      hours: await get(`SELECT extract(hour FROM created_at AT TIME ZONE $4)::int AS hour,sum(total_paise)::float8 AS amount FROM invoices WHERE ${where} GROUP BY 1 ORDER BY 1`, c.outlet.timezone),
      days: await get(`SELECT business_date::text AS date,count(*)::int AS bills,sum(total_paise)::float8 AS amount FROM invoices WHERE ${where} GROUP BY 1 ORDER BY 1`),
    };
  });
}
