import { describe, expect, it } from 'vitest';
import { initial, openOrders, reduce, totals } from '../src/lib/sim';

describe('sample restaurant', () => {
  it('adds up: parts of a bill always equal its total, in whole rupees', () => {
    for (const sub of [100, 9_999, 40_000, 123_457]) for (const d of [0, 5, 12.5, 100]) {
      const t = totals(sub, d);
      expect(t.subtotal - t.discount + t.cgst + t.sgst + t.roundOff).toBe(t.total);
      expect(t.total % 100).toBe(0);
      expect(Math.abs(t.roundOff)).toBeLessThanOrEqual(50);
    }
  });
  it('deducts ingredients once, when cooking starts', () => {
    let s = reduce(initial(), { type: 'place', table: 9, cart: { 'paneer-lababdar': 2 } });
    const no = s.orders.at(-1)!.no, before = s.stock.Paneer!;
    for (const expected of [before - 300, before - 300, before - 300, before - 300]) {
      s = reduce(s, { type: 'advance', no });
      expect(s.stock.Paneer).toBe(expected);
    }
  });
  it('bills a table only when everything is served, and only once', () => {
    let s = reduce(initial(), { type: 'place', table: 9, cart: { 'garlic-naan': 1 } });
    const no = s.orders.at(-1)!.no, count = s.bills.length;
    expect(reduce(s, { type: 'pay', table: 9, mode: 'Cash' })).toBe(s);
    for (let i = 0; i < 3; i++) s = reduce(s, { type: 'advance', no });
    s = reduce(s, { type: 'pay', table: 9, mode: 'Cash' });
    expect(s.bills).toHaveLength(count + 1);
    expect(openOrders(s, 9)).toEqual([]);
    expect(reduce(s, { type: 'pay', table: 9, mode: 'Cash' })).toBe(s);
  });
  it('ignores an empty cart', () => {
    const s = initial();
    expect(reduce(s, { type: 'place', table: 1, cart: {} })).toBe(s);
  });
});
