'use client';
import Image from 'next/image';
import { type Dispatch, useReducer, useState } from 'react';
import { formatPaise } from '@tablebloom/shared';
import type { Tab } from '@/lib/site';
import { type Action, type Cart, cartTotal, DISHES, type DishId, initial, lines, LOW_STOCK, openOrders, type PayMode, reduce, type Sim, totals } from '@/lib/sim';
import { Icon, type IconName } from './Icon';

const FIRST = initial().nextOrder;

const TABS: [Tab, string, IconName, Role][] = [['Guest', 'Orders', 'menu', 'Customer'], ['Kitchen', 'Kitchen', 'kitchen', 'Kitchen'], ['Billing', 'Billing', 'pos', 'Cashier'], ['Customers', 'Customers', 'guests', 'Cashier'], ['Inventory', 'Inventory', 'stock', 'Owner'], ['Reports', 'Reports', 'chart', 'Owner']];
type Role = 'Customer' | 'Kitchen' | 'Cashier' | 'Owner';
const ROLES: [Role, Tab, string][] = [['Customer', 'Guest', 'Choose dishes and order from a table.'], ['Kitchen', 'Kitchen', 'Cook tickets in the order they arrive.'], ['Cashier', 'Billing', 'Make the bill and take payment.'], ['Owner', 'Reports', 'See sales, dishes and stock.']];
type Props = { s: Sim; send: Dispatch<Action> };

export function Sandbox({ start = 'Guest' }: { start?: Tab }) {
  const [s, send] = useReducer(reduce, undefined, initial);
  const [tab, setTab] = useState<Tab>(start);
  const [guide, setGuide] = useState(true);
  const waiting = openOrders(s).filter((o) => o.status !== 'served').length;
  const unpaid = new Set(openOrders(s).filter((o) => o.status === 'served').map((o) => o.table)).size;
  const count: Partial<Record<Tab, number>> = { Kitchen: waiting, Billing: unpaid };
  const role = TABS.find(([t]) => t === tab)![3];

  const onKey = (e: React.KeyboardEvent) => {
    const move = ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 0;
    if (!move) return;
    e.preventDefault();
    const to = TABS[(TABS.findIndex(([t]) => t === tab) + move + TABS.length) % TABS.length]![0];
    setTab(to);
    document.getElementById(`tab-${to}`)?.focus();
  };

  return (
    <div className="day overflow-hidden rounded-2xl border border-line bg-white shadow-[0_40px_70px_-45px_rgb(74_38_16/.55)]">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-line px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-[#fde4da] font-display text-lg font-extrabold text-brand-dark">B</span><p className="leading-tight"><b className="font-display text-[17px]">Bloom Bistro, Jaipur</b><span className="block text-sm text-muted">Sample restaurant. Nothing is sent to us.</span></p></div>
        <div role="group" aria-label="See it as" className="flex rounded-[10px] bg-[#f3f3f3] p-1 max-md:order-last max-md:w-full lg:ml-auto">
          {ROLES.map(([r, to]) => <button key={r} aria-pressed={role === r} onClick={() => setTab(to)} className={`min-h-10 flex-1 rounded-lg px-2 text-sm font-semibold transition sm:px-4 sm:text-[15px] ${role === r ? 'bg-white shadow-[0_1px_3px_rgb(23_23_23/.2)]' : 'text-muted hover:text-ink'}`}>{r}</button>)}
        </div>
        <button onClick={() => { send({ type: 'reset' }); setTab('Guest'); setGuide(true); }} className="flex min-h-11 items-center gap-2 px-1 text-[15px] font-semibold text-muted hover:text-ink max-lg:ml-auto"><Icon name="replay" className="size-4" />Reset</button>
      </div>
      <div className="lg:grid lg:grid-cols-[208px_minmax(0,1fr)]">
        <div role="tablist" aria-label="Sample restaurant" onKeyDown={onKey} className="flex overflow-x-auto border-b border-line px-2 [scrollbar-width:none] lg:flex-col lg:gap-1 lg:border-r lg:border-b-0 lg:bg-surface lg:p-3">
          {TABS.map(([t, label, icon]) => (
            <button key={t} id={`tab-${t}`} role="tab" aria-selected={tab === t} aria-controls="sandbox-panel" tabIndex={tab === t ? 0 : -1} onClick={() => setTab(t)}
              className={`flex min-h-12 shrink-0 items-center gap-2.5 px-3.5 font-semibold transition-colors max-lg:border-b-[3px] lg:rounded-[10px] ${tab === t ? 'border-brand text-ink lg:bg-white lg:shadow-[0_1px_3px_rgb(23_23_23/.14)]' : 'border-transparent text-muted hover:text-ink'}`}>
              <Icon name={icon} className={`size-5 ${tab === t ? 'text-brand-dark' : ''}`} />{label}{count[t] ? <span className="ml-auto min-w-6 rounded-md bg-brand-dark px-1.5 py-0.5 text-center text-[13px] text-white">{count[t]}</span> : null}
            </button>
          ))}
        </div>
        <div className="min-w-0">
          {guide && <Guide s={s} tab={tab} go={setTab} hide={() => setGuide(false)} />}
          <div key={tab} id="sandbox-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="enter min-h-[520px] p-4 sm:p-6">
            <p className="mb-5 text-muted">{ROLES.find(([r]) => r === role)![2]}</p>
            {tab === 'Guest' && <Guest s={s} send={send} />}
            {tab === 'Kitchen' && <Kitchen s={s} send={send} />}
            {tab === 'Billing' && <Billing s={s} send={send} />}
            {tab === 'Inventory' && <Inventory s={s} send={send} />}
            {tab === 'Customers' && <Customers s={s} />}
            {tab === 'Reports' && <Reports s={s} />}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Follows the visitor's own first order, so each step ticks itself when the work is really done. */
function Guide({ s, tab, go, hide }: { s: Sim; tab: Tab; go: (t: Tab) => void; hide: () => void }) {
  const mine = s.orders.find((o) => o.no === FIRST);
  const at = !mine ? 0 : mine.billNo ? 3 : mine.status === 'served' ? 2 : 1;
  const steps: [string, string, Tab][] = [
    ['Order', 'Add a dish and press Place order.', 'Guest'],
    ['Cook', `Find table ${mine?.table} and move its ticket along until it is served.`, 'Kitchen'],
    ['Bill', `Choose table ${mine?.table} and record the payment.`, 'Billing'],
    ['Report', 'Your order is now in the day’s sales. Look at Inventory too: the stock went down.', 'Reports'],
  ];
  const [, text, to] = steps[at]!;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-[#f8dccf] bg-soft px-4 py-3 sm:px-6">
      <ol className="flex items-center gap-1.5" aria-label="Guided tour">{steps.map(([name], i) => <li key={name} aria-current={i === at ? 'step' : undefined} className={`grid size-7 place-items-center rounded-full text-sm font-bold ${i < at ? 'bg-ok text-white' : i === at ? 'bg-brand-dark text-white' : 'border border-ink/25 text-muted'}`}>{i < at ? <Icon name="check" className="size-4" /> : i + 1}<span className="sr-only"> {name}</span></li>)}</ol>
      <p aria-live="polite" className="min-w-0 flex-1 basis-56 text-[15px]">{text}</p>
      {tab !== to && <button onClick={() => go(to)} className="btn-sm">Open {TABS.find(([t]) => t === to)![1]}</button>}
      <button onClick={hide} className="min-h-11 text-[15px] font-semibold text-muted hover:text-ink">Hide guide</button>
    </div>
  );
}

const GROUPS: [string, string][] = [['All', ''], ['Mains', 'Main kitchen'], ['Tandoor', 'Tandoor'], ['Drinks', 'Beverages'], ['Desserts', 'Desserts']];

function Guest({ s, send }: Props) {
  const [cart, setCart] = useState<Cart>({ 'paneer-lababdar': 1 });
  const [table, setTable] = useState(7);
  const [sent, setSent] = useState(0);
  const [group, setGroup] = useState('');
  const [find, setFind] = useState('');
  const set = (id: DishId, by: number) => { setSent(0); setCart((c) => ({ ...c, [id]: Math.min(20, Math.max(0, (c[id] ?? 0) + by)) })); };
  const total = cartTotal(cart);
  const shown = DISHES.filter((d) => (find ? d.name.toLowerCase().includes(find.trim().toLowerCase()) : !group || d.station === group));
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        <div className="flex flex-wrap gap-3">
          <label className="relative min-w-52 flex-1"><span className="sr-only">Search dishes</span><Icon name="search" className="absolute top-3.5 left-3.5 size-5 text-muted" /><input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search dishes" className="field pl-11" /></label>
          <div role="group" aria-label="Menu categories" className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">{GROUPS.map(([name, id]) => <button key={name} aria-pressed={!find && group === id} onClick={() => { setGroup(id); setFind(''); }} className={`min-h-12 shrink-0 rounded-[10px] px-4 text-[15px] font-semibold transition-colors ${!find && group === id ? 'bg-ink text-white' : 'border border-line hover:border-ink/40'}`}>{name}</button>)}</div>
        </div>
        {shown.length ? (
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
            {shown.map((d) => (
              <li key={d.id} className={`group flex flex-col overflow-hidden rounded-xl border transition-colors ${cart[d.id] ? 'border-brand' : 'border-line'}`}>
                <div className="overflow-hidden"><Image src={`/dishes/${d.id}.jpg`} alt="" width={420} height={300} sizes="(min-width:768px) 240px, 45vw" className="aspect-[7/5] w-full object-cover transition-transform duration-500 group-hover:scale-105" /></div>
                <div className="flex flex-1 flex-col p-3">
                  <p className="leading-tight font-semibold">{d.name}</p><p className="mt-1 text-muted">{formatPaise(d.price)}</p>
                  <div className="mt-auto pt-3">
                    {cart[d.id] ? (
                      <div className="flex items-center justify-between rounded-lg bg-[#ffe9e0] font-bold text-brand-dark">
                        <button aria-label={`Remove one ${d.name}`} onClick={() => set(d.id, -1)} className="size-11 text-xl">−</button>
                        <span className="text-ink">{cart[d.id]}</span>
                        <button aria-label={`Add one ${d.name}`} onClick={() => set(d.id, 1)} className="size-11 text-xl">+</button>
                      </div>
                    ) : <button aria-label={`Add ${d.name}`} onClick={() => set(d.id, 1)} className="btn-sm-line w-full">Add</button>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : <Empty>No dish matches “{find}”.</Empty>}
      </div>
      <aside className="self-start rounded-xl bg-soft p-5 xl:sticky xl:top-24">
        <h3 className="text-lg">Your order</h3>
        <label className="mt-3 block font-semibold" htmlFor="sb-table">Table</label>
        <select id="sb-table" value={table} onChange={(e) => setTable(Number(e.target.value))} className="field mt-1.5">
          {Array.from({ length: 20 }, (_, i) => <option key={i + 1} value={i + 1}>Table {i + 1}</option>)}
        </select>
        <ul className="mt-4 space-y-2">{total ? lines(cart).map((l) => <li key={l.id} className="flex justify-between gap-3"><span>{l.qty} × {l.name}</span><span>{formatPaise(l.amount)}</span></li>) : <li className="text-muted">Add a dish to start.</li>}</ul>
        <p className="mt-4 flex justify-between border-t border-ink/15 pt-3 font-display text-xl font-extrabold"><span>Total</span><span>{formatPaise(total)}</span></p>
        <button disabled={!total} onClick={() => { send({ type: 'place', table, cart }); setSent(s.nextOrder); setCart({}); }} className="btn-sm mt-4 min-h-12 w-full text-base">Place order</button>
        <p aria-live="polite" className="mt-3 flex items-center gap-2 text-[15px] font-medium text-ok empty:hidden">{sent ? <><Icon name="check" className="size-5" />Order {sent} is in the kitchen.</> : null}</p>
      </aside>
    </div>
  );
}
const STATUS = { new: 'New', preparing: 'Preparing', ready: 'Ready', served: 'Served' };
const NEXT = { new: 'Start cooking', preparing: 'Mark ready', ready: 'Mark served', served: '' };

function Kitchen({ s, send }: Props) {
  const [station, setStation] = useState('All stations');
  const stations = ['All stations', ...new Set(DISHES.map((d) => d.station))];
  const tickets = openOrders(s).filter((o) => o.status !== 'served')
    .map((o) => ({ ...o, items: lines(o.cart).filter((l) => station === 'All stations' || l.station === station) })).filter((o) => o.items.length);
  return (
    <>
      <label className="flex flex-wrap items-center gap-3 font-semibold">Station
        <select value={station} onChange={(e) => setStation(e.target.value)} className="field max-w-56 font-normal">{stations.map((x) => <option key={x}>{x}</option>)}</select>
      </label>
      {tickets.length ? (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {tickets.map((o) => (
            <li key={o.no} className={`flex flex-col enter rounded-xl border border-ink/15 border-t-[6px] p-4 ${{ new: 'border-t-brand', preparing: 'border-t-[#d99a2b]', ready: 'border-t-ok', served: '' }[o.status]}`}>
              <p className="flex justify-between text-lg font-bold"><span>Table {o.table}</span><span>KOT {o.no}</span></p>
              <p className="mt-1 font-semibold text-warn">{STATUS[o.status]}</p>
              <ul className="my-3 flex-1 border-t border-line pt-3">{o.items.map((l) => <li key={l.id} className="py-0.5"><b>{l.qty} ×</b> {l.name}</li>)}</ul>
              <button onClick={() => send({ type: 'advance', no: o.no })} className="btn-sm">{NEXT[o.status]}</button>
            </li>
          ))}
        </ul>
      ) : <Empty>No tickets for this station. Place an order to send one.</Empty>}
    </>
  );
}

function Billing({ s, send }: Props) {
  const tables = [...new Set(openOrders(s).map((o) => o.table))].sort((a, b) => a - b);
  const [picked, setPicked] = useState(5);
  const [discount, setDiscount] = useState(0);
  const [mode, setMode] = useState<PayMode>('UPI');
  const table = tables.includes(picked) ? picked : tables[0];
  if (table === undefined) return <Empty>Every table is settled. Place an order to open a new bill.</Empty>;
  const orders = openOrders(s, table);
  const pending = orders.filter((o) => o.status !== 'served').length;
  const t = totals(orders.reduce((n, o) => n + cartTotal(o.cart), 0), discount);
  const row = (name: string, v: number) => <div className="flex justify-between"><dt>{name}</dt><dd>{formatPaise(v)}</dd></div>;
  return (
    <div className="grid gap-8 xl:grid-cols-[180px_minmax(0,1fr)_290px]">
      <ul className="flex gap-3 overflow-x-auto p-1 xl:flex-col">
        {tables.map((n) => (
          <li key={n} className="shrink-0"><button aria-pressed={n === table} onClick={() => { setPicked(n); setDiscount(0); }} className={`w-full rounded-lg border-2 p-4 text-left ${n === table ? 'border-ink' : 'border-line hover:border-ink/40'}`}>
            <span className="block font-bold">Table {n}</span>
            <span className="text-sm text-muted">{openOrders(s, n).some((o) => o.status !== 'served') ? 'In the kitchen' : 'Ready to bill'}</span>
          </button></li>
        ))}
      </ul>
      <div>
        <h3 className="text-xl">Table {table}, {orders[0]!.guest}</h3>
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {orders.flatMap((o) => lines(o.cart).map((l) => <li key={`${o.no}-${l.id}`} className="flex justify-between gap-4 py-3"><span>{l.qty} × {l.name} <span className="text-muted">KOT {o.no}</span></span><span className="font-semibold">{formatPaise(l.amount)}</span></li>))}
        </ul>
      </div>
      <div className="self-start rounded-xl bg-soft p-5">
        <label className="font-semibold" htmlFor="sb-disc">Discount</label>
        <select id="sb-disc" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} className="field mt-1.5">{[0, 5, 10].map((d) => <option key={d} value={d}>{d ? `${d}%` : 'None'}</option>)}</select>
        <dl className="mt-4 space-y-1.5">
          {row('Subtotal', t.subtotal)}{t.discount > 0 && row('Discount', -t.discount)}{row('CGST 2.5%', t.cgst)}{row('SGST 2.5%', t.sgst)}{t.roundOff !== 0 && row('Round off', t.roundOff)}
          <div className="flex justify-between border-t border-ink/15 pt-3 text-xl font-bold"><dt>Total</dt><dd>{formatPaise(t.total)}</dd></div>
        </dl>
        <fieldset className="mt-4"><legend className="font-semibold">Paid by</legend>
          <div className="mt-1.5 grid grid-cols-3 gap-2">{(['UPI', 'Cash', 'Card'] as const).map((m) => <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)} className={`min-h-11 rounded-md border-2 bg-white font-semibold ${mode === m ? 'border-ink' : 'border-line'}`}>{m}</button>)}</div>
        </fieldset>
        <button disabled={pending > 0} onClick={() => { send({ type: 'pay', table, mode, discountPercent: discount }); setDiscount(0); }} className="btn-sm mt-4 w-full">Record payment</button>
        {pending > 0 && <p className="mt-2 text-sm">Serve this table’s food in the Kitchen tab first.</p>}
      </div>
    </div>
  );
}

function Inventory({ s, send }: Props) {
  return (
    <>
      <p className="max-w-[62ch] text-muted">Stock drops when the kitchen starts cooking. One Paneer Lababdar uses 150 g paneer, 80 g tomato gravy and 20 g butter.</p>
      <ul className="mt-5 grid gap-x-10 sm:grid-cols-2">
        {Object.entries(s.stock).map(([name, grams]) => {
          const low = grams <= (LOW_STOCK[name] ?? 0);
          return (
            <li key={name} className="flex min-h-16 items-center justify-between gap-4 border-b border-line">
              <span className="font-semibold">{name}{low && <span className="ml-3 rounded bg-[#fdf0d9] px-2 py-0.5 text-sm text-warn">Low</span>}</span>
              <span className="flex items-center gap-4 tabular-nums">{(grams / 1000).toFixed(2)} kg{low && <button onClick={() => send({ type: 'restock', item: name })} className="btn-sm-line">Add 2 kg<span className="sr-only"> {name}</span></button>}</span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Customers({ s }: { s: Sim }) {
  const guests = [...new Set(s.orders.map((o) => o.guest))].filter((g) => g !== 'Guest').map((g) => {
    const orders = s.orders.filter((o) => o.guest === g);
    return { g, dishes: orders.flatMap((o) => lines(o.cart).map((l) => l.name)), spent: s.bills.filter((b) => b.guest === g).reduce((n, b) => n + b.total, 0), open: orders.some((o) => !o.billNo) };
  });
  return (
    <ul className="divide-y divide-line">
      {guests.map((c) => (
        <li key={c.g} className="grid gap-1 py-4 sm:grid-cols-[140px_minmax(0,1fr)_auto] sm:gap-6">
          <span className="text-lg font-bold">{c.g}</span><span className="text-muted">Ordered {c.dishes.join(', ')}</span>
          <span className="font-semibold">{c.open ? 'Dining now' : `Spent ${formatPaise(c.spent)}`}</span>
        </li>
      ))}
    </ul>
  );
}

function Reports({ s }: { s: Sim }) {
  const total = s.bills.reduce((n, b) => n + b.total, 0);
  const sold = DISHES.map((d) => ({ name: d.name, qty: s.orders.filter((o) => o.billNo).reduce((n, o) => n + (o.cart[d.id] ?? 0), 0) })).filter((d) => d.qty).sort((a, b) => b.qty - a.qty);
  const max = Math.max(1, ...sold.map((d) => d.qty));
  const stat = (k: string, v: string | number) => <div><dt className="text-muted">{k}</dt><dd className="mt-1 font-display text-3xl font-extrabold tracking-tight">{v}</dd></div>;
  return (
    <>
      <dl className="grid grid-cols-2 gap-6 lg:grid-cols-4">
        {stat('Collected today', formatPaise(total))}{stat('Bills', s.bills.length)}{stat('Average bill', formatPaise(Math.round(total / Math.max(1, s.bills.length) / 100) * 100))}{stat('Open tables', new Set(openOrders(s).map((o) => o.table)).size)}
      </dl>
      <div className="mt-9 grid gap-10 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div><h3 className="text-lg">Dishes sold</h3>
          <ul className="mt-3 space-y-3">{sold.map((d) => <li key={d.name} className="grid grid-cols-[150px_minmax(0,1fr)_24px] items-center gap-3"><span>{d.name}</span><span className="h-4 rounded-r bg-[#e9835f] transition-[width] duration-500" style={{ width: `${(d.qty / max) * 100}%` }} /><span className="text-right font-semibold">{d.qty}</span></li>)}</ul>
        </div>
        <div><h3 className="text-lg">Collected by</h3>
          <dl className="mt-3 divide-y divide-line">{(['UPI', 'Cash', 'Card'] as const).map((m) => <div key={m} className="flex justify-between py-2.5"><dt>{m}</dt><dd className="font-semibold">{formatPaise(s.bills.filter((b) => b.mode === m).reduce((n, b) => n + b.total, 0))}</dd></div>)}</dl>
        </div>
      </div>
    </>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="mt-6 rounded-lg bg-soft p-8 text-center text-lg">{children}</p>;
