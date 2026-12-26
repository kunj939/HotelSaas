'use client';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { PLANS } from '@tablebloom/shared';
import { request, RequestError } from '@/lib/client';
import { Logo } from '../Logo';
import { AccountDialog, problem } from './Account';
import { Empty, Field, form, Modal, Page, Table } from './kit';

interface Restaurant { id: string; name: string; city: string | null; outlets: number; plan: string | null; createdAt: string; owners: { name: string; email: string }[] }
interface Lead { id: string; restaurantName: string; ownerName: string; mobile: string; city: string; restaurantType: string; outlets: number; preferredTime: string; status: string; createdAt: string }
interface Start { name: string; ownerName: string; city: string; leadId?: string }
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
  const [tab, setTab] = useState<'restaurants' | 'leads'>('restaurants');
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
        <nav aria-label="Admin" className="flex gap-1 max-sm:order-last max-sm:w-full max-sm:pb-2">{([['restaurants', 'Restaurants'], ['leads', 'Demo requests']] as const).map(([id, label]) => <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => { setError(''); setTab(id); }} className={`min-h-11 rounded-md px-3 font-medium ${tab === id ? 'bg-ink text-white' : 'hover:bg-soft'}`}>{label}</button>)}</nav>
        <button className="min-h-11 px-2 text-sm font-semibold" onClick={() => setAccount(true)}>Account</button>
      </header>
      {error && <p role="alert" className="bg-[#8f1d13] px-4 py-3 text-center font-semibold text-white">{error}</p>}
      <main>{tab === 'restaurants' ? <Restaurants key={version} fail={fail} add={() => setAdding({ name: '', ownerName: '', city: '' })} onLogin={setLogin} /> : <Leads key={version} fail={fail} add={setAdding} />}</main>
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
  const { rows, pager } = usePages<Restaurant>(loadRestaurants, fail);
  const [reset, setReset] = useState<{ r: Restaurant; email: string } | null>(null);
  return (
    <Page title="Restaurants" action={<button className="btn-sm" onClick={add}>Add restaurant</button>}>
      {rows?.length === 0 ? <Empty>No restaurants yet. Add the first one.</Empty> : (
        <Table head={['Restaurant', 'Owner', 'Plan', 'Outlets', 'Added']}>{rows?.map((r) => (
          <tr key={r.id} className="align-top"><td><b>{r.name}</b><br /><span className="text-sm text-muted">{r.city}</span></td>
            <td>{r.owners.map((o) => <div key={o.email}>{o.name}, {o.email}<br /><button className="link min-h-9 text-sm" onClick={() => setReset({ r, email: o.email })}>Set new password</button></div>)}</td>
            <td>{r.plan}</td><td>{r.outlets}</td><td className="whitespace-nowrap">{day(r.createdAt)}</td></tr>
        ))}</Table>
      )}
      {pager}
      {reset && <Modal title={`New password for ${reset.email}`} onClose={() => setReset(null)}>
        <p className="mb-4">The owner is signed out on every device.</p>
        <SaveForm label="Set password" save={async (f) => { await request(`/v1/admin/restaurants/${reset.r.id}/owner-password`, { email: reset.email, password: f.password }); setReset(null); onLogin({ restaurant: reset.r.name, email: reset.email, password: f.password! }); }}>
          <Field label="New password"><input name="password" required minLength={10} maxLength={72} defaultValue={startingPassword()} autoComplete="off" className="field" /></Field>
        </SaveForm>
      </Modal>}
    </Page>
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

function AddRestaurant({ start, onClose, onAdded }: { start: Start; onClose: () => void; onAdded: (l: Login) => void }) {
  const [slug, setSlug] = useState(slugOf(start.name));
  const [touched, setTouched] = useState(false);
  const [password] = useState(startingPassword);
  return (
    <Modal title="Add restaurant" onClose={onClose} wide>
      <SaveForm label="Add restaurant" save={async (f) => {
        await request('/v1/admin/restaurants', { name: f.name, slug: f.slug, city: f.city, tables: Number(f.tables), plan: f.plan, ownerName: f.ownerName, ownerEmail: f.ownerEmail, password: f.password });
        onAdded({ restaurant: f.name!, email: f.ownerEmail!.trim().toLowerCase(), password: f.password! });
      }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Restaurant name"><input name="name" required maxLength={120} defaultValue={start.name} onChange={(e) => { if (!touched) setSlug(slugOf(e.target.value)); }} className="field" /></Field>
          <Field label="City"><input name="city" required maxLength={80} defaultValue={start.city} className="field" /></Field>
          <Field label="Website address, after /restaurant/"><input name="slug" required maxLength={90} value={slug} onChange={(e) => { setTouched(true); setSlug(e.target.value); }} className="field" /></Field>
          <Field label="Number of tables"><input name="tables" type="number" required min={0} max={200} defaultValue={10} className="field" /></Field>
          <Field label="Owner name"><input name="ownerName" required maxLength={80} defaultValue={start.ownerName} className="field" /></Field>
          <Field label="Owner email"><input name="ownerEmail" type="email" required className="field" /></Field>
          <Field label="Starting password"><input name="password" required minLength={10} maxLength={72} defaultValue={password} autoComplete="off" className="field" /></Field>
          <Field label="Plan"><select name="plan" className="field">{PLANS.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</select></Field>
        </div>
      </SaveForm>
    </Modal>
  );
}

function SaveForm({ label, save, children }: { label: string; save: (f: Record<string, string>) => Promise<void>; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <form className="space-y-5" onSubmit={async (e) => { const f = form(e); setBusy(true); setError(''); try { await save(f); } catch (x) { setError(problem(x)); setBusy(false); } }}>{children}{error && <p role="alert" className="font-medium text-[#b42318]">{error}</p>}<button disabled={busy} className="btn w-full">{label}</button></form>;
}
