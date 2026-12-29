'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Design, PlanCode } from '@tablebloom/shared';

export interface Option { name: string; pricePaise: number }
export interface MenuItem { id: string; categoryId: string; name: string; description: string; foodType: 'veg' | 'nonveg' | 'egg'; pricePaise: number; variants: Option[]; addons: Option[]; station: string; available: boolean; /** ID of its picture. */ photo?: string | null }
export interface Menu { categories: { id: string; name: string }[]; items: MenuItem[] }
export type ItemStatus = 'new' | 'preparing' | 'ready' | 'served' | 'cancelled';
export interface OrderItem { id: string; name: string; variant: string; addons: string[]; station: string; quantity: number; unitPaise: number; status: ItemStatus }
export interface LiveOrder { id: string; checkId: string; kotNo: number; source: 'staff' | 'qr'; status: 'pending' | 'accepted'; note: string; createdAt: string; acceptedAt?: string | null; readyAt?: string | null; servedAt?: string | null; by: string | null; items: OrderItem[] }
export interface Check { id: string; tableId: string | null; tableName: string | null; channel: 'dine_in' | 'takeaway' | 'delivery'; guestName: string | null; guestPhone: string | null; address: string | null; openedAt: string; status: 'open' | 'closed'; /** A trial from Launchpad: never billed, counted or taken from stock. */ practice?: boolean }
export interface LiveTable { id: string; name: string; floor: string; seats: number; assist: 'waiter' | 'water' | 'bill' | null; assistAt?: string | null }
export interface Live { version: string; now: string; /** Changes when the menu does. */ menu?: string; /** Server clock minus this device's clock, in milliseconds. */ skew: number; tables: LiveTable[]; checks: Check[]; orders: LiveOrder[] }
export interface Settings { name: string; city: string | null; address: string | null; phone: string | null; gstin: string | null; taxBp: number; qrOrdering: boolean; billPrefix: string; receiptMm: 58 | 80; loyaltyBp: number; timezone: string; /** Missing only in a copy saved for offline use by an older version. */ plan?: PlanCode; design?: Design | null; /** False until the restaurant goes live or makes its first bill. */ launched?: boolean }
export interface Invoice {
  id: string; number: string; date: string; createdAt: string; subtotal: number; discount: number; cgst: number; sgst: number; roundOff: number; total: number;
  status: 'issued' | 'cancelled'; cancelReason: string | null; offlineRef: string | null; practice?: boolean; payments: { mode: string; amount: number }[];
  snapshot: { restaurant: { name: string; address: string | null; phone: string | null; gstin: string | null }; taxBp: number; table: string | null; channel: string; cashier: string; guest: { name: string | null; phone: string | null; address: string | null }; lines: { name: string; variant: string; addons: string[]; unitPaise: number; quantity: number }[]; loyalty?: { earned: number; used: number; balance: number } };
}

export class RequestError extends Error {
  constructor(message: string, public status: number, public fields: Record<string, string> = {}) { super(message); }
}
export async function request<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method: body === undefined ? 'GET' : 'POST', headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
  } catch { throw new RequestError('No connection to the server. Nothing was confirmed; try again.', 0); }
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null) throw new RequestError(data?.error ?? 'The server could not answer. Please try again.', res.status, data?.fields);
  return data as T;
}
/** Tries again while the server is starting, for up to 90 seconds. Only for calls that are safe to repeat. */
export async function patient<T>(run: () => Promise<T>): Promise<T> {
  for (const until = Date.now() + 90_000; ;) {
    try { return await run(); } catch (e) {
      if (!(e instanceof RequestError && [502, 503, 504].includes(e.status)) || Date.now() > until) throw e;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

export const rupees = (paise: number) => (paise < 0 ? '-₹' : '₹') + (Math.abs(paise) / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
/** Returns null for anything that is not a plain amount with at most two decimals. */
export const toPaise = (v: string) => (/^\d+(\.\d{1,2})?$/.test(v.trim()) ? Math.round(Number(v) * 100) : null);
export const newOperation = () => crypto.randomUUID();
export const describe = (i: { name: string; variant: string; addons: string[] }) => i.name + (i.variant ? ` (${i.variant})` : '') + (i.addons.length ? ` + ${i.addons.join(', ')}` : '');
/** Opens WhatsApp with the bill written out. The cashier presses send, so no WhatsApp business account is needed. */
export function whatsappBill(v: Invoice, phone: string): string {
  const s = v.snapshot;
  const text = [`*${s.restaurant.name}*`, `Bill ${v.number}, ${new Date(v.createdAt).toLocaleDateString('en-IN')}`, '', ...s.lines.map((l) => `${l.quantity} x ${describe(l)}: ${rupees(l.quantity * l.unitPaise)}`), '',
    ...(v.discount ? [`Discount: ${rupees(v.discount)}`] : []), ...(v.cgst ? [`GST: ${rupees(v.cgst + v.sgst)}`] : []), `*Total: ${rupees(v.total)}*`, ...(s.loyalty ? [`Points balance: ${s.loyalty.balance}`] : [])].join('\n');
  return `https://wa.me/${phone ? `91${phone}` : ''}?text=${encodeURIComponent(text)}`;
}
export const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

/** Keeps the restaurant's live state current. `offline` is true whenever the last request failed. */
export function useLive(base: string) {
  const [live, setLive] = useState<Live | null>(null);
  const [offline, setOffline] = useState(false);
  const [ended, setEnded] = useState(false);
  const version = useRef(''), latest = useRef(0), lastOk = useRef(0), failures = useRef(0);
  const refresh = useCallback(async (full = false) => {
    const mine = ++latest.current;
    try {
      const r = await request<Live & { changed: boolean }>(`${base}/live${!full && version.current ? `?since=${version.current}` : ''}`);
      if (mine !== latest.current) return; // a newer request has started; its answer wins
      setOffline(false); lastOk.current = Date.now(); failures.current = 0;
      if (r.changed) { version.current = r.version; setLive({ ...r, skew: Date.parse(r.now) - Date.now() }); }
    } catch (e) {
      if (mine !== latest.current) return;
      if (e instanceof RequestError && e.status === 401) setEnded(true); else { failures.current++; setOffline(true); }
    }
  }, [base]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>, stopped = false, n = 0;
    const loop = async () => { await refresh(n++ % 12 === 0); if (!stopped) timer = setTimeout(loop, Math.min(10_000, 2000 * 2 ** failures.current)); };
    void loop();
    const wake = () => void refresh(true);
    // Browsers slow down hidden pages, so catch up at once when this one is looked at again.
    const seen = () => { if (!document.hidden) wake(); };
    window.addEventListener('online', wake); document.addEventListener('visibilitychange', seen);
    return () => { stopped = true; clearTimeout(timer); window.removeEventListener('online', wake); document.removeEventListener('visibilitychange', seen); };
  }, [refresh]);
  return { live, offline, ended, refresh, lastOk };
}

export function useLoad<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++latest.current; // a slow older answer must not replace a newer one
    if (!path) return;
    try { const got = await request<T>(path); if (mine === latest.current) { setData(got); setError(''); } } catch (e) { if (mine === latest.current) setError((e as Error).message); }
  }, [path]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, error, reload };
}
