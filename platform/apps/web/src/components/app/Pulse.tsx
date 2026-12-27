'use client';
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { billTotals, can } from '@tablebloom/shared';
import { clock, describe, request, rupees, useLoad } from '@/lib/client';
import { type Alert, alerts, change, explain, minutesText, type PulseData, type Severity, type Spot, spots, type TableState } from '@/lib/pulse';
import { Icon, type IconName } from '../Icon';
import { useAction, useApp, useFeature } from './kit';
import { DISH, Pos, type Seat } from './Service';
import { ASSIST } from './useBell';

const STATES: Record<TableState, { label: string; icon: IconName; tile: string; ink: string }> = {
  free: { label: 'Available', icon: 'table', tile: 'border-dashed border-[#d9d3ca] bg-transparent hover:bg-white', ink: 'text-muted' },
  seated: { label: 'Occupied', icon: 'guests', tile: 'border-[#8a8178] bg-white', ink: 'text-ink' },
  received: { label: 'Order received', icon: 'captain', tile: 'border-brand bg-[#fdece6]', ink: 'text-[#a92d0d]' },
  cooking: { label: 'Cooking', icon: 'kitchen', tile: 'border-[#d98a12] bg-[#fdf3e0]', ink: 'text-[#7a4b04]' },
  ready: { label: 'Ready', icon: 'check', tile: 'border-ok bg-[#e6f4ee]', ink: 'text-[#0f6b47]' },
  bill: { label: 'Bill pending', icon: 'wallet', tile: 'border-[#2a78d6] bg-[#eaf2fc]', ink: 'text-[#1b559c]' },
};
const LEVELS: Record<Severity, { label: string; mark: string; ink: string }> = {
  high: { label: 'Urgent', mark: 'bg-[#b42318]', ink: 'text-[#b42318]' }, medium: { label: 'Soon', mark: 'bg-[#d98a12]', ink: 'text-warn' }, low: { label: 'For later', mark: 'bg-[#998a7c]', ink: 'text-muted' },
};
const weekdayOf = (date: string) => new Date(date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long' });
const dayName = (date: string) => new Date(date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

/** Renders again every few seconds, so waiting times move without new data. */
function useNow(every: number) { const [now, set] = useState(Date.now); useEffect(() => { const t = setInterval(() => set(Date.now()), every); return () => clearInterval(t); }, [every]); return now; }

export function Pulse() {
  const { base, live, offline, bills, settings, role, go } = useApp();
  const { data, error, reload } = useLoad<PulseData>(`${base}/pulse`);
  const [seat, setSeat] = useState<Seat | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const now = useNow(10_000) + (live?.skew ?? 0), version = live?.version;
  // Sales and stock follow every change on the floor; several changes together ask once.
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } const t = setTimeout(() => void reload(), 700); return () => clearTimeout(t); }, [version, offline, reload]);
  useEffect(() => { const t = setInterval(() => void reload(), 60_000); return () => clearInterval(t); }, [reload]);
  const places = useMemo(() => (live ? spots(live) : []), [live]);
  const list = live ? alerts({ live, pulse: data, unsent: bills.queue.length, now }) : [];
  if (seat) return <Pos seat={seat} back={() => setSeat(null)} />;
  const enter = (s: Spot, bill = false) => { setOpen(null); setSeat({ tableId: s.table?.id, checkId: s.table ? undefined : s.check?.id, channel: s.check?.channel ?? 'dine_in', title: s.name, bill }); };
  const shown = places.find((s) => s.key === open);
  return (
    <div className="min-h-[calc(100dvh-var(--bar))] bg-[#fdfbf7] px-4 py-6 md:px-7 md:py-8">
      <div className="mx-auto max-w-[1560px]">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div><h1 className="text-[28px] leading-tight md:text-[32px]">Service Pulse</h1>{data && <p className="mt-1 text-muted">{new Date(data.date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>}</div>
          <Sync />
        </header>
        {settings.launched === false && can(role, 'manage') && <section aria-label="Setup" className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl border border-[#ebe5dc] bg-white p-5"><div><h2 className="text-lg">Finish setting up your restaurant</h2><p className="mt-0.5 text-muted">Import your menu, choose a design, test your table codes and go live.</p></div><button className="btn-sm" onClick={() => go('launch')}>Open Launchpad</button></section>}
        <Overview data={data} error={error} places={places} retry={reload} />
        <div className="mt-8 grid items-start gap-8 xl:grid-cols-[minmax(0,390px)_minmax(0,1fr)]">
          <ActionCenter list={list} ready={!!live} places={places} open={setOpen} enter={enter} reload={reload} />
          <FloorPlan places={places} ready={!!live} now={now} open={setOpen} />
        </div>
        {data && <Insights p={data} />}
      </div>
      {shown && <Drawer key={shown.key} spot={shown} now={now} onClose={() => setOpen(null)} enter={enter} />}
    </div>
  );
}

/** Says plainly whether this screen can be trusted right now. */
function Sync() {
  const { offline, lastOk, refresh } = useApp();
  const now = useNow(1000), at = lastOk.current, age = at ? Math.round((now - at) / 1000) : null;
  const stale = age !== null && age > 15;
  const [text, mark] = offline ? [at ? `Offline. Last updated ${clock(new Date(at).toISOString())}` : 'Offline', 'bg-[#b42318]'] : age === null ? ['Connecting', 'bg-[#d98a12]'] : stale ? [`Out of date by ${age} s. Reconnecting`, 'bg-[#d98a12]'] : ['Live', 'bg-ok'];
  return <div className="flex items-center gap-3"><p role="status" className="flex min-h-10 items-center gap-2 rounded-full border border-[#ebe5dc] bg-white px-4 text-sm font-semibold"><span aria-hidden="true" className={`size-2 rounded-full ${mark}`} />{text}</p>{(offline || stale) && <button className="btn-sm-line" onClick={() => void refresh()}>Try now</button>}</div>;
}

function Overview({ data: p, error, places, retry }: { data: PulseData | null; error: string; places: Spot[]; retry: () => void }) {
  const { settings, live } = useApp();
  const open = places.filter((s) => s.check && !s.check.practice), due = open.reduce((n, s) => n + billTotals(s.value, 0, settings.taxBp).total, 0), unpaid = open.filter((s) => s.value > 0).length;
  const tables = places.filter((s) => s.table), used = tables.filter((s) => s.check).length;
  const orders = live?.orders ?? [], toAccept = orders.filter((o) => o.status === 'pending').length, cooking = orders.filter((o) => o.status === 'accepted' && o.items.some((i) => i.status === 'new' || i.status === 'preparing')).length;
  const b = p?.before, day = p ? weekdayOf(p.comparedWith) : '', average = p && p.today.bills ? p.today.collected / p.today.bills : null, averageBefore = b?.bills ? b.collected / b.bills : undefined;
  const compare = (now: number | null, before: number | undefined, less = false) => {
    if (!p) return ' ';
    if (!b) return `No sales on ${dayName(p.comparedWith)} to compare`;
    const c = now === null ? null : change(now, before);
    if (c === null) return `None by this time last ${day}`;
    return <span><b className={c === 0 ? 'text-ink' : c > 0 !== less ? 'text-ok' : 'text-[#b42318]'}>{c === 0 ? 'Same as' : `${Math.abs(c)}% ${c > 0 ? 'above' : 'below'}`}</b> last {day}</span>;
  };
  const cell = (label: string, value: ReactNode, note: ReactNode) => <div className="min-w-0 border-[#efe9e0] p-4 md:p-5"><dt className="text-sm font-medium text-muted">{label}</dt><dd className="mt-1.5 font-display text-2xl leading-none font-extrabold tracking-tight tabular-nums">{value}</dd><dd className="mt-2 text-[13px] leading-snug text-muted">{note}</dd></div>;
  const blank = <span aria-label="Loading" className="inline-block h-6 w-16 rounded bg-[#f1ece4]" />;
  return (
    <section aria-label="Today">
      {error && <p role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-[#fdf0ee] px-4 py-3 font-medium text-[#8f1d13]">{p ? 'Sales could not be updated. The figures below are older.' : 'Sales could not be loaded.'} {error}<button className="btn-sm-line" onClick={retry}>Try again</button></p>}
      <div className="grid overflow-hidden rounded-2xl border border-[#ebe5dc] bg-white shadow-[0_1px_2px_rgb(60_40_20/0.04),0_8px_24px_rgb(60_40_20/0.04)] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,2fr)]">
        <dl className="grid grid-cols-1 border-[#efe9e0] max-lg:border-b sm:grid-cols-2 lg:grid-cols-1 lg:border-r">
          <div className="p-5 md:p-6"><dt className="flex items-center gap-2 text-sm font-semibold"><Icon name="check" className="size-4 text-ok" />Collected today</dt><dd className="mt-2 font-display text-[40px] leading-none font-extrabold tracking-[-0.035em] tabular-nums">{p ? rupees(Math.round(p.today.collected / 100) * 100) : blank}</dd><dd className="mt-2.5 text-sm text-muted">{compare(p?.today.collected ?? null, b?.collected)}{!!b?.collected && p && <> by {clock(p.now)}</>}</dd></div>
          <div className="border-[#efe9e0] p-5 max-sm:border-t sm:max-lg:border-l md:p-6 lg:border-t"><dt className="flex items-center gap-2 text-sm font-semibold"><Icon name="clock" className="size-4 text-warn" />Not paid yet</dt><dd className="mt-2 font-display text-2xl leading-none font-extrabold tracking-tight tabular-nums">{live ? rupees(due) : blank}</dd><dd className="mt-2 text-sm text-muted">{unpaid ? `On ${unpaid} open ${unpaid === 1 ? 'bill' : 'bills'}, with GST. Not counted as collected` : 'No open bills'}</dd></div>
        </dl>
        <dl className="grid grid-cols-2 sm:grid-cols-3 [&>div]:border-b [&>div]:border-r max-sm:[&>div:nth-child(2n)]:border-r-0 sm:[&>div:nth-child(3n)]:border-r-0 max-sm:[&>div:nth-child(n+5)]:border-b-0 sm:[&>div:nth-child(n+4)]:border-b-0">
          {cell('Bills', p ? p.today.bills : blank, compare(p?.today.bills ?? null, b?.bills))}
          {cell('Average bill', p ? (average === null ? 'None yet' : rupees(Math.round(average / 100) * 100)) : blank, compare(average, averageBefore))}
          {cell('Kitchen time', p ? (p.today.prep.minutes === null ? 'None yet' : `${p.today.prep.minutes} min`) : blank, !p ? ' ' : p.today.prep.minutes === null ? 'Counted when an order is marked ready' : b?.prep.minutes ? compare(p.today.prep.minutes, b.prep.minutes, true) : `Average of ${p.today.prep.orders} ${p.today.prep.orders === 1 ? 'order' : 'orders'}`)}
          {cell('Tables occupied', live ? <>{used}<span className="text-base font-semibold text-muted"> of {tables.length}</span></> : blank, tables.length ? `${tables.length - used} available` : 'No tables added yet')}
          {cell('Orders to accept', live ? toAccept : blank, toAccept ? 'Guests are waiting' : 'Nothing waiting')}
          {cell('In the kitchen', live ? cooking : blank, cooking === 1 ? 'order being made' : 'orders being made')}
        </dl>
      </div>
    </section>
  );
}

const Heading = ({ children, note }: { children: ReactNode; note?: ReactNode }) => <div className="mb-3.5 flex flex-wrap items-baseline gap-x-3"><h2 className="text-lg">{children}</h2>{note && <span className="text-sm text-muted">{note}</span>}</div>;

function ActionCenter({ list, ready, places, open, enter, reload }: { list: Alert[]; ready: boolean; places: Spot[]; open: (key: string) => void; enter: (s: Spot, bill?: boolean) => void; reload: () => Promise<void> }) {
  const { base, role, refresh, go, reloadMenu } = useApp();
  const { busy, act } = useAction();
  const [all, setAll] = useState(false);
  const urgent = list.filter((a) => a.severity === 'high').length, shown = all ? list : list.slice(0, 6);
  const post = (path: string, body: object = {}) => act(async () => { await request(base + path, body); await refresh(); });
  const fix = (a: Alert): [string, () => void] | null => {
    const f = a.fix, order = can(role, 'order'), spot = 'check' in f ? places.find((s) => s.check?.id === f.check) : undefined;
    if (f.do === 'accept') return order ? ['Accept', () => void post(`/orders/${f.order}/decide`, { accept: true })] : null;
    if (f.do === 'serve') return order ? ['Mark served', () => void post(`/orders/${f.order}/advance`, { to: 'served', readyOnly: true })] : null;
    if (f.do === 'answer') return order ? ['Done', () => void post(`/tables/${f.table}/assisted`)] : null;
    if (f.do === 'bill') return can(role, 'bill') && spot ? ['Open bill', () => enter(spot, true)] : null;
    if (f.do === 'open') return spot ? ['See order', () => open(spot.key)] : null;
    if (f.do === 'stock') return can(role, 'stock') ? ['Update stock', () => go('stock')] : null;
    if (f.do === 'available') return order ? ['Available again', () => void act(async () => { await request(`${base}/menu/items/${f.item}/available`, { available: true }); await Promise.all([reloadMenu(), reload()]); })] : null;
    return can(role, 'bill') ? ['See bills', () => go('offline')] : null;
  };
  return (
    <section aria-label="Action center" className="xl:sticky xl:top-[calc(var(--bar)+24px)]">
      <Heading note={list.length ? `${list.length} open${urgent ? `, ${urgent} urgent` : ''}` : undefined}>Action center</Heading>
      <div className="overflow-hidden rounded-2xl border border-[#ebe5dc] bg-white">
        {!ready ? <p className="p-5 text-muted">Loading</p> : !list.length ? <p className="flex items-center gap-3 p-5"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#e6f4ee] text-ok"><Icon name="check" /></span>Nothing needs you right now.</p>
          : <ul className="divide-y divide-[#efe9e0] xl:max-h-[calc(100dvh-var(--bar)-120px)] xl:overflow-y-auto">{shown.map((a) => { const l = LEVELS[a.severity], f = fix(a); return (
            <li key={a.id} className="relative flex items-start gap-3 py-3.5 pr-4 pl-5"><span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${l.mark}`} />
              <div className="min-w-0 flex-1"><p className="text-[13px]"><b className={l.ink}>{l.label}</b>{a.minutes !== null && <span className="text-muted"> · {a.minutes < 1 ? 'just now' : `for ${minutesText(a.minutes)}`}</span>}</p><p className="mt-0.5 leading-snug font-semibold">{a.title}</p><p className="mt-0.5 text-sm leading-snug text-muted">{a.reason}</p></div>
              {f && <button disabled={busy} onClick={f[1]} className="btn-sm-line shrink-0 self-center px-3!">{f[0]}<span className="sr-only"> {a.title}</span></button>}
            </li>); })}
            {list.length > 6 && <li><button className="link min-h-12 w-full" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${list.length - 6} more`}</button></li>}</ul>}
      </div>
    </section>
  );
}

function FloorPlan({ places, ready, now, open }: { places: Spot[]; ready: boolean; now: number; open: (key: string) => void }) {
  const { role, go } = useApp();
  const floors = [...new Set(places.map((s) => s.floor))], count = (s: TableState) => places.filter((x) => x.state === s).length;
  return (
    <section aria-label="Floor plan" className="min-w-0">
      <Heading note="Select a table to see its order">Floor plan</Heading>
      <ul aria-label="Status" className="mb-5 flex flex-wrap gap-x-5 gap-y-2 text-sm">{(Object.keys(STATES) as TableState[]).map((s) => <li key={s} className={`flex items-center gap-1.5 font-medium ${STATES[s].ink}`}><Icon name={STATES[s].icon} className="size-4" />{STATES[s].label} <span className="tabular-nums">{count(s)}</span></li>)}</ul>
      {!ready && <p className="text-muted">Loading tables</p>}
      {ready && !places.some((s) => s.table) && <p className="rounded-2xl border border-dashed border-[#d9d3ca] p-8 text-center">No tables yet.{can(role, 'manage') && <button className="link ml-2" onClick={() => go('qr')}>Add tables</button>}</p>}
      {floors.map((f) => <div key={f} className="mb-7"><h3 className="mb-3 text-[15px]">{f || 'Takeaway and delivery'}</h3>
        <ul className="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-4 min-[1440px]:grid-cols-5 min-[1800px]:grid-cols-6">{places.filter((s) => s.floor === f).map((s) => { const st = STATES[s.state], wide = s.seats > 4; return (
          <li key={s.key} className={wide ? 'col-span-2' : ''}>
            {s.table && <Chairs n={Math.ceil(s.seats / 2)} on={!!s.check} />}
            <button onClick={() => open(s.key)} className={`flex min-h-[104px] w-full flex-col rounded-2xl border-[1.5px] p-3 text-left transition-[background-color,box-shadow] hover:shadow-[0_6px_18px_rgb(60_40_20/0.10)] ${st.tile} ${s.table ? '' : 'my-2'}`}>
              <span className="flex w-full items-start justify-between gap-2"><span className="font-display text-[17px] leading-tight font-extrabold break-words">{s.name}</span>{s.table?.assist && <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ink text-white"><Icon name="bell" className="size-3.5" /><span className="sr-only">{ASSIST[s.table.assist]}</span></span>}</span>
              <span className={`mt-1 flex items-center gap-1.5 text-[13px] font-semibold ${st.ink}`}><Icon name={st.icon} className="size-4" />{st.label}</span>
              <span className="mt-auto flex w-full items-baseline justify-between gap-2 pt-2 text-sm">{s.check ? <><b className="text-base tabular-nums">{s.value ? rupees(s.value) : s.state === 'received' ? 'To accept' : 'No order'}</b><span className="text-[13px] text-muted">{minutesText(Math.floor(Math.max(0, now - Date.parse(s.check.openedAt)) / 60_000))}</span></> : <span className="text-[13px] text-muted">{s.seats} {s.seats === 1 ? 'seat' : 'seats'}</span>}</span>
            </button>
            {s.table && <Chairs n={Math.floor(s.seats / 2)} on={!!s.check} />}
          </li>); })}</ul></div>)}
    </section>
  );
}
const Chairs = ({ n, on }: { n: number; on: boolean }) => <span aria-hidden="true" className="flex h-2 items-center justify-center gap-4">{Array.from({ length: Math.min(n, 5) }, (_, i) => <span key={i} className={`h-1 w-6 rounded-full ${on ? 'bg-[#a89c8e]' : 'bg-[#e4ddd3]'}`} />)}</span>;

const NEXT = { new: ['preparing', 'Start cooking'], preparing: ['ready', 'Mark ready'] } as const;
function Drawer({ spot: s, now, onClose, enter }: { spot: Spot; now: number; onClose: () => void; enter: (s: Spot, bill?: boolean) => void }) {
  const { base, role, refresh, settings, say } = useApp();
  const { busy, act } = useAction();
  const ref = useRef<HTMLDialogElement>(null);
  // Closing before the panel leaves the page gives the focus back to the table that opened it.
  useLayoutEffect(() => { const d = ref.current; d?.showModal(); return () => d?.close(); }, []);
  const st = STATES[s.state], order = can(role, 'order'), kitchen = can(role, 'kitchen'), total = billTotals(s.value, 0, settings.taxBp);
  const post = (path: string, body: object = {}, done?: string) => act(async () => { await request(base + path, body); await refresh(); if (done) say(done); });
  return (
    <dialog ref={ref} aria-label={s.name} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} className="m-0 ml-auto h-dvh max-h-none w-[min(100vw,440px)] max-w-none bg-white p-0 shadow-2xl backdrop:bg-ink/35">
      <div className="flex min-h-full flex-col">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-white px-5 py-4"><div><h2 className="text-2xl">{s.name}</h2><p className={`mt-1 flex items-center gap-1.5 text-sm font-semibold ${st.ink}`}><Icon name={st.icon} className="size-4" />{st.label}{s.check && <span className="font-normal text-muted">open {minutesText(Math.floor(Math.max(0, now - Date.parse(s.check.openedAt)) / 60_000)).replace(/^now$/, 'since now')}</span>}</p></div><button onClick={onClose} aria-label="Close" className="grid size-11 place-items-center rounded-full hover:bg-surface"><Icon name="close" /></button></div>
        <div className="flex-1 space-y-4 p-5">
          {s.table?.assist && <p className="flex items-center justify-between gap-3 rounded-xl bg-[#fdf3e0] py-2 pr-2 pl-4 font-semibold">{ASSIST[s.table.assist]}{order && <button disabled={busy} className="btn-sm-line" onClick={() => post(`/tables/${s.table!.id}/assisted`)}>Done</button>}</p>}
          {(s.check?.guestName || s.check?.guestPhone) && <p className="text-sm text-muted">Guest: <b className="text-ink">{s.check.guestName}</b> {s.check.guestPhone && <a className="link" href={`tel:+91${s.check.guestPhone}`}>{s.check.guestPhone}</a>}{s.check.address && <span className="block">{s.check.address}</span>}</p>}
          {!s.orders.length && <p className="rounded-xl bg-[#fdfbf7] p-5 text-muted">{s.check ? 'Guests are seated. No order yet.' : `This table is available. It has ${s.seats} ${s.seats === 1 ? 'seat' : 'seats'}.`}</p>}
          {s.orders.map((o) => {
            const step = o.items.some((i) => i.status === 'new') ? 'new' : o.items.some((i) => i.status === 'preparing') ? 'preparing' : null, ready = o.items.some((i) => i.status === 'ready');
            return <section key={o.id} aria-label={`KOT ${o.kotNo}`} className="rounded-2xl border border-line p-4">
              <p className="mb-2 flex justify-between gap-3 text-sm"><span><b>KOT {o.kotNo}</b> <span className="text-muted">{o.source === 'qr' ? 'from the guest’s phone' : o.by}</span></span><span className="text-muted">{clock(o.createdAt)}</span></p>
              <ul className="space-y-1.5">{o.items.map((i) => { const [label, tone] = o.status === 'pending' ? DISH.waiting : DISH[i.status]; return <li key={i.id} className="flex items-center gap-2"><span className={`min-w-0 flex-1 ${i.status === 'cancelled' ? 'text-muted line-through' : ''}`}><b className="tabular-nums">{i.quantity} ×</b> {describe(i)}</span><span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${tone}`}>{label}</span></li>; })}</ul>
              {o.note && <p className="mt-2 text-sm font-medium text-warn">Note: {o.note}</p>}
              {o.status === 'pending' ? order && <div className="mt-3 flex gap-2"><button disabled={busy} className="btn-sm flex-1" onClick={() => post(`/orders/${o.id}/decide`, { accept: true })}>Accept</button><button disabled={busy} className="btn-sm-line" onClick={() => post(`/orders/${o.id}/decide`, { accept: false })}>Reject</button></div>
                : ((step && kitchen) || (ready && (order || kitchen))) && <div className="mt-3 flex gap-2">{step && kitchen && <button disabled={busy} className="btn-sm-line flex-1" onClick={() => post(`/orders/${o.id}/advance`, { to: NEXT[step][0] })}>{NEXT[step][1]}</button>}{ready && (order || kitchen) && <button disabled={busy} className="btn-sm-line flex-1" onClick={() => post(`/orders/${o.id}/advance`, { to: 'served', readyOnly: true })}>Mark served</button>}</div>}
            </section>;
          })}
        </div>
        {(order || s.value > 0) && <div className="sticky bottom-0 space-y-3 border-t border-line bg-white p-5">
          {s.value > 0 && <p className="flex items-baseline justify-between"><span className="text-muted">Total with GST</span><b className="text-xl tabular-nums">{rupees(total.total)}</b></p>}
          {order && <div className="flex gap-2">
            {!s.check && s.table && <button disabled={busy} className="btn-line flex-1 px-3!" onClick={() => post(`/tables/${s.table!.id}/seat`)}>Seat guests</button>}
            {s.state === 'seated' && <button disabled={busy} className="btn-line flex-1 px-3!" onClick={() => post(`/checks/${s.check!.id}/release`, {}, `${s.name} is available`)}>Free the table</button>}
            <button className={`${s.state === 'bill' ? 'btn-line' : 'btn'} flex-1 px-3!`} onClick={() => enter(s)}>{s.value > 0 ? 'Add dishes' : 'Take order'}</button>
            {s.state === 'bill' && can(role, 'bill') && <button className="btn flex-1 px-3!" onClick={() => enter(s, true)}>Open bill</button>}
          </div>}
        </div>}
      </div>
    </dialog>
  );
}

function Insights({ p }: { p: PulseData }) {
  const { go } = useApp();
  const margins = useFeature('advanced_analytics'), notes = explain(p, weekdayOf(p.comparedWith)), paid = p.modes.reduce((n, m) => n + m.amount, 0), most = Math.max(1, ...p.top.map((t) => t.quantity));
  const bar = (share: number) => <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[#f1ece4]"><span className="block h-full rounded-full bg-brand" style={{ width: `${share * 100}%` }} /></span>;
  return (
    <section aria-label="Owner insights" className="mt-6 border-t border-[#ebe5dc] pt-8">
      <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0"><Heading>Sales, last {p.days.length > 1 ? `${p.days.length} days` : 'days'}</Heading>{p.days.some((d) => d.bills) ? <Trend days={p.days} today={p.date} /> : <p className="text-muted">Your sales appear here after the first bill.</p>}</div>
        <div className="min-w-0"><Heading>Top dishes today</Heading>{p.top.length ? <ol className="space-y-3.5">{p.top.map((t) => <li key={t.name}><span className="flex justify-between gap-3"><span className="min-w-0 truncate font-medium">{t.name}</span><span className="shrink-0 text-muted tabular-nums"><b className="text-ink">{t.quantity}</b> · {rupees(t.amount)}</span></span>{bar(t.quantity / most)}</li>)}</ol> : <p className="text-muted">No dish has been billed today.</p>}</div>
        <div className="min-w-0"><Heading>How guests paid today</Heading>{paid ? <ul className="space-y-3.5">{p.modes.map((m) => <li key={m.mode}><span className="flex justify-between gap-3"><span className="font-medium capitalize">{m.mode === 'upi' ? 'UPI' : m.mode}</span><span className="text-muted tabular-nums"><b className="text-ink">{rupees(m.amount)}</b> · {Math.round((m.amount / paid) * 100)}%</span></span>{bar(m.amount / paid)}</li>)}</ul> : <p className="text-muted">No payments today.</p>}</div>
      </div>
      <div className="mt-10 grid gap-x-12 gap-y-10 lg:grid-cols-2">
        <div className="min-w-0"><Heading>What the numbers say</Heading>{notes.length ? <ul className="space-y-4">{notes.map((n) => <li key={n.title} className="border-l-2 border-brand pl-4"><p className="font-semibold">{n.title}</p><p className="mt-0.5 text-muted">{n.detail}</p></li>)}</ul> : <p className="text-muted">Nothing stands out yet. A comparison needs at least 5 bills today and 5 on the same day last week.</p>}<p className="mt-4 text-sm text-muted">Worked out from your own bills, kitchen times and stock with fixed rules.</p></div>
        <div className="min-w-0"><Heading note={p.margins?.dishes.length ? 'Last 30 days' : undefined}>Left after ingredients</Heading>
          {!margins ? <p className="text-muted">Profit by dish is part of the Premium plan. <a className="link" href="/buy?plan=premium" target="_blank" rel="noreferrer">See the plan</a></p>
            : !p.margins?.dishes.length ? <p className="text-muted">No dish has both a recipe and supplier prices yet, so its margin is not known. <button className="link" onClick={() => go('stock')}>Add them in Stock</button></p>
              : <><table className="w-full text-left [&_td]:border-t [&_td]:border-[#efe9e0] [&_td]:py-2.5"><thead className="text-sm text-muted"><tr><th className="pb-2 font-medium">Dish</th><th className="pb-2 text-right font-medium">Sold</th><th className="pb-2 text-right font-medium">Left</th></tr></thead><tbody>{p.margins.dishes.map((d) => <tr key={d.name}><td className="font-medium">{d.name}</td><td className="text-right tabular-nums">{d.quantity}</td><td className="text-right tabular-nums"><b>{rupees(Math.round((d.sales - d.cost) / 100) * 100)}</b> <span className="text-muted">{Math.round((1 - d.cost / d.sales) * 100)}%</span></td></tr>)}</tbody></table>
                {p.margins.unknown > 0 && <p className="mt-3 text-sm text-muted">{p.margins.unknown} more {p.margins.unknown === 1 ? 'dish has' : 'dishes have'} no full recipe cost, so they are left out.</p>}</>}
        </div>
      </div>
    </section>
  );
}

function Trend({ days, today }: { days: PulseData['days']; today: string }) {
  const [at, setAt] = useState(days.length - 1);
  const top = Math.max(1, ...days.map((d) => d.amount)), d = days[Math.min(at, days.length - 1)]!;
  return (
    <div>
      <p className="mb-3 text-muted"><b className="text-ink tabular-nums">{rupees(Math.round(d.amount / 100) * 100)}</b> on {dayName(d.date)}{d.date === today && ' so far'}, {d.bills} {d.bills === 1 ? 'bill' : 'bills'}</p>
      <div aria-hidden="true" className="flex h-40 items-end border-b border-[#cfc6ba]" onPointerLeave={() => setAt(days.length - 1)}>{days.map((x, i) => <div key={x.date} onPointerEnter={() => setAt(i)} onClick={() => setAt(i)} className="flex h-full flex-1 items-end px-[2px]"><span className={`mx-auto block w-full max-w-9 rounded-t-[4px] ${x.date === today ? 'bg-brand' : i === at ? 'bg-[#6f6257]' : 'bg-[#998a7c]'}`} style={{ height: x.amount ? `max(2px, ${(x.amount / top) * 100}%)` : 0 }} /></div>)}</div>
      <p aria-hidden="true" className="mt-1.5 flex justify-between text-[13px] text-muted"><span>{dayName(days[0]!.date)}</span><span className="font-semibold text-brand-dark">Today so far</span></p>
      <details className="mt-2 text-sm"><summary className="link inline-block min-h-8 cursor-pointer">Show as a table</summary><table className="mt-2 w-full text-left [&_td]:border-t [&_td]:border-[#efe9e0] [&_td]:py-1.5"><thead className="text-muted"><tr><th className="font-medium">Day</th><th className="text-right font-medium">Bills</th><th className="text-right font-medium">Collected</th></tr></thead><tbody>{[...days].reverse().map((x) => <tr key={x.date}><td>{dayName(x.date)}</td><td className="text-right tabular-nums">{x.bills}</td><td className="text-right tabular-nums">{rupees(x.amount)}</td></tr>)}</tbody></table></details>
    </div>
  );
}
