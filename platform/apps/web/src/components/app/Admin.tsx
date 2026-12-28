'use client';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { getPlan, type PlanCode, PLANS, TRIAL_DAYS, type Upi } from '@tablebloom/shared';
import { request, RequestError, rupees } from '@/lib/client';
import { Logo } from '../Logo';
import { AccountDialog, problem } from './Account';
import { Prices, Subscriptions } from './AdminPlans';
import { Empty, Field, form, Modal, Page, Table } from './kit';

interface Restaurant { id: string; name: string; city: string | null; outlets: number; plan: string | null; outletList: { id: string; name: string; plan: string | null; status: string | null; until: string | null }[]; createdAt: string; owners: { name: string; email: string }[] }
interface Lead { id: string; restaurantName: string; ownerName: string; mobile: string; city: string; restaurantType: string; outlets: number; preferredTime: string; status: string; createdAt: string }
interface Start { name: string; ownerName: string; city: string; leadId?: string; ownerEmail?: string; payment?: Payment }
interface Payment { id: string; restaurantName: string; ownerName: string; mobile: string; city: string; plan: PlanCode; months: number; amountPaise: number; email: string; method: 'payu' | 'upi'; reference: string; payuId: string | null; test: boolean; status: 'started' | 'failed' | 'paid' | 'pending' | 'approved' | 'rejected'; createdAt: string }
type Login = { restaurant: string; email: string; password: string };

const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');
const startingPassword = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789AB'[b % 32]).join('');
const STATUS = [['new', 'New'], ['contacted', 'Contacted'], ['booked', 'Demo booked'], ['won', 'Joined'], ['lost', 'Not interested']] as const;

function usePages<T>(load: (page: number) => Promise<{ rows: T[]; hasMore: boolean }>, fail: (e: unknown) => void) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ rows: T[]; hasMore: boolean } | null>(null);
  const reload = useCallback(async () => { try { setData(await load(page)); } catch (e) { fail(e); } }, [load, page, fail]);
  useEffect(() => { void reload(); }, [reload]);
  const pager = (page > 1 || data?.hasMore) && <div className="mt-5 flex items-center gap-3"><button className="btn-sm-line" disabled={page === 1} onClick={() => setPage(page - 1)}>Newer</button><span>Page {page}</span><button className="btn-sm-line" disabled={!data?.hasMore} onClick={() => setPage(page + 1)}>Older</button></div>;
  return { rows: data?.rows, reload, pager };
}
const loadRestaurants = async (page: number) => { const r = await request<{ restaurants: Restaurant[]; hasMore: boolean }>(`/v1/admin/restaurants?page=${page}`); return { rows: r.restaurants, hasMore: r.hasMore }; };
const loadLeads = async (page: number) => { const r = await request<{ leads: Lead[]; hasMore: boolean }>(`/v1/admin/demo-requests?page=${page}`); return { rows: r.leads, hasMore: r.hasMore }; };

export function Admin() {
  const [name, setName] = useState('');
  const [tab, setTab] = useState<'restaurants' | 'subscriptions' | 'prices' | 'leads' | 'payments'>('restaurants');
  const [account, setAccount] = useState(false);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState<Start | null>(null);
  const [login, setLogin] = useState<Login | null>(null);
  const [version, setVersion] = useState(0);
  const fail = useCallback((e: unknown) => {
    if (e instanceof RequestError && e.status === 401) location.replace('/login'); else setError(problem(e));
  }, []);
  useEffect(() => {
    request<{ user: { fullName: string; isPlatformAdmin: boolean } }>('/v1/me').then((me) => { if (me.user.isPlatformAdmin) setName(me.user.fullName); else location.replace('/app'); }, fail);
  }, [fail]);
  const signOut = async () => { try { await request('/v1/auth/logout', {}); location.replace('/login'); } catch (e) { setAccount(false); fail(e); } };
  if (!name) return <main className="grid min-h-dvh place-items-center p-6 text-center text-lg">{error || 'Opening'}</main>;
  return (
    <div className="min-h-dvh">
      <header className="flex min-h-16 flex-wrap items-center gap-x-4 border-b border-line px-4 md:px-7">
        <p className="mr-auto flex items-center gap-2.5"><Logo className="text-[22px]" /> <span className="font-semibold text-muted">Admin</span></p>
        <nav aria-label="Admin" className="flex gap-1 max-lg:order-last max-lg:w-full max-lg:overflow-x-auto max-lg:pb-2">{([['restaurants', 'Restaurants'], ['subscriptions', 'Subscriptions'], ['prices', 'Prices'], ['leads', 'Demo requests'], ['payments', 'Payments']] as const).map(([id, label]) => <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => { setError(''); setTab(id); }} className={`min-h-11 shrink-0 rounded-md px-3 font-medium ${tab === id ? 'bg-ink text-white' : 'hover:bg-soft'}`}>{label}</button>)}</nav>
        <button className="min-h-11 px-2 text-sm font-semibold" onClick={() => setAccount(true)}>Account</button>
      </header>
      {error && <p role="alert" className="bg-[#8f1d13] px-4 py-3 text-center font-semibold text-white">{error}</p>}
      <main>{tab === 'restaurants' ? <Restaurants key={version} fail={fail} add={() => setAdding({ name: '', ownerName: '', city: '' })} onLogin={setLogin} /> : tab === 'subscriptions' ? <Subscriptions key={version} fail={fail} /> : tab === 'prices' ? <Prices fail={fail} /> : tab === 'leads' ? <Leads key={version} fail={fail} add={setAdding} /> : <Payments key={version} fail={fail} add={setAdding} />}</main>
      {account && <AccountDialog name={name} onClose={() => setAccount(false)} signOut={signOut} />}
      {adding && <AddRestaurant start={adding} onClose={() => setAdding(null)} onAdded={async (l) => {
        setAdding(null); setLogin(l);
        if (adding.leadId) await request(`/v1/admin/demo-requests/${adding.leadId}/status`, { status: 'won' }).catch(fail);
        setVersion((v) => v + 1);
      }} />}
      {login && <Modal title="Give these to the owner" onClose={() => setLogin(null)}>
        <p>This password is shown only now. Ask the owner to change it under Account after signing in.</p>
        <pre className="mt-4 overflow-x-auto whitespace-pre-wrap rounded-lg bg-soft p-4 font-sans">{`${login.restaurant}\nSign in: ${location.origin}/login\nEmail: ${login.email}\nPassword: ${login.password}`}</pre>
      </Modal>}
    </div>
  );
}

function Restaurants({ fail, add, onLogin }: { fail: (e: unknown) => void; add: () => void; onLogin: (l: Login) => void }) {
  const { rows, reload, pager } = usePages<Restaurant>(loadRestaurants, fail);
  const [reset, setReset] = useState<{ r: Restaurant; email: string } | null>(null);
  const [demo, setDemo] = useState(false);
  return (
    <Page title="Restaurants" action={<div className="flex flex-wrap gap-2"><button className="btn-sm-line" onClick={() => setDemo(true)}>Demo restaurant</button><button className="btn-sm" onClick={add}>Add restaurant</button></div>}>
      {rows?.length === 0 ? <Empty>No restaurants yet. Add the first one.</Empty> : (
        <Table head={['Restaurant', 'Owner', 'Plan', 'Outlets', 'Added']}>{rows?.map((r) => (
          <tr key={r.id} className="align-top"><td><b>{r.name}</b><br /><span className="text-sm text-muted">{r.city}</span></td>
            <td>{r.owners.map((o) => <div key={o.email}>{o.name}, {o.email}<br /><button className="link min-h-9 text-sm" onClick={() => setReset({ r, email: o.email })}>Set new password</button></div>)}</td>
            <td>{r.plan}</td><td>{r.outlets}</td><td className="whitespace-nowrap">{day(r.createdAt)}</td></tr>
        ))}</Table>
      )}
      {pager}
      {demo && <DemoRestaurant onClose={() => setDemo(false)} onMade={reload} />}
      {reset && <Modal title={`New password for ${reset.email}`} onClose={() => setReset(null)}>
        <p className="mb-4">The owner is signed out on every device.</p>
        <SaveForm label="Set password" save={async (f) => { await request(`/v1/admin/restaurants/${reset.r.id}/owner-password`, { email: reset.email, password: f.password }); setReset(null); onLogin({ restaurant: reset.r.name, email: reset.email, password: f.password! }); }}>
          <Field label="New password"><input name="password" required minLength={10} maxLength={72} defaultValue={startingPassword()} autoComplete="off" className="field" /></Field>
        </SaveForm>
      </Modal>}
    </Page>
  );
}

interface Demo { name: string; password: string; logins: { role: string; name: string; email: string }[]; websitePath: string; guestPath: string; orderPath: string }

function DemoRestaurant({ onClose, onMade }: { onClose: () => void; onMade: () => Promise<void> }) {
  const [demo, setDemo] = useState<Demo | null>(null);
  const [copied, setCopied] = useState(false);
  const text = demo ? [`${demo.name} (sample data)`, `Sign in: ${location.origin}/login`, `Password for every login: ${demo.password}`, ...demo.logins.map((l) => `${l.role[0]!.toUpperCase()}${l.role.slice(1)}: ${l.email}`), `Guest menu, table 12: ${location.origin}${demo.guestPath}`, `Online order link: ${location.origin}${demo.orderPath}`, `Restaurant website: ${location.origin}${demo.websitePath}`].join('\n') : '';
  if (!demo) {
    return (
      <Modal title="Demo restaurant" onClose={onClose}>
        <p>This makes Bloom Bistro, a sample restaurant to show to owners. It has a menu, 20 tables, staff logins, live orders and four weeks of bills.</p>
        <p className="my-4 font-semibold">If a demo restaurant already exists, it is replaced. Its logins and QR codes stop working.</p>
        <SaveForm label="Make a new demo restaurant" save={async () => { setDemo(await request<Demo>('/v1/admin/demo-restaurant', {})); await onMade(); }}><p className="text-sm text-muted">This can take up to a minute.</p></SaveForm>
      </Modal>
    );
  }
  return (
    <Modal title="Your demo restaurant is ready" onClose={onClose} wide>
      <p className="font-semibold">Save these now. The password is shown only once.</p>
      <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-lg bg-soft p-4 font-sans break-words">{text}</pre>
      <div className="mt-3 flex flex-wrap gap-2"><button className="btn-sm" onClick={() => { void navigator.clipboard?.writeText(text).then(() => setCopied(true)); }}>{copied ? 'Copied' : 'Copy details'}</button><a className="btn-sm-line" href={demo.guestPath} target="_blank" rel="noreferrer">Open guest menu</a><a className="btn-sm-line" href={demo.websitePath} target="_blank" rel="noreferrer">Open website</a></div>
      <h3 className="mt-7 text-lg">What to show the owner</h3>
      <ol className="mt-2 list-decimal space-y-2 pl-5">
        <li>Open the guest menu on your phone and order a dish for table 12.</li>
        <li>Sign in as the captain on a laptop and accept the order under Tables.</li>
        <li>Open Kitchen and mark the dish ready.</li>
        <li>Sign in as the cashier, open the table and make the bill.</li>
        <li>Sign in as the owner and open Reports. Today’s sales include that bill.</li>
      </ol>
    </Modal>
  );
}

function Leads({ fail, add }: { fail: (e: unknown) => void; add: (s: Start) => void }) {
  const { rows, reload, pager } = usePages<Lead>(loadLeads, fail);
  return (
    <Page title="Demo requests">
      {rows?.length === 0 ? <Empty>No demo requests yet.</Empty> : (
        <Table head={['Restaurant', 'Contact', 'Call at', 'Asked on', 'Status', '']}>{rows?.map((l) => (
          <tr key={l.id} className="align-top"><td><b>{l.restaurantName}</b><br /><span className="text-sm text-muted">{l.restaurantType}, {l.city}, {l.outlets} {l.outlets === 1 ? 'outlet' : 'outlets'}</span></td>
            <td>{l.ownerName}<br /><a className="link" href={`tel:+91${l.mobile}`}>{l.mobile}</a></td><td>{l.preferredTime}</td><td className="whitespace-nowrap">{day(l.createdAt)}</td>
            <td><select aria-label={`Status of ${l.restaurantName}`} className="field w-auto" value={l.status} onChange={async (e) => { try { await request(`/v1/admin/demo-requests/${l.id}/status`, { status: e.target.value }); } catch (x) { fail(x); } await reload(); }}>{STATUS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></td>
            <td>{l.status !== 'won' && <button className="btn-sm-line" onClick={() => add({ name: l.restaurantName, ownerName: l.ownerName, city: l.city, leadId: l.id })}>Add restaurant</button>}</td></tr>
        ))}</Table>
      )}
      {pager}
    </Page>
  );
}

const loadPayments = async (page: number) => { const r = await request<{ payments: Payment[]; hasMore: boolean; upi: Upi | null; payu: 'live' | 'test' | null }>(`/v1/admin/payments?page=${page}`); return { rows: r.payments, hasMore: r.hasMore, upi: r.upi, payu: r.payu }; };
const proof = (p: Payment) => (p.method === 'payu' ? `PayU ID ${p.payuId}` : `UPI reference ${p.reference}`);
const PAID = { started: 'Not finished', failed: 'Failed', paid: 'Paid, confirmed by PayU', pending: 'Check your bank', approved: 'Approved', rejected: 'Rejected' };

function Payments({ fail, add }: { fail: (e: unknown) => void; add: (s: Start) => void }) {
  const [upi, setUpi] = useState<Upi | null | undefined>(undefined);
  const [payu, setPayu] = useState<'live' | 'test' | null>(null);
  const load = useCallback(async (page: number) => { const r = await loadPayments(page); setUpi(r.upi); setPayu(r.payu); return r; }, []);
  const { rows, reload, pager } = usePages<Payment>(load, fail);
  const [extend, setExtend] = useState<Payment | null>(null);
  const [saved, setSaved] = useState(false);
  const reject = async (p: Payment) => {
    if (!confirm(`Reject ${rupees(p.amountPaise)} from ${p.restaurantName}? Do this only if reference ${p.reference} is not in your bank account.`)) return;
    try { await request(`/v1/admin/payments/${p.id}/reject`, {}); } catch (e) { fail(e); }
    await reload();
  };
  const check = async (p: Payment) => { try { await request(`/v1/admin/payments/${p.id}/check`, {}); } catch (e) { fail(e); } await reload(); };
  return (
    <Page title="Payments">
      {rows?.length === 0 ? <Empty>No payments yet.</Empty> : (
        <Table head={['Restaurant', 'Paid for', 'Payment', 'Date', 'Status', '']}>{rows?.map((p) => (
          <tr key={p.id} className="align-top"><td><b>{p.restaurantName}</b><br /><span className="text-sm text-muted">{p.ownerName}, {p.city}</span><br /><a className="link" href={`tel:+91${p.mobile}`}>{p.mobile}</a><br /><span className="text-sm text-muted">{p.email}</span></td>
            <td><b>{rupees(p.amountPaise)}</b><br /><span className="text-sm text-muted">{getPlan(p.plan).name}, {p.months === 12 ? '1 year' : '1 month'}</span></td><td>{p.method === 'payu' ? 'PayU' : 'UPI'}<br /><span className="text-sm break-all text-muted">{p.payuId ?? p.reference}</span></td><td className="whitespace-nowrap">{day(p.createdAt)}</td><td>{PAID[p.status]}{p.test && <><br /><b className="text-sm">Test, no money received</b></>}</td>
            <td>{(p.status === 'started' || p.status === 'failed') && p.method === 'payu' && <button className="btn-sm-line" onClick={() => void check(p)}>Check with PayU</button>}{(p.status === 'pending' || p.status === 'paid') && !p.test && <div className="flex flex-col items-start gap-2"><button className="btn-sm" onClick={() => add({ name: p.restaurantName, ownerName: p.ownerName, city: p.city, ownerEmail: p.email, payment: p })}>Approve, add restaurant</button><button className="btn-sm-line" onClick={() => setExtend(p)}>Approve for existing</button>{p.status === 'pending' && <button className="btn-sm-line" onClick={() => void reject(p)}>Reject</button>}</div>}</td></tr>
        ))}</Table>
      )}
      {pager}
      {payu === 'test' && <p className="mt-8 rounded-lg bg-soft p-4 font-semibold">PayU is in test mode. Buyers cannot pay real money yet.</p>}
      {upi !== undefined && <section className="mt-12 max-w-xl border-t border-line pt-7">
        <h2 className="text-xl">Your UPI ID</h2>
        <p className="mt-1 mb-5 text-muted">{payu ? 'Used only when PayU is off. PayU is on now, so buyers pay there.' : upi ? 'Buyers pay to this ID and send you the reference. Leave it empty to stop.' : 'PayU is not set up. Save a UPI ID to take payments without it.'}</p>
        <SaveForm key={upi?.id} label="Save UPI details" save={async (f) => { await request('/v1/admin/payment-settings', { id: f.upiId, name: f.upiName }); setSaved(true); await reload(); }} again>
          <Field label="UPI ID"><input name="upiId" maxLength={121} defaultValue={upi?.id ?? ''} autoComplete="off" autoCapitalize="none" className="field" /></Field>
          <Field label="Name shown to buyers"><input name="upiName" maxLength={60} defaultValue={upi?.name ?? 'TableBloom'} className="field" /></Field>
        </SaveForm>
        {saved && <p role="status" className="mt-3 font-semibold text-ok">Saved.</p>}
      </section>}
      {extend && <Extend payment={extend} onClose={() => setExtend(null)} onDone={async () => { setExtend(null); await reload(); }} />}
    </Page>
  );
}

function Extend({ payment, onClose, onDone }: { payment: Payment; onClose: () => void; onDone: () => Promise<void> }) {
  const [list, setList] = useState<Restaurant[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    void (async () => {
      const all: Restaurant[] = [];
      try { for (let n = 1, more = true; more && live; n++) { const r = await loadRestaurants(n); all.push(...r.rows); more = r.hasMore; } if (live) setList(all); } catch (e) { if (live) setError(problem(e)); }
    })();
    return () => { live = false; };
  }, []);
  return (
    <Modal title="Approve for an existing restaurant" onClose={onClose}>
      <p className="mb-4">Paid {rupees(payment.amountPaise)}, {proof(payment)}. This adds {payment.months === 12 ? '1 year' : '1 month'} of {getPlan(payment.plan).name} after the days the outlet has left.{payment.method === 'upi' && ' Continue only if the money is in your bank account.'}</p>
      {error ? <p role="alert" className="font-medium text-[#b42318]">{error}</p> : !list ? <p>Loading restaurants</p> : list.length === 0 ? <p>There are no restaurants yet.</p>
        : <SaveForm label="Approve payment" save={async (f) => { const [organizationId, outletId] = f.outlet!.split(' '); await request(`/v1/admin/payments/${payment.id}/approve`, { organizationId, outletId }); await onDone(); }}>
            <Field label="Outlet"><select name="outlet" required defaultValue="" className="field"><option value="" disabled>Choose one</option>{list.flatMap((r) => r.outletList.map((o) => <option key={o.id} value={`${r.id} ${o.id}`}>{o.name === r.name ? r.name : `${r.name}, ${o.name}`}{o.until ? ` (until ${day(o.until)})` : ''}</option>))}</select></Field>
          </SaveForm>}
    </Modal>
  );
}

function AddRestaurant({ start, onClose, onAdded }: { start: Start; onClose: () => void; onAdded: (l: Login) => void }) {
  const [slug, setSlug] = useState(slugOf(start.name));
  const [touched, setTouched] = useState(false);
  const [password] = useState(startingPassword);
  return (
    <Modal title="Add restaurant" onClose={onClose} wide>
      <SaveForm label="Add restaurant" save={async (f) => {
        await request('/v1/admin/restaurants', { name: f.name, slug: f.slug, city: f.city, tables: Number(f.tables), plan: f.plan, ownerName: f.ownerName, ownerEmail: f.ownerEmail, password: f.password, paymentId: start.payment?.id });
        onAdded({ restaurant: f.name!, email: f.ownerEmail!.trim().toLowerCase(), password: f.password! });
      }}>
        {start.payment && <p className="rounded-lg bg-soft p-4">Paid {rupees(start.payment.amountPaise)}, {proof(start.payment)}. Adding this restaurant approves the payment and starts {start.payment.months === 12 ? '1 year' : '1 month'} of {getPlan(start.payment.plan).name}, after {TRIAL_DAYS} free days.{start.payment.method === 'upi' && ' Continue only if the money is in your bank account.'}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Restaurant name"><input name="name" required maxLength={120} defaultValue={start.name} onChange={(e) => { if (!touched) setSlug(slugOf(e.target.value)); }} className="field" /></Field>
          <Field label="City"><input name="city" required maxLength={80} defaultValue={start.city} className="field" /></Field>
          <Field label="Website address, after /restaurant/"><input name="slug" required maxLength={90} value={slug} onChange={(e) => { setTouched(true); setSlug(e.target.value); }} className="field" /></Field>
          <Field label="Number of tables"><input name="tables" type="number" required min={0} max={200} defaultValue={10} className="field" /></Field>
          <Field label="Owner name"><input name="ownerName" required maxLength={80} defaultValue={start.ownerName} className="field" /></Field>
          <Field label="Owner email"><input name="ownerEmail" type="email" required defaultValue={start.ownerEmail} className="field" /></Field>
          <Field label="Starting password"><input name="password" required minLength={10} maxLength={72} defaultValue={password} autoComplete="off" className="field" /></Field>
          <Field label="Plan"><select name="plan" className="field" disabled={!!start.payment} defaultValue={start.payment?.plan}>{PLANS.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</select>{!start.payment && <span className="mt-1.5 block text-sm text-muted">Starts with a {TRIAL_DAYS}-day free trial.</span>}</Field>
        </div>
      </SaveForm>
    </Modal>
  );
}

/** `again` keeps the form usable after a save. Without it the caller closes the form. */
function SaveForm({ label, save, children, again }: { again?: boolean; label: string; save: (f: Record<string, string>) => Promise<void>; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <form className="space-y-5" onSubmit={async (e) => { const f = form(e); setBusy(true); setError(''); try { await save(f); if (again) setBusy(false); } catch (x) { setError(problem(x)); setBusy(false); } }}>{children}{error && <p role="alert" className="font-medium text-[#b42318]">{error}</p>}<button disabled={busy} className="btn w-full">{label}</button></form>;
}
