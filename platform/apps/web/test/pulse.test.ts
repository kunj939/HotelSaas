import { describe, expect, it } from 'vitest';
import type { Check, Live, LiveOrder, OrderItem } from '../src/lib/client';
import { alerts, change, explain, type PulseData, spots, tableState } from '../src/lib/pulse';

const NOW = Date.parse('2026-12-27T14:00:00Z'), ago = (m: number) => new Date(NOW - m * 60_000).toISOString();
const item = (status: OrderItem['status'], name = 'Naan'): OrderItem => ({ id: name + status, name, variant: '', addons: [], station: 'Tandoor', quantity: 2, unitPaise: 5000, status });
const order = (items: OrderItem[], more: Partial<LiveOrder> = {}): LiveOrder => ({ id: 'o1', checkId: 'c1', kotNo: 7, source: 'qr', status: 'accepted', note: '', createdAt: ago(1), by: null, items, ...more });
const check: Check = { id: 'c1', tableId: 't1', tableName: '5', channel: 'dine_in', guestName: null, guestPhone: null, address: null, openedAt: ago(40), status: 'open' };
const live = (orders: LiveOrder[], more: Partial<Live> = {}): Live => ({ version: '1', now: ago(0), skew: 0, tables: [{ id: 't1', name: '5', floor: 'Main', seats: 4, assist: null }], checks: [check], orders, ...more });
const pulse = (more: Partial<PulseData> = {}): PulseData => ({ now: ago(0), date: '2026-12-27', comparedWith: '2026-12-20', today: { bills: 0, collected: 0, prep: { orders: 0, minutes: null } }, before: null, modes: [], top: [], days: [], lowStock: [], soldOut: [], margins: null, ...more });
const list = (l: Live, p: PulseData | null = null, unsent = 0) => alerts({ live: l, pulse: p, unsent, now: NOW }).map((a) => [a.severity, a.title, a.minutes]);

describe('service pulse rules', () => {
  it('gives each table one of six states', () => {
    expect(tableState(undefined, [])).toBe('free');
    expect(tableState(check, [])).toBe('seated');
    for (const [s, want] of [['new', 'received'], ['preparing', 'cooking'], ['ready', 'ready'], ['served', 'bill'], ['cancelled', 'seated']] as const) expect(tableState(check, [order([item(s)])])).toBe(want);
    expect(tableState(check, [order([item('ready')]), order([item('new')], { id: 'o2', status: 'pending' })])).toBe('received');
    expect(spots(live([order([item('served'), item('cancelled')])]))[0]).toMatchObject({ name: 'Table 5', state: 'bill', value: 10_000 });
  });
  it('stays quiet until a wait is worth acting on, then becomes urgent', () => {
    const cooking = (m: number) => list(live([order([item('preparing')], { createdAt: ago(60), acceptedAt: ago(m) })]));
    expect(cooking(14)).toEqual([]); expect(cooking(15)[0]).toEqual(['medium', 'Table 5: kitchen is late', 15]); expect(cooking(25)[0]![0]).toBe('high');
    const ready = (m: number) => list(live([order([item('ready')], { readyAt: ago(m) })]));
    expect(ready(2)).toEqual([]); expect(ready(8)[0]).toEqual(['high', 'Table 5: food is ready', 8]);
    expect(list(live([order([item('served')], { servedAt: ago(4) })]))).toEqual([]); expect(list(live([order([item('served')], { servedAt: ago(31) })]))[0]).toEqual(['high', 'Table 5: bill pending', 31]);
  });
  it('puts urgent and older things first, and never states a time it does not know', () => {
    const l = live([order([item('new')], { status: 'pending', createdAt: ago(1) })], { tables: [{ id: 't1', name: '5', floor: 'Main', seats: 4, assist: 'bill', assistAt: ago(6) }] });
    const p = pulse({ lowStock: [{ id: 'i', name: 'Paneer', unit: 'g', lowLevel: 1500, quantity: 400, since: null, dishes: ['Tikka'] }], soldOut: [{ id: 'd', name: 'Lassi', since: null }] });
    expect(list(l, p, 2)).toEqual([['high', 'Table 5 wants the bill', 6], ['high', '2 offline bills not sent', null], ['medium', 'Table 5: guest order not accepted', 1], ['medium', 'Paneer is low', null], ['low', 'Lassi is marked sold out', null]]);
  });
  it('explains only with enough records, and names the larger cause', () => {
    const side = (bills: number, collected: number, minutes = 10) => ({ bills, collected, prep: { orders: bills, minutes } });
    expect(change(5, 0)).toBeNull(); expect(change(110, 100)).toBe(10);
    expect(explain(pulse({ today: side(4, 400_000), before: side(10, 100_000) }), 'Sunday')).toEqual([]);
    expect(explain(pulse({ today: side(8, 80_000), before: side(10, 100_000) }), 'Sunday')).toEqual([{ title: '₹200 less than last Sunday by this time', detail: 'The main reason is fewer bills: 8 against 10.' }]);
    expect(explain(pulse({ today: side(10, 130_000, 16), before: side(10, 100_000) }), 'Sunday').map((n) => n.detail)).toEqual(['The main reason is larger bills: ₹130 on average against ₹100.', '16 minutes on average over 10 orders, against 10. Check which station holds the oldest tickets.']);
  });
});
