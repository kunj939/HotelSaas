'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DraftRow } from '@tablebloom/shared';
import { request, RequestError } from './client';

export interface DraftFile { id: string; name: string; mime: string; status: 'waiting' | 'reading' | 'done' | 'failed'; error: string | null; dishes: number | null; taxNote: string | null }
export interface Draft { id: string; rows: DraftRow[]; files: DraftFile[] }
interface Answer { ai: boolean; draft: Draft | null; onMenu?: string[] }
export type SaveState = 'saved' | 'saving' | 'failed';

/** The server's rows with this screen's unsent changes on top, so a refresh never undoes what someone just typed. */
export function merge(server: DraftRow[], edited: Map<string, DraftRow>, removed: Set<string>): DraftRow[] {
  const seen = new Set(server.map((r) => r.id));
  return [...server.map((r) => edited.get(r.id) ?? r), ...[...edited.values()].filter((r) => !seen.has(r.id))].filter((r) => !removed.has(r.id));
}

/** The open menu draft. Every change is saved by itself, and files being read are followed until they finish. */
export function useDraft(base: string) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState('');
  const [state, setState] = useState<SaveState>('saved');
  const edited = useRef(new Map<string, DraftRow>()), removed = useRef(new Set<string>()), sending = useRef<Promise<boolean> | null>(null), changes = useRef(0), id = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), alive = useRef(true);

  const load = useCallback(async (): Promise<void> => {
    try {
      let at: number, a: Answer;
      // Something saved while an answer was on its way makes that answer older than the screen, so ask again.
      do { at = changes.current; a = await request<Answer>(`${base}/menu-import`); } while (at !== changes.current && alive.current);
      if (a.draft?.id !== id.current) { edited.current.clear(); removed.current.clear(); }
      id.current = a.draft?.id ?? null;
      setAnswer({ ...a, draft: a.draft && { ...a.draft, rows: merge(a.draft.rows, edited.current, removed.current) } }); setError('');
    } catch (e) { setError((e as Error).message); }
  }, [base]);

  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    if (sending.current) { await sending.current; if (!edited.current.size && !removed.current.size) return true; }
    const job = (async () => {
      while (id.current && (edited.current.size || removed.current.size)) {
        const save = [...edited.current.values()].slice(0, 100), remove = [...removed.current];
        if (alive.current) setState('saving');
        try { await request(`${base}/menu-import/rows`, { importId: id.current, save, remove }); } catch (e) {
          // Published or discarded on another device: show what is there now.
          if (e instanceof RequestError && e.status === 409) void load();
          if (alive.current) { setState('failed'); timer.current = setTimeout(() => void flush(), 5000); }
          return false;
        }
        changes.current++;
        // A dish changed again while it was being sent stays in the list for the next round.
        for (const r of save) if (edited.current.get(r.id) === r) edited.current.delete(r.id);
        for (const r of remove) removed.current.delete(r);
      }
      if (alive.current) setState('saved');
      return true;
    })();
    sending.current = job;
    try { return await job; } finally { if (sending.current === job) sending.current = null; }
  }, [base, load]);

  const touch = useCallback(() => { changes.current++; setState('saving'); clearTimeout(timer.current); timer.current = setTimeout(() => void flush(), 700); }, [flush]);
  const put = useCallback((rows: DraftRow[]) => {
    for (const r of rows) edited.current.set(r.id, r);
    setAnswer((a) => a?.draft ? { ...a, draft: { ...a.draft, rows: merge(a.draft.rows, edited.current, removed.current) } } : a); touch();
  }, [touch]);
  const drop = useCallback((ids: string[]) => {
    for (const x of ids) { edited.current.delete(x); removed.current.add(x); }
    setAnswer((a) => a?.draft ? { ...a, draft: { ...a.draft, rows: a.draft.rows.filter((r) => !removed.current.has(r.id)) } } : a); touch();
  }, [touch]);

  useEffect(() => { alive.current = true; void load(); return () => { alive.current = false; void flush(); }; }, [load, flush]);
  const reading = !!answer?.draft?.files.some((f) => f.status === 'waiting' || f.status === 'reading');
  useEffect(() => { if (!reading) return; const t = setInterval(() => void load(), 1500); return () => clearInterval(t); }, [reading, load]);
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => { if (edited.current.size || removed.current.size) { void flush(); e.preventDefault(); } };
    window.addEventListener('beforeunload', leave); return () => window.removeEventListener('beforeunload', leave);
  }, [flush]);
  return { ai: !!answer?.ai, loaded: !!answer, draft: answer?.draft ?? null, onMenu: answer?.onMenu ?? [], error, state, reading, load, flush, put, drop };
}
export type DraftState = ReturnType<typeof useDraft>;
