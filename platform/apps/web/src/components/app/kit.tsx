'use client';
import { createContext, type CSSProperties, type FormEvent, type ReactNode, type RefObject, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { can, type FeatureKey, FEATURES, hasFeature, planWith } from '@tablebloom/shared';
import type { Live, Menu, Settings } from '@/lib/client';
import type { useOfflineBills } from '@/lib/offline';

/** A staff member whose screens the owner or manager has opened. The session, and every action, stay their own. */
export interface Viewing { name: string; role: string }
export interface AppState { base: string; /** Decides which screens show: the viewed member's role while viewing. */ role: string; userName: string; viewing: Viewing | null; viewAs: (member: Viewing) => void; live: Live | null; offline: boolean; bills: ReturnType<typeof useOfflineBills>; refresh: () => Promise<void>; /** When the server last answered. */ lastOk: RefObject<number>; go: (view: string) => void; menu: Menu; reloadMenu: () => Promise<void>; settings: Settings; reloadSettings: () => Promise<void>; print: (node: ReactNode) => void; say: (message: string, bad?: boolean) => void }
const Ctx = createContext<AppState | null>(null);
export const AppProvider = Ctx.Provider;
export const useApp = () => { const c = useContext(Ctx); if (!c) throw new Error('Outside the app'); return c; };

/** Whether this outlet's plan includes a feature. The server decides; this only chooses what to show. */
export const useFeature = (f: FeatureKey) => { const { settings } = useApp(); return !settings.plan || hasFeature(settings.plan, f); };
function Upgrade({ feature, why }: { feature: FeatureKey; why: string }) {
  const { role } = useApp(), plan = planWith(feature);
  return (
    <div className="max-w-xl rounded-xl bg-soft p-5 sm:p-6">
      <p className="text-lg font-semibold">{FEATURES[feature].label} is part of the {plan.name} plan.</p>
      <p className="mt-1.5 text-muted">{why}</p>
      {can(role, 'manage') ? <><a className="btn-sm mt-4" href={`/buy?plan=${plan.code}`} target="_blank" rel="noreferrer">See the {plan.name} plan</a><p className="mt-3 text-sm text-muted">After you pay, TableBloom changes your plan. Your menu, bills and other records stay as they are.</p></> : <p className="mt-3 text-sm text-muted">Ask the owner about changing the plan.</p>}
    </div>
  );
}
/** Shows a part of the app, or which plan has it. The locked part is not loaded at all. */
export function Gate({ feature, why, title, children }: { feature: FeatureKey; why: string; title?: string; children: ReactNode }) {
  if (useFeature(feature)) return children;
  return title ? <Page title={title}><Upgrade feature={feature} why={why} /></Page> : <Upgrade feature={feature} why={why} />;
}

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
/** On a phone each row becomes a block with its headings inside, so no column is cut off. See .rows in globals.css. */
export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  const labels = Object.fromEntries(head.map((h, i) => [`--h${i + 1}`, h ? JSON.stringify(h) : 'none'])) as CSSProperties;
  return <div className="sm:overflow-x-auto"><table style={labels} className="rows w-full text-left sm:min-w-[560px] [&_td]:py-3 [&_td]:pr-4 [&_th]:py-2.5 [&_th]:pr-4 [&_tr]:border-b [&_tr]:border-line"><thead className="text-sm text-muted"><tr>{head.map((h) => <th key={h} className="font-semibold">{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
export const form = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };

/** Prints one node through the browser. The dashboard is hidden by the print styles in globals.css. */
export function usePrinter(mm: number) {
  const [node, setNode] = useState<ReactNode>(null);
  const print = useCallback((n: ReactNode) => { flushSync(() => setNode(n)); window.print(); }, []);
  const area = <div id="print-area" aria-hidden="true"><style>{`@page{margin:0}#print-area>.slip{width:${mm}mm}`}</style>{node}</div>;
  return { print, area };
}
