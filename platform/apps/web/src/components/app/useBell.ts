'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Live } from '@/lib/client';

const KEY = 'tb-sound', REPEAT = 12_000;
// A guest's call is a falling ding-dong rung twice. An order is two rising notes. Staff can tell them apart without looking.
const TUNES = { call: [988, 784, 0, 988, 784], order: [660, 880] };
export const ASSIST = { waiter: 'Wants a waiter', water: 'Wants water', bill: 'Wants the bill' };

/** Rings for guest calls and orders. `serves` is true for staff who answer guests: for them it repeats until someone does. */
export function useBell(live: Live | null, serves: boolean, tell: (text: string) => void) {
  const [on, setOn] = useState(true);
  // Browsers keep a page silent until it is tapped once.
  const [ready, setReady] = useState(false);
  const audio = useRef<AudioContext | null>(null), seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    try { if (localStorage.getItem(KEY) === 'off') setOn(false); } catch { /* storage is optional */ }
    if (!('AudioContext' in window)) return;
    const a = new AudioContext(); audio.current = a;
    const check = () => setReady(a.state === 'running');
    a.onstatechange = check; check();
    const unlock = (e: Event) => { if (a.state !== 'running' && !(e.target as Element | null)?.closest?.('[data-bell]')) void a.resume(); };
    document.addEventListener('click', unlock, true); document.addEventListener('keydown', unlock, true);
    return () => { document.removeEventListener('click', unlock, true); document.removeEventListener('keydown', unlock, true); a.onstatechange = null; audio.current = null; void a.close(); };
  }, []);

  const ring = useCallback((tune: keyof typeof TUNES) => {
    const a = audio.current;
    if (!a || a.state !== 'running') return;
    TUNES[tune].forEach((f, i) => {
      if (!f) return;
      const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + i * 0.28;
      o.frequency.value = f; g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.52);
    });
    if (tune === 'call') navigator.vibrate?.([200, 100, 200]);
  }, []);

  const calls = serves ? live?.tables.filter((t) => t.assist) ?? [] : [];
  const pending = serves ? live?.orders.filter((o) => o.status === 'pending') ?? [] : [];
  const waiting = calls.length ? 'call' : pending.length ? 'order' : null;

  useEffect(() => {
    if (!live) return;
    const before = seen.current;
    seen.current = new Set([...live.orders.map((o) => o.id + o.status), ...calls.map((t) => t.id + t.assist)]);
    if (!before) return;
    const called = calls.filter((t) => !before.has(t.id + t.assist));
    // The person who accepts an order should not be rung for it; the kitchen should.
    const ordered = live.orders.some((o) => !before.has(o.id + o.status) && (serves ? o.status === 'pending' : o.status === 'accepted'));
    if (called.length) tell(called.map((t) => `Table ${t.name} ${ASSIST[t.assist!].toLowerCase()}`).join('. '));
    else if (ordered && serves) tell('A guest sent a new order');
    if (on && (called.length || ordered)) ring(called.length ? 'call' : 'order');
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once for each update from the server
  }, [live]);

  useEffect(() => {
    if (!on || !waiting) return;
    const t = setInterval(() => ring(waiting), REPEAT);
    return () => clearInterval(t);
  }, [on, waiting, ring]);

  const toggle = () => {
    const a = audio.current;
    if (on && !ready && a) { void a.resume().then(() => ring('order')); return; }
    const next = !on; setOn(next);
    try { localStorage.setItem(KEY, next ? 'on' : 'off'); } catch { /* storage is optional */ }
    if (next && a) void a.resume().then(() => ring('order'));
  };
  return { on, ready, toggle, calls: calls.length };
}
