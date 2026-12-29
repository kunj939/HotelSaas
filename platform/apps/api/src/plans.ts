// Plan prices and restaurants' subscriptions, both managed by TableBloom's team in /admin.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { PLAN_CODES, type PlanPrices, planPricesSchema } from '@tablebloom/shared';
import { platformAdmin } from './admin';
import { type Db, scoped, type Tx } from './db';
import { DEMO_SETTING } from './demo';
import { parse, uuid } from './http';
import { ApiError } from './security';

/** Today's price list. The plans table is the only source; packages/shared/src/plans.ts holds the first prices. */
export async function readPrices(db: Db | Tx): Promise<PlanPrices> {
  const { rows } = await db.query('SELECT code,monthly_paise,annual_paise FROM plans');
  return Object.fromEntries(rows.map((r) => [r.code, { monthlyPaise: r.monthly_paise, annualPaise: r.annual_paise }])) as PlanPrices;
}

export const TODAY = `(now() AT TIME ZONE 'Asia/Kolkata')::date`;
const change = z.object({
  plan: z.enum(PLAN_CODES, 'Choose a plan'),
  status: z.enum(['trial', 'active', 'cancelled'], 'Choose a status'),
  until: z.iso.date('Enter an end date').refine((v) => v >= '2020-01-01' && v < '2100-01-01', 'Enter an end date'),
  monthlyPaise: z.number('Enter a price').int().min(0, 'Enter a price').max(100_000_000, 'That price is too high'),
});

export function planRoutes(app: FastifyInstance, db: Db) {
  app.get('/v1/plans', async () => ({ prices: await readPrices(db) }));

  app.post('/v1/admin/plan-prices', async (req) => {
    const user = await platformAdmin(db, req);
    const prices = parse(planPricesSchema, req.body);
    // One statement, so the website never sees half of a change.
    await db.query(
      `WITH old AS (SELECT jsonb_object_agg(code,jsonb_build_array(monthly_paise,annual_paise)) AS v FROM plans),
        saved AS (UPDATE plans p SET monthly_paise=(n.value->>'monthlyPaise')::int,annual_paise=(n.value->>'annualPaise')::int FROM jsonb_each($1::jsonb) n WHERE p.code=n.key)
       INSERT INTO audit_logs(user_id,action,detail) SELECT $2,'plan-prices.save',jsonb_build_object('from',old.v,'to',$1::jsonb) FROM old`, [JSON.stringify(prices), user.id]);
    return { prices: await readPrices(db) };
  });

  app.get('/v1/admin/subscriptions', async (req) => {
    const user = await platformAdmin(db, req);
    const demo = (await db.query('SELECT value FROM platform_settings WHERE key=$1', [DEMO_SETTING])).rows[0]?.value;
    const orgs = (await db.query<{ id: string }>('SELECT id FROM organizations WHERE deleted_at IS NULL')).rows;
    // Row-level security has no "see everything" exception, so the scope moves from one restaurant to the next.
    const list = await scoped(db, { userId: user.id }, async (t) => {
      const all = [];
      for (const { id } of orgs) {
        await t.query(`SELECT set_config('app.org_id',$1,true)`, [id]);
        all.push(...(await t.query(
          `SELECT g.id AS "organizationId",o.id AS "outletId",g.name AS restaurant,o.name AS outlet,o.city,g.id::text=$2::text AS demo,
             s.plan_code AS plan,s.status,s.current_period_end::text AS until,s.current_period_end-${TODAY} AS "daysLeft",s.agreed_monthly_paise AS "monthlyPaise",
             (SELECT json_build_object('name',u.full_name,'email',u.email) FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.organization_id=g.id AND m.role='owner' ORDER BY m.created_at LIMIT 1) AS owner
           FROM subscriptions s JOIN outlets o ON o.id=s.outlet_id AND o.deleted_at IS NULL JOIN organizations g ON g.id=s.organization_id WHERE s.organization_id=$1`, [id, demo ?? ''])).rows);
      }
      return all;
    });
    // The next one to renew comes first. Cancelled ones need nothing, so they go last.
    const rank = (s: { status: string }) => (s.status === 'cancelled' ? 1 : 0);
    list.sort((a, b) => rank(a) - rank(b) || a.daysLeft - b.daysLeft || a.restaurant.localeCompare(b.restaurant));
    return { subscriptions: list };
  });

  /** For money taken outside the website, a longer trial, or a different plan. */
  app.post<{ Params: { orgId: string; outletId: string } }>('/v1/admin/subscriptions/:orgId/:outletId', async (req) => {
    const user = await platformAdmin(db, req);
    const orgId = parse(uuid, req.params.orgId), outletId = parse(uuid, req.params.outletId), b = parse(change, req.body);
    await scoped(db, { userId: user.id, orgId }, async (t) => {
      const old = (await t.query(`SELECT plan_code AS plan,status,current_period_end::text AS until,agreed_monthly_paise AS "monthlyPaise" FROM subscriptions WHERE organization_id=$1 AND outlet_id=$2 FOR UPDATE`, [orgId, outletId])).rows[0];
      if (!old) throw new ApiError(404, 'Not found');
      await t.query('UPDATE subscriptions SET plan_code=$3,status=$4,current_period_end=$5,agreed_monthly_paise=$6 WHERE organization_id=$1 AND outlet_id=$2', [orgId, outletId, b.plan, b.status, b.until, b.monthlyPaise]);
      await t.query(`INSERT INTO audit_logs(organization_id,user_id,action,detail) VALUES($1,$2,'subscription.change',$3)`, [orgId, user.id, JSON.stringify({ outlet: outletId, from: old, to: b })]);
    });
    return { ok: true };
  });
}
