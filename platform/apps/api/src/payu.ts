// PayU hosted checkout. The buyer pays on PayU's page; only PayU's own answer to verify_payment decides the result.
import { createHash, randomBytes } from 'node:crypto';
import type { Config } from './config';

const sha512 = (parts: string[]) => createHash('sha512').update(parts.join('|')).digest('hex');
export const payuReady = (cfg: Config) => cfg.PAYU_KEY !== '' && cfg.PAYU_SALT !== '';
const payUrl = (cfg: Config) => (cfg.PAYU_STANDIN_URL || (cfg.PAYU_MODE === 'live' ? 'https://secure.payu.in' : 'https://test.payu.in')) + '/_payment';
const apiUrl = (cfg: Config) => (cfg.PAYU_STANDIN_URL || (cfg.PAYU_MODE === 'live' ? 'https://info.payu.in' : 'https://test.payu.in')) + '/merchant/postservice.php?form=2';

/** PayU allows 25 characters and needs a new one for every attempt. */
export const newTxnId = () => 'TB' + randomBytes(10).toString('hex');

/** The form the browser posts to PayU. The hash stops anyone changing the amount on the way. */
export function payuForm(cfg: Config, p: { txnid: string; amountPaise: number; product: string; name: string; email: string; mobile: string; returnUrl: string }) {
  const f = {
    key: cfg.PAYU_KEY, txnid: p.txnid, amount: (p.amountPaise / 100).toFixed(2), productinfo: p.product,
    firstname: p.name.replace(/[^A-Za-z ]+/g, '').trim().slice(0, 20).trim() || 'Owner', email: p.email, phone: p.mobile, surl: p.returnUrl, furl: p.returnUrl,
  };
  return { action: payUrl(cfg), fields: { ...f, hash: sha512([f.key, f.txnid, f.amount, f.productinfo, f.firstname, f.email, ...Array(10).fill(''), cfg.PAYU_SALT]) } };
}

export type PayuResult = { state: 'success'; payuId: string; amountPaise: number } | { state: 'failed' } | { state: 'unknown' };

/** Asks PayU what really happened to one transaction. */
export async function payuVerify(cfg: Config, txnid: string): Promise<PayuResult> {
  const command = 'verify_payment';
  const res = await fetch(apiUrl(cfg), {
    method: 'POST', signal: AbortSignal.timeout(20_000),
    body: new URLSearchParams({ key: cfg.PAYU_KEY, command, var1: txnid, hash: sha512([cfg.PAYU_KEY, command, txnid, cfg.PAYU_SALT]) }),
  });
  if (!res.ok) throw new Error(`PayU answered HTTP ${res.status}`);
  const body = await res.json() as { transaction_details?: Record<string, { status?: string; amt?: string | number; mihpayid?: string | number } | undefined> };
  const d = body.transaction_details?.[txnid], status = String(d?.status ?? '').toLowerCase();
  if (status === 'success') return { state: 'success', payuId: String(d!.mihpayid ?? ''), amountPaise: Math.round(Number(d!.amt) * 100) };
  return { state: status === 'failure' || status === 'failed' ? 'failed' : 'unknown' };
}
