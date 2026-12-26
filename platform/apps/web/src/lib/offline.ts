'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PayMode } from '@tablebloom/shared';
import { request, RequestError } from './client';

export interface OfflineBill {
  operationId: string; ref: string; at: string; mode: PayMode; totalPaise: number; taxBp: number; guest?: { name: string; phone: string };
  lines: { itemId: string; name: string; variant: string; addons: string[]; quantity: number; unitPaise: number }[];
  /** Set when the server refused the bill. It then waits for a person instead of being sent again and again. */
  error?: string;
}
const QUEUE = 'tb-offline:', CACHE = 'tb-cache:';
export const isDown = (e: unknown) => e instanceof RequestError && (e.status === 0 || e.status >= 500);

/** Loads from the server and keeps a copy; uses the copy only when the server cannot be reached. */
export async function saved<T>(key: string, load: () => Promise<T>): Promise<T> {
  try {
    const v = await load();
    try { localStorage.setItem(CACHE + key, JSON.stringify(v)); } catch { /* works online without a copy */ }
    return v;
  } catch (e) {
    const copy = isDown(e) ? localStorage.getItem(CACHE + key) : null;
    if (copy) return JSON.parse(copy) as T;
    throw e;
  }
}
const keys = (prefix: string) => Object.keys(localStorage).filter((k) => k.startsWith(prefix));
export const forgetCopies = () => keys(CACHE).forEach((k) => localStorage.removeItem(k));
export const unsentAnywhere = () => keys(QUEUE).reduce((n, k) => n + (JSON.parse(localStorage.getItem(k) ?? '[]') as unknown[]).length, 0);

export function nextOfflineRef(): string {
  let device = localStorage.getItem('tb-device');
  if (!device) { device = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join(''); localStorage.setItem('tb-device', device); }
  const n = Number(localStorage.getItem('tb-device-n') ?? 0) + 1;
  localStorage.setItem('tb-device-n', String(n));
  return `OFF-${device}-${n}`;
}

/** Bills made without internet. They stay on this device until the server confirms each one. */
export function useOfflineBills(base: string, offline: boolean, onSent: (n: number) => void) {
  const key = QUEUE + base;
  const read = useCallback(() => JSON.parse(localStorage.getItem(key) ?? '[]') as OfflineBill[], [key]);
  const [queue, setQueue] = useState<OfflineBill[]>(read);
  const busy = useRef(false), sent = useRef(onSent);
  sent.current = onSent;
  // Always starts from storage, because another tab may have changed the list.
  const change = useCallback((f: (q: OfflineBill[]) => OfflineBill[]) => { const q = f(read()); localStorage.setItem(key, JSON.stringify(q)); setQueue(q); }, [key, read]);
  useEffect(() => { const on = (e: StorageEvent) => { if (e.key === key) setQueue(read()); }; window.addEventListener('storage', on); return () => window.removeEventListener('storage', on); }, [key, read]);

  const waiting = queue.filter((b) => !b.error).length;
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (offline || !waiting || busy.current) return;
    busy.current = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      let n = 0;
      for (const { error, ...b } of read()) {
        if (error) continue;
        try { await request(`${base}/offline-bills`, b); n++; change((q) => q.filter((x) => x.operationId !== b.operationId)); }
        catch (e) {
          if (isDown(e) || (e as RequestError).status === 401) { retry = setTimeout(() => setTurn((t) => t + 1), 5000); break; }
          change((q) => q.map((x) => (x.operationId === b.operationId ? { ...x, error: (e as Error).message } : x)));
        }
      }
      busy.current = false;
      if (n) sent.current(n);
      if (!retry) setTurn((t) => t + 1);
    })();
    return () => clearTimeout(retry);
  }, [offline, waiting, turn, base, change, read]);

  return {
    queue,
    add: (b: OfflineBill) => change((q) => [...q, b]),
    retry: () => change((q) => q.map(({ error: _, ...b }) => b)),
    discard: (id: string) => change((q) => q.filter((b) => b.operationId !== id)),
  };
}

/** Stores the app's own files, so /app opens after a restart without internet. */
export function prepareOffline() {
  if (!('serviceWorker' in navigator) || process.env.NODE_ENV !== 'production') return;
  void navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then((r) => {
    const files = performance.getEntriesByType('resource').map((e) => new URL(e.name)).filter((u) => u.origin === location.origin && u.pathname.startsWith('/_next/static/')).map((u) => u.pathname + u.search);
    r.active?.postMessage({ files: [...new Set(files)] });
  }).catch(() => { /* the app still works online */ });
}
