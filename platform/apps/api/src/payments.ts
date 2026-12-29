// Plan payments, through PayU or by UPI to TableBloom's own account. The team then sets up or extends the restaurant.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { buyerSchema, getPlan, type PaymentInfo, planPaymentSchema, planPrice, type Upi } from '@tablebloom/shared';
import { platformAdmin } from './admin';
import type { Config } from './config';
import { type Db, scoped, type Tx } from './db';
import { parse, uuid } from './http';
import { newTxnId, payuForm, payuReady, payuVerify } from './payu';
import { readPrices, TODAY } from './plans';
import { ApiError, rateLimit } from './security';

const PAGE = 50;
/** Exempt from the origin check in app.ts, because PayU's page posts to it. */
export const PAYU_RETURN = '/v1/payu/return';

async function readUpi(db: Db): Promise<Upi | null> {
  const { rows } = await db.query<{ key: string; value: string }>(`SELECT key,value FROM platform_settings WHERE key IN ('upi_id','upi_name')`);
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return s.upi_id ? { id: s.upi_id, name: s.upi_name || 'TableBloom' } : null;
}

/** Gets the result of a PayU payment from PayU and stores it. Safe to repeat. */
async function settle(cfg: Config, db: Db, txnid: string): Promise<'success' | 'failed' | 'pending'> {
  const p = (await db.query(`SELECT id,status,amount_paise FROM plan_payments WHERE method='payu' AND reference=$1`, [txnid])).rows[0];
  if (!p) return 'failed';
  if (p.status === 'paid' || p.status === 'approved') return 'success';
  const r = await payuVerify(cfg, txnid);
  if (r.state === 'unknown') return 'pending';
  if (r.state === 'failed') {
    await db.query(`UPDATE plan_payments SET status='failed' WHERE id=$1 AND status='started'`, [p.id]);
    return 'failed';
  }
  if (r.amountPaise !== p.amount_paise) throw new Error('PayU reports a different amount');
  // A payment marked failed can still succeed later, so both states may move to paid.
  await db.query(`UPDATE plan_payments SET status='paid',payu_id=$2 WHERE id=$1 AND status IN ('started','failed')`, [p.id, r.payuId]);
  return 'success';
}

/** Marks a received payment as used for one restaurant. Fails if it was already used, or if no money was received. */
export async function usePayment(t: Tx, paymentId: string, orgId: string, adminId: string): Promise<{ plan: string; months: number; amountPaise: number }> {
  const p = (await t.query(`UPDATE plan_payments SET status='approved',organization_id=$2,reviewed_by=$3,reviewed_at=now() WHERE id=$1 AND status IN ('pending','paid') AND NOT test
    RETURNING plan_code AS plan,months,amount_paise AS "amountPaise"`, [paymentId, orgId, adminId])).rows[0];
  if (!p) throw new ApiError(409, 'This payment cannot be used. It was already reviewed, or no money was received.');
  return p;
}

export function paymentRoutes(app: FastifyInstance, cfg: Config, db: Db) {
  app.get('/v1/payment-info', async (): Promise<PaymentInfo> => ({ payu: payuReady(cfg) ? { merchant: cfg.PAYU_MERCHANT_NAME } : null, upi: await readUpi(db), prices: await readPrices(db) }));

  app.post('/v1/plan-payments/payu', async (req) => {
    const b = parse(buyerSchema, req.body);
    if (b.website) throw new ApiError(400, 'Check the form and try again.');
    if (!payuReady(cfg)) throw new ApiError(503, 'Online payment is not open yet. Please book a demo.');
    await rateLimit(db, cfg, 'pay-ip', req.ip, 20, 60);
    await rateLimit(db, cfg, 'pay-mobile', b.mobile, 10, 24 * 60);
    // The amount comes from the price list, never from the browser.
    const txnid = newTxnId(), amountPaise = planPrice(await readPrices(db), b.plan, b.months);
    await db.query(`INSERT INTO plan_payments(restaurant_name,owner_name,mobile,email,city,plan_code,months,amount_paise,method,reference,test,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'payu',$9,$10,'started')`,
      [b.restaurantName, b.ownerName, b.mobile, b.email, b.city, b.plan, b.months, amountPaise, txnid, cfg.PAYU_MODE !== 'live']);
    return payuForm(cfg, {
      txnid, amountPaise, product: `TableBloom ${getPlan(b.plan).name} ${b.months === 12 ? '1 year' : '1 month'}`, name: b.ownerName, email: b.email, mobile: b.mobile,
      // app.ts has checked this origin against WEB_ORIGINS. PayU sends the buyer back through the same website.
      returnUrl: `${req.headers.origin}${PAYU_RETURN}`,
    });
  });

  // PayU posts here from the buyer's browser, and as a webhook with ?webhook=1. The post only says which payment to look up.
  app.register(async (s) => {
    s.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) => done(null, Object.fromEntries(new URLSearchParams(body as string))));
    s.post<{ Querystring: { webhook?: string } }>(PAYU_RETURN, async (req, reply) => {
      const txnid = String((req.body as { txnid?: unknown } | null)?.txnid ?? '');
      let result: string = 'failed';
      if (/^TB[0-9a-f]{20}$/.test(txnid)) {
        result = await settle(cfg, db, txnid).catch((e: Error) => { req.log.error({ reason: e.message, txnid }, 'PayU payment was not settled'); return 'pending'; });
      }
      if (req.query.webhook) return reply.send({ ok: true });
      return reply.code(303).header('location', `/buy?payment=${result}`).send();
    });
  });

  app.post('/v1/plan-payments', async (req, reply) => {
    const b = parse(planPaymentSchema, req.body);
    if (b.website) return reply.code(201).send({ ok: true });
    await rateLimit(db, cfg, 'pay-ip', req.ip, 20, 60);
    await rateLimit(db, cfg, 'pay-mobile', b.mobile, 10, 24 * 60);
    if (!(await readUpi(db))) throw new ApiError(503, 'Online payment is not open yet. Please book a demo.');
    await db.query(`INSERT INTO plan_payments(restaurant_name,owner_name,mobile,email,city,plan_code,months,amount_paise,method,reference,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'upi',$9,'pending')`,
      [b.restaurantName, b.ownerName, b.mobile, b.email, b.city, b.plan, b.months, planPrice(await readPrices(db), b.plan, b.months), b.utr])
      .catch((e: { code?: string }) => { throw e.code === '23505' ? new ApiError(409, 'We already have this reference number.', { utr: 'We already have this reference number. If you sent it, there is nothing more to do.' }) : e; });
    return reply.code(201).send({ ok: true });
  });

  app.get('/v1/admin/payments', async (req) => {
    await platformAdmin(db, req);
    const { page } = parse(z.object({ page: z.coerce.number().int().min(1).max(10_000).default(1) }), req.query);
    const { rows } = await db.query(
      `SELECT p.id,p.restaurant_name AS "restaurantName",p.owner_name AS "ownerName",p.mobile,p.email,p.city,p.plan_code AS plan,p.months,p.amount_paise AS "amountPaise",
         p.method,p.reference,p.payu_id AS "payuId",p.test,p.status,p.created_at AS "createdAt"
       FROM plan_payments p ORDER BY p.status IN ('pending','paid') DESC,p.created_at DESC,p.id DESC LIMIT $1 OFFSET $2`, [PAGE + 1, (page - 1) * PAGE]);
    return { payments: rows.slice(0, PAGE), hasMore: rows.length > PAGE, upi: await readUpi(db), payu: payuReady(cfg) ? cfg.PAYU_MODE : null };
  });

  app.post('/v1/admin/payment-settings', async (req) => {
    const user = await platformAdmin(db, req);
    const b = parse(z.object({
      id: z.string().trim().toLowerCase().refine((v) => v === '' || /^[a-z0-9.\-_]{2,80}@[a-z0-9]{2,40}$/.test(v), 'Enter a valid UPI ID, for example yourname@okaxis'),
      name: z.string().trim().max(60),
    }), req.body);
    await db.query(`WITH saved AS (INSERT INTO platform_settings(key,value) VALUES('upi_id',$1),('upi_name',$2) ON CONFLICT (key) DO UPDATE SET value=excluded.value,updated_at=now())
      INSERT INTO audit_logs(user_id,action,detail) VALUES($3,'settings.upi',$4)`, [b.id, b.name, user.id, JSON.stringify({ upi: b.id })]);
    return { ok: true };
  });

  /** For a buyer who closed the browser before returning from PayU. */
  app.post<{ Params: { id: string } }>('/v1/admin/payments/:id/check', async (req) => {
    await platformAdmin(db, req);
    if (!payuReady(cfg)) throw new ApiError(503, 'PayU is not set up.');
    const p = (await db.query(`SELECT reference FROM plan_payments WHERE id=$1 AND method='payu'`, [parse(uuid, req.params.id)])).rows[0];
    if (!p) throw new ApiError(404, 'Not found');
    const result = await settle(cfg, db, p.reference).catch((e: Error) => {
      req.log.error({ reason: e.message, txnid: p.reference }, 'PayU payment was not settled');
      throw new ApiError(502, 'PayU could not confirm this payment. Look it up in your PayU dashboard.');
    });
    return { result };
  });

  /** For a restaurant that already has an account. A new one is approved while adding it, see createRestaurant. */
  app.post<{ Params: { id: string } }>('/v1/admin/payments/:id/approve', async (req) => {
    const user = await platformAdmin(db, req);
    const id = parse(uuid, req.params.id);
    const b = parse(z.object({ organizationId: uuid, outletId: uuid }), req.body);
    return scoped(db, { userId: user.id, orgId: b.organizationId }, async (t) => {
      const p = await usePayment(t, id, b.organizationId, user.id);
      // Paid time starts after the days that are left, so paying early never loses any.
      const s = (await t.query(`UPDATE subscriptions SET plan_code=$3,status='active',agreed_monthly_paise=$4,current_period_end=(greatest(current_period_end,${TODAY})+make_interval(months=>$5::int))::date
        WHERE organization_id=$1 AND outlet_id=$2 RETURNING current_period_end::text AS until`, [b.organizationId, b.outletId, p.plan, Math.round(p.amountPaise / p.months), p.months])).rows[0];
      if (!s) throw new ApiError(404, 'Not found');
      await t.query(`INSERT INTO audit_logs(organization_id,user_id,action,detail) VALUES($1,$2,'plan-payment.approve',$3)`, [b.organizationId, user.id, JSON.stringify({ payment: id, outlet: b.outletId, until: s.until })]);
      return { until: s.until };
    });
  });

  /** Only for a UPI reference that is not in the bank account. Money confirmed by PayU is refunded from the PayU dashboard. */
  app.post<{ Params: { id: string } }>('/v1/admin/payments/:id/reject', async (req) => {
    const user = await platformAdmin(db, req);
    const { rowCount } = await db.query(`UPDATE plan_payments SET status='rejected',reviewed_by=$2,reviewed_at=now() WHERE id=$1 AND status='pending'`, [parse(uuid, req.params.id), user.id]);
    if (!rowCount) throw new ApiError(409, 'This payment has already been reviewed.');
    await db.query(`INSERT INTO audit_logs(user_id,action,detail) VALUES($1,'plan-payment.reject',$2)`, [user.id, JSON.stringify({ payment: req.params.id })]);
    return { ok: true };
  });
}
