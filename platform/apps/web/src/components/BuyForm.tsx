'use client';
import Link from 'next/link';
import QRCode from 'qrcode';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { annualSaving, buyerSchema, formatPaise, type PaymentInfo, type Plan, type PlanCode, planPaymentSchema, upiLink, withPrices } from '@tablebloom/shared';
import { patient, request, RequestError } from '@/lib/client';

type Errors = Record<string, string>;
export type PaymentResult = 'success' | 'pending' | 'failed';
const box = 'rounded-2xl border border-line bg-white p-5 sm:p-8';
const choice = 'flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border border-ink/20 px-4 py-2 has-checked:border-brand-dark has-checked:bg-soft';

/** Leaves the website for PayU's own payment page. */
function openPayu({ action, fields }: { action: string; fields: Record<string, string> }) {
  const f = document.createElement('form');
  f.method = 'POST'; f.action = action;
  for (const [name, value] of Object.entries(fields)) { const i = document.createElement('input'); i.type = 'hidden'; i.name = name; i.value = value; f.append(i); }
  document.body.append(f); f.submit();
}

const Done = ({ title, children }: { title: string; children: ReactNode }) => (
  <div role="status" className="rounded-2xl border-2 border-ok p-6 sm:p-9"><h2 className="text-2xl">{title}</h2><p className="mt-3 text-lg text-muted">{children}</p><Link href="/" className="btn-line mt-6">Back to home</Link></div>
);

export function BuyForm({ plans: listed, initial, result }: { plans: readonly Plan[]; initial: PlanCode; result?: PaymentResult }) {
  const [plan, setPlan] = useState<PlanCode>(initial);
  const [months, setMonths] = useState<1 | 12>(1);
  const [info, setInfo] = useState<PaymentInfo | null>(null);
  const [problem, setProblem] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const form = useRef<HTMLFormElement>(null);
  // The page may be a few minutes old. The API’s prices are the ones it charges, so they win.
  const plans = info?.prices ? withPrices(info.prices) : listed, chosen = plans.find((p) => p.code === plan)!, name = chosen.name;
  const cost = (m: 1 | 12) => (m === 12 ? chosen.annualPaise : chosen.monthlyPaise), price = cost(months);
  // PayU is used when it is set up. Direct UPI is the fallback.
  const payu = info?.payu ?? null, upi = payu ? null : info?.upi ?? null;
  const link = upi ? upiLink(upi, price, `TableBloom ${name}`) : '';

  useEffect(() => {
    let live = true;
    patient(() => request<PaymentInfo>('/v1/payment-info')).then((r) => { if (live) setInfo(r); }, () => { if (live) setProblem('We could not open the payment details.'); });
    return () => { live = false; };
  }, [attempt]);
  useEffect(() => {
    if (!link) return;
    let live = true;
    void QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then((s) => { if (live) setQr(s); });
    return () => { live = false; };
  }, [link]);
  // The browser's Back button on PayU's page can restore this page with the button still disabled.
  useEffect(() => {
    const back = (e: PageTransitionEvent) => { if (e.persisted) setState((s) => (s === 'sending' ? 'idle' : s)); };
    addEventListener('pageshow', back);
    return () => removeEventListener('pageshow', back);
  }, []);

  const show = (e: Errors) => {
    setErrors(e);
    const first = Object.keys(e)[0];
    if (first) (form.current?.elements.namedItem(first) as HTMLElement | null)?.focus?.();
  };
  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const values = { ...Object.fromEntries(new FormData(ev.currentTarget)), plan, months };
    const parsed = payu ? buyerSchema.safeParse(values) : planPaymentSchema.safeParse(values);
    if (!parsed.success) {
      const e: Errors = {};
      for (const i of parsed.error.issues) e[String(i.path[0])] ??= i.message;
      return show(e);
    }
    setErrors({}); setState('sending');
    try {
      if (payu) openPayu(await request('/v1/plan-payments/payu', parsed.data));
      else { await request('/v1/plan-payments', parsed.data); setState('done'); }
    } catch (x) {
      setState('idle');
      const fields = x instanceof RequestError ? x.fields : {};
      show(Object.keys(fields).length ? fields : { form: (x as Error).message });
    }
  }

  if (result === 'success') return <Done title="Payment received.">PayU has confirmed your payment. We will call you to set up your account and start your plan.</Done>;
  if (result === 'pending') return <Done title="We are waiting for PayU.">PayU has not confirmed the payment yet. Please do not pay again. We will check it and call you.</Done>;
  if (state === 'done') return <Done title="We have your payment details.">We will look for the payment in our bank account, then call you to start your {name} plan. Keep the receipt in your UPI app until then.</Done>;

  const field = (id: string, label: string, control: ReactNode, hint?: string) => (
    <div><label htmlFor={id} className="mb-1.5 block font-semibold">{label}</label>{control}{hint && <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted">{hint}</p>}{errors[id] && <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-[#b42318]">{errors[id]}</p>}</div>
  );
  const props = (id: string, hint = false) => ({ id, name: id, className: 'field', 'aria-invalid': errors[id] ? true : undefined, 'aria-describedby': [hint && `${id}-hint`, errors[id] && `${id}-error`].filter(Boolean).join(' ') || undefined });

  return (
    <>
      {result === 'failed' && <p role="alert" className="mb-6 rounded-xl bg-[#fdecea] p-5 font-medium text-[#8f1d13]">The payment was not completed. You can try again below. If money has left your account, write to us before paying again.</p>}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className={box}>
          <h2 className="text-2xl">{upi ? '1. Choose and pay' : '1. Choose your plan'}</h2>
          <fieldset className="mt-5"><legend className="mb-2 font-semibold">Plan</legend><div className="grid gap-2">{plans.map((p) => <label key={p.code} className={choice}><input type="radio" name="plan-choice" checked={plan === p.code} onChange={() => setPlan(p.code)} className="size-5 accent-brand-dark" /><span className="mr-auto font-semibold">{p.name}</span><span className="text-muted">{formatPaise(p.monthlyPaise)} / month</span></label>)}</div></fieldset>
          <fieldset className="mt-5"><legend className="mb-2 font-semibold">Pay for</legend><div className="grid gap-2 sm:grid-cols-2">{([[1, '1 month'], [12, '1 year']] as const).map(([m, label]) => <label key={m} className={choice}><input type="radio" name="months-choice" checked={months === m} onChange={() => setMonths(m)} className="size-5 accent-brand-dark" /><span><span className="block font-semibold">{label}</span><span className="block text-sm text-muted">{formatPaise(cost(m))}{m === 12 && annualSaving(chosen) > 0 && `, save ${formatPaise(annualSaving(chosen))}`}</span></span></label>)}</div></fieldset>
          <p className="mt-6 flex items-baseline justify-between border-t border-line pt-5"><span className="text-lg font-semibold">Pay now</span><output className="font-display text-4xl font-extrabold tracking-tight">{formatPaise(price)}</output></p>
          <p className="mt-1 text-sm text-muted">For one outlet. This is a single payment, not autopay.</p>
          <div aria-live="polite">
            {problem ? <div className="mt-6"><p className="font-medium text-[#b42318]">{problem}</p><button className="btn-sm-line mt-3" onClick={() => { setProblem(''); setAttempt((n) => n + 1); }}>Try again</button></div>
              : !info ? <p className="mt-6 text-muted">Opening payment details. This can take up to a minute.</p>
              : upi ? <div className="mt-6 rounded-xl bg-surface p-5 text-center">
                  <div role="img" aria-label={`UPI QR code to pay ${formatPaise(price)}`} className="day mx-auto w-52 overflow-hidden rounded-lg bg-white p-2" dangerouslySetInnerHTML={{ __html: qr }} />
                  <p className="mt-3">Scan with any UPI app, or pay to</p>
                  <p className="font-semibold break-all">{upi.id}</p><p className="text-sm text-muted">{upi.name}</p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2"><a href={link} className="btn-sm md:hidden">Open UPI app</a><button type="button" className="btn-sm-line" onClick={() => { void navigator.clipboard?.writeText(upi.id).then(() => setCopied(true)); }}>{copied ? 'Copied' : 'Copy UPI ID'}</button></div>
                </div>
              : !payu && <div className="mt-6 rounded-xl bg-soft p-5"><p className="font-semibold">Online payment is not open yet.</p><p className="mt-1 text-muted">Book a demo and we will set up your plan with you.</p><Link href="/demo" className="btn mt-4">Book a free demo</Link></div>}
          </div>
        </div>
        {(payu || upi) && <form ref={form} onSubmit={submit} noValidate className={`${box} grid gap-5`}>
          <h2 className="text-2xl">{payu ? '2. Your details' : '2. Tell us you have paid'}</h2>
          {upi && field('utr', 'UPI reference number', <input {...props('utr', true)} autoComplete="off" maxLength={40} />, 'Usually 12 digits. Your UPI app shows it on the payment receipt as UTR or UPI Ref No.')}
          {field('restaurantName', 'Restaurant name', <input {...props('restaurantName')} autoComplete="organization" maxLength={120} />)}
          {field('ownerName', 'Your name', <input {...props('ownerName')} autoComplete="name" maxLength={80} />)}
          {field('mobile', 'Mobile number', <input {...props('mobile')} type="tel" autoComplete="tel" maxLength={20} />)}
          {field('email', 'Email', <input {...props('email', true)} type="email" autoComplete="email" maxLength={50} />, 'You will sign in to TableBloom with this email.')}
          {field('city', 'City', <input {...props('city')} autoComplete="address-level2" maxLength={80} />)}
          <div className="absolute -left-[9999px]" aria-hidden="true"><label htmlFor="website">Leave this empty</label><input id="website" name="website" tabIndex={-1} autoComplete="off" /></div>
          {errors.form && <p role="alert" className="rounded-lg bg-[#fdecea] p-4 font-medium text-[#8f1d13]">{errors.form}</p>}
          <button disabled={state === 'sending'} className="btn w-full">{payu ? (state === 'sending' ? 'Opening PayU' : `Pay ${formatPaise(price)}`) : state === 'sending' ? 'Sending' : 'Send payment details'}</button>
          {payu && <p className="text-sm text-muted">You will pay on PayU’s secure page.{payu.merchant && <> It shows the name <b>{payu.merchant}</b>, which is TableBloom’s billing account.</>}</p>}
          <p className="text-sm text-muted">We use these details to match your payment and set up your account. See the <Link href="/privacy" className="link">privacy policy</Link> and <Link href="/terms" className="link">terms</Link>.</p>
        </form>}
      </div>
    </>
  );
}
