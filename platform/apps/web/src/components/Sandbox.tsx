'use client';
import Image from 'next/image';
import { type Dispatch, useReducer, useState } from 'react';
import { formatPaise } from '@tablebloom/shared';
import type { Tab } from '@/lib/site';
import { type Action, type Cart, cartTotal, DISHES, type DishId, initial, lines, LOW_STOCK, openOrders, type PayMode, reduce, type Sim, totals } from '@/lib/sim';

const TABS: [Tab, string][] = [['Guest', 'Orders'], ['Kitchen', 'Kitchen'], ['Billing', 'Billing'], ['Inventory', 'Inventory'], ['Customers', 'Customers'], ['Reports', 'Reports']];
type Props = { s: Sim; send: Dispatch<Action> };

export function Sandbox({ start = 'Guest' }: { start?: Tab }) {
  const [s, send] = useReducer(reduce, undefined, initial);
  const [tab, setTab] = useState<Tab>(start);
  const waiting = openOrders(s).filter((o) => o.status !== 'served').length;
  const unpaid = new Set(openOrders(s).filter((o) => o.status === 'served').map((o) => o.table)).size;
  const count: Partial<Record<Tab, number>> = { Kitchen: waiting, Billing: unpaid };

  const onKey = (e: React.KeyboardEvent) => {
    const move = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!move) return;
    const to = TABS[(TABS.findIndex(([t]) => t === tab) + move + TABS.length) % TABS.length]![0];
    setTab(to);
    document.getElementById(`tab-${to}`)?.focus();
  };

  return (
    <div className="overflow-hidden rounded-xl border border-ink/20 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-ink px-5 py-3 text-white">
        <p className="font-semibold">Bloom Bistro, Jaipur <span className="ml-2 font-normal text-white/75">Sample data, stays in your browser</span></p>
        <button onClick={() => send({ type: 'reset' })} className="min-h-11 rounded-md px-3 text-sm font-semibold underline-offset-4 hover:underline">Reset</button>
      </div>
      <div role="tablist" aria-label="Sample restaurant" onKeyDown={onKey} className="flex overflow-x-auto border-b border-line px-2">
        {TABS.map(([t, label]) => (
          <button key={t} id={`tab-${t}`} role="tab" aria-selected={tab === t} aria-controls="sandbox-panel" tabIndex={tab === t ? 0 : -1} onClick={() => setTab(t)}
            className={`min-h-13 shrink-0 border-b-[3px] px-4 font-semibold ${tab === t ? 'border-brand text-ink' : 'border-transparent text-muted hover:text-ink'}`}>
            {label}{count[t] ? <span className="ml-2 rounded bg-brand-dark px-1.5 py-0.5 text-sm text-white">{count[t]}</span> : null}
          </button>
        ))}
      </div>
      <div id="sandbox-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="min-h-[480px] p-5 md:p-7">
        {tab === 'Guest' && <Guest s={s} send={send} />}
        {tab === 'Kitchen' && <Kitchen s={s} send={send} />}
        {tab === 'Billing' && <Billing s={s} send={send} />}
        {tab === 'Inventory' && <Inventory s={s} send={send} />}
        {tab === 'Customers' && <Customers s={s} />}
        {tab === 'Reports' && <Reports s={s} />}
      </div>
    </div>
  );
}

function Guest({ s, send }: Props) {
  const [cart, setCart] = useState<Cart>({ 'paneer-lababdar': 1 });
  const [table, setTable] = useState(7);
  const [sent, setSent] = useState(0);
  const set = (id: DishId, by: number) => { setSent(0); setCart((c) => ({ ...c, [id]: Math.min(20, Math.max(0, (c[id] ?? 0) + by)) })); };
  const total = cartTotal(cart);
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {DISHES.map((d) => (
          <li key={d.id} className="flex items-center gap-4">
            <Image src={`/dishes/${d.id}.jpg`} alt="" width={144} height={144} className="size-[72px] rounded-lg object-cover" />
            <div className="min-w-0 flex-1"><p className="font-semibold">{d.name}</p><p className="text-muted">{formatPaise(d.price)}</p></div>
            {cart[d.id] ? (
              <div className="flex items-center rounded-md border border-ink/25">
                <button aria-label={`Remove one ${d.name}`} onClick={() => set(d.id, -1)} className="size-11 text-xl">−</button>
                <span className="w-5 text-center font-semibold">{cart[d.id]}</span>
                <button aria-label={`Add one ${d.name}`} onClick={() => set(d.id, 1)} className="size-11 text-xl">+</button>
              </div>
            ) : <button aria-label={`Add ${d.name}`} onClick={() => set(d.id, 1)} className="btn-sm-line">Add</button>}
          </li>
        ))}
      </ul>
      <aside className="self-start rounded-lg bg-soft p-5">
        <label className="font-semibold" htmlFor="sb-table">Table</label>
        <select id="sb-table" value={table} onChange={(e) => setTable(Number(e.target.value))} className="field mt-1.5">
          {Array.from({ length: 20 }, (_, i) => <option key={i + 1} value={i + 1}>Table {i + 1}</option>)}
        </select>
        <ul className="mt-4 space-y-1.5">{lines(cart).map((l) => <li key={l.id} className="flex justify-between gap-3"><span>{l.qty} × {l.name}</span><span>{formatPaise(l.amount)}</span></li>)}</ul>
        <p className="mt-4 flex justify-between border-t border-ink/15 pt-3 text-lg font-bold"><span>Total</span><span>{formatPaise(total)}</span></p>
        <button disabled={!total} onClick={() => { send({ type: 'place', table, cart }); setSent(s.nextOrder); setCart({}); }} className="btn-sm mt-4 w-full">Place order</button>
        <p aria-live="polite" className="mt-3 text-sm">{sent ? `Order ${sent} is in the Kitchen tab.` : ''}</p>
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
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tickets.map((o) => (
            <li key={o.no} className="flex flex-col rounded-lg border-2 border-ink p-4">
              <p className="flex justify-between text-lg font-bold"><span>Table {o.table}</span><span>KOT {o.no}</span></p>
              <p className="mt-1 font-semibold text-warn">{STATUS[o.status]}</p>
              <ul className="my-3 flex-1 border-t border-line pt-3">{o.items.map((l) => <li key={l.id} className="py-0.5"><b>{l.qty} ×</b> {l.name}</li>)}</ul>
              <button onClick={() => send({ type: 'advance', no: o.no })} className="btn-sm">{NEXT[o.status]}</button>
            </li>
          ))}
        </ul>
      ) : <Empty>No tickets for this station. Place an order in the Orders tab to send one.</Empty>}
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
    <div className="grid gap-8 lg:grid-cols-[240px_minmax(0,1fr)_300px]">
      <ul className="flex gap-3 overflow-x-auto p-1 lg:flex-col">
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
      <div className="self-start rounded-lg bg-soft p-5">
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
  const stat = (k: string, v: string | number) => <div><dt className="text-muted">{k}</dt><dd className="mt-1 text-3xl font-extrabold tracking-tight">{v}</dd></div>;
  return (
    <>
      <dl className="grid grid-cols-2 gap-6 lg:grid-cols-4">
        {stat('Collected today', formatPaise(total))}{stat('Bills', s.bills.length)}{stat('Average bill', formatPaise(Math.round(total / Math.max(1, s.bills.length) / 100) * 100))}{stat('Open tables', new Set(openOrders(s).map((o) => o.table)).size)}
      </dl>
      <div className="mt-9 grid gap-10 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div><h3 className="text-lg">Dishes sold</h3>
          <ul className="mt-3 space-y-3">{sold.map((d) => <li key={d.name} className="grid grid-cols-[150px_minmax(0,1fr)_24px] items-center gap-3"><span>{d.name}</span><span className="h-5 rounded-sm bg-brand" style={{ width: `${(d.qty / max) * 100}%` }} /><span className="text-right font-semibold">{d.qty}</span></li>)}</ul>
        </div>
        <div><h3 className="text-lg">Collected by</h3>
          <dl className="mt-3 divide-y divide-line">{(['UPI', 'Cash', 'Card'] as const).map((m) => <div key={m} className="flex justify-between py-2.5"><dt>{m}</dt><dd className="font-semibold">{formatPaise(s.bills.filter((b) => b.mode === m).reduce((n, b) => n + b.total, 0))}</dd></div>)}</dl>
        </div>
      </div>
    </>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="mt-6 rounded-lg bg-soft p-8 text-center text-lg">{children}</p>;
