'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { billTotals, can, normaliseMobile, PAY_MODES, type PayMode } from '@tablebloom/shared';
import { type Check, clock, describe, type Invoice, type LiveOrder, type LiveTable, type MenuItem, newOperation, type OrderItem, request, RequestError, rupees, toPaise } from '@/lib/client';
import { WAITS } from '@/lib/pulse';
import { FoodMark } from '../FoodMark';
import { Icon } from '../Icon';
import { DishCard } from './DishCard';
import { Empty, Field, Modal, Page, useAction, useApp } from './kit';
import { OnlineLink } from './OnlineLink';
import { SendBill } from './SendBill';
import { KotSlip, Receipt } from './slips';
import { ASSIST } from './useBell';

export type Seat = { tableId?: string; checkId?: string; channel: Check['channel']; title: string; /** Opens the payment form at once. */ bill?: boolean };
export const placeOf = (c?: Check) => (!c ? 'Order' : c.tableName ? `Table ${c.tableName}${c.practice ? ' (practice)' : ''}` : `${c.channel === 'delivery' ? 'Delivery' : 'Takeaway'}${c.guestName ? `, ${c.guestName}` : ''}`);
const activeItems = (orders: LiveOrder[]) => orders.filter((o) => o.status === 'accepted').flatMap((o) => o.items).filter((i) => i.status !== 'cancelled');
const sum = (items: OrderItem[]) => items.reduce((n, i) => n + i.quantity * i.unitPaise, 0);

type State = 'free' | 'seated' | 'waiting' | 'ready' | 'kitchen' | 'bill';
const STATES: Record<State, { label: string; chip: string; card: string; mark: string }> = {
  waiting: { label: 'Guest order waiting', chip: 'To accept', card: 'border-brand bg-[#fdece6]', mark: 'bg-brand' },
  ready: { label: 'Ready to serve', chip: 'Ready to serve', card: 'border-ok bg-[#e6f4ee]', mark: 'bg-ok' },
  kitchen: { label: 'In the kitchen', chip: 'In the kitchen', card: 'border-[#d98a12] bg-[#fdf5e6]', mark: 'bg-[#d98a12]' },
  bill: { label: 'Served, bill due', chip: 'Bill due', card: 'border-[#2a78d6] bg-[#edf4fc]', mark: 'bg-[#2a78d6]' },
  seated: { label: 'Seated, no order', chip: 'Seated', card: 'border-ink/50 bg-white', mark: 'bg-ink' },
  free: { label: 'Free', chip: 'Free', card: 'border-line bg-white hover:bg-surface', mark: 'bg-[#c9ccd1]' },
};
function stateOf(orders: LiveOrder[]): State {
  const items = activeItems(orders);
  if (orders.some((o) => o.status === 'pending')) return 'waiting';
  if (!items.length) return 'seated';
  if (items.some((i) => i.status === 'ready')) return 'ready';
  return items.some((i) => i.status !== 'served') ? 'kitchen' : 'bill';
}
const ago = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

export function Floor() {
  const { live } = useApp();
  const [seat, setSeat] = useState<Seat | null>(null);
  const [only, setOnly] = useState<State | null>(null);
  if (!live) return <Page title="Tables"><p>Loading tables</p></Page>;
  if (seat) return <Pos key={seat.checkId ?? seat.tableId ?? seat.channel} seat={seat} back={() => setSeat(null)} />;
  const open = live.checks.filter((c) => c.status === 'open');
  const ordersOf = (id: string) => live.orders.filter((o) => o.checkId === id);
  const pending = live.orders.filter((o) => o.status === 'pending');
  const calls = live.tables.filter((t) => t.assist);
  const about = (check?: Check) => { const orders = check ? ordersOf(check.id) : [], items = activeItems(orders); return { check, state: check ? stateOf(orders) : ('free' as State), total: sum(items), dishes: items.reduce((n, i) => n + i.quantity, 0) }; };
  const tables = live.tables.map((t) => ({ t, ...about(open.find((c) => c.tableId === t.id)) }));
  const counter = open.filter((c) => !c.tableId).map((c) => ({ c, ...about(c) }));
  const all = [...tables, ...counter], count = (s: State) => all.filter((x) => x.state === s).length;
  const due = all.reduce((n, x) => n + (x.check?.practice ? 0 : x.total), 0);
  const shown = <T extends { state: State }>(list: T[]) => (only ? list.filter((x) => x.state === only) : list);
  const started = shown(counter).filter((x) => x.dishes > 0 || x.state !== 'waiting'); // the rest are the cards waiting for Accept
  const card = (key: string, title: string, x: ReturnType<typeof about>, go: Seat, extra: { seats?: number; assist?: string }) => {
    const s = STATES[x.state];
    return (
      <button key={key} onClick={() => setSeat(go)} className={`flex min-h-24 flex-col rounded-xl border p-3.5 text-left transition-colors hover:border-ink ${x.check ? 'border-2' : ''} ${s.card}`}>
        <span className="flex w-full items-start justify-between gap-2"><span className={`text-lg leading-tight font-bold ${x.check ? '' : 'text-ink/75'}`}>{title}</span></span>
        {extra.assist ? <span className="mt-1 self-start rounded-md bg-ink px-2 py-0.5 text-sm font-semibold text-white">{extra.assist}</span> : <span className="mt-1 flex items-center gap-1.5 text-sm font-medium"><span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${s.mark}`} />{s.label}{x.check?.practice && ', practice'}</span>}
        <span className="mt-auto flex w-full items-end justify-between gap-2 pt-3">{x.check
          ? <>{x.state === 'waiting' && !x.dishes ? <span className="text-sm text-muted">Accept it above</span> : <span><span className="block text-lg leading-none font-bold">{rupees(x.total)}</span><span className="mt-1 block text-xs text-muted">{x.dishes} {x.dishes === 1 ? 'dish' : 'dishes'}</span></span>}<span className="text-sm text-muted">{ago(x.check.openedAt)}</span></>
          : <span className="text-sm text-muted">{extra.seats} {extra.seats === 1 ? 'seat' : 'seats'}</span>}</span>
      </button>
    );
  };
  const grid = 'grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-8';
  const chip = 'flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors';
  const floors = [...new Set(live.tables.map((t) => t.floor))].map((f) => ({ f, list: tables.filter((x) => x.t.floor === f) }));
  return (
    <Page title="Tables" action={<div className="flex flex-wrap gap-2"><OnlineLink /><button className="btn-sm" onClick={() => setSeat({ channel: 'takeaway', title: 'New order' })}>New order</button></div>}>
      <div className="mb-6 flex items-center gap-x-6 gap-y-3 max-lg:flex-col max-lg:items-stretch">
        <div role="group" aria-label="Show" className="-mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-1 lg:px-0">
          <button aria-pressed={!only} onClick={() => setOnly(null)} className={`${chip} ${!only ? 'border-ink bg-ink text-white' : 'border-line bg-white hover:border-ink'}`}>All <span className="tabular-nums">{all.length}</span></button>
          {(Object.keys(STATES) as State[]).filter((s) => count(s) > 0 || s === only).map((s) => <button key={s} aria-pressed={only === s} onClick={() => setOnly(only === s ? null : s)} className={`${chip} ${only === s ? 'border-ink bg-ink text-white' : 'border-line bg-white hover:border-ink'}`}><span aria-hidden="true" className={`size-2 rounded-full ${STATES[s].mark}`} />{STATES[s].chip} <span className="tabular-nums">{count(s)}</span></button>)}
        </div>
        <p className="shrink-0 text-muted">On open tables <b className="ml-1 text-lg text-ink tabular-nums">{rupees(due)}</b> <span className="text-sm">before GST</span></p>
      </div>
      {pending.length > 0 && <section aria-label="Guest orders" className="mb-7 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{pending.map((o) => <Pending key={o.id} o={o} check={live.checks.find((c) => c.id === o.checkId)} />)}</section>}
      {calls.length > 0 && <section aria-label="Guest requests" className="mb-7 flex flex-wrap gap-3">{calls.map((t) => <Call key={t.id} t={t} />)}</section>}
      {started.length > 0 && <section className="mb-7"><h2 className="mb-3 text-lg">Takeaway and delivery</h2><div className={grid}>{started.map((x) => card(x.c.id, placeOf(x.c), x, { checkId: x.c.id, channel: x.c.channel, title: placeOf(x.c) }, {}))}</div></section>}
      {floors.filter((x) => shown(x.list).length > 0).map(({ f, list }) => (
        <section key={f} className="mb-7"><h2 className="mb-3 flex items-baseline gap-2.5 text-lg">{f}<span className="font-sans text-sm font-medium text-muted">{list.filter((x) => x.state === 'free').length} of {list.length} free</span></h2>
          <div className={grid}>{shown(list).map((x) => card(x.t.id, `Table ${x.t.name}`, x, { tableId: x.t.id, channel: 'dine_in', title: `Table ${x.t.name}` }, { seats: x.t.seats, assist: x.t.assist ? ASSIST[x.t.assist] : undefined }))}</div>
        </section>
      ))}
      {only && !count(only) && <Empty>Nothing here now. <button className="link" onClick={() => setOnly(null)}>Show all</button></Empty>}
      {!live.tables.length && <Empty>No tables yet. A manager can add them under Tables and QR.</Empty>}
    </Page>
  );
}

function Call({ t }: { t: LiveTable }) {
  const { base, refresh } = useApp();
  const { busy, act } = useAction();
  return <p className="flex items-center gap-4 rounded-xl border-2 border-[#d98a12] bg-[#fdf5e6] py-2 pr-2 pl-4 font-semibold">Table {t.name}: {ASSIST[t.assist!].toLowerCase()}<button disabled={busy} className="btn-sm-line" onClick={() => act(async () => { await request(`${base}/tables/${t.id}/assisted`, {}); await refresh(); })}>Done</button></p>;
}

function Pending({ o, check }: { o: LiveOrder; check?: Check }) {
  const { base, refresh } = useApp();
  const { busy, act } = useAction();
  const decide = (accept: boolean) => act(async () => { await request(`${base}/orders/${o.id}/decide`, { accept }); await refresh(); });
  return (
    <div className="flex flex-col rounded-xl border-2 border-brand bg-[#fdece6] p-4">
      <p className="flex justify-between gap-3 font-bold"><span>{placeOf(check)} ordered {check?.tableId ? 'by phone' : 'online'}</span><span className="shrink-0">{clock(o.createdAt)}</span></p>
      <ul className="my-2 flex-1">{o.items.map((i) => <li key={i.id}>{i.quantity} × {describe(i)}</li>)}</ul>
      {o.note && <p className="mb-2 font-semibold">Note: {o.note}</p>}
      {check?.guestPhone && <p className="mb-3 text-sm">{check.tableId && check.guestName && <b>{check.guestName}, </b>}<a className="link" href={`tel:+91${check.guestPhone}`}>{check.guestPhone}</a>{check.address && <span className="block">{check.address}</span>}</p>}
      <div className="flex gap-2"><button disabled={busy} onClick={() => decide(true)} className="btn-sm flex-1">Accept</button><button disabled={busy} onClick={() => decide(false)} className="btn-sm-line">Reject</button></div>
    </div>
  );
}

interface CartLine { itemId: string; name: string; variant: string; addons: string[]; unit: number; quantity: number }
interface Draft { channel?: 'takeaway' | 'delivery'; operationId: string; lines: CartLine[]; note: string; guest: { name: string; phone: string; address: string } }
const fresh = (): Draft => ({ operationId: newOperation(), lines: [], note: '', guest: { name: '', phone: '', address: '' } });

const CHANNEL = { takeaway: 'Takeaway', delivery: 'Delivery' };
export const DISH = { waiting: ['Waiting', 'bg-[#fdece6] text-brand-dark'], new: ['Sent', 'bg-surface text-muted'], preparing: ['Cooking', 'bg-[#fdf5e6] text-warn'], ready: ['Ready', 'bg-[#e6f4ee] text-[#0f6b47]'], served: ['Served', 'bg-surface text-muted'], cancelled: ['Cancelled', 'bg-surface text-muted'] } as const;

export function Pos({ seat, back }: { seat: Seat; back: () => void }) {
  const { base, live, refresh, menu, print, say, settings } = useApp();
  const { busy, act } = useAction();
  const key = `tb-draft:${base}:${seat.checkId ?? seat.tableId ?? seat.channel}`;
  // The draft and its operation ID survive a closed browser, so resending after a lost reply cannot create a second order.
  const [draft, setDraft] = useState<Draft>(() => { try { return JSON.parse(localStorage.getItem(key) ?? '') as Draft; } catch { return fresh(); } });
  useEffect(() => { try { if (draft.lines.length) localStorage.setItem(key, JSON.stringify(draft)); else localStorage.removeItem(key); } catch { /* storage is optional */ } }, [draft, key]);
  const [checkId, setCheckId] = useState(seat.checkId);
  const [cat, setCat] = useState('');
  const [find, setFind] = useState('');
  const [veg, setVeg] = useState(false);
  const [pick, setPick] = useState<MenuItem | null>(null);
  const [panel, setPanel] = useState<'bill' | 'move' | null>(seat.bill ? 'bill' : null);
  const [cancel, setCancel] = useState<OrderItem | null>(null);
  const [done, setDone] = useState<Invoice | null>(null);
  const search = useRef<HTMLInputElement>(null), bill = useRef<HTMLElement>(null);

  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === '/' && !(e.target as HTMLElement).closest('input,select,textarea,dialog')) { e.preventDefault(); search.current?.focus(); } };
    document.addEventListener('keydown', on); return () => document.removeEventListener('keydown', on);
  }, []);

  const check = live?.checks.find((c) => c.status === 'open' && (seat.tableId ? c.tableId === seat.tableId : c.id === checkId));
  const channel = check?.channel ?? draft.channel ?? seat.channel;
  const orders = live?.orders.filter((o) => o.checkId === check?.id) ?? [];
  const items = activeItems(orders);
  const shown = useMemo(() => { const q = find.trim().toLowerCase(); return menu.items.filter((i) => (!veg || i.foodType === 'veg') && (q ? i.name.toLowerCase().includes(q) : !cat || i.categoryId === cat)); }, [menu, find, cat, veg]);
  const add = (i: MenuItem, variant = '', addons: string[] = []) => {
    const unit = (i.variants.find((v) => v.name === variant)?.pricePaise ?? i.pricePaise) + i.addons.filter((a) => addons.includes(a.name)).reduce((n, a) => n + a.pricePaise, 0);
    setDraft((d) => {
      const at = d.lines.findIndex((l) => l.itemId === i.id && l.variant === variant && l.addons.join() === addons.join());
      return { ...d, lines: at < 0 ? [...d.lines, { itemId: i.id, name: i.name, variant, addons, unit, quantity: 1 }] : d.lines.map((l, n) => (n === at ? { ...l, quantity: Math.min(50, l.quantity + 1) } : l)) };
    });
  };
  const change = (n: number, by: number) => setDraft((d) => ({ ...d, lines: d.lines.map((l, i) => (i === n ? { ...l, quantity: Math.min(50, l.quantity + by) } : l)).filter((l) => l.quantity > 0) }));
  const draftTotal = draft.lines.reduce((n, l) => n + l.unit * l.quantity, 0);
  const send = () => {
    const missing = channel === 'delivery' && !check ? (['phone', 'address'] as const).find((f) => !draft.guest[f].trim()) : undefined;
    if (missing) { say(missing === 'phone' ? 'Enter a mobile number for delivery' : 'Enter the delivery address', true); bill.current?.querySelector<HTMLInputElement>(`[aria-label="Guest ${missing}"]`)?.focus(); return; }
    return submit();
  };
  const submit = () => act(async () => {
    let o: { checkId: string; kotNo: number };
    try { o = await request(`${base}/orders`, {
      operationId: draft.operationId, checkId: check && !seat.tableId ? check.id : undefined, tableId: seat.tableId, channel, note: draft.note,
      guest: channel === 'dine_in' ? undefined : draft.guest, lines: draft.lines.map(({ itemId, quantity, variant, addons }) => ({ itemId, quantity, variant, addons })),
    }); } catch (e) {
      if (e instanceof RequestError && e.fields.orderId) { setDraft((d) => ({ ...d, operationId: newOperation() })); await refresh(); }
      throw e;
    }
    setCheckId(o.checkId); setDraft(fresh()); say(`KOT ${o.kotNo} sent to the kitchen`); await refresh();
  });

  if (done) {
    return <Page title={done.practice ? 'Practice bill' : `Bill ${done.number}`} action={<div className="flex gap-2"><button className="btn-sm" onClick={() => print(<Receipt v={done} />)}>Print bill</button><button className="btn-sm-line" onClick={back}>Back to tables</button></div>}>
      <p className="mb-5 text-lg font-semibold text-ok">{done.practice ? `Practice finished. Nothing was charged or saved, and ${rupees(done.total)} is not in your sales.` : `Payment of ${rupees(done.total)} recorded.`}</p>{!done.practice && <div className="mb-6"><SendBill v={done} /></div>}<div className="slip-preview"><Receipt v={done} /></div></Page>;
  }
  const counts = new Map<string, number>();
  for (const l of draft.lines) counts.set(l.itemId, (counts.get(l.itemId) ?? 0) + l.quantity);
  const adding = draft.lines.reduce((n, l) => n + l.quantity, 0), sent = sum(items), tax = billTotals(sent, 0, settings.taxBp);
  const groups = find.trim() || cat ? [{ id: 'found', name: '', list: shown }] : menu.categories.map((c) => ({ id: c.id, name: c.name, list: shown.filter((i) => i.categoryId === c.id) })).filter((g) => g.list.length > 0);
  const about = check ? `${channel === 'dine_in' ? 'Dine in' : CHANNEL[channel]}, open ${ago(check.openedAt)}` : channel === 'dine_in' ? 'No order yet' : 'For a guest at the counter or on the phone';
  const needsGuest = channel !== 'dine_in' && !check;
  const guestField = (f: keyof Draft['guest'], label: string, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => <input aria-label={`Guest ${f}`} placeholder={label} value={draft.guest[f]} onChange={(e) => setDraft({ ...draft, guest: { ...draft.guest, [f]: e.target.value } })} className="field bg-white" {...more} />;
  const amount = (label: string, paise: number) => <div className="flex justify-between text-sm text-muted"><dt>{label}</dt><dd className="tabular-nums">{rupees(paise)}</dd></div>;
  return (
    <div className="grid bg-surface lg:h-[calc(100dvh-var(--bar))] lg:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_420px]">
      <section aria-label="Dishes" className="min-w-0 overflow-y-auto px-4 pb-5 lg:px-6">
        <div className="sticky top-0 z-10 -mx-4 mb-4 space-y-3 border-b border-line bg-surface px-4 py-3 max-lg:static lg:-mx-6 lg:px-6">
          <div className="flex gap-2.5">
            <button onClick={back} aria-label="All tables" className="flex min-h-12 shrink-0 items-center gap-2 rounded-lg border border-ink/20 bg-white px-3.5 font-semibold hover:border-ink"><Icon name="arrow" className="size-5 rotate-180" /><span className="max-sm:hidden">Tables</span></button>
            <div className="relative min-w-0 flex-1"><Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" /><input ref={search} value={find} onChange={(e) => setFind(e.target.value)} aria-label="Search dishes" placeholder="Search dishes" title="Press / to search" className="field bg-white pl-11" /></div>
            <button aria-label="Veg only" aria-pressed={veg} onClick={() => setVeg(!veg)} className={`flex shrink-0 items-center gap-1 rounded-lg border px-3.5 font-semibold ${veg ? 'border-ok bg-[#e6f4ee]' : 'border-ink/20 bg-white hover:border-ink'}`}><FoodMark type="veg" />Veg</button>
          </div>
          <nav aria-label="Categories" className="-mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:px-0">
            {[{ id: '', name: 'All' }, ...menu.categories].map((c) => { const on = cat === c.id && !find; return <button key={c.id} aria-pressed={on} onClick={() => { setCat(c.id); setFind(''); }} className={`min-h-11 shrink-0 rounded-full border px-4.5 font-medium transition-colors ${on ? 'border-ink bg-ink text-white' : 'border-line bg-white hover:border-ink'}`}>{c.name}</button>; })}
          </nav>
        </div>
        {groups.map((g) => (
          <div key={g.id} className="mb-6">
            {g.name && <h2 className="mb-2.5 text-base">{g.name}</h2>}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 min-[1440px]:grid-cols-5">{g.list.map((i) => <DishCard key={i.id} item={i} count={counts.get(i.id) ?? 0} onClick={() => (i.variants.length || i.addons.length ? setPick(i) : add(i))} />)}</div>
          </div>
        ))}
        {!shown.length && <Empty>No dish found.</Empty>}
        {(adding > 0 || items.length > 0) && <button className="btn sticky bottom-[calc(var(--dock)+12px)] w-full shadow-lg lg:hidden" onClick={() => bill.current?.scrollIntoView()}>View order{adding > 0 && `, ${adding} not sent`}</button>}
      </section>
      <aside ref={bill} aria-label="Current order" className="scroll-mt-[var(--bar)] flex flex-col border-line bg-white max-lg:border-t lg:overflow-y-auto lg:border-l">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3"><div className="min-w-0"><h1 className="truncate text-xl">{check ? placeOf(check) : seat.title}</h1><p className="text-sm text-muted">{about}</p></div>{check?.channel === 'dine_in' && <button className="btn-sm-line shrink-0" onClick={() => setPanel('move')}>Move or merge</button>}</div>
        <div className="flex flex-1 flex-col gap-3 p-4">
          {needsGuest && <section aria-label="Guest" className="space-y-2.5 rounded-xl bg-surface p-3.5"><div role="group" aria-label="Order type" className="grid grid-cols-2 gap-1 rounded-lg border border-line bg-white p-1">{(['takeaway', 'delivery'] as const).map((k) => <button key={k} aria-pressed={channel === k} onClick={() => setDraft({ ...draft, channel: k })} className={`min-h-11 rounded-md font-semibold transition-colors ${channel === k ? 'bg-ink text-white' : 'hover:bg-surface'}`}>{CHANNEL[k]}</button>)}</div>
            <div className="grid grid-cols-2 gap-2.5">{guestField('name', 'Name', { maxLength: 80 })}{guestField('phone', channel === 'delivery' ? 'Mobile' : 'Mobile (optional)', { type: 'tel', maxLength: 20 })}</div>{channel === 'delivery' && guestField('address', 'Full address', { maxLength: 300 })}</section>}
          {check && (check.guestPhone || check.address) && <p className="rounded-xl bg-surface p-3.5 text-sm">{check.tableId && check.guestName && <b>{check.guestName}, </b>}{check.guestPhone && <a className="link" href={`tel:+91${check.guestPhone}`}>{check.guestPhone}</a>}{check.address && <span className="block">{check.address}</span>}</p>}
          {orders.map((o) => (
            <div key={o.id} className="rounded-xl border border-line px-3.5 pt-1.5 pb-2.5">
              <p className="flex min-h-10 items-center justify-between gap-2 text-sm"><span><b>KOT {o.kotNo}</b> <span className="text-muted">{[clock(o.createdAt), o.source === 'qr' ? 'guest phone' : o.by].filter(Boolean).join(', ')}</span></span>{o.status === 'accepted' && <button className="link min-h-9 shrink-0 px-1" onClick={() => print(<KotSlip no={o.kotNo} place={placeOf(check)} at={o.createdAt} note={o.note} items={o.items} />)}>Print KOT</button>}</p>
              {o.items.map((i) => { const [label, tone] = o.status === 'pending' ? DISH.waiting : DISH[i.status]; return (
                <div key={i.id} className="flex items-center gap-2 py-1">
                  <span className={`min-w-0 flex-1 ${i.status === 'cancelled' ? 'text-muted line-through' : ''}`}><b className="tabular-nums">{i.quantity} ×</b> {describe(i)}</span>
                  <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>
                  <span className="w-15 shrink-0 text-right tabular-nums">{i.status === 'cancelled' ? '' : rupees(i.quantity * i.unitPaise)}</span>
                  {i.status !== 'cancelled' ? <button aria-label={`Cancel ${i.name}`} title="Cancel this dish" onClick={() => setCancel(i)} className="-mr-1.5 grid size-9 shrink-0 place-items-center rounded-md text-muted hover:bg-soft hover:text-ink"><Icon name="close" className="size-4" /></button> : <span className="-mr-1.5 size-9 shrink-0" />}
                </div>); })}
              {o.note && <p className="mt-1 text-sm font-medium text-warn">Note: {o.note}</p>}
              {o.status === 'accepted' && o.items.some((i) => i.status === 'ready') && <button disabled={busy} className="btn-sm-line mt-1.5 w-full" onClick={() => act(async () => { await request(`${base}/orders/${o.id}/advance`, { to: 'served', readyOnly: true }); await refresh(); })}>Mark served</button>}
            </div>
          ))}
          {draft.lines.length > 0 && <section aria-label="New items" className="rounded-xl border-2 border-brand-dark/30 bg-soft px-3.5 pt-3 pb-3.5">
            <h2 className="mb-1 flex items-baseline justify-between text-base">New items <span className="font-sans text-sm font-medium text-muted">Not sent yet</span></h2>
            {draft.lines.map((l, n) => (
              <div key={n} className="flex items-center justify-between gap-2 py-1.5"><span className="min-w-0"><span className="block font-medium">{describe(l)}</span><span className="text-sm text-muted tabular-nums">{rupees(l.unit * l.quantity)}</span></span>
                <span className="flex shrink-0 items-center rounded-lg border border-ink/20 bg-white"><button aria-label={`Remove one ${l.name}`} onClick={() => change(n, -1)} className="size-11 text-xl">−</button><b className="w-6 text-center tabular-nums">{l.quantity}</b><button aria-label={`Add one ${l.name}`} onClick={() => change(n, 1)} className="size-11 text-xl">+</button></span></div>
            ))}
            <input aria-label="Note for the kitchen" placeholder="Note for the kitchen" maxLength={300} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} className="field mt-2 bg-white" />
          </section>}
          {!orders.length && !draft.lines.length && <div className="my-auto flex flex-col items-center gap-2 py-8 text-center text-muted"><span className="grid size-14 place-items-center rounded-full bg-surface"><Icon name="dining" className="size-7" /></span><p>Tap a dish to add it.</p></div>}
        </div>
        {(items.length > 0 || draft.lines.length > 0) && <div className="sticky bottom-[var(--dock)] border-t border-line bg-white p-4">
          {draft.lines.length > 0
            ? <>{sent > 0 && <dl className="mb-3">{amount('Sent earlier, before GST', sent)}</dl>}<button disabled={busy} onClick={send} className="btn w-full">{busy ? 'Sending' : `Send to kitchen, ${rupees(draftTotal)}`}</button></>
            : <><dl className="mb-3 space-y-0.5">{amount('Subtotal', sent)}{tax.cgst + tax.sgst > 0 && amount(`GST ${settings.taxBp / 100}%`, tax.cgst + tax.sgst)}{tax.roundOff !== 0 && amount('Round off', tax.roundOff)}</dl><BillButton total={sent} disabled={orders.some((o) => o.status === 'pending')} onClick={() => setPanel('bill')} /></>}
        </div>}
      </aside>
      {pick && <Choose item={pick} onClose={() => setPick(null)} onAdd={(v, a) => { add(pick, v, a); setPick(null); }} />}
      {panel === 'bill' && check && <Settle check={check} subtotal={sum(items)} onClose={() => setPanel(null)} onDone={(v) => { setPanel(null); setDone(v); void refresh(); }} />}
      {panel === 'move' && check && live && <Modal title="Move or merge" onClose={() => setPanel(null)}><p className="mb-4 text-muted">Choose a free table to move there, or an occupied table to join its bill.</p>
        <div className="grid grid-cols-3 gap-2">{live.tables.filter((t) => t.id !== check.tableId).map((t) => { const used = live.checks.some((c) => c.tableId === t.id && c.status === 'open'); return <button key={t.id} disabled={busy} className="btn-sm-line flex-col py-2" onClick={() => act(async () => { await request(`${base}/checks/${check.id}/move`, { tableId: t.id }); await refresh(); say(used ? 'Bills merged' : 'Table moved'); back(); })}>{t.name}<span className="font-normal text-muted">{used ? 'Merge' : 'Free'}</span></button>; })}</div></Modal>}
      {cancel && <Modal title={`Cancel ${cancel.name}`} onClose={() => setCancel(null)}><form onSubmit={(e) => { e.preventDefault(); const reason = String(new FormData(e.currentTarget).get('reason')); void act(async () => { await request(`${base}/items/${cancel.id}/cancel`, { reason }); await refresh(); setCancel(null); }); }} className="space-y-4"><Field label="Reason"><input name="reason" required maxLength={200} className="field" /></Field><button disabled={busy} className="btn w-full">Cancel this dish</button></form></Modal>}
    </div>
  );
}

function BillButton({ total, disabled, onClick }: { total: number; disabled: boolean; onClick: () => void }) {
  const { role, settings } = useApp();
  if (!can(role, 'bill')) return <p className="flex justify-between text-lg font-bold"><span>Subtotal</span><span>{rupees(total)}</span></p>;
  return <button disabled={disabled} onClick={onClick} className="btn w-full">Bill {rupees(billTotals(total, 0, settings.taxBp).total)}</button>;
}

export function Choose({ item, onClose, onAdd }: { item: MenuItem; onClose: () => void; onAdd: (variant: string, addons: string[]) => void }) {
  const [variant, setVariant] = useState(item.variants[0]?.name ?? '');
  const [addons, setAddons] = useState<string[]>([]);
  const row = 'flex min-h-12 items-center justify-between gap-4 border-b border-line';
  return (
    <Modal title={item.name} onClose={onClose}>
      {item.variants.length > 0 && <fieldset><legend className="font-semibold">Size</legend>{item.variants.map((v) => <label key={v.name} className={row}><span className="flex items-center gap-3"><input type="radio" name="variant" checked={variant === v.name} onChange={() => setVariant(v.name)} className="size-5 accent-brand-dark" />{v.name}</span>{rupees(v.pricePaise)}</label>)}</fieldset>}
      {item.addons.length > 0 && <fieldset className="mt-4"><legend className="font-semibold">Add-ons</legend>{item.addons.map((a) => <label key={a.name} className={row}><span className="flex items-center gap-3"><input type="checkbox" checked={addons.includes(a.name)} onChange={(e) => setAddons(e.target.checked ? [...addons, a.name] : addons.filter((x) => x !== a.name))} className="size-5 accent-brand-dark" />{a.name}</span>{rupees(a.pricePaise)}</label>)}</fieldset>}
      <button className="btn mt-5 w-full" onClick={() => onAdd(variant, item.addons.map((a) => a.name).filter((a) => addons.includes(a)))}>Add</button>
    </Modal>
  );
}

function Settle({ check, subtotal, onClose, onDone }: { check: Check; subtotal: number; onClose: () => void; onDone: (v: Invoice) => void }) {
  const { base, settings } = useApp();
  const { busy, act } = useAction();
  const operationId = useRef(newOperation());
  const [discount, setDiscount] = useState('');
  const [mode, setMode] = useState<PayMode | 'split'>('cash');
  const [split, setSplit] = useState<Record<PayMode, string>>({ cash: '', upi: '', card: '' });
  const [guest, setGuest] = useState({ name: check.guestName ?? '', phone: check.guestPhone ?? '' });
  const [received, setReceived] = useState('');
  const off = discount.trim() === '' ? 0 : toPaise(discount);
  const valid = off !== null && off <= subtotal;
  const phone = normaliseMobile(guest.phone), canEarn = settings.loyaltyBp > 0 && /^[6-9]\d{9}$/.test(phone);
  const [found, setFound] = useState<{ phone: string; points: number } | null>(null);
  const [use, setUse] = useState(false);
  useEffect(() => {
    setUse(false);
    if (!canEarn) return;
    let gone = false;
    void request<{ points: number }>(`${base}/loyalty/balance?phone=${phone}`).then((r) => { if (!gone) setFound({ phone, points: r.points }); }, () => { /* the bill works without points */ });
    return () => { gone = true; };
  }, [base, phone, canEarn]);
  const available = canEarn && found?.phone === phone ? Math.min(found.points, Math.floor((subtotal - (valid ? off : 0)) / 100)) : 0;
  const points = use ? available : 0;
  const t = billTotals(subtotal, (valid ? off : 0) + points * 100, settings.taxBp);
  const parts = PAY_MODES.map((m) => ({ mode: m, amountPaise: split[m].trim() ? toPaise(split[m]) : 0 }));
  const left = t.total - parts.reduce((n, p) => n + (p.amountPaise ?? 0), 0);
  const splitOk = left === 0 && parts.every((p) => p.amountPaise !== null);
  const cash = toPaise(received);
  const line = (a: string, b: number) => <div className="flex justify-between"><dt>{a}</dt><dd>{rupees(b)}</dd></div>;
  const pay = () => act(async () => {
    const payments = t.total === 0 ? [] : mode === 'split' ? parts.filter((p) => p.amountPaise) : [{ mode, amountPaise: t.total }];
    const r = await request<{ invoice: Invoice }>(`${base}/checks/${check.id}/settle`, { operationId: operationId.current, discountPaise: off, points, expectedTotalPaise: t.total, payments, guest });
    onDone(r.invoice);
  });
  return (
    <Modal title={`Bill for ${placeOf(check)}`} onClose={onClose}>
      <Field label="Discount in rupees"><input inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} className="field" aria-invalid={!valid || undefined} /></Field>
      {!valid && <p className="mt-1 text-sm font-medium text-[#b42318]">Enter an amount up to {rupees(subtotal)}</p>}
      <dl className="my-4 space-y-1">{line('Subtotal', t.subtotal)}{t.discount > 0 && line('Discount', -t.discount)}{line(`CGST ${settings.taxBp / 200}%`, t.cgst)}{line(`SGST ${settings.taxBp / 200}%`, t.sgst)}{t.roundOff !== 0 && line('Round off', t.roundOff)}<div className="flex justify-between border-t border-line pt-2 text-2xl font-bold"><dt>Total</dt><dd>{rupees(t.total)}</dd></div></dl>
      <fieldset><legend className="font-semibold">Paid by</legend><div className="mt-1.5 grid grid-cols-4 gap-2">{([...PAY_MODES, 'split'] as const).map((m) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`min-h-12 rounded-md border-2 font-semibold capitalize ${mode === m ? 'border-ink bg-soft' : 'border-line'}`}>{m === 'upi' ? 'UPI' : m}</button>)}</div></fieldset>
      {mode === 'cash' && <div className="mt-3"><Field label="Cash received (optional)"><input inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} className="field" /></Field>{cash !== null && cash >= t.total && <p className="mt-2 text-lg font-bold">Return {rupees(cash - t.total)}</p>}</div>}
      {mode === 'split' && <div className="mt-3 grid grid-cols-3 gap-2">{PAY_MODES.map((m) => <Field key={m} label={m === 'upi' ? 'UPI' : m === 'cash' ? 'Cash' : 'Card'}><input inputMode="decimal" value={split[m]} onChange={(e) => setSplit({ ...split, [m]: e.target.value })} className="field" /></Field>)}<p className="col-span-3 font-semibold">{left === 0 ? 'Payments match the bill' : left > 0 ? `${rupees(left)} still to add` : `${rupees(-left)} too much`}</p></div>}
      <div className="mt-4 grid grid-cols-2 gap-2"><Field label="Guest name"><input value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} className="field" /></Field><Field label="Mobile (optional)"><input type="tel" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} className="field" /></Field></div>
      {available > 0 && <label className="mt-3 flex min-h-12 items-center gap-3 rounded-md border-2 border-line px-3 font-semibold"><input type="checkbox" checked={use} onChange={(e) => setUse(e.target.checked)} className="size-5 accent-brand-dark" />Use {available} points for {rupees(available * 100)} off</label>}
      <button disabled={busy || !valid || (mode === 'split' && t.total > 0 && !splitOk)} onClick={pay} className="btn mt-5 w-full">{busy ? 'Saving' : `Record ${rupees(t.total)}`}</button>
      <p className="mt-2 text-sm text-muted">Collect UPI and card payments on your own machine or app first. This records them.</p>
    </Modal>
  );
}

/** Each ticket has its own busy state, so working on one never locks the others. */
function Advance({ to, run }: { to: 'preparing' | 'ready' | 'served'; run: () => Promise<void> }) {
  const { busy, act } = useAction();
  return <button disabled={busy} onClick={() => act(run)} className="btn-sm min-h-12! flex-1">{{ preparing: 'Start cooking', ready: 'Mark ready', served: 'Mark served' }[to]}</button>;
}

export function Kitchen() {
  const { live, base, refresh, print, menu } = useApp();
  const [station, setStation] = useState('');
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 15_000); return () => clearInterval(t); }, []);
  if (!live) return <Page title="Kitchen"><p>Loading tickets</p></Page>;
  const stations = [...new Set([...menu.items.map((i) => i.station), ...live.orders.flatMap((o) => o.items.map((i) => i.station))])].sort();
  const tickets = live.orders.filter((o) => o.status === 'accepted').map((o) => ({ ...o, items: o.items.filter((i) => ['new', 'preparing', 'ready'].includes(i.status) && (!station || i.station === station)) })).filter((o) => o.items.length);
  const go = async (o: LiveOrder, to: string) => { await request(`${base}/orders/${o.id}/advance`, { to, station: station || null }); await refresh(); };
  return (
    <Page title="Kitchen" action={<div className="flex gap-2"><select aria-label="Station" value={station} onChange={(e) => setStation(e.target.value)} className="field w-auto"><option value="">All stations</option>{stations.map((s) => <option key={s}>{s}</option>)}</select><button className="btn-sm-line" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>Full screen</button></div>}>
      {tickets.length ? <ul className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{tickets.map((o) => {
        const min = Math.max(0, Math.floor((Date.now() - Date.parse(o.createdAt)) / 60_000)), late = min >= WAITS.kitchen[0];
        const next = o.items.some((i) => i.status === 'new') ? 'preparing' : o.items.some((i) => i.status === 'preparing') ? 'ready' : 'served';
        const place = placeOf(live.checks.find((c) => c.id === o.checkId));
        return (
          <li key={o.id} className={`rounded-lg border-2 bg-white p-4 ${late ? 'border-[#b42318]' : 'border-ink'}`}>
            <p className="flex justify-between text-xl font-bold"><span>{place}</span><span>KOT {o.kotNo}</span></p>
            <p className={`flex justify-between ${late ? 'font-bold text-[#b42318]' : 'text-muted'}`}><span>{o.source === 'qr' ? 'Guest phone' : o.by}</span><span>{min} min{late ? ', late' : ''}</span></p>
            <ul className="my-3 border-t border-line pt-2 text-lg">{o.items.map((i) => <li key={i.id} className="flex justify-between gap-3 py-1"><span><b>{i.quantity} ×</b> {describe(i)}</span><span className="text-sm capitalize text-muted">{i.status}</span></li>)}</ul>
            {o.note && <p className="mb-3 rounded bg-soft p-2 font-semibold">{o.note}</p>}
            <div className="flex gap-2"><Advance to={next} run={() => go(o, next)} /><button className="btn-sm-line" onClick={() => print(<KotSlip copy no={o.kotNo} place={place} at={o.createdAt} note={o.note} items={o.items} />)}>Reprint</button></div>
          </li>
        );
      })}</ul> : <Empty>No tickets waiting{station ? ` at ${station}` : ''}.</Empty>}
    </Page>
  );
}
