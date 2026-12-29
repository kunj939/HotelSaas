'use client';
import { useState } from 'react';
import { can, type Permission, type Role, ROLES } from '@tablebloom/shared';
import { clock, request, rupees, useLoad } from '@/lib/client';
import { Empty, Field, form, Modal, Page, Table, useAction, useApp, useFeature } from './kit';
import { Problem, today } from './Office';

export const roleName = (r: string) => r.replace('_', ' ').replace(/^./, (c) => c.toUpperCase());
const OPENS: Record<Permission, string> = { order: 'Tables and orders', kitchen: 'Kitchen', bill: 'Bills and customers', manage: 'Menu, staff and settings', stock: 'Stock', reports: 'Pulse, reports and expenses' };
const opens = (r: Role) => (Object.keys(OPENS) as Permission[]).filter((p) => can(r, p)).map((p) => OPENS[p]).join(', ');
/** Easy to read out: no letters or digits that look alike. */
const makePassword = () => [...crypto.getRandomValues(new Uint32Array(12))].map((n) => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('').replace(/(.{4})(?=.)/g, '$1-');

interface Member { id: string; name: string; email: string; role: Role; isYou: boolean; lastSignIn?: string | null }
interface Login { name: string; email: string; password: string; role: string }

export function StaffPage() {
  const { base, role, viewing, viewAs } = useApp();
  const { busy, act } = useAction();
  const captains = useFeature('captain_ordering');
  const [adding, setAdding] = useState<{ role: Role; password: string } | null>(null);
  const [reset, setReset] = useState<{ member: Member; password: string } | null>(null);
  const [login, setLogin] = useState<Login | null>(null);
  const [work, setWork] = useState<Member | null>(null);
  const { data, error, reload } = useLoad<{ staff: Member[] }>(`${base}/staff`);
  const senior = (r: string) => ['owner', 'manager'].includes(r);
  return (
    <Page title="Staff" action={<button className="btn-sm" onClick={() => setAdding({ role: 'waiter', password: makePassword() })}>Add staff</button>}>
      <Problem text={error} />
      <Table head={['Name', 'Role', 'Last sign-in', '']}>{data?.staff.map((s) => (
        <tr key={s.id}>
          <td><b className="block font-semibold">{s.name}{s.isYou && ' (you)'}</b><span className="text-sm text-muted">{s.email}</span></td>
          <td>{roleName(s.role)}</td>
          <td>{s.lastSignIn ? new Date(s.lastSignIn).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : <span className="text-muted">Signed out</span>}</td>
          <td>{!s.isYou && (role === 'owner' || !senior(s.role)) && <div className="flex flex-wrap gap-2 sm:justify-end">
            <button className="btn-sm-line" onClick={() => setWork(s)}>See work</button>
            {!viewing && <button className="btn-sm-line" onClick={() => viewAs({ name: s.name, role: s.role })}>Open screen</button>}
            <button className="btn-sm-line" onClick={() => setReset({ member: s, password: makePassword() })}>New password</button>
            <button disabled={busy} className="btn-sm-line" onClick={() => { if (confirm(`Remove ${s.name}? They will be signed out now.`)) void act(async () => { await request(`${base}/staff/${s.id}/remove`, {}); await reload(); }); }}>Remove</button></div>}</td>
        </tr>))}</Table>

      {adding && <Modal title="Add staff" onClose={() => setAdding(null)}><form autoComplete="off" className="space-y-4" onSubmit={(e) => { const f = form(e); void act(async () => { await request(`${base}/staff`, f); setAdding(null); setLogin({ name: f.name!, email: f.email!, password: f.password!, role: f.role! }); await reload(); }); }}>
        <Field label="Name"><input name="name" required maxLength={80} className="field" /></Field>
        <Field label="Email for sign-in"><input name="email" type="email" required className="field" /></Field>
        <div><Field label="Role"><select name="role" value={adding.role} onChange={(e) => setAdding({ ...adding, role: e.target.value as Role })} className="field">{ROLES.filter((r) => role === 'owner' || !senior(r)).map((r) => <option key={r} value={r} disabled={r === 'captain' && !captains}>{roleName(r)}{r === 'captain' && !captains && ' (Growth plan)'}</option>)}</select></Field><p className="mt-1.5 text-sm text-muted">Can open: {opens(adding.role)}</p></div>
        <Field label="Starting password"><input name="password" value={adding.password} onChange={(e) => setAdding({ ...adding, password: e.target.value })} minLength={10} maxLength={72} required className="field" /></Field>
        <button disabled={busy} className="btn w-full">Create login</button></form></Modal>}
      {reset && <Modal title={`New password for ${reset.member.name}`} onClose={() => setReset(null)}><form autoComplete="off" className="space-y-4" onSubmit={(e) => { form(e); void act(async () => { const { member: m, password } = reset; await request(`${base}/staff/${m.id}/password`, { password }); setReset(null); setLogin({ name: m.name, email: m.email, password, role: m.role }); await reload(); }); }}>
        <p>{reset.member.name} will be signed out and must use this password.</p>
        <Field label="New password, at least 10 characters"><input name="password" value={reset.password} onChange={(e) => setReset({ ...reset, password: e.target.value })} required minLength={10} maxLength={72} className="field" /></Field><button disabled={busy} className="btn w-full">Set password</button></form></Modal>}
      {login && <LoginCard login={login} onClose={() => setLogin(null)} />}
      {work && <Work member={work} onClose={() => setWork(null)} />}
    </Page>
  );
}

function LoginCard({ login: l, onClose }: { login: Login; onClose: () => void }) {
  const { settings } = useApp();
  const [copied, setCopied] = useState(false);
  const text = `${settings.name}\nName: ${l.name}\nRole: ${roleName(l.role)}\nSign in: ${location.origin}/login\nEmail: ${l.email}\nPassword: ${l.password}`;
  return (
    <Modal title={`Login for ${l.name}`} onClose={onClose}>
      <p>Give this to {l.name}. The password is shown only now.</p>
      <pre className="mt-4 whitespace-pre-wrap break-words rounded-lg bg-soft p-4 font-sans">{text}</pre>
      <div className="mt-4 flex gap-2"><button className="btn-sm flex-1" onClick={() => { void navigator.clipboard?.writeText(text).then(() => setCopied(true)); }}>{copied ? 'Copied' : 'Copy'}</button><a className="btn-sm-line flex-1" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Share on WhatsApp</a></div>
    </Modal>
  );
}

const DID: Record<string, string> = {
  'order.taken': 'Took an order', 'order.accepted': 'Accepted a guest order', 'order.rejected': 'Rejected a guest order', 'kitchen.preparing': 'Started cooking', 'kitchen.ready': 'Marked ready', 'kitchen.served': 'Marked served',
  'table.assisted': 'Answered a guest call', 'bill.made': 'Made a bill', 'item.cancel': 'Cancelled a dish', 'invoice.cancel': 'Cancelled a bill', 'expense.add': 'Added an expense', 'menu.save': 'Changed the menu', 'menu.archive': 'Removed a dish from the menu',
  'settings.save': 'Changed settings', 'staff.add': 'Added staff', 'staff.remove': 'Removed staff', 'stock.purchase': 'Added stock', 'stock.waste': 'Recorded waste', 'stock.count': 'Counted stock',
};
interface Day { totals: { orders: number; dishes: number; orderValue: number; bills: number; billed: number; discounts: number; cooked: number; served: number; cancelledDishes: number }; activity: { at: string; what: string; detail: string | null; amount: number | null }[] }

function Work({ member: m, onClose }: { member: Member; onClose: () => void }) {
  const { base } = useApp();
  const [date, setDate] = useState(today);
  const { data, error } = useLoad<Day>(`${base}/staff/${m.id}/work?date=${date}`);
  const t = data?.totals;
  const stat = (label: string, value: React.ReactNode, note?: string) => <div><dt className="text-sm text-muted">{label}</dt><dd className="text-xl font-bold tabular-nums">{value}</dd>{note && <dd className="text-sm text-muted">{note}</dd>}</div>;
  return (
    <Modal wide title={`${m.name}, ${roleName(m.role).toLowerCase()}`} onClose={onClose}>
      <Field label="Day"><input type="date" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} className="field" /></Field>
      <div className="mt-4"><Problem text={error === 'Not found' ? 'The TableBloom server is an older version that cannot show this yet. Update the server, then try again.' : error} /></div>
      {!data && !error && <p>Loading</p>}
      {t && <dl className="grid grid-cols-2 gap-5 border-b border-line pb-5 sm:grid-cols-3">
        {stat('Orders taken', t.orders, t.orders ? `${t.dishes} dishes, ${rupees(t.orderValue)}` : undefined)}{stat('Bills made', t.bills, t.bills ? rupees(t.billed) : undefined)}{stat('Discounts given', rupees(t.discounts))}
        {stat('Tickets marked ready', t.cooked)}{stat('Tickets marked served', t.served)}{stat('Dishes cancelled', t.cancelledDishes)}</dl>}
      {data && (data.activity.length ? <ul>{data.activity.map((a, i) => <li key={i} className="flex items-baseline gap-4 border-b border-line py-2.5"><span className="w-20 shrink-0 text-sm text-muted">{clock(a.at)}</span><span className="min-w-0 flex-1"><b className="font-semibold">{DID[a.what] ?? a.what}</b>{a.detail && <span className="block text-sm text-muted">{a.detail}</span>}</span>{a.amount !== null && <span className="shrink-0 tabular-nums">{rupees(a.amount)}</span>}</li>)}</ul> : <div className="mt-5"><Empty>No work recorded on this day.</Empty></div>)}
      {data?.activity.length === 200 && <p className="mt-3 text-sm text-muted">Showing the latest 200 entries.</p>}
    </Modal>
  );
}
