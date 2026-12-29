'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type Design, normaliseMobile } from '@tablebloom/shared';
import { describe, type ItemStatus, type Menu, type MenuItem, newOperation, request, RequestError, rupees } from '@/lib/client';
import { Choose } from './app/Service';
import { FoodMark } from './FoodMark';
import { Logo } from './Logo';
import { GuestHead, lookStyle, MenuList, titleFont } from './RestaurantLook';

interface Place extends Menu { restaurant: { name: string; city: string | null; taxBp: number; phone?: string | null }; design?: Design | null; practice?: boolean; table?: string; online?: { delivery: boolean }; ordering: boolean }
interface Placed { id: string; kotNo: number; status: 'pending' | 'accepted' | 'rejected'; items: { name: string; variant: string; quantity: number; amount: number; status: ItemStatus }[]; rated: boolean }
const ME = 'tb-me'; // this phone's own name and number
interface Line { itemId: string; name: string; variant: string; addons: string[]; unit: number; quantity: number }

function progress(o: Placed, online: boolean): string {
  if (o.status === 'pending') return 'Waiting for the restaurant to confirm';
  if (o.status === 'rejected') return (online ? 'Not accepted. Please call the restaurant' : 'Not accepted. Please ask the staff');
  const left = o.items.filter((i) => i.status !== 'cancelled');
  if (!left.length) return 'Cancelled';
  if (left.every((i) => i.status === 'served')) return online ? 'Handed over' : 'Served';
  if (left.some((i) => i.status === 'ready')) return 'Ready';
  return left.some((i) => i.status === 'preparing') ? 'Being prepared' : 'Confirmed';
}

/** The menu a guest orders from, either at a table (token) or from the restaurant's online order link (slug). */
export function Guest({ token, slug }: { token?: string; slug?: string }) {
  const online = slug !== undefined, base = online ? `/v1/public/order/${slug}` : `/v1/public/tables/${token}`, key = online ? `tb-order:${slug}` : `tb-guest:${token}`;
  const [place, setPlace] = useState<Place | null>(null);
  const [error, setError] = useState('');
  const [cart, setCart] = useState<Line[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [note, setNote] = useState('');
  const [veg, setVeg] = useState(false);
  const [find, setFind] = useState('');
  const [pick, setPick] = useState<MenuItem | null>(null);
  const [orders, setOrders] = useState<Placed[]>([]);
  const [ids, setIds] = useState<{ id: string; at: number }[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [channel, setChannel] = useState<'takeaway' | 'delivery'>('takeaway');
  const [guest, setGuest] = useState({ name: '', phone: '', address: '' });
  // At a table: ask who is ordering first, remember it on this phone, and let people look at the menu without it.
  const [step, setStep] = useState<'ask' | 'look' | 'known'>('ask');
  const operation = useRef('');

  const load = useCallback(() => { setError(''); request<Place>(base).then(setPlace, (e: Error) => setError(e.message)); }, [base]);
  useEffect(() => {
    load();
    try { const me = JSON.parse(localStorage.getItem(ME) ?? 'null') as { name: string; phone: string } | null; if (me?.name && me.phone) { setGuest((g) => ({ ...g, name: me.name, phone: me.phone })); setStep('known'); } } catch { /* ask again */ }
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

  if (!online && place.ordering && step === 'ask') {
    return (
      <Welcome place={place} guest={guest} waiting={cart.length > 0} onLook={() => setStep('look')} onDone={(name, phone) => {
        setGuest({ ...guest, name, phone }); setStep('known');
        try { localStorage.setItem(ME, JSON.stringify({ name, phone })); } catch { /* asked again next time */ }
      }} />
    );
  }

  const add = (i: MenuItem, variant = '', addons: string[] = []) => {
    setMessage('');
    const unit = (i.variants.find((v) => v.name === variant)?.pricePaise ?? i.pricePaise) + i.addons.filter((a) => addons.includes(a.name)).reduce((n, a) => n + a.pricePaise, 0);
    setCart((c) => { const at = c.findIndex((l) => l.itemId === i.id && l.variant === variant && l.addons.join() === addons.join()); return at < 0 ? [...c, { itemId: i.id, name: i.name, variant, addons, unit, quantity: 1 }] : c.map((l, n) => (n === at ? { ...l, quantity: Math.min(20, l.quantity + 1) } : l)); });
  };
  const change = (n: number, by: number) => { if (cart.length === 1 && cart[n]!.quantity + by < 1) setCartOpen(false); setCart((c) => c.map((l, i) => (i === n ? { ...l, quantity: Math.min(20, l.quantity + by) } : l)).filter((l) => l.quantity > 0)); };
  const run = async (fn: () => Promise<string>) => { if (busy) return; setBusy(true); setMessage(''); try { setMessage(await fn()); } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); } };
  const send = () => run(async () => {
    const track = (id: string) => {
      const next = [...ids.filter((x) => x.id !== id), { id, at: Date.now() }];
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* tracking still works until the page closes */ }
      setIds(next); operation.current = ''; window.scrollTo({ top: 0 });
    };
    // Kept until an order is confirmed, so tapping again after a lost reply finds the same order.
    operation.current ||= newOperation();
    const o = await request<{ id: string }>(`${base}/orders`, { operationId: operation.current, note, ...(online ? { channel, guest } : { guest: { name: guest.name, phone: guest.phone } }), lines: cart.map(({ itemId, quantity, variant, addons }) => ({ itemId, quantity, variant, addons })) }).catch((e) => { if (e instanceof RequestError && e.fields.orderId) track(e.fields.orderId); throw e; });
    track(o.id); setCart([]); setCartOpen(false); setNote('');
    return 'Order sent. The restaurant will confirm it.';
  });
  const assist = (kind: string, reply: string) => run(async () => { await request(`${base}/assist`, { kind }); return reply; });
  const q = find.trim().toLowerCase();
  const shown = place.items.filter((i) => (!veg || i.foodType === 'veg') && (!q || i.name.toLowerCase().includes(q)));
  const total = cart.reduce((n, l) => n + l.unit * l.quantity, 0), count = cart.reduce((n, l) => n + l.quantity, 0);
  const sections = place.categories.filter((c) => shown.some((i) => i.categoryId === c.id));
  const design = place.design, line = place.table ? `Table ${place.table}` : `Order for pickup${place.online?.delivery ? ' or delivery' : ''}`;
  const who = !online && step === 'known' && <p className={design ? 'mt-2' : 'text-white/85'}>Ordering as {guest.name}. <button className={`min-h-11 font-semibold underline underline-offset-4 ${design ? '' : 'text-white'}`} onClick={() => setStep('ask')}>Change</button></p>;
  const help = !online && <div className={`grid grid-cols-3 gap-2 ${design ? 'mt-4' : 'mt-5'}`}>{([['waiter', 'Call waiter', 'A waiter has been called.'], ['water', 'Water', 'Water has been requested.'], ['bill', 'Get bill', 'The bill has been requested.']] as const).map(([k, l, r]) => <button key={k} disabled={busy} onClick={() => assist(k, r)} className={`min-h-12 rounded-lg bg-white font-semibold text-ink ${design ? 'border border-line hover:border-ink' : ''}`}>{l}</button>)}</div>;
  const addButton = (i: Pick<MenuItem, 'id' | 'name'>) => {
    if (!place.ordering) return false;
    const item = place.items.find((x) => x.id === i.id)!, options = item.variants.length > 0 || item.addons.length > 0;
    const inCart = cart.reduce((n, l) => n + (l.itemId === i.id ? l.quantity : 0), 0);
    if (inCart && !options) return <Stepper less={`One less ${i.name}`} more={`One more ${i.name}`} quantity={inCart} change={(by) => (by > 0 ? add(item) : change(cart.findIndex((l) => l.itemId === i.id), by))} />;
    return <button aria-label={`Add ${i.name}`} className="btn-sm-line shrink-0" onClick={() => (options ? setPick(item) : add(item))}>Add{inCart > 0 && <span className="ml-1.5 min-w-5 rounded-full bg-brand-dark px-1.5 text-xs leading-5 text-white">{inCart}</span>}</button>;
  };

  return (
    <main className="branded @container mx-auto max-w-[640px] pb-10" style={design ? lookStyle(design) : undefined}>
      {place.practice && <p className="bg-ink px-5 py-2.5 text-center font-semibold text-white">Practice order. Nothing is charged.</p>}
      {design ? <GuestHead design={design} name={place.restaurant.name} line={line}>{who}{help}</GuestHead> : <header className="bg-brand-dark px-5 py-7 text-white"><h1 className="text-3xl">{place.restaurant.name}</h1><p className="mt-1 text-lg">{line}</p>{who}{help}</header>}
      <p role="status" className={message ? 'bg-soft px-5 py-3 font-semibold' : 'sr-only'}>{message}</p>
      {orders.length > 0 && <section className="px-5 pt-5"><h2 className="text-xl">Your orders</h2>{[...orders].reverse().map((o) => (
        <div key={o.id} className="mt-3 rounded-lg border-2 border-ink p-4"><p className="flex justify-between gap-3 font-bold"><span>{progress(o, online)}</span><span className="shrink-0">No. {o.kotNo}</span></p><ul className="mt-2">{o.items.map((i, n) => <li key={n} className={`flex justify-between ${i.status === 'cancelled' ? 'text-muted line-through' : ''}`}><span>{i.quantity} × {i.name}{i.variant && ` (${i.variant})`}</span><span>{rupees(i.amount)}</span></li>)}</ul>
          {['Served', 'Handed over'].includes(progress(o, online)) && !o.rated && <Rate onSend={(rating, comment) => run(async () => { await request(`${base}/orders/${o.id}/feedback`, { rating, comment }); setOrders((x) => x.map((y) => (y.id === o.id ? { ...y, rated: true } : y))); return 'Thank you. Your feedback was sent to the restaurant.'; })} />}</div>))}</section>}
      <div className="sticky top-0 z-10 border-b border-line pt-3 pb-2" style={{ background: design ? 'inherit' : '#fff' }}><div className="flex gap-3 px-5"><input aria-label="Search the menu" placeholder="Search the menu" value={find} onChange={(e) => setFind(e.target.value)} className="field" /><label className="flex shrink-0 items-center gap-2 font-semibold"><input type="checkbox" checked={veg} onChange={(e) => setVeg(e.target.checked)} className="size-5 accent-ok" />Veg only</label></div>
        {sections.length > 1 && <nav aria-label="Menu sections" className="mt-1.5 flex gap-1 overflow-x-auto px-3 [scrollbar-width:none]">{sections.map((c) => <button key={c.id} onClick={() => document.getElementById(`c-${c.id}`)?.scrollIntoView()} className="min-h-11 shrink-0 rounded-lg px-2.5 text-[15px] font-semibold text-muted hover:text-ink">{c.name}</button>)}</nav>}</div>
      {!place.ordering && <p className="bg-soft px-5 py-3">Phone ordering is paused. Please order with the staff.</p>}
      {design ? <MenuList design={design} menu={{ categories: place.categories, items: shown }} action={addButton} /> : place.categories.map((c) => { const items = shown.filter((i) => i.categoryId === c.id); return items.length > 0 && (
        <section key={c.id} id={`c-${c.id}`} className="scroll-mt-28 px-5 pt-7"><h2 className="text-xl">{c.name}</h2><ul>{items.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-4 border-b border-line py-4"><div><p className="font-semibold"><FoodMark type={i.foodType} /> {i.name}</p>{i.description && <p className="text-sm text-muted">{i.description}</p>}<p className="mt-0.5">{i.variants.length ? i.variants.map((v) => `${v.name} ${rupees(v.pricePaise)}`).join(', ') : rupees(i.pricePaise)}</p></div>
            {addButton(i)}</li>))}</ul></section>); })}
      {!shown.length && <p className="p-8 text-center text-muted">No dish found.</p>}
      <p className="flex items-center justify-center gap-2 pt-10 text-sm text-muted">Menu by <Logo className="text-lg" /></p>
      {cart.length > 0 && <section aria-label="Your order" className="sticky bottom-0 z-10 mt-6 max-h-[85dvh] overflow-y-auto border-t border-line bg-white px-5 py-3 shadow-[0_-6px_20px_rgb(0_0_0/0.08)]">
        {!cartOpen ? <button aria-expanded={false} className="btn w-full justify-between!" onClick={() => setCartOpen(true)}><span>View order, {count} {count === 1 ? 'item' : 'items'}</span><span>{rupees(total)}</span></button> : <>
        <div className="mb-1 flex items-center justify-between"><h2 className="text-xl">Your order</h2><button aria-expanded className="btn-sm-line" onClick={() => setCartOpen(false)}>Add more dishes</button></div>
        {cart.map((l, n) => <div key={n} className="flex items-center justify-between gap-3 py-1"><span>{describe(l)}</span><span className="flex shrink-0 items-center gap-3"><Stepper less={`Remove one ${l.name}`} more={`Add one ${l.name}`} quantity={l.quantity} change={(by) => change(n, by)} /><span className="min-w-14 text-right tabular-nums">{rupees(l.unit * l.quantity)}</span></span></div>)}
        <input aria-label="Special instructions" placeholder="Special instructions" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className="field my-3" />
        {online && <form id="online-guest" onChange={() => setMessage('')} className="mb-3 space-y-3" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          {place.online?.delivery && <fieldset><legend className="sr-only">Pickup or delivery</legend><div className="grid grid-cols-2 gap-2">{([['takeaway', 'Pickup'], ['delivery', 'Delivery']] as const).map(([v, l]) => <label key={v} className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border border-ink/25 font-semibold has-checked:border-brand-dark has-checked:bg-soft"><input type="radio" name="channel" checked={channel === v} onChange={() => setChannel(v)} className="size-4 accent-brand-dark" />{l}</label>)}</div></fieldset>}
          <div className="grid gap-3 sm:grid-cols-2"><input aria-label="Your name" placeholder="Your name" required maxLength={80} autoComplete="name" value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} className="field" /><input aria-label="Mobile number" placeholder="Mobile number" type="tel" required maxLength={20} autoComplete="tel" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} className="field" /></div>
          {channel === 'delivery' && <input aria-label="Delivery address" placeholder="Delivery address" required minLength={8} maxLength={300} autoComplete="street-address" value={guest.address} onChange={(e) => setGuest({ ...guest, address: e.target.value })} className="field" />}
        </form>}
        {message && <p role="alert" className="mb-3 rounded-lg bg-soft p-3 font-semibold">{message}</p>}
        <button disabled={busy} {...(online ? { type: 'submit' as const, form: 'online-guest' } : { onClick: step === 'known' ? send : () => setStep('ask') })} className="btn w-full">{busy ? 'Sending' : `Place order, ${rupees(total)}`}</button><p className="mt-2 text-center text-sm text-muted">{place.restaurant.taxBp > 0 ? 'GST is added to the bill. ' : ''}{online ? (channel === 'delivery' ? 'Pay on delivery.' : 'Pay at pickup.') : 'Pay at the restaurant.'}</p></>}</section>}
      {pick && <Choose item={pick} onClose={() => setPick(null)} onAdd={(v, a) => { add(pick, v, a); setPick(null); }} />}
    </main>
  );
}

const Stepper = ({ less, more, quantity, change }: { less: string; more: string; quantity: number; change: (by: number) => void }) => (
  <span className="flex shrink-0 items-center rounded-md border border-ink/25 bg-white text-ink"><button type="button" aria-label={less} className="size-11 text-xl" onClick={() => change(-1)}>−</button><b className="w-6 text-center tabular-nums">{quantity}</b><button type="button" aria-label={more} className="size-11 text-xl" onClick={() => change(1)}>+</button></span>
);

/** The first thing a guest sees after scanning a table code. */
function Welcome({ place, guest, waiting, onDone, onLook }: { place: Place; guest: { name: string; phone: string }; waiting: boolean; onDone: (name: string, phone: string) => void; onLook: () => void }) {
  const [name, setName] = useState(guest.name);
  const [phone, setPhone] = useState(guest.phone);
  const [error, setError] = useState('');
  const design = place.design;
  return (
    <main className="branded @container mx-auto min-h-dvh max-w-[640px] pb-10" style={design ? lookStyle(design) : undefined}>
      {place.practice && <p className="bg-ink px-5 py-2.5 text-center font-semibold text-white">Practice order. Nothing is charged.</p>}
      {design ? <GuestHead design={design} name={place.restaurant.name} line={`Table ${place.table}`} /> : <header className="bg-brand-dark px-5 py-10 text-white"><h1 className="text-3xl">{place.restaurant.name}</h1><p className="mt-1 text-lg">Table {place.table}</p></header>}
      <form className="space-y-4 px-5 pt-7" noValidate onSubmit={(e) => {
        e.preventDefault(); const mobile = normaliseMobile(phone);
        if (!name.trim()) setError('Enter your name'); else if (!/^[6-9]\d{9}$/.test(mobile)) setError('Enter a 10-digit mobile number'); else onDone(name.trim(), mobile);
      }}>
        <h2 className={design ? `text-2xl ${titleFont(design)}` : 'text-2xl'}>{waiting ? 'Who is this order for?' : 'Welcome. Who is ordering?'}</h2>
        <label className="block font-semibold">Your name<input required maxLength={80} autoComplete="name" value={name} onChange={(e) => { setName(e.target.value); setError(''); }} className="field mt-1.5 font-normal" /></label>
        <label className="block font-semibold">Mobile number<input required type="tel" inputMode="tel" maxLength={20} autoComplete="tel" value={phone} onChange={(e) => { setPhone(e.target.value); setError(''); }} className="field mt-1.5 font-normal" /></label>
        {error && <p role="alert" className="font-medium text-[#b42318]">{error}</p>}
        <button className="btn w-full">{waiting ? 'Continue' : 'See the menu'}</button>
        <p className="text-sm text-muted">{place.restaurant.name} uses these for your order and bill. <a className="link" href="/privacy" target="_blank" rel="noreferrer">Privacy</a></p>
        <button type="button" className="link min-h-11" onClick={onLook}>{waiting ? 'Back to the menu' : 'Just look at the menu'}</button>
      </form>
    </main>
  );
}

export function Rate({ onSend }: { onSend: (rating: number, comment: string) => void }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  return <div className="mt-4 border-t border-line pt-3"><p className="font-semibold">How was it? Only the restaurant sees this.</p><div className="mt-2 grid grid-cols-5 gap-2">{[1, 2, 3, 4, 5].map((n) => <button key={n} aria-label={`${n} out of 5`} aria-pressed={rating === n} onClick={() => setRating(n)} className={`min-h-11 rounded-md border-2 font-bold ${rating === n ? 'border-ink bg-soft' : 'border-line'}`}>{n}</button>)}</div>{rating > 0 && <><input aria-label="Comment" placeholder="Tell them more (optional)" maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} className="field mt-2" /><button className="btn-sm mt-2 w-full" onClick={() => onSend(rating, comment)}>Send feedback</button></>}</div>;
}
