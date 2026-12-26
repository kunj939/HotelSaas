'use client';
import { useCallback, useEffect, useState } from 'react';
import { request } from '@/lib/client';
import { Rate } from './Guest';
import { Icon } from './Icon';
import { Logo } from './Logo';

interface Visit { restaurant: { name: string }; table: string; state: 'none' | 'open' | 'rated' }

/** Opened from the feedback QR code on a table. One answer per visit, seen only by the restaurant. */
export function Feedback({ token }: { token: string }) {
  const url = `/v1/public/tables/${token}/feedback`;
  const [visit, setVisit] = useState<Visit | null>(null);
  const [error, setError] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { setError(''); request<Visit>(url).then(setVisit, (e: Error) => setError(e.message)); }, [url]);
  useEffect(load, [load]);

  if (error) return <main className="grid min-h-dvh place-items-center p-6 text-center"><div><p className="text-lg">{error}</p><button className="btn mt-5" onClick={load}>Try again</button></div></main>;
  if (!visit) return <main className="grid min-h-dvh place-items-center text-lg">Opening</main>;
  const send = async (rating: number, comment: string) => {
    if (busy) return;
    setBusy(true); setProblem('');
    try { await request(url, { rating, comment }); setVisit({ ...visit, state: 'rated' }); } catch (e) { setProblem((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <main className="mx-auto max-w-[640px] pb-10">
      <header className="bg-brand-dark px-5 py-7 text-white"><h1 className="text-3xl">{visit.restaurant.name}</h1><p className="mt-1 text-lg">Table {visit.table}</p></header>
      <div className="px-5 pt-4">
        {visit.state === 'open' && <Rate onSend={send} />}
        {visit.state === 'rated' && <div role="status" className="flex flex-col items-center gap-3 py-12 text-center"><span className="grid size-14 place-items-center rounded-full bg-[#e6f4ee] text-ok"><Icon name="check" className="size-7" /></span><p className="text-xl font-bold">Thank you.</p><p className="text-muted">Your feedback was sent to the restaurant.</p></div>}
        {visit.state === 'none' && <p className="py-12 text-center text-lg">You can send feedback here after your order is confirmed.</p>}
        {problem && <p role="alert" className="mt-3 rounded-lg bg-soft p-3 font-semibold">{problem}</p>}
      </div>
      <p className="flex items-center justify-center gap-2 pt-10 text-sm text-muted">Feedback by <Logo className="text-lg" /></p>
    </main>
  );
}
