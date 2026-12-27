import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { can, type Design, type FeatureKey, FEATURES, hasFeature, type Permission, type PlanCode, planWith } from '@tablebloom/shared';
import { type Db, scoped, type Tx } from './db';
import { type Actor, ApiError, requireActor } from './security';

export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const r = schema.safeParse(input);
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const i of r.error.issues) fields[i.path.join('.') || 'form'] ??= i.message;
  throw new ApiError(400, Object.values(fields)[0] ?? 'Check the form and try again.', fields);
}
export const uuid = z.uuid('Not found');
export const text = (label: string, max: number) => z.string().trim().min(1, `Enter ${label}`).max(max, `Keep ${label} under ${max} characters`);
export const operationId = z.string().regex(/^[A-Za-z0-9-]{16,80}$/, 'Invalid request ID');

export interface Outlet {
  id: string; organization_id: string; name: string; city: string | null; timezone: string; address: string | null; phone: string | null; gstin: string | null;
  tax_bp: number; qr_ordering: boolean; bill_prefix: string; receipt_mm: number; loyalty_bp: number;
  design: Design | null;
  /** Set for signed-in staff. Guests' pages do not need it. */
  plan?: PlanCode;
}
/** A plan that has ended or was cancelled still counts: a restaurant must never lose a screen during service. */
export const allows = (o: Outlet, f: FeatureKey) => hasFeature(o.plan ?? 'basic', f);
export function needsFeature(o: Outlet, f: FeatureKey) {
  if (!allows(o, f)) throw new ApiError(403, `${FEATURES[f].label} is part of the ${planWith(f).name} plan.`);
}
export interface Scope { t: Tx; org: string; outlet: Outlet; userId: string | null }
export interface Ctx<B = unknown> extends Scope { user: Actor; userId: string; role: string; body: B; params: Record<string, string>; query: Record<string, unknown>; reply: FastifyReply; /** Runs once the transaction has been saved. */ after: (fn: () => void) => void }

export const OUTLET_PATH = '/v1/organizations/:orgId/outlets/:outletId';

/** Registers outlet routes. Each runs in one transaction, limited to the caller's tenant, outlet, permission and plan. */
export function outletRoutes(app: FastifyInstance, db: Db) {
  return <S extends z.ZodType = z.ZodUnknown>(method: 'GET' | 'POST', path: string, permission: Permission | null, schema: S | null, fn: (c: Ctx<z.output<S>>) => Promise<unknown>, feature?: FeatureKey, options: { bodyLimit?: number } = {}) =>
    app.route({
      method, url: OUTLET_PATH + path, ...options,
      // A large body is read only for someone who is signed in.
      ...(options.bodyLimit ? { onRequest: async (req) => { await requireActor(db, req); } } : {}),
      handler: async (req, reply) => {
        const user = await requireActor(db, req);
        const params = req.params as Record<string, string>;
        for (const v of Object.values(params)) parse(uuid, v);
        const body = (schema ? parse(schema, req.body) : undefined) as z.output<S>;
        const later: (() => void)[] = [];
        const answer = await scoped(db, { userId: user.id, orgId: params.orgId! }, async (t) => {
          const row = (await t.query(
            `SELECT o.*, m.role, s.plan_code AS plan FROM memberships m JOIN organizations g ON g.id=m.organization_id AND g.deleted_at IS NULL
             JOIN outlets o ON o.organization_id=m.organization_id AND o.id=$2 AND o.deleted_at IS NULL
             LEFT JOIN subscriptions s ON s.outlet_id=o.id
             WHERE m.organization_id=$1 AND m.user_id=$3
               AND (m.all_outlets OR EXISTS (SELECT 1 FROM membership_outlets x WHERE x.membership_id=m.id AND x.outlet_id=o.id))`,
            [params.orgId, params.outletId, user.id])).rows[0];
          if (!row) throw new ApiError(404, 'Not found');
          if (permission && !can(row.role, permission)) throw new ApiError(403, 'Your role does not allow this. Ask a manager.');
          if (feature) needsFeature(row, feature);
          // Bills neither earn nor take points without the feature. The saved setting and balances stay.
          if (!allows(row, 'crm_loyalty')) row.loyalty_bp = 0;
          return fn({ t, org: params.orgId!, outlet: row, user, userId: user.id, role: row.role, body, params, query: req.query as Record<string, unknown>, reply, after: (f) => { later.push(f); } });
        });
        for (const f of later) f();
        return answer;
      },
    });
}

/** Tells live screens to refresh. Call it last: it holds an outlet-wide lock until commit. */
export async function event(c: Scope, type: string, ref: string | null = null) {
  // Without the lock, a lower ID could commit after a screen had already seen a higher one, and be missed.
  await c.t.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))', [c.outlet.id]);
  await c.t.query('INSERT INTO order_events(organization_id,outlet_id,type,ref,user_id) VALUES($1,$2,$3,$4,$5)', [c.org, c.outlet.id, type, ref, c.userId]);
}
export const audit = (c: Scope, action: string, detail: object = {}) =>
  c.t.query('INSERT INTO audit_logs(organization_id,user_id,action,detail) VALUES($1,$2,$3,$4)', [c.org, c.userId, action, JSON.stringify({ outlet: c.outlet.id, ...detail })]);
/** Part of the caller's transaction, so a failed request leaves no gap. */
export async function nextNumber(c: Scope, key: string): Promise<number> {
  return (await c.t.query(`INSERT INTO counters VALUES($1,$2,$3,1) ON CONFLICT (outlet_id,key) DO UPDATE SET value=counters.value+1 RETURNING value`, [c.org, c.outlet.id, key])).rows[0].value;
}
export async function businessDate(c: Scope): Promise<string> {
  return (await c.t.query('SELECT (now() AT TIME ZONE $1)::date::text AS d', [c.outlet.timezone])).rows[0].d;
}
