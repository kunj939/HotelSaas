'use client';
import Link from 'next/link';
import { type FormEvent, useRef, useState } from 'react';
import { DEMO_SLOTS, demoRequestSchema, RESTAURANT_TYPES } from '@tablebloom/shared';

type Errors = Record<string, string>;

export function DemoForm() {
  const [errors, setErrors] = useState<Errors>({});
  const [state, setState] = useState<'idle' | 'sending' | 'slow' | 'done'>('idle');
  const form = useRef<HTMLFormElement>(null);

  const show = (e: Errors) => {
    setErrors(e);
    const first = Object.keys(e)[0];
    if (first) (form.current?.elements.namedItem(first) as HTMLElement | null)?.focus?.();
  };

  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const data = new FormData(ev.currentTarget);
    const parsed = demoRequestSchema.safeParse({ ...Object.fromEntries(data), consent: data.get('consent') === 'on' });
    if (!parsed.success) {
      const e: Errors = {};
      for (const i of parsed.error.issues) e[String(i.path[0])] ??= i.message;
      return show(e);
    }
    setErrors({}); setState('sending');
    // A small server may take a while to wake. Say so instead of leaving a silent spinner.
    const slow = setTimeout(() => setState('slow'), 4000);
    try {
      const res = await fetch('/v1/demo-requests', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(parsed.data), signal: AbortSignal.timeout(90_000) });
      if (res.status === 201) return setState('done');
      const body = (await res.json().catch(() => ({}))) as { error?: string; fields?: Errors };
      setState('idle');
      show(body.fields ?? { form: body.error ?? 'Your request was not saved. Please try again in a few minutes.' });
    } catch {
      setState('idle');
      show({ form: 'We could not reach the server, so your request was not saved. Check your connection and try again.' });
    } finally { clearTimeout(slow); }
  }

  if (state === 'done') {
    return <div role="status" className="rounded-xl border-2 border-ok p-8"><h2 className="text-2xl">Your request is saved.</h2><p className="mt-3 text-lg text-muted">We will call the number you gave us to confirm a time.</p><Link href="/sandbox" className="btn-line mt-6">Try the sandbox</Link></div>;
  }

  const wrap = (name: string, label: string, control: React.ReactNode) => (
    <div><label htmlFor={name} className="mb-1.5 block font-semibold">{label}</label>{control}{errors[name] && <p id={`${name}-error`} className="mt-1.5 text-sm font-medium text-[#b42318]">{errors[name]}</p>}</div>
  );
  const props = (name: string) => ({ id: name, name, className: 'field', 'aria-invalid': errors[name] ? true : undefined, 'aria-describedby': errors[name] ? `${name}-error` : undefined });
  const busy = state !== 'idle';

  return (
    <form ref={form} onSubmit={submit} onChange={(e) => { const { name } = e.target as unknown as HTMLInputElement; setErrors(({ [name]: _fixed, form: _form, ...rest }) => rest); }} noValidate className="grid gap-5 sm:grid-cols-2">
      {wrap('restaurantName', 'Restaurant name', <input {...props('restaurantName')} autoComplete="organization" maxLength={120} />)}
      {wrap('ownerName', 'Your name', <input {...props('ownerName')} autoComplete="name" maxLength={80} />)}
      {wrap('mobile', 'Mobile number', <input {...props('mobile')} type="tel" autoComplete="tel" maxLength={20} />)}
      {wrap('city', 'City', <input {...props('city')} autoComplete="address-level2" maxLength={80} />)}
      {wrap('restaurantType', 'Restaurant type', <select {...props('restaurantType')} defaultValue=""><option value="" disabled>Choose one</option>{RESTAURANT_TYPES.map((t) => <option key={t}>{t}</option>)}</select>)}
      {wrap('outlets', 'Number of outlets', <input {...props('outlets')} type="number" inputMode="numeric" min={1} max={5000} defaultValue={1} />)}
      <div className="sm:col-span-2">{wrap('preferredTime', 'Best time to call', <select {...props('preferredTime')} defaultValue=""><option value="" disabled>Choose one</option>{DEMO_SLOTS.map((t) => <option key={t}>{t}</option>)}</select>)}</div>
      <div className="absolute -left-[9999px]" aria-hidden="true"><label htmlFor="website">Leave this empty</label><input id="website" name="website" tabIndex={-1} autoComplete="off" /></div>
      <div className="sm:col-span-2">
        <label className="flex items-start gap-3"><input id="consent" name="consent" type="checkbox" aria-describedby={errors.consent ? 'consent-error' : undefined} className="mt-1 size-5 shrink-0 accent-brand-dark" /><span>TableBloom may call or message me about this demo. See the <Link href="/privacy" className="link">privacy policy</Link>.</span></label>
        {errors.consent && <p id="consent-error" className="mt-1.5 text-sm font-medium text-[#b42318]">{errors.consent}</p>}
      </div>
      <div className="sm:col-span-2">
        {errors.form && <p role="alert" className="mb-4 rounded-lg bg-[#fdecea] p-4 font-medium text-[#8f1d13]">{errors.form}</p>}
        <button disabled={busy} className="btn w-full sm:w-auto">{busy ? 'Sending' : 'Request a demo'}</button>
        <p aria-live="polite" className="mt-3 text-muted">{state === 'slow' ? 'Still sending. Our server may be starting up, which can take up to a minute. Please keep this page open.' : ''}</p>
      </div>
    </form>
  );
}
