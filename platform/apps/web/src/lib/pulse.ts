// The rules behind Service Pulse. Fixed rules over the restaurant's own records; nothing here guesses.
import type { Check, Live, LiveOrder, LiveTable } from './client';

interface Period { bills: number; collected: number; prep: { orders: number; minutes: number | null } }
export interface LowStock { id: string; name: string; unit: string; lowLevel: number; quantity: number; since: string | null; dishes: string[] }
export interface PulseData {
  now: string; date: string; comparedWith: string; today: Period; before: Period | null;
  modes: { mode: string; amount: number }[]; top: { name: string; quantity: number; amount: number }[]; days: { date: string; bills: number; amount: number }[];
  lowStock: LowStock[]; soldOut: { id: string; name: string; since: string | null }[];
  margins: { from: string; dishes: { name: string; quantity: number; sales: number; cost: number }[]; unknown: number; low: { name: string; quantity: number; share: number }[] } | null;
}

export type TableState = 'free' | 'seated' | 'received' | 'cooking' | 'ready' | 'bill';
/** What a table needs next. An order the staff must still accept comes before everything else. */
export function tableState(check: Check | undefined, orders: LiveOrder[]): TableState {
  if (!check) return 'free';
  if (orders.some((o) => o.status === 'pending')) return 'received';
  const items = orders.flatMap((o) => o.items).filter((i) => i.status !== 'cancelled');
  if (!items.length) return 'seated';
  if (items.some((i) => i.status === 'ready')) return 'ready';
  if (items.some((i) => i.status === 'preparing')) return 'cooking';
  return items.some((i) => i.status === 'new') ? 'received' : 'bill';
}
export const orderValue = (orders: LiveOrder[]) => orders.filter((o) => o.status === 'accepted').flatMap((o) => o.items).filter((i) => i.status !== 'cancelled').reduce((n, i) => n + i.quantity * i.unitPaise, 0);

/** Minutes after which each wait is worth showing, and after which it is urgent. */
export const WAITS = { accept: [0, 3], call: [0, 5], kitchen: [15, 25], serve: [3, 8], bill: [10, 30], seated: [10, 20] } as const;
export type Severity = 'high' | 'medium' | 'low';
export type Fix = { do: 'accept'; order: string } | { do: 'serve'; order: string } | { do: 'answer'; table: string } | { do: 'open'; check: string } | { do: 'bill'; check: string } | { do: 'stock' } | { do: 'available'; item: string } | { do: 'offline' };
export interface Alert { id: string; severity: Severity; title: string; reason: string; /** Minutes, or null when the start was not recorded. */ minutes: number | null; check?: string; fix: Fix }

const CALLS = { waiter: 'wants a waiter', water: 'wants water', bill: 'wants the bill' };
const RANK = { high: 0, medium: 1, low: 2 };
const count = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const placeName = (c?: Check) => (!c ? 'Order' : c.tableName ? `Table ${c.tableName}${c.practice ? ' (practice)' : ''}` : `${c.channel === 'delivery' ? 'Delivery' : 'Takeaway'}${c.guestName ? `, ${c.guestName}` : ''}`);

export function alerts({ live, pulse, unsent, now }: { live: Live; pulse: PulseData | null; unsent: number; now: number }): Alert[] {
  const out: Alert[] = [];
  const since = (iso: string | null | undefined) => (iso ? Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000)) : null);
  const wait = (kind: keyof typeof WAITS, m: number): Severity | null => (m >= WAITS[kind][1] ? 'high' : m >= WAITS[kind][0] ? 'medium' : null);
  const add = (severity: Severity | null, a: Omit<Alert, 'severity'>) => { if (severity) out.push({ severity, ...a }); };

  for (const o of live.orders) {
    const place = placeName(live.checks.find((c) => c.id === o.checkId)), items = o.items.filter((i) => i.status !== 'cancelled');
    if (o.status === 'pending') { const m = since(o.createdAt)!; add(wait('accept', m), { id: `accept-${o.id}`, title: `${place}: guest order not accepted`, reason: `${count(items.length, 'dish', 'dishes')} waiting for your answer. The kitchen cannot see it yet.`, minutes: m, check: o.checkId, fix: { do: 'accept', order: o.id } }); continue; }
    const cooking = items.filter((i) => i.status === 'new' || i.status === 'preparing'), ready = items.filter((i) => i.status === 'ready');
    if (cooking.length) { const m = since(o.acceptedAt ?? o.createdAt)!; add(wait('kitchen', m), { id: `kitchen-${o.id}`, title: `${place}: kitchen is late`, reason: `${cooking.map((i) => i.name).slice(0, 2).join(', ')}${cooking.length > 2 ? ` and ${cooking.length - 2} more` : ''} not ready. KOT ${o.kotNo}.`, minutes: m, check: o.checkId, fix: { do: 'open', check: o.checkId } }); }
    if (ready.length) { const m = since(o.readyAt); add(m === null ? 'medium' : wait('serve', m), { id: `serve-${o.id}`, title: `${place}: food is ready`, reason: `${count(ready.length, 'dish', 'dishes')} waiting to be served. KOT ${o.kotNo}.`, minutes: m, check: o.checkId, fix: { do: 'serve', order: o.id } }); }
  }
  for (const c of live.checks.filter((x) => x.status === 'open')) {
    const orders = live.orders.filter((o) => o.checkId === c.id), state = tableState(c, orders);
    if (state === 'seated') { const m = since(c.openedAt)!; add(wait('seated', m), { id: `seated-${c.id}`, title: `${placeName(c)}: no order yet`, reason: 'Guests are seated and have not ordered.', minutes: m, check: c.id, fix: { do: 'open', check: c.id } }); }
    if (state === 'bill') {
      const served = orders.map((o) => o.servedAt ?? null).filter((x): x is string => !!x).sort().at(-1), m = since(served);
      add(m === null ? 'low' : wait('bill', m), { id: `bill-${c.id}`, title: `${placeName(c)}: bill pending`, reason: 'Everything is served and nothing is paid yet.', minutes: m, check: c.id, fix: { do: 'bill', check: c.id } });
    }
  }
  for (const t of live.tables) if (t.assist) { const m = since(t.assistAt); add(m === null ? 'medium' : wait('call', m), { id: `call-${t.id}`, title: `Table ${t.name} ${CALLS[t.assist]}`, reason: 'The guest asked from their phone.', minutes: m, fix: { do: 'answer', table: t.id } }); }
  if (unsent) out.push({ id: 'offline', severity: 'high', title: `${count(unsent, 'offline bill')} not sent`, reason: 'They exist only on this device and are not in today’s sales.', minutes: null, fix: { do: 'offline' } });
  for (const i of pulse?.lowStock ?? []) {
    const used = i.dishes.length ? ` Used in ${i.dishes.slice(0, 2).join(', ')}${i.dishes.length > 2 ? ` and ${i.dishes.length - 2} more` : ''}.` : '';
    out.push({ id: `stock-${i.id}`, severity: i.quantity <= 0 ? 'high' : 'medium', title: i.quantity <= 0 ? `${i.name} has run out` : `${i.name} is low`, reason: `${quantity(i.quantity, i.unit)} left. The alert level is ${quantity(i.lowLevel, i.unit)}.${used}`, minutes: since(i.since), fix: { do: 'stock' } });
  }
  for (const d of pulse?.soldOut ?? []) out.push({ id: `soldout-${d.id}`, severity: 'low', title: `${d.name} is marked sold out`, reason: 'Guests cannot order it.', minutes: since(d.since), fix: { do: 'available', item: d.id } });
  return out.sort((a, b) => RANK[a.severity] - RANK[b.severity] || (b.minutes ?? -1) - (a.minutes ?? -1));
}

export const quantity = (n: number, unit: string) => (unit !== 'pcs' && Math.abs(n) >= 1000 ? `${+(n / 1000).toFixed(2)} ${unit === 'g' ? 'kg' : 'litre'}` : `${n} ${unit}`);
export const minutesText = (m: number) => (m < 1 ? 'now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : count(Math.floor(m / 1440), 'day'));
/** Whole percent against the earlier figure, or null when there is nothing to divide by. */
export const change = (now: number, before: number | undefined) => (before ? Math.round((now / before - 1) * 100) : null);

const rs = (paise: number) => '₹' + Math.round(Math.abs(paise) / 100).toLocaleString('en-IN');
/** Short explanations. Each needs enough records on both sides, and says which figures it rests on. */
export function explain(p: PulseData, weekday: string): { title: string; detail: string }[] {
  const out: { title: string; detail: string }[] = [], b = p.before;
  if (b && b.bills >= 5 && p.today.bills >= 5) {
    const diff = p.today.collected - b.collected, by = change(p.today.collected, b.collected)!;
    if (Math.abs(by) >= 5) {
      const average = p.today.collected / p.today.bills - b.collected / b.bills, fromBills = (p.today.bills - b.bills) * (b.collected / b.bills), fromSize = average * p.today.bills;
      const main = Math.abs(fromBills) >= Math.abs(fromSize) ? `The main reason is ${diff > 0 ? 'more' : 'fewer'} bills: ${p.today.bills} against ${b.bills}.` : `The main reason is ${diff > 0 ? 'larger' : 'smaller'} bills: ${rs(p.today.collected / p.today.bills)} on average against ${rs(b.collected / b.bills)}.`;
      out.push({ title: `${rs(diff)} ${diff > 0 ? 'more' : 'less'} than last ${weekday} by this time`, detail: main });
    }
  }
  if (b && b.prep.orders >= 5 && p.today.prep.orders >= 5 && p.today.prep.minutes! - b.prep.minutes! >= 3) out.push({ title: `The kitchen is ${p.today.prep.minutes! - b.prep.minutes!} minutes slower than last ${weekday}`, detail: `${p.today.prep.minutes} minutes on average over ${p.today.prep.orders} orders, against ${b.prep.minutes}. Check which station holds the oldest tickets.` });
  const risky = p.lowStock.filter((i) => p.top.some((t) => i.dishes.includes(t.name)));
  for (const i of risky.slice(0, 2)) { const d = p.top.find((t) => i.dishes.includes(t.name))!; out.push({ title: `Buy ${i.name.toLowerCase()} before ${d.name} runs out`, detail: `${d.name} is among today’s best sellers (${d.quantity} sold), and only ${quantity(i.quantity, i.unit)} of ${i.name.toLowerCase()} is left.` }); }
  for (const d of p.margins?.low ?? []) out.push({ title: `${d.name} leaves little after ingredients`, detail: `Ingredients take ${d.share}% of its price, from ${d.quantity} sold in 30 days. Check its recipe, price or supplier.` });
  return out;
}

export interface Spot { key: string; name: string; floor: string; seats: number; table?: LiveTable; check?: Check; orders: LiveOrder[]; state: TableState; value: number }
/** Every table, then open takeaway and delivery orders. */
export function spots(live: Live): Spot[] {
  const open = live.checks.filter((c) => c.status === 'open');
  const spot = (check: Check | undefined) => { const orders = check ? live.orders.filter((o) => o.checkId === check.id) : []; return { check, orders, state: tableState(check, orders), value: orderValue(orders) }; };
  return [...live.tables.map((t) => ({ key: t.id, name: `Table ${t.name}`, floor: t.floor, seats: t.seats, table: t, ...spot(open.find((c) => c.tableId === t.id)) })),
    ...open.filter((c) => !c.tableId).map((c) => ({ key: c.id, name: placeName(c), floor: '', seats: 0, ...spot(c) }))];
}
