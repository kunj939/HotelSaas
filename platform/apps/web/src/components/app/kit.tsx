'use client';
import { createContext, type FormEvent, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Live, Menu, Settings } from '@/lib/client';
import type { useOfflineBills } from '@/lib/offline';

export interface AppState { base: string; role: string; userName: string; live: Live | null; offline: boolean; bills: ReturnType<typeof useOfflineBills>; refresh: () => Promise<void>; menu: Menu; reloadMenu: () => Promise<void>; settings: Settings; reloadSettings: () => Promise<void>; print: (node: ReactNode) => void; say: (message: string, bad?: boolean) => void }
const Ctx = createContext<AppState | null>(null);
export const AppProvider = Ctx.Provider;
export const useApp = () => { const c = useContext(Ctx); if (!c) throw new Error('Outside the app'); return c; };

/** Runs one action at a time and reports its error, so a double click cannot send twice. */
export function useAction() {
  const { say } = useApp();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const act = useCallback(async (fn: () => Promise<unknown>): Promise<boolean> => {
    if (lock.current) return false;
    lock.current = true; setBusy(true);
    try { await fn(); return true; } catch (e) { say((e as Error).message, true); return false; } finally { lock.current = false; setBusy(false); }
  }, [say]);
  return { busy, act };
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; d?.showModal(); return () => d?.close(); }, []);
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose(); }} aria-label={title} className={`m-auto max-h-[92dvh] w-[min(94vw,${wide ? '760px' : '480px'})] overflow-y-auto rounded-xl p-0 backdrop:bg-ink/50`} style={{ width: `min(94vw, ${wide ? 760 : 480}px)` }}>
      <div className="sticky top-0 flex items-center justify-between gap-4 border-b border-line bg-white px-5 py-3"><h2 className="text-lg">{title}</h2><button onClick={onClose} className="btn-sm-line">Close</button></div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block"><span className="mb-1 block font-semibold">{label}</span>{children}</label>;
}
export function Page({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return <div className="p-4 md:p-7"><div className="mb-6 flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl">{title}</h1>{action}</div>{children}</div>;
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-lg bg-soft p-8 text-center text-lg">{children}</p>;
export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left [&_td]:py-3 [&_td]:pr-4 [&_th]:py-2.5 [&_th]:pr-4 [&_tr]:border-b [&_tr]:border-line"><thead className="text-sm text-muted"><tr>{head.map((h) => <th key={h} className="font-semibold">{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
export const form = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };

/** Prints one node through the browser. The dashboard is hidden by the print styles in globals.css. */
export function usePrinter(mm: number) {
  const [node, setNode] = useState<ReactNode>(null);
  const print = useCallback((n: ReactNode) => { flushSync(() => setNode(n)); window.print(); }, []);
  const area = <div id="print-area" aria-hidden="true"><style>{`@page{margin:0}#print-area>.slip{width:${mm}mm}`}</style>{node}</div>;
  return { print, area };
}
