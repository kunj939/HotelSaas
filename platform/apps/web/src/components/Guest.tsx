'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { describe, type ItemStatus, type Menu, type MenuItem, newOperation, request, RequestError, rupees } from '@/lib/client';
import { Choose } from './app/Service';
import { FoodMark } from './FoodMark';
import { Logo } from './Logo';

interface Place extends Menu { restaurant: { name: string; city: string | null; taxBp: number }; table: string; ordering: boolean }
interface Placed { id: string; kotNo: number; status: 'pending' | 'accepted' | 'rejected'; items: { name: string; variant: string; quantity: number; amount: number; status: ItemStatus }[]; rated: boolean }
interface Line { itemId: string; name: string; variant: string; addons: string[]; unit: number; quantity: number }

function progress(o: Placed): string {
  if (o.status === 'pending') return 'Waiting for the restaurant to confirm';
  if (o.status === 'rejected') return 'Not accepted. Please ask the staff';
  const left = o.items.filter((i) => i.status !== 'cancelled');
  if (!left.length) return 'Cancelled';
  if (left.every((i) => i.status === 'served')) return 'Served';
  if (left.some((i) => i.status === 'ready')) return 'Ready';
  return left.some((i) => i.status === 'preparing') ? 'Being prepared' : 'Confirmed';
}

export function Guest({ token }: { token: string }) {
  const base = `/v1/public/tables/${token}`, key = `tb-guest:${token}`;
  const [place, setPlace] = useState<Place | null>(null);
  const [error, setError] = useState('');
  const [cart, setCart] = useState<Line[]>([]);
  const [note, setNote] = useState('');
  const [veg, setVeg] = useState(false);
  const [find, setFind] = useState('');
  const [pick, setPick] = useState<MenuItem | null>(null);
  const [orders, setOrders] = useState<Placed[]>([]);
  const [ids, setIds] = useState<{ id: string; at: number }[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const operation = useRef('');

  const load = useCallback(() => { setError(''); request<Place>(base).then(setPlace, (e: Error) => setError(e.message)); }, [base]);
  useEffect(() => {
    load();
    try { setIds((JSON.parse(localStorage.getItem(key) ?? '[]') as { id: string; at: number }[]).filter((x) => Date.now() - x.at < 6 * 36e5)); } catch { /* no saved orders */ }
  }, [load, key]);
  useEffect(() => {
    if (!ids.length) return;
    let stop = false, t: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const got = await Promise.all(ids.map((x) => request<Placed>(`${base}/orders/${x.id}`).catch(() => null)));
      if (stop) return;
      setOrders((old) => got.map((g, i) => g ?? old.find((o) => o.id === ids[i]!.id)).filter((o): o is Placed => !!o));
      t = setTimeout(poll, 4000);
    };
    void poll(); return () => { stop = true; clearTimeout(t); };
  }, [ids, base]);

  if (error) return <main className="grid min-h-dvh place-items-center p-6 text-center"><div><p className="text-lg">{error}</p><button className="btn mt-5" onClick={load}>Try again</button></div></main>;
  if (!place) return <main className="grid min-h-dvh place-items-center text-lg">Opening the menu</main>;

  const add = (i: MenuItem, variant = '', addons: string[] = []) => {
    setMessage('');
    const unit = (i.variants.find((v) => v.name === variant)?.pricePaise ?? i.pricePaise) + i.addons.filter((a) => addons.includes(a.name)).reduce((n, a) => n + a.pricePaise, 0);
    setCart((c) => { const at = c.findIndex((l) => l.itemId === i.id && l.variant === variant && l.addons.join() === addons.join()); return at < 0 ? [...c, { itemId: i.id, name: i.name, variant, addons, unit, quantity: 1 }] : c.map((l, n) => (n === at ? { ...l, quantity: Math.min(20, l.quantity + 1) } : l)); });
  };
  const change = (n: number, by: number) => { setCart((c) => c.map((l, i) => (i === n ? { ...l, quantity: Math.min(20, l.quantity + by) } : l)).filter((l) => l.quantity > 0)); };
  const run = async (fn: () => Promise<string>) => { if (busy) return; setBusy(true); setMessage(''); try { setMessage(await fn()); } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); } };
  const send = () => run(async () => {
    const track = (id: string) => {
      const next = [...ids.filter((x) => x.id !== id), { id, at: Date.now() }];
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* tracking still works until the page closes */ }
      setIds(next); operation.current = ''; window.scrollTo({ top: 0 });
    };
    // Kept until an order is confirmed, so tapping again after a lost reply finds the same order.
    operation.current ||= newOperation();
    const o = await request<{ id: string }>(`${base}/orders`, { operationId: operation.current, note, lines: cart.map(({ itemId, quantity, variant, addons }) => ({ itemId, quantity, variant, addons })) }).catch((e) => { if (e instanceof RequestError && e.fields.orderId) track(e.fields.orderId); throw e; });
    track(o.id); setCart([]); setNote('');
    return 'Order sent. The restaurant will confirm it.';
  });
  const assist = (kind: string, reply: string) => run(async () => { await request(`${base}/assist`, { kind }); return reply; });
  const q = find.trim().toLowerCase();
  const shown = place.items.filter((i) => (!veg || i.foodType === 'veg') && (!q || i.name.toLowerCase().includes(q)));
  const total = cart.reduce((n, l) => n + l.unit * l.quantity, 0);

  return (
    <main className="mx-auto max-w-[640px] pb-10">
      <header className="bg-brand-dark px-5 py-7 text-white"><h1 className="text-3xl">{place.restaurant.name}</h1><p className="mt-1 text-lg">Table {place.table}</p>
        <div className="mt-5 grid grid-cols-3 gap-2">{([['waiter', 'Call waiter', 'A waiter has been called.'], ['water', 'Water', 'Water has been requested.'], ['bill', 'Get bill', 'The bill has been requested.']] as const).map(([k, l, r]) => <button key={k} disabled={busy} onClick={() => assist(k, r)} className="min-h-12 rounded-lg bg-white font-semibold text-ink">{l}</button>)}</div></header>
      <p role="status" className={message ? 'bg-soft px-5 py-3 font-semibold' : 'sr-only'}>{message}</p>
      {orders.length > 0 && <section className="px-5 pt-5"><h2 className="text-xl">Your orders</h2>{[...orders].reverse().map((o) => (
        <div key={o.id} className="mt-3 rounded-lg border-2 border-ink p-4"><p className="flex justify-between gap-3 font-bold"><span>{progress(o)}</span><span className="shrink-0">No. {o.kotNo}</span></p><ul className="mt-2">{o.items.map((i, n) => <li key={n} className={`flex justify-between ${i.status === 'cancelled' ? 'text-muted line-through' : ''}`}><span>{i.quantity} × {i.name}{i.variant && ` (${i.variant})`}</span><span>{rupees(i.amount)}</span></li>)}</ul>
          {progress(o) === 'Served' && !o.rated && <Rate onSend={(rating, comment) => run(async () => { await request(`${base}/orders/${o.id}/feedback`, { rating, comment }); setOrders((x) => x.map((y) => (y.id === o.id ? { ...y, rated: true } : y))); return 'Thank you. Your feedback was sent to the restaurant.'; })} />}</div>))}</section>}
      <div className="sticky top-0 z-10 flex gap-3 border-b border-line bg-white px-5 py-3"><input aria-label="Search the menu" placeholder="Search the menu" value={find} onChange={(e) => setFind(e.target.value)} className="field" /><label className="flex shrink-0 items-center gap-2 font-semibold"><input type="checkbox" checked={veg} onChange={(e) => setVeg(e.target.checked)} className="size-5 accent-ok" />Veg only</label></div>
      {!place.ordering && <p className="bg-soft px-5 py-3">Phone ordering is paused. Please order with the staff.</p>}
      {place.categories.map((c) => { const items = shown.filter((i) => i.categoryId === c.id); return items.length > 0 && (
        <section key={c.id} className="px-5 pt-7"><h2 className="text-xl">{c.name}</h2><ul>{items.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-4 border-b border-line py-4"><div><p className="font-semibold"><FoodMark type={i.foodType} /> {i.name}</p>{i.description && <p className="text-sm text-muted">{i.description}</p>}<p className="mt-0.5">{i.variants.length ? i.variants.map((v) => `${v.name} ${rupees(v.pricePaise)}`).join(', ') : rupees(i.pricePaise)}</p></div>
            {place.ordering && <button aria-label={`Add ${i.name}`} className="btn-sm-line shrink-0" onClick={() => (i.variants.length || i.addons.length ? setPick(i) : add(i))}>Add</button>}</li>))}</ul></section>); })}
      {!shown.length && <p className="p-8 text-center text-muted">No dish found.</p>}
      <p className="flex items-center justify-center gap-2 pt-10 text-sm text-muted">Menu by <Logo className="text-lg" /></p>
      {cart.length > 0 && <section aria-label="Your order" className="sticky bottom-0 z-10 mt-6 max-h-[70dvh] overflow-y-auto border-t-2 border-ink bg-white px-5 py-4">
        {cart.map((l, n) => <div key={n} className="flex items-center justify-between gap-3 py-1"><span>{describe(l)}</span><span className="flex shrink-0 items-center rounded-md border border-ink/25"><button aria-label={`Remove one ${l.name}`} className="size-11 text-xl" onClick={() => change(n, -1)}>−</button><b className="w-6 text-center">{l.quantity}</b><button aria-label={`Add one ${l.name}`} className="size-11 text-xl" onClick={() => change(n, 1)}>+</button></span></div>)}
        <input aria-label="Special instructions" placeholder="Special instructions" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className="field my-3" />
        <button disabled={busy} onClick={send} className="btn w-full">{busy ? 'Sending' : `Place order, ${rupees(total)}`}</button><p className="mt-2 text-center text-sm text-muted">{place.restaurant.taxBp > 0 ? 'GST is added to the bill. ' : ''}Pay at the restaurant.</p></section>}
      {pick && <Choose item={pick} onClose={() => setPick(null)} onAdd={(v, a) => { add(pick, v, a); setPick(null); }} />}
    </main>
  );
}

function Rate({ onSend }: { onSend: (rating: number, comment: string) => void }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  return <div className="mt-4 border-t border-line pt-3"><p className="font-semibold">How was it? Only the restaurant sees this.</p><div className="mt-2 grid grid-cols-5 gap-2">{[1, 2, 3, 4, 5].map((n) => <button key={n} aria-label={`${n} out of 5`} aria-pressed={rating === n} onClick={() => setRating(n)} className={`min-h-11 rounded-md border-2 font-bold ${rating === n ? 'border-ink bg-soft' : 'border-line'}`}>{n}</button>)}</div>{rating > 0 && <><input aria-label="Comment" placeholder="Tell them more (optional)" maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} className="field mt-2" /><button className="btn-sm mt-2 w-full" onClick={() => onSend(rating, comment)}>Send feedback</button></>}</div>;
}
