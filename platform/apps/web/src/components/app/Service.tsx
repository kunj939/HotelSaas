'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { billTotals, can, normaliseMobile, PAY_MODES, type PayMode } from '@tablebloom/shared';
import { type Check, clock, describe, type Invoice, type LiveOrder, type LiveTable, type MenuItem, newOperation, type OrderItem, request, RequestError, rupees, toPaise, whatsappBill } from '@/lib/client';
import { FoodMark } from '../FoodMark';
import { Empty, Field, Modal, Page, useAction, useApp } from './kit';
import { KotSlip, Receipt } from './slips';

type Seat = { tableId?: string; checkId?: string; channel: Check['channel']; title: string };
export const placeOf = (c?: Check) => (!c ? 'Order' : c.tableName ? `Table ${c.tableName}` : `${c.channel === 'delivery' ? 'Delivery' : 'Takeaway'}${c.guestName ? `, ${c.guestName}` : ''}`);
const activeItems = (orders: LiveOrder[]) => orders.filter((o) => o.status === 'accepted').flatMap((o) => o.items).filter((i) => i.status !== 'cancelled');
const sum = (items: OrderItem[]) => items.reduce((n, i) => n + i.quantity * i.unitPaise, 0);
const ASSIST = { waiter: 'Wants a waiter', water: 'Wants water', bill: 'Wants the bill' };

function stateOf(orders: LiveOrder[]): [string, string] {
  const items = activeItems(orders);
  if (orders.some((o) => o.status === 'pending')) return ['Guest order waiting', 'border-brand bg-[#fdece6]'];
  if (items.some((i) => i.status === 'ready')) return ['Ready to serve', 'border-ok bg-[#e6f4ee]'];
  if (items.some((i) => i.status !== 'served')) return ['In the kitchen', 'border-[#d98a12] bg-[#fdf5e6]'];
  return ['Served', 'border-ink/40 bg-white'];
}

export function Floor() {
  const { live } = useApp();
  const [seat, setSeat] = useState<Seat | null>(null);
  if (!live) return <Page title="Tables"><p>Loading tables</p></Page>;
  if (seat) return <Pos key={seat.checkId ?? seat.tableId ?? seat.channel} seat={seat} back={() => setSeat(null)} />;
  const open = live.checks.filter((c) => c.status === 'open');
  const ordersOf = (id: string) => live.orders.filter((o) => o.checkId === id);
  const pending = live.orders.filter((o) => o.status === 'pending');
  const counter = open.filter((c) => !c.tableId);
  const calls = live.tables.filter((t) => t.assist);
  const minutes = (iso: string) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  const button = (key: string, title: string, check: Check | undefined, go: Seat, assist?: string) => {
    const orders = check ? ordersOf(check.id) : [];
    const [label, tone] = check ? stateOf(orders) : ['Free', 'border-line bg-white'];
    return (
      <button key={key} onClick={() => setSeat(go)} className={`flex min-h-32 flex-col rounded-lg border-2 p-3.5 text-left hover:border-ink ${tone}`}>
        <span className="text-lg font-bold">{title}</span>
        <span className="text-sm font-medium">{assist ?? label}</span>
        {check && <span className="mt-auto flex w-full justify-between pt-2 font-semibold"><span>{rupees(sum(activeItems(orders)))}</span><span className="font-normal text-muted">{minutes(check.openedAt)} min</span></span>}
      </button>
    );
  };
  return (
    <Page title="Tables" action={<div className="flex gap-2"><button className="btn-sm-line" onClick={() => setSeat({ channel: 'takeaway', title: 'New takeaway' })}>New takeaway</button><button className="btn-sm-line" onClick={() => setSeat({ channel: 'delivery', title: 'New delivery' })}>New delivery</button></div>}>
      {pending.length > 0 && <section aria-label="Guest orders" className="mb-7 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{pending.map((o) => <Pending key={o.id} o={o} place={placeOf(live.checks.find((c) => c.id === o.checkId))} />)}</section>}
      {calls.length > 0 && <section aria-label="Guest requests" className="mb-7 flex flex-wrap gap-3">{calls.map((t) => <Call key={t.id} t={t} />)}</section>}
      {counter.length > 0 && <section className="mb-7"><h2 className="mb-3 text-lg">Takeaway and delivery</h2><div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{counter.map((c) => button(c.id, placeOf(c), c, { checkId: c.id, channel: c.channel, title: placeOf(c) }))}</div></section>}
      {[...new Set(live.tables.map((t) => t.floor))].map((f) => (
        <section key={f} className="mb-7"><h2 className="mb-3 text-lg">{f}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
            {live.tables.filter((t) => t.floor === f).map((t) => { const c = open.find((x) => x.tableId === t.id); return button(t.id, `Table ${t.name}`, c, { tableId: t.id, channel: 'dine_in', title: `Table ${t.name}` }, t.assist ? ASSIST[t.assist] : undefined); })}
          </div>
        </section>
      ))}
      {!live.tables.length && <Empty>No tables yet. A manager can add them under Tables and QR.</Empty>}
    </Page>
  );
}

function Call({ t }: { t: LiveTable }) {
  const { base, refresh } = useApp();
  const { busy, act } = useAction();
  return <p className="flex items-center gap-4 rounded-lg border-2 border-[#d98a12] bg-[#fdf5e6] py-2 pr-2 pl-4 font-semibold">Table {t.name}: {ASSIST[t.assist!].toLowerCase()}<button disabled={busy} className="btn-sm-line" onClick={() => act(async () => { await request(`${base}/tables/${t.id}/assisted`, {}); await refresh(); })}>Done</button></p>;
}

function Pending({ o, place }: { o: LiveOrder; place: string }) {
  const { base, refresh } = useApp();
  const { busy, act } = useAction();
  const decide = (accept: boolean) => act(async () => { await request(`${base}/orders/${o.id}/decide`, { accept }); await refresh(); });
  return (
    <div className="rounded-lg border-2 border-brand bg-[#fdece6] p-4">
      <p className="flex justify-between font-bold"><span>{place} ordered by phone</span><span>{clock(o.createdAt)}</span></p>
      <ul className="my-2">{o.items.map((i) => <li key={i.id}>{i.quantity} × {describe(i)}</li>)}</ul>
      {o.note && <p className="mb-2 font-semibold">Note: {o.note}</p>}
      <div className="flex gap-2"><button disabled={busy} onClick={() => decide(true)} className="btn-sm flex-1">Accept</button><button disabled={busy} onClick={() => decide(false)} className="btn-sm-line">Reject</button></div>
    </div>
  );
}

interface CartLine { itemId: string; name: string; variant: string; addons: string[]; unit: number; quantity: number }
interface Draft { operationId: string; lines: CartLine[]; note: string; guest: { name: string; phone: string; address: string } }
const fresh = (): Draft => ({ operationId: newOperation(), lines: [], note: '', guest: { name: '', phone: '', address: '' } });

function Pos({ seat, back }: { seat: Seat; back: () => void }) {
  const { base, live, refresh, menu, print, say } = useApp();
  const { busy, act } = useAction();
  const key = `tb-draft:${base}:${seat.checkId ?? seat.tableId ?? seat.channel}`;
  // The draft and its operation ID survive a closed browser, so resending after a lost reply cannot create a second order.
  const [draft, setDraft] = useState<Draft>(() => { try { return JSON.parse(localStorage.getItem(key) ?? '') as Draft; } catch { return fresh(); } });
  useEffect(() => { try { if (draft.lines.length) localStorage.setItem(key, JSON.stringify(draft)); else localStorage.removeItem(key); } catch { /* storage is optional */ } }, [draft, key]);
  const [checkId, setCheckId] = useState(seat.checkId);
  const [cat, setCat] = useState('');
  const [find, setFind] = useState('');
  const [pick, setPick] = useState<MenuItem | null>(null);
  const [panel, setPanel] = useState<'bill' | 'move' | null>(null);
  const [cancel, setCancel] = useState<OrderItem | null>(null);
  const [done, setDone] = useState<Invoice | null>(null);
  const search = useRef<HTMLInputElement>(null), bill = useRef<HTMLElement>(null);

  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === '/' && !(e.target as HTMLElement).closest('input,select,textarea,dialog')) { e.preventDefault(); search.current?.focus(); } };
    document.addEventListener('keydown', on); return () => document.removeEventListener('keydown', on);
  }, []);

  const check = live?.checks.find((c) => c.status === 'open' && (seat.tableId ? c.tableId === seat.tableId : c.id === checkId));
  const orders = live?.orders.filter((o) => o.checkId === check?.id) ?? [];
  const items = activeItems(orders);
  const shown = useMemo(() => { const q = find.trim().toLowerCase(); return menu.items.filter((i) => (q ? i.name.toLowerCase().includes(q) : !cat || i.categoryId === cat)); }, [menu, find, cat]);
  const add = (i: MenuItem, variant = '', addons: string[] = []) => {
    const unit = (i.variants.find((v) => v.name === variant)?.pricePaise ?? i.pricePaise) + i.addons.filter((a) => addons.includes(a.name)).reduce((n, a) => n + a.pricePaise, 0);
    setDraft((d) => {
      const at = d.lines.findIndex((l) => l.itemId === i.id && l.variant === variant && l.addons.join() === addons.join());
      return { ...d, lines: at < 0 ? [...d.lines, { itemId: i.id, name: i.name, variant, addons, unit, quantity: 1 }] : d.lines.map((l, n) => (n === at ? { ...l, quantity: Math.min(50, l.quantity + 1) } : l)) };
    });
  };
  const change = (n: number, by: number) => setDraft((d) => ({ ...d, lines: d.lines.map((l, i) => (i === n ? { ...l, quantity: Math.min(50, l.quantity + by) } : l)).filter((l) => l.quantity > 0) }));
  const draftTotal = draft.lines.reduce((n, l) => n + l.unit * l.quantity, 0);
  const send = () => act(async () => {
    let o: { checkId: string; kotNo: number };
    try { o = await request(`${base}/orders`, {
      operationId: draft.operationId, checkId: check && !seat.tableId ? check.id : undefined, tableId: seat.tableId, channel: seat.channel, note: draft.note,
      guest: seat.channel === 'dine_in' ? undefined : draft.guest, lines: draft.lines.map(({ itemId, quantity, variant, addons }) => ({ itemId, quantity, variant, addons })),
    }); } catch (e) {
      if (e instanceof RequestError && e.fields.orderId) { setDraft((d) => ({ ...d, operationId: newOperation() })); await refresh(); }
      throw e;
    }
    setCheckId(o.checkId); setDraft(fresh()); say(`KOT ${o.kotNo} sent to the kitchen`); await refresh();
  });

  if (done) {
    return <Page title={`Bill ${done.number}`} action={<div className="flex gap-2"><button className="btn-sm" onClick={() => print(<Receipt v={done} />)}>Print bill</button><a className="btn-sm-line" href={whatsappBill(done)} target="_blank" rel="noreferrer">Send on WhatsApp</a><button className="btn-sm-line" onClick={back}>Back to tables</button></div>}>
      <p className="mb-5 text-lg font-semibold text-ok">Payment of {rupees(done.total)} recorded.</p><div className="slip-preview"><Receipt v={done} /></div></Page>;
  }
  return (
    <div className="grid lg:h-[calc(100dvh-var(--bar))] lg:grid-cols-[170px_minmax(0,1fr)_370px]">
      <nav aria-label="Categories" className="flex gap-1 overflow-x-auto border-line p-3 lg:flex-col lg:border-r">
        <button onClick={back} className="btn-sm-line mb-1 shrink-0">All tables</button>
        {[{ id: '', name: 'All dishes' }, ...menu.categories].map((c) => <button key={c.id} aria-pressed={cat === c.id && !find} onClick={() => { setCat(c.id); setFind(''); }} className={`min-h-11 shrink-0 rounded-md px-3 text-left font-medium ${cat === c.id && !find ? 'bg-ink text-white' : 'hover:bg-soft'}`}>{c.name}</button>)}
      </nav>
      <section aria-label="Dishes" className="overflow-y-auto p-3">
        <input ref={search} value={find} onChange={(e) => setFind(e.target.value)} aria-label="Search dishes" placeholder="Search dishes (press /)" className="field mb-3" />
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-4">
          {shown.map((i) => (
            <button key={i.id} disabled={!i.available} onClick={() => (i.variants.length || i.addons.length ? setPick(i) : add(i))} className="flex min-h-24 flex-col justify-between rounded-lg border border-line bg-white p-3 text-left hover:border-ink disabled:opacity-50">
              <span className="font-semibold leading-snug"><FoodMark type={i.foodType} /> {i.name}</span>
              <span className="text-lg font-bold">{i.available ? rupees(i.variants[0]?.pricePaise ?? i.pricePaise) : 'Sold out'}</span>
            </button>
          ))}
        </div>
        {!shown.length && <Empty>No dish found.</Empty>}
        {(draft.lines.length > 0 || items.length > 0) && <button className="btn sticky bottom-3 mt-3 w-full shadow-lg lg:hidden" onClick={() => bill.current?.scrollIntoView()}>View order{draft.lines.length > 0 && `, ${draft.lines.reduce((n, l) => n + l.quantity, 0)} not sent`}</button>}
      </section>
      <aside ref={bill} aria-label="Current order" className="scroll-mt-[var(--bar)] flex flex-col border-line bg-white lg:overflow-y-auto lg:border-l">
        <div className="flex items-center justify-between border-b border-line px-4 py-3"><h1 className="text-xl">{check ? placeOf(check) : seat.title}</h1>{check?.channel === 'dine_in' && <button className="btn-sm-line" onClick={() => setPanel('move')}>Move or merge</button>}</div>
        <div className="flex-1 px-4 py-2">
          {orders.map((o) => (
            <div key={o.id} className="border-b border-line py-2.5">
              <p className="flex items-center justify-between text-sm text-muted"><span>KOT {o.kotNo}, {clock(o.createdAt)}, {o.source === 'qr' ? 'guest phone' : o.by}</span>{o.status === 'accepted' && <button className="link min-h-9 px-1" onClick={() => print(<KotSlip no={o.kotNo} place={placeOf(check)} at={o.createdAt} note={o.note} items={o.items} />)}>Print KOT</button>}</p>
              {o.items.map((i) => (
                <div key={i.id} className={`flex items-center justify-between gap-2 py-1 ${i.status === 'cancelled' ? 'text-muted line-through' : ''}`}>
                  <span>{i.quantity} × {describe(i)}</span><span className="flex shrink-0 items-center gap-2"><span className="text-sm capitalize text-muted">{o.status === 'pending' ? 'waiting' : i.status}</span>{i.status !== 'cancelled' && <button aria-label={`Cancel ${i.name}`} onClick={() => setCancel(i)} className="size-9 rounded-md text-lg hover:bg-soft">×</button>}</span>
                </div>
              ))}
              {o.status === 'accepted' && o.items.some((i) => i.status === 'ready') && <button disabled={busy} className="btn-sm-line mt-1 w-full" onClick={() => act(async () => { await request(`${base}/orders/${o.id}/advance`, { to: 'served' }); await refresh(); })}>Mark served</button>}
            </div>
          ))}
          {draft.lines.length > 0 && <h2 className="pt-3 text-base">New items</h2>}
          {draft.lines.map((l, n) => (
            <div key={n} className="flex items-center justify-between gap-2 py-1.5"><span className="min-w-0"><span className="block">{describe(l)}</span><span className="text-sm text-muted">{rupees(l.unit * l.quantity)}</span></span>
              <span className="flex shrink-0 items-center rounded-md border border-ink/25"><button aria-label={`Remove one ${l.name}`} onClick={() => change(n, -1)} className="size-11 text-xl">−</button><b className="w-6 text-center">{l.quantity}</b><button aria-label={`Add one ${l.name}`} onClick={() => change(n, 1)} className="size-11 text-xl">+</button></span></div>
          ))}
          {!orders.length && !draft.lines.length && <p className="py-8 text-center text-muted">Tap a dish to add it.</p>}
          {draft.lines.length > 0 && <div className="space-y-2.5 py-3">
            <input aria-label="Note for the kitchen" placeholder="Note for the kitchen" maxLength={300} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} className="field" />
            {seat.channel !== 'dine_in' && !check && (['name', 'phone', ...(seat.channel === 'delivery' ? ['address'] : [])] as (keyof Draft['guest'])[]).map((f) => <input key={f} aria-label={`Guest ${f}`} placeholder={`Guest ${f}`} value={draft.guest[f]} onChange={(e) => setDraft({ ...draft, guest: { ...draft.guest, [f]: e.target.value } })} className="field" />)}
          </div>}
        </div>
        <div className="sticky bottom-0 space-y-2 border-t border-line bg-white p-4">
          {draft.lines.length > 0
            ? <button disabled={busy} onClick={send} className="btn w-full">{busy ? 'Sending' : `Send to kitchen, ${rupees(draftTotal)}`}</button>
            : <BillButton total={sum(items)} disabled={!items.length || orders.some((o) => o.status === 'pending')} onClick={() => setPanel('bill')} />}
        </div>
      </aside>
      {pick && <Choose item={pick} onClose={() => setPick(null)} onAdd={(v, a) => { add(pick, v, a); setPick(null); }} />}
      {panel === 'bill' && check && <Settle check={check} subtotal={sum(items)} onClose={() => setPanel(null)} onDone={(v) => { setPanel(null); setDone(v); void refresh(); }} />}
      {panel === 'move' && check && live && <Modal title="Move or merge" onClose={() => setPanel(null)}><p className="mb-4 text-muted">Choose a free table to move there, or an occupied table to join its bill.</p>
        <div className="grid grid-cols-3 gap-2">{live.tables.filter((t) => t.id !== check.tableId).map((t) => { const used = live.checks.some((c) => c.tableId === t.id && c.status === 'open'); return <button key={t.id} disabled={busy} className="btn-sm-line flex-col py-2" onClick={() => act(async () => { await request(`${base}/checks/${check.id}/move`, { tableId: t.id }); await refresh(); say(used ? 'Bills merged' : 'Table moved'); back(); })}>{t.name}<span className="font-normal text-muted">{used ? 'Merge' : 'Free'}</span></button>; })}</div></Modal>}
      {cancel && <Modal title={`Cancel ${cancel.name}`} onClose={() => setCancel(null)}><form onSubmit={(e) => { e.preventDefault(); const reason = String(new FormData(e.currentTarget).get('reason')); void act(async () => { await request(`${base}/items/${cancel.id}/cancel`, { reason }); await refresh(); setCancel(null); }); }} className="space-y-4"><Field label="Reason"><input name="reason" required maxLength={200} className="field" /></Field><button disabled={busy} className="btn w-full">Cancel this dish</button></form></Modal>}
    </div>
  );
}

function BillButton({ total, disabled, onClick }: { total: number; disabled: boolean; onClick: () => void }) {
  const { role, settings } = useApp();
  if (!can(role, 'bill')) return <p className="flex justify-between text-lg font-bold"><span>Subtotal</span><span>{rupees(total)}</span></p>;
  return <button disabled={disabled} onClick={onClick} className="btn w-full">Bill {rupees(billTotals(total, 0, settings.taxBp).total)}</button>;
}

export function Choose({ item, onClose, onAdd }: { item: MenuItem; onClose: () => void; onAdd: (variant: string, addons: string[]) => void }) {
  const [variant, setVariant] = useState(item.variants[0]?.name ?? '');
  const [addons, setAddons] = useState<string[]>([]);
  const row = 'flex min-h-12 items-center justify-between gap-4 border-b border-line';
  return (
    <Modal title={item.name} onClose={onClose}>
      {item.variants.length > 0 && <fieldset><legend className="font-semibold">Size</legend>{item.variants.map((v) => <label key={v.name} className={row}><span className="flex items-center gap-3"><input type="radio" name="variant" checked={variant === v.name} onChange={() => setVariant(v.name)} className="size-5 accent-brand-dark" />{v.name}</span>{rupees(v.pricePaise)}</label>)}</fieldset>}
      {item.addons.length > 0 && <fieldset className="mt-4"><legend className="font-semibold">Add-ons</legend>{item.addons.map((a) => <label key={a.name} className={row}><span className="flex items-center gap-3"><input type="checkbox" checked={addons.includes(a.name)} onChange={(e) => setAddons(e.target.checked ? [...addons, a.name] : addons.filter((x) => x !== a.name))} className="size-5 accent-brand-dark" />{a.name}</span>{rupees(a.pricePaise)}</label>)}</fieldset>}
      <button className="btn mt-5 w-full" onClick={() => onAdd(variant, item.addons.map((a) => a.name).filter((a) => addons.includes(a)))}>Add</button>
    </Modal>
  );
}

function Settle({ check, subtotal, onClose, onDone }: { check: Check; subtotal: number; onClose: () => void; onDone: (v: Invoice) => void }) {
  const { base, settings } = useApp();
  const { busy, act } = useAction();
  const operationId = useRef(newOperation());
  const [discount, setDiscount] = useState('');
  const [mode, setMode] = useState<PayMode | 'split'>('cash');
  const [split, setSplit] = useState<Record<PayMode, string>>({ cash: '', upi: '', card: '' });
  const [guest, setGuest] = useState({ name: check.guestName ?? '', phone: check.guestPhone ?? '' });
  const [received, setReceived] = useState('');
  const off = discount.trim() === '' ? 0 : toPaise(discount);
  const valid = off !== null && off <= subtotal;
  const phone = normaliseMobile(guest.phone), canEarn = settings.loyaltyBp > 0 && /^[6-9]\d{9}$/.test(phone);
  const [found, setFound] = useState<{ phone: string; points: number } | null>(null);
  const [use, setUse] = useState(false);
  useEffect(() => {
    setUse(false);
    if (!canEarn) return;
    let gone = false;
    void request<{ points: number }>(`${base}/loyalty/balance?phone=${phone}`).then((r) => { if (!gone) setFound({ phone, points: r.points }); }, () => { /* the bill works without points */ });
    return () => { gone = true; };
  }, [base, phone, canEarn]);
  const available = canEarn && found?.phone === phone ? Math.min(found.points, Math.floor((subtotal - (valid ? off : 0)) / 100)) : 0;
  const points = use ? available : 0;
  const t = billTotals(subtotal, (valid ? off : 0) + points * 100, settings.taxBp);
  const parts = PAY_MODES.map((m) => ({ mode: m, amountPaise: split[m].trim() ? toPaise(split[m]) : 0 }));
  const left = t.total - parts.reduce((n, p) => n + (p.amountPaise ?? 0), 0);
  const splitOk = left === 0 && parts.every((p) => p.amountPaise !== null);
  const cash = toPaise(received);
  const line = (a: string, b: number) => <div className="flex justify-between"><dt>{a}</dt><dd>{rupees(b)}</dd></div>;
  const pay = () => act(async () => {
    const payments = t.total === 0 ? [] : mode === 'split' ? parts.filter((p) => p.amountPaise) : [{ mode, amountPaise: t.total }];
    const r = await request<{ invoice: Invoice }>(`${base}/checks/${check.id}/settle`, { operationId: operationId.current, discountPaise: off, points, expectedTotalPaise: t.total, payments, guest });
    onDone(r.invoice);
  });
  return (
    <Modal title={`Bill for ${placeOf(check)}`} onClose={onClose}>
      <Field label="Discount in rupees"><input inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} className="field" aria-invalid={!valid || undefined} /></Field>
      {!valid && <p className="mt-1 text-sm font-medium text-[#b42318]">Enter an amount up to {rupees(subtotal)}</p>}
      <dl className="my-4 space-y-1">{line('Subtotal', t.subtotal)}{t.discount > 0 && line('Discount', -t.discount)}{line(`CGST ${settings.taxBp / 200}%`, t.cgst)}{line(`SGST ${settings.taxBp / 200}%`, t.sgst)}{t.roundOff !== 0 && line('Round off', t.roundOff)}<div className="flex justify-between border-t border-line pt-2 text-2xl font-bold"><dt>Total</dt><dd>{rupees(t.total)}</dd></div></dl>
      <fieldset><legend className="font-semibold">Paid by</legend><div className="mt-1.5 grid grid-cols-4 gap-2">{([...PAY_MODES, 'split'] as const).map((m) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`min-h-12 rounded-md border-2 font-semibold capitalize ${mode === m ? 'border-ink bg-soft' : 'border-line'}`}>{m === 'upi' ? 'UPI' : m}</button>)}</div></fieldset>
      {mode === 'cash' && <div className="mt-3"><Field label="Cash received (optional)"><input inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} className="field" /></Field>{cash !== null && cash >= t.total && <p className="mt-2 text-lg font-bold">Return {rupees(cash - t.total)}</p>}</div>}
      {mode === 'split' && <div className="mt-3 grid grid-cols-3 gap-2">{PAY_MODES.map((m) => <Field key={m} label={m === 'upi' ? 'UPI' : m === 'cash' ? 'Cash' : 'Card'}><input inputMode="decimal" value={split[m]} onChange={(e) => setSplit({ ...split, [m]: e.target.value })} className="field" /></Field>)}<p className="col-span-3 font-semibold">{left === 0 ? 'Payments match the bill' : left > 0 ? `${rupees(left)} still to add` : `${rupees(-left)} too much`}</p></div>}
      <div className="mt-4 grid grid-cols-2 gap-2"><Field label="Guest name"><input value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} className="field" /></Field><Field label="Mobile (optional)"><input type="tel" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} className="field" /></Field></div>
      {available > 0 && <label className="mt-3 flex min-h-12 items-center gap-3 rounded-md border-2 border-line px-3 font-semibold"><input type="checkbox" checked={use} onChange={(e) => setUse(e.target.checked)} className="size-5 accent-brand-dark" />Use {available} points for {rupees(available * 100)} off</label>}
      <button disabled={busy || !valid || (mode === 'split' && t.total > 0 && !splitOk)} onClick={pay} className="btn mt-5 w-full">{busy ? 'Saving' : `Record ${rupees(t.total)}`}</button>
      <p className="mt-2 text-sm text-muted">Collect UPI and card payments on your own machine or app first. This records them.</p>
    </Modal>
  );
}

export function Kitchen() {
  const { live, base, refresh, print, menu } = useApp();
  const { busy, act } = useAction();
  const [station, setStation] = useState('');
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 15_000); return () => clearInterval(t); }, []);
  if (!live) return <Page title="Kitchen"><p>Loading tickets</p></Page>;
  const stations = [...new Set([...menu.items.map((i) => i.station), ...live.orders.flatMap((o) => o.items.map((i) => i.station))])].sort();
  const tickets = live.orders.filter((o) => o.status === 'accepted').map((o) => ({ ...o, items: o.items.filter((i) => ['new', 'preparing', 'ready'].includes(i.status) && (!station || i.station === station)) })).filter((o) => o.items.length);
  const go = (o: LiveOrder, to: string) => act(async () => { await request(`${base}/orders/${o.id}/advance`, { to, station: station || null }); await refresh(); });
  return (
    <Page title="Kitchen" action={<div className="flex gap-2"><select aria-label="Station" value={station} onChange={(e) => setStation(e.target.value)} className="field w-auto"><option value="">All stations</option>{stations.map((s) => <option key={s}>{s}</option>)}</select><button className="btn-sm-line" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>Full screen</button></div>}>
      {tickets.length ? <ul className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{tickets.map((o) => {
        const min = Math.max(0, Math.floor((Date.now() - Date.parse(o.createdAt)) / 60_000)), late = min >= 15;
        const next = o.items.some((i) => i.status === 'new') ? 'preparing' : o.items.some((i) => i.status === 'preparing') ? 'ready' : 'served';
        const place = placeOf(live.checks.find((c) => c.id === o.checkId));
        return (
          <li key={o.id} className={`rounded-lg border-2 bg-white p-4 ${late ? 'border-[#b42318]' : 'border-ink'}`}>
            <p className="flex justify-between text-xl font-bold"><span>{place}</span><span>KOT {o.kotNo}</span></p>
            <p className={`flex justify-between ${late ? 'font-bold text-[#b42318]' : 'text-muted'}`}><span>{o.source === 'qr' ? 'Guest phone' : o.by}</span><span>{min} min{late ? ', late' : ''}</span></p>
            <ul className="my-3 border-t border-line pt-2 text-lg">{o.items.map((i) => <li key={i.id} className="flex justify-between gap-3 py-1"><span><b>{i.quantity} ×</b> {describe(i)}</span><span className="text-sm capitalize text-muted">{i.status}</span></li>)}</ul>
            {o.note && <p className="mb-3 rounded bg-soft p-2 font-semibold">{o.note}</p>}
            <div className="flex gap-2"><button disabled={busy} onClick={() => go(o, next)} className="btn-sm min-h-12! flex-1">{{ preparing: 'Start cooking', ready: 'Mark ready', served: 'Mark served' }[next]}</button><button className="btn-sm-line" onClick={() => print(<KotSlip copy no={o.kotNo} place={place} at={o.createdAt} note={o.note} items={o.items} />)}>Reprint</button></div>
          </li>
        );
      })}</ul> : <Empty>No tickets waiting{station ? ` at ${station}` : ''}.</Empty>}
    </Page>
  );
}
