'use client';
import { type ReactNode, useRef, useState } from 'react';
import { can, type FeatureKey, hasFeature, type Permission, planWith, TRIAL_DAYS } from '@tablebloom/shared';
import { newOperation, request, rupees, toPaise, useLoad } from '@/lib/client';
import { Empty, Field, form, Gate, Modal, Page, Table, useAction, useApp } from './kit';
import { amount, CustomersPage, paiseOrThrow, Problem, ReportsPage, SettingsPage, StockPage, today } from './Office';

type Tab = [name: string, needs: Permission, View: () => ReactNode, feature?: FeatureKey, why?: string];
function Tabs({ tabs }: { tabs: Tab[] }) {
  const { role, settings } = useApp();
  const mine = tabs.filter(([, p]) => can(role, p));
  const [at, setAt] = useState(0);
  const [title, , View, feature, why] = mine[at]!;
  return <>{mine.length > 1 && <nav aria-label="Sections" className="flex gap-5 overflow-x-auto border-b border-line px-4 md:px-7">{mine.map(([name, , , f], i) => <button key={name} aria-current={i === at ? 'page' : undefined} onClick={() => setAt(i)} className={`min-h-12 shrink-0 border-b-[3px] font-semibold ${i === at ? 'border-brand' : 'border-transparent text-muted hover:text-ink'}`}>{name}{f && settings.plan && !hasFeature(settings.plan, f) && <span className="ml-1.5 rounded bg-soft px-1.5 py-0.5 text-xs text-warn">{planWith(f).name}</span>}</button>)}</nav>}{feature ? <Gate key={at} title={title} feature={feature} why={why!}><View /></Gate> : <View key={at} />}</>;
}
export const ReportsTabs = () => <Tabs tabs={[['Sales', 'reports', ReportsPage], ['Profit', 'reports', ProfitPage, 'advanced_analytics', 'See what each dish earns after its ingredients.'], ['Forecast', 'reports', ForecastPage, 'demand_forecasting', 'See the bills, sales and ingredients to expect in the next 7 days.'], ['Insights', 'reports', InsightsPage, 'ai_insights', 'Get short notes on what needs attention, from your own records.'], ['Outlets', 'reports', OutletsPage, 'multi_outlet_reporting', 'Add outlets to this account and compare them in one report.']]} />;
export const StockTabs = () => <Tabs tabs={[['Stock levels', 'stock', StockPage], ['Suppliers', 'stock', SuppliersPage, 'supplier_management', 'Enter supplier bills, update stock from them and see what you still owe.']]} />;
export const CustomersTabs = () => <Tabs tabs={[['Guests', 'bill', CustomersPage], ['Loyalty points', 'manage', LoyaltyPage, 'crm_loyalty', 'Give guests points on each bill that they can use next time.']]} />;
export const SettingsTabs = () => <Tabs tabs={[['Restaurant', 'manage', SettingsPage], ['Website', 'manage', SitePage, 'restaurant_website', 'Publish a page with your menu, opening hours and address.']]} />;

function usePeriod() {
  const [days, setDays] = useState(30);
  const from = new Date(); from.setDate(from.getDate() - days + 1);
  return { query: `from=${from.toLocaleDateString('en-CA')}&to=${today()}`, picker: <select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))} className="field w-auto"><option value={1}>Today</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select> };
}
const Figure = ({ k, v }: { k: string; v: ReactNode }) => <div><dt className="text-muted">{k}</dt><dd className="mt-0.5 text-2xl font-extrabold tracking-tight">{v}</dd></div>;
const Figures = ({ children }: { children: ReactNode }) => <dl className="mb-8 grid grid-cols-2 gap-6 border-y border-line py-6 sm:grid-cols-4">{children}</dl>;

interface Suppliers { suppliers: { id: string; name: string; phone: string; bought: number; paid: number }[]; purchases: { id: string; supplier: string; billNo: string; date: string; total: number; lines: { name: string; unit: string; quantity: number; cost: number }[] }[] }
type Row = { ingredientId: string; quantity: string; cost: string };
const blank: Row = { ingredientId: '', quantity: '', cost: '' };
function SuppliersPage() {
  const { base, say } = useApp();
  const { busy, act } = useAction();
  const { data, error, reload } = useLoad<Suppliers>(`${base}/suppliers`);
  const { data: stock } = useLoad<{ ingredients: { id: string; name: string; unit: string }[] }>(`${base}/stock`);
  const [open, setOpen] = useState<{ kind: 'buy' | 'pay'; id: string; name: string } | null>(null);
  const [rows, setRows] = useState<Row[]>([blank]);
  const op = useRef('');
  const start = (kind: 'buy' | 'pay', s: { id: string; name: string }) => { op.current = newOperation(); setRows([blank]); setOpen({ kind, ...s }); };
  const total = rows.reduce((n, r) => n + (toPaise(r.cost) ?? 0), 0);
  return (
    <Page title="Suppliers"><Problem text={error} />
      <form className="mb-8 grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => { const el = e.currentTarget, f = form(e); void act(async () => { await request(`${base}/suppliers`, f); el.reset(); await reload(); }); }}>
        <Field label="Supplier name"><input name="name" required maxLength={80} className="field" /></Field><Field label="Phone"><input name="phone" type="tel" maxLength={30} className="field" /></Field><button disabled={busy} className="btn">Add supplier</button></form>
      {data?.suppliers.length === 0 && <Empty>Add a supplier, then enter their bills. Stock goes up and dish costs are worked out from what you paid.</Empty>}
      {!!data?.suppliers.length && <Table head={['Supplier', 'Phone', 'Bought', 'Still to pay', '']}>{data.suppliers.map((s) => <tr key={s.id}><td className="font-semibold">{s.name}</td><td>{s.phone}</td><td>{rupees(s.bought)}</td><td className="font-semibold">{s.bought > s.paid ? rupees(s.bought - s.paid) : s.paid > s.bought ? `${rupees(s.paid - s.bought)} in advance` : 'Nothing'}</td><td><span className="flex justify-end gap-2"><button className="btn-sm-line" onClick={() => start('buy', s)}>Enter bill</button><button className="btn-sm-line" onClick={() => start('pay', s)}>Record payment</button></span></td></tr>)}</Table>}
      {!!data?.purchases.length && <><h2 className="mt-10 mb-2 text-lg">Recent supplier bills</h2><ul>{data.purchases.map((p) => <li key={p.id} className="flex justify-between gap-4 border-b border-line py-3"><span><b>{p.supplier}</b>{p.billNo && `, bill ${p.billNo}`}, {p.date}<span className="block text-muted">{p.lines.map((l) => `${l.name} ${amount(l.quantity, l.unit)}`).join(', ')}</span></span><b>{rupees(p.total)}</b></li>)}</ul></>}
      {open?.kind === 'buy' && <Modal wide title={`Bill from ${open.name}`} onClose={() => setOpen(null)}>
        <form className="space-y-4" onSubmit={(e) => { const f = form(e); void act(async () => {
          await request(`${base}/suppliers/${open.id}/purchases`, { operationId: op.current, billNo: f.billNo, date: f.date, lines: rows.filter((r) => r.ingredientId).map((r) => ({ ingredientId: r.ingredientId, quantity: Number(r.quantity), costPaise: paiseOrThrow(r.cost, 'amount') })) });
          setOpen(null); say('Supplier bill saved and stock updated'); await reload();
        }); }}>
          <div className="grid grid-cols-2 gap-3"><Field label="Bill number"><input name="billNo" maxLength={40} className="field" /></Field><Field label="Date"><input name="date" type="date" required defaultValue={today()} className="field" /></Field></div>
          {rows.map((r, i) => { const set = (x: Partial<Row>) => setRows(rows.map((y, n) => (n === i ? { ...y, ...x } : y))); const unit = stock?.ingredients.find((g) => g.id === r.ingredientId)?.unit; return (
            <div key={i} className="grid grid-cols-2 items-end gap-3 border-t border-line pt-3 sm:grid-cols-[1.4fr_1fr_1fr]"><div className="max-sm:col-span-2"><Field label="Ingredient"><select value={r.ingredientId} required onChange={(e) => set({ ingredientId: e.target.value })} className="field"><option value="">Choose</option>{stock?.ingredients.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field></div>
              <Field label={`Quantity${unit ? ` in ${unit}` : ''}`}><input type="number" min={1} step={1} required value={r.quantity} onChange={(e) => set({ quantity: e.target.value })} className="field" /></Field><Field label="Price in rupees"><input inputMode="decimal" required value={r.cost} onChange={(e) => set({ cost: e.target.value })} className="field" /></Field></div>); })}
          <button type="button" className="btn-sm-line" onClick={() => setRows([...rows, blank])}>Add another ingredient</button>
          <button disabled={busy} className="btn w-full">Save bill of {rupees(total)}</button></form></Modal>}
      {open?.kind === 'pay' && <Modal title={`Payment to ${open.name}`} onClose={() => setOpen(null)}><form className="space-y-4" onSubmit={(e) => { const f = form(e); void act(async () => { await request(`${base}/suppliers/${open.id}/payments`, { operationId: op.current, amountPaise: paiseOrThrow(f.amount!, 'amount'), date: f.date }); setOpen(null); await reload(); }); }}><Field label="Amount in rupees"><input name="amount" inputMode="decimal" required className="field" /></Field><Field label="Date"><input name="date" type="date" required defaultValue={today()} className="field" /></Field><button disabled={busy} className="btn w-full">Save payment</button></form></Modal>}
    </Page>
  );
}

function LoyaltyPage() {
  const { base, settings, reloadSettings, say } = useApp();
  const { busy, act } = useAction();
  return (
    <Page title="Loyalty points">
      <form className="max-w-xl space-y-5" onSubmit={(e) => { const f = form(e); void act(async () => { await request(`${base}/loyalty`, { percentBp: Math.round(Number(f.percent) * 100) }); await reloadSettings(); say('Loyalty saved'); }); }}>
        <Field label="Give back this percent of each bill"><input name="percent" type="number" min={0} max={20} step={0.5} required defaultValue={settings.loyaltyBp / 100} className="field" /></Field>
        <p>One point is worth ₹1. At 5%, a ₹400 bill before GST gives 20 points. Enter 0 to turn points off.</p>
        <p className="text-muted">Guests earn points when you add their mobile number to the bill, and the cashier can use the points on a later bill. Points taken off count as a discount. A cancelled bill takes its points back.</p>
        <button disabled={busy} className="btn">Save loyalty</button></form>
    </Page>
  );
}

function SitePage() {
  const { base, say } = useApp();
  const { busy, act } = useAction();
  const { data: s, error, reload } = useLoad<{ slug: string; about: string; hours: string; published: boolean }>(`${base}/site`);
  if (!s) return <Page title="Website"><Problem text={error} /></Page>;
  const url = `${location.origin}/restaurant/${s.slug}`;
  return (
    <Page title="Website" action={s.published && <a className="btn-sm-line" href={url} target="_blank" rel="noreferrer">Open website</a>}>
      <form className="max-w-2xl space-y-5" onSubmit={(e) => { const f = form(e); void act(async () => { await request(`${base}/site`, { published: f.published === 'on', about: f.about, hours: f.hours }); await reload(); say('Website saved'); }); }}>
        <p>Your name, address, phone and menu come from TableBloom, so a new price shows on the website too.</p>
        <Field label="About the restaurant"><textarea name="about" rows={4} maxLength={1000} defaultValue={s.about} className="field py-2" /></Field>
        <Field label="Opening hours"><input name="hours" maxLength={300} defaultValue={s.hours} className="field" /></Field>
        <label className="flex items-center gap-3 font-semibold"><input name="published" type="checkbox" defaultChecked={s.published} className="size-5 accent-brand-dark" />Anyone can open the website</label>
        <p className="break-all text-muted">{url}</p>
        <button disabled={busy} className="btn">Save website</button></form>
    </Page>
  );
}

function OutletsPage() {
  const { base, role } = useApp();
  const { busy, act } = useAction();
  const { query, picker } = usePeriod();
  const { data, error } = useLoad<{ outlets: { id: string; name: string; city: string | null; bills: number; collected: number; netSales: number; expenses: number; rating: number | null }[] }>(`${base}/overview?${query}`);
  const [add, setAdd] = useState(false);
  const list = data?.outlets ?? [], sum = (f: (o: (typeof list)[number]) => number) => list.reduce((n, o) => n + f(o), 0);
  return (
    <Page title="Outlets" action={<div className="flex gap-2">{picker}{role === 'owner' && <button className="btn-sm" onClick={() => setAdd(true)}>Add outlet</button>}</div>}><Problem text={error} />
      {data && <Table head={['Outlet', 'Bills', 'Net sales', 'Average bill', 'Expenses', 'Guest rating']}>{list.map((o) => <tr key={o.id}><td><b>{o.name}</b>{o.city && <span className="block text-sm text-muted">{o.city}</span>}</td><td>{o.bills}</td><td className="font-semibold">{rupees(o.netSales)}</td><td>{o.bills ? rupees(Math.round(o.netSales / o.bills / 100) * 100) : ''}</td><td>{rupees(o.expenses)}</td><td>{o.rating ? `${o.rating} of 5` : ''}</td></tr>)}
        {list.length > 1 && <tr className="font-bold"><td>All outlets</td><td>{sum((o) => o.bills)}</td><td>{rupees(sum((o) => o.netSales))}</td><td /><td>{rupees(sum((o) => o.expenses))}</td><td /></tr>}</Table>}
      {list.length === 1 && <p className="mt-6 text-muted">Add a second outlet to compare them here. Each one keeps its own menu, stock, staff and bills.</p>}
      {add && <Modal title="Add outlet" onClose={() => setAdd(false)}><form className="space-y-4" onSubmit={(e) => { const f = form(e); void act(async () => { await request(`${base}/new-outlet`, { name: f.name, city: f.city, tables: Number(f.tables), billPrefix: f.billPrefix, copyMenu: f.copyMenu === 'on' }); location.reload(); }); }}>
        <Field label="Outlet name"><input name="name" required maxLength={120} className="field" /></Field><Field label="City"><input name="city" required maxLength={80} className="field" /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Tables"><input name="tables" type="number" min={0} max={200} defaultValue={10} required className="field" /></Field><Field label="Bill prefix"><input name="billPrefix" required maxLength={3} className="field uppercase" /></Field></div>
        <label className="flex items-center gap-3 font-semibold"><input name="copyMenu" type="checkbox" defaultChecked className="size-5 accent-brand-dark" />Copy this outlet’s menu</label>
        <p className="text-sm text-muted">Each outlet has its own subscription. A new one starts with a {TRIAL_DAYS}-day free trial. Add its address and GSTIN under Settings.</p><button disabled={busy} className="btn w-full">Add outlet</button></form></Modal>}
    </Page>
  );
}

function ProfitPage() {
  const { base } = useApp();
  const { query, picker } = usePeriod();
  const { data: r, error } = useLoad<{ netSales: number; discounts: number; expenses: number; wastage: number; dishes: { name: string; quantity: number; sales: number; cost: number | null }[]; channels: { channel: string; bills: number; sales: number }[] }>(`${base}/analytics?${query}`);
  const known = r?.dishes.filter((d) => d.cost !== null) ?? [], sales = known.reduce((n, d) => n + d.sales, 0), cost = known.reduce((n, d) => n + d.cost!, 0);
  const all = r?.dishes.reduce((n, d) => n + d.sales, 0) ?? 0;
  return (
    <Page title="Profit by dish" action={picker}><Problem text={error} />
      {r && (r.dishes.length === 0 ? <Empty>No bills in this period.</Empty> : <>
        <Figures><Figure k="Food cost, where known" v={sales ? `${Math.round((cost / sales) * 100)}%` : 'Not known'} /><Figure k="Sales with a known cost" v={`${Math.round((sales / all) * 100)}%`} /><Figure k="Wastage" v={rupees(r.wastage)} /><Figure k="Discounts given" v={rupees(r.discounts)} /></Figures>
        <Table head={['Dish', 'Sold', 'Sales', 'Ingredients', 'Left after ingredients']}>{r.dishes.map((d) => <tr key={d.name}><td className="font-semibold">{d.name}</td><td>{d.quantity}</td><td>{rupees(d.sales)}</td>{d.cost === null ? <td colSpan={2} className="text-muted">Add a recipe and supplier prices</td> : <><td>{rupees(d.cost)}</td><td className={`font-semibold ${d.cost > d.sales * 0.45 ? 'text-[#b42318]' : ''}`}>{rupees(d.sales - d.cost)}, {Math.round((1 - d.cost / d.sales) * 100)}%</td></>}</tr>)}</Table>
        <h2 className="mt-10 mb-2 text-lg">Where orders came from</h2>{r.channels.map((c) => <p key={c.channel} className="flex max-w-md justify-between border-b border-line py-2"><span className="capitalize">{c.channel.replace('_', ' ')}, {c.bills} {c.bills === 1 ? 'bill' : 'bills'}</span><b>{rupees(c.sales)}</b></p>)}
        <p className="mt-8 max-w-3xl text-sm text-muted">Dish sales are before discounts and GST. Ingredient cost uses your recipes and the average price on supplier bills. Every size of a dish uses the same recipe. Salaries, rent and other expenses ({rupees(r.expenses)} recorded) are not divided between dishes.</p></>)}
    </Page>
  );
}

function ForecastPage() {
  const { base } = useApp();
  const { data, error } = useLoad<{ days: { date: string; basedOn: number; bills: number | null; sales: number | null; dishes: { name: string; quantity: number }[] }[]; ingredients: { id: string; name: string; unit: string; inStock: number; needed: number }[] }>(`${base}/forecast`);
  const name = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });
  const next = data?.days.find((d) => d.bills !== null);
  return (
    <Page title="Next 7 days"><Problem text={error} />
      {data && (!next ? <Empty>This needs at least two weeks of bills. Come back after that.</Empty> : <>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div><Table head={['Day', 'Expected bills', 'Expected sales', 'Based on']}>{data.days.map((d) => <tr key={d.date}><td className="font-semibold">{name(d.date)}</td>{d.bills === null ? <td colSpan={3} className="text-muted">Not enough past days</td> : <><td>{d.bills}</td><td className="font-semibold">{rupees(Math.round(d.sales! / 100) * 100)}</td><td className="text-muted">{d.basedOn} past days</td></>}</tr>)}</Table></div>
          <div><h2 className="mb-2 text-lg">Prepare for {name(next.date)}</h2>{next.dishes.map((d) => <p key={d.name} className="flex justify-between border-b border-line py-2"><span>{d.name}</span><b>{d.quantity}</b></p>)}</div>
        </div>
        {data.ingredients.length > 0 && <><h2 className="mt-10 mb-2 text-lg">Ingredients for the week</h2><Table head={['Ingredient', 'Likely to use', 'In stock', 'Buy']}>{data.ingredients.map((i) => <tr key={i.id}><td className="font-semibold">{i.name}</td><td>{amount(i.needed, i.unit)}</td><td>{amount(i.inStock, i.unit)}</td><td className="font-bold">{i.needed > i.inStock ? amount(i.needed - i.inStock, i.unit) : 'Enough'}</td></tr>)}</Table></>}
        <p className="mt-8 max-w-3xl text-sm text-muted">Each figure is the average of the same weekday over the last 8 weeks. It does not know about festivals, weather or bookings.</p></>)}
    </Page>
  );
}

function InsightsPage() {
  const { base } = useApp();
  const { data, error } = useLoad<{ insights: { title: string; detail: string }[] }>(`${base}/insights`);
  return (
    <Page title="Worth your attention"><Problem text={error} />
      {data?.insights.length === 0 && <Empty>Nothing stands out in your recent records.</Empty>}
      <ol className="max-w-3xl">{data?.insights.map((i) => <li key={i.title} className="border-b border-line py-4"><h2 className="text-lg">{i.title}</h2><p className="mt-1 text-muted">{i.detail}</p></li>)}</ol>
      {!!data?.insights.length && <p className="mt-6 text-sm text-muted">Worked out from your own bills, stock and feedback using fixed rules.</p>}
    </Page>
  );
}
