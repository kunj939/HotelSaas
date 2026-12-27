'use client';
// The team's Subscriptions and Prices tabs.
import { useCallback, useEffect, useState } from 'react';
import { annualSaving, formatPaise, getPlan, MIN_ANNUAL_PAISE, MIN_MONTHLY_PAISE, PLAN_CODES, type PlanCode, type PlanPrices, planPricesSchema, PLANS } from '@tablebloom/shared';
import { request, rupees, toPaise } from '@/lib/client';
import { problem } from './Account';
import { Empty, Field, Modal, Page, Table } from './kit';

interface Subscription { organizationId: string; outletId: string; restaurant: string; outlet: string; city: string | null; demo: boolean; plan: PlanCode; status: 'trial' | 'active' | 'grace' | 'expired' | 'cancelled'; until: string; daysLeft: number; monthlyPaise: number; owner: { name: string; email: string } | null }
type Fail = (e: unknown) => void;

const date = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
/** Adds months the way the database does: 31 January plus one month is the last day of February. */
function addMonths(from: string, months: number): string {
  const [y, m, d] = from.split('-').map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}
const SOON = 7;
const ended = (s: Subscription) => s.status !== 'cancelled' && s.daysLeft < 0;
const soon = (s: Subscription) => s.status !== 'cancelled' && s.daysLeft >= 0 && s.daysLeft <= SOON;
const paying = (s: Subscription) => s.status === 'active' && s.daysLeft >= 0;
const FILTERS = [['all', 'All'], ['paying', 'Paying'], ['trial', 'On trial'], ['soon', 'Ending in 7 days'], ['ended', 'Ended'], ['cancelled', 'Cancelled']] as const;
type Filter = (typeof FILTERS)[number][0];
const fits: Record<Filter, (s: Subscription) => boolean> = { all: () => true, paying, trial: (s) => s.status === 'trial' && s.daysLeft >= 0, soon, ended, cancelled: (s) => s.status === 'cancelled' };

function State({ s }: { s: Subscription }) {
  const [text, look] = s.status === 'cancelled' ? ['Cancelled', 'bg-[#f1f1f3] text-[#4b4f56]'] : ended(s) ? ['Ended', 'bg-[#fdecea] text-[#8f1d13]'] : s.status === 'trial' ? ['Trial', 'bg-soft text-warn'] : ['Paying', 'bg-[#e6f4ee] text-[#0f6644]'];
  return <span className={`inline-block rounded-md px-2 py-0.5 text-sm font-semibold ${look}`}>{text}</span>;
}
const left = (n: number) => (n < 0 ? `${-n} ${n === -1 ? 'day' : 'days'} ago` : n === 0 ? 'Today' : `${n} ${n === 1 ? 'day' : 'days'} left`);

export function Subscriptions({ fail }: { fail: Fail }) {
  const [rows, setRows] = useState<Subscription[] | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [edit, setEdit] = useState<Subscription | null>(null);
  const reload = useCallback(async () => { try { setRows((await request<{ subscriptions: Subscription[] }>('/v1/admin/subscriptions')).subscriptions); } catch (e) { fail(e); } }, [fail]);
  useEffect(() => { void reload(); }, [reload]);
  // The demo restaurant is not a customer, so it counts nowhere.
  const real = rows?.filter((s) => !s.demo) ?? [], shown = rows?.filter(fits[filter]) ?? [];
  const income = real.filter(paying).reduce((n, s) => n + s.monthlyPaise, 0);
  return (
    <Page title="Subscriptions">
      {!rows ? <p>Loading subscriptions</p> : rows.length === 0 ? <Empty>No subscriptions yet. Add a restaurant first.</Empty> : <>
        <dl className="mb-6 grid grid-cols-2 gap-x-6 gap-y-4 border-b border-line pb-6 sm:grid-cols-4">
          {([['Paying outlets', real.filter(paying).length], ['On trial', real.filter(fits.trial).length], ['Ending in 7 days', real.filter(soon).length], ['Worth per month', rupees(income)]] as const).map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="font-display text-2xl font-extrabold tracking-tight">{v}</dd></div>)}
        </dl>
        <div role="group" aria-label="Show" className="mb-4 flex flex-wrap gap-2">{FILTERS.map(([id, label]) => <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)} className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${filter === id ? 'border-ink bg-ink text-white' : 'border-line hover:border-ink'}`}>{label} {rows.filter(fits[id]).length}</button>)}</div>
        {shown.length === 0 ? <Empty>Nothing here.</Empty> : (
          <Table head={['Restaurant', 'Owner', 'Plan', 'Status', 'Ends on', '']}>{shown.map((s) => (
            <tr key={s.outletId} className="align-top">
              <td><b>{s.restaurant}</b>{s.demo && <span className="ml-2 text-sm font-semibold text-muted">Demo</span>}<br /><span className="text-sm text-muted">{[s.outlet !== s.restaurant && s.outlet, s.city].filter(Boolean).join(', ')}</span></td>
              <td>{s.owner?.name}<br /><span className="text-sm break-all text-muted">{s.owner?.email}</span></td>
              <td>{getPlan(s.plan).name}<br /><span className="text-sm whitespace-nowrap text-muted">{rupees(s.monthlyPaise)} / month</span></td>
              <td><State s={s} /></td>
              <td className="whitespace-nowrap">{date(s.until)}{s.status !== 'cancelled' && <><br /><span className={`text-sm ${soon(s) || ended(s) ? 'font-semibold text-[#b42318]' : 'text-muted'}`}>{left(s.daysLeft)}</span></>}</td>
              <td><button aria-label={`Change ${s.outlet}`} className="btn-sm-line" onClick={() => setEdit(s)}>Change</button></td>
            </tr>
          ))}</Table>
        )}
        <p className="mt-6 max-w-[70ch] text-sm text-muted">A restaurant keeps working after its plan ends or is cancelled, so its billing never stops during service. Call the owner to renew.</p>
      </>}
      {edit && <Edit s={edit} onClose={() => setEdit(null)} onDone={async () => { setEdit(null); await reload(); }} />}
    </Page>
  );
}

function Edit({ s, onClose, onDone }: { s: Subscription; onClose: () => void; onDone: () => Promise<void> }) {
  const [plan, setPlan] = useState<PlanCode>(s.plan);
  const [status, setStatus] = useState(s.status === 'grace' || s.status === 'expired' ? 'active' : s.status);
  const [until, setUntil] = useState(s.until);
  const [price, setPrice] = useState(String(s.monthlyPaise / 100));
  const [list, setList] = useState<PlanPrices | null>(null);
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { let live = true; request<{ prices: PlanPrices }>('/v1/plans').then((r) => { if (live) setList(r.prices); }, () => {}).finally(() => { if (live) setAsked(true); }); return () => { live = false; }; }, []);
  // New time starts after the days that are left, as it does for an online payment.
  const extend = (months: number) => { setUntil(addMonths(s.until > today() ? s.until : today(), months)); setStatus('active'); };
  const save = async () => {
    const monthlyPaise = toPaise(price);
    if (monthlyPaise === null) { setError('Enter the price as a number, for example 999.'); return; }
    setBusy(true); setError('');
    try { await request(`/v1/admin/subscriptions/${s.organizationId}/${s.outletId}`, { plan, status, until, monthlyPaise }); await onDone(); } catch (e) { setError(problem(e)); setBusy(false); }
  };
  return (
    <Modal title={`Subscription of ${s.outlet}`} onClose={onClose}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {/* Waits for the prices: a plan chosen earlier would keep the old plan's price. */}
        <Field label="Plan"><select className="field" disabled={!asked} value={plan} onChange={(e) => { const p = e.target.value as PlanCode; setPlan(p); if (list) setPrice(String(list[p].monthlyPaise / 100)); }}>{PLANS.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</select></Field>
        {plan !== s.plan && <p className="rounded-lg bg-soft p-3 text-sm">{PLAN_CODES.indexOf(plan) < PLAN_CODES.indexOf(s.plan) ? `Features that are not in ${getPlan(plan).name} will be locked. Nothing is deleted.` : `The restaurant gets the ${getPlan(plan).name} features when it next opens or reloads the app.`}</p>}
        <Field label="Status"><select className="field" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}><option value="trial">Trial</option><option value="active">Paying</option><option value="cancelled">Cancelled</option></select></Field>
        <div>
          <Field label="Ends on"><input type="date" required className="field" value={until} onChange={(e) => setUntil(e.target.value)} /></Field>
          <div className="mt-2 flex flex-wrap gap-2"><button type="button" className="btn-sm-line" onClick={() => extend(1)}>Add 1 month</button><button type="button" className="btn-sm-line" onClick={() => extend(12)}>Add 1 year</button></div>
        </div>
        <Field label="Agreed price per month, in rupees"><input className="field" inputMode="decimal" required value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
        <p className="text-sm text-muted">Use this for cash or bank payments, or to lengthen a trial. It does not take any money. Approve online payments under Payments.</p>
        {error && <p role="alert" className="font-medium text-[#b42318]">{error}</p>}
        <button disabled={busy} className="btn w-full">Save subscription</button>
      </form>
    </Modal>
  );
}

export function Prices({ fail }: { fail: Fail }) {
  const [prices, setPrices] = useState<PlanPrices | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'old'>('idle');
  const show = (p: PlanPrices) => { setPrices(p); setDraft(Object.fromEntries(PLAN_CODES.flatMap((c) => [[`${c}.monthlyPaise`, String(p[c].monthlyPaise / 100)], [`${c}.annualPaise`, String(p[c].annualPaise / 100)]]))); };
  useEffect(() => { let live = true; request<{ prices: PlanPrices }>('/v1/plans').then((r) => { if (live) show(r.prices); }, fail); return () => { live = false; }; }, [fail]);
  if (!prices) return <Page title="Prices"><p>Loading prices</p></Page>;
  const amount = (k: string) => toPaise(draft[k] ?? '');
  const changed = PLAN_CODES.some((c) => amount(`${c}.monthlyPaise`) !== prices[c].monthlyPaise || amount(`${c}.annualPaise`) !== prices[c].annualPaise);
  // The price is charged as soon as it is saved. This rebuilds the website's pages, which visitors see until then.
  const refresh = async () => {
    setState('saving');
    setState(await request('/admin/refresh', {}).then(() => Promise.all(['/', '/pricing', '/help'].map((u) => fetch(u, { cache: 'no-store' })))).then(() => 'saved' as const, () => 'old' as const));
  };
  const save = async () => {
    const parsed = planPricesSchema.safeParse(Object.fromEntries(PLAN_CODES.map((c) => [c, { monthlyPaise: amount(`${c}.monthlyPaise`), annualPaise: amount(`${c}.annualPaise`) }])));
    if (!parsed.success) { const e: Record<string, string> = {}; for (const i of parsed.error.issues) e[i.path.join('.')] ??= i.message; setErrors(e); return; }
    const lines = PLANS.filter((p) => parsed.data[p.code].monthlyPaise !== prices[p.code].monthlyPaise || parsed.data[p.code].annualPaise !== prices[p.code].annualPaise)
      .map((p) => `${p.name}: ${formatPaise(parsed.data[p.code].monthlyPaise)} a month, ${formatPaise(parsed.data[p.code].annualPaise)} a year`);
    if (!confirm(`Change the prices on the website?\n\n${lines.join('\n')}`)) return;
    setErrors({}); setState('saving');
    try {
      show((await request<{ prices: PlanPrices }>('/v1/admin/plan-prices', parsed.data)).prices);
    } catch (e) { setErrors({ form: problem(e) }); setState('idle'); return; }
    await refresh();
  };
  const field = (code: PlanCode, key: 'monthlyPaise' | 'annualPaise', label: string) => {
    const k = `${code}.${key}`;
    return <div><Field label={label}><input className="field" inputMode="numeric" value={draft[k] ?? ''} aria-invalid={errors[k] ? true : undefined} aria-describedby={errors[k] ? `${k}-error` : undefined} onChange={(e) => { const v = e.target.value; setDraft((d) => ({ ...d, [k]: v })); setErrors({}); setState('idle'); }} /></Field>{errors[k] && <p id={`${k}-error`} role="alert" className="mt-1.5 text-sm font-medium text-[#b42318]">{errors[k]}</p>}</div>;
  };
  return (
    <Page title="Prices">
      <form noValidate onSubmit={(e) => { e.preventDefault(); void save(); }} className="max-w-3xl">
        <p className="mb-2 max-w-[65ch] text-muted">Rupees for one outlet. New prices are used for every payment made after you save, including renewals. Time already paid for does not change.</p>
        <p className="mb-6 text-sm text-muted">Lowest allowed: {formatPaise(MIN_MONTHLY_PAISE)} a month and {formatPaise(MIN_ANNUAL_PAISE)} a year.</p>
        {PLANS.map((p) => {
          const m = amount(`${p.code}.monthlyPaise`), y = amount(`${p.code}.annualPaise`), saving = m === null || y === null ? null : annualSaving({ monthlyPaise: m, annualPaise: y });
          return <fieldset key={p.code} className="border-t border-line py-6"><legend className="sr-only">{p.name}</legend>
            <div className="grid gap-4 sm:grid-cols-[9rem_1fr_1fr]"><div><p aria-hidden="true" className="font-display text-xl font-bold">{p.name}</p>{saving !== null && saving > 0 && <p className="mt-1 text-sm text-ok">A year saves {formatPaise(saving)}</p>}</div>{field(p.code, 'monthlyPaise', 'One month')}{field(p.code, 'annualPaise', 'One year')}</div></fieldset>;
        })}
        <div className="border-t border-line pt-6">
          {errors.form && <p role="alert" className="mb-4 font-medium text-[#b42318]">{errors.form}</p>}
          <button disabled={!changed || state === 'saving'} className="btn max-sm:w-full">{state === 'saving' ? 'Saving' : 'Save prices'}</button>
          <p role="status" className={`mt-3 font-semibold ${state === 'old' ? 'text-[#b42318]' : 'text-ok'}`}>{state === 'saved' ? 'Done. The website shows these prices.' : state === 'old' ? 'The prices are saved, but the website still shows the old ones. Press Update website.' : ''}</p>
          <p className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted"><button type="button" disabled={changed || state === 'saving'} className="btn-sm-line" onClick={() => void refresh()}>Update website</button>Use this if the website shows an old price.</p>
        </div>
      </form>
    </Page>
  );
}
