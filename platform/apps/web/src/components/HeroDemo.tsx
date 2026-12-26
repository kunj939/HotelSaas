'use client';
import Image from 'next/image';
import { useReducer, useState } from 'react';
import { formatPaise } from '@tablebloom/shared';
import { rupees } from '@/lib/client';
import { type Cart, cartTotal, initial, lines, openOrders, type Order, reduce, type Sim, totals } from '@/lib/sim';

const CART: Cart = { 'paneer-lababdar': 1, 'garlic-naan': 2, 'sweet-lassi': 2 };
const TABLE = 12;
const STEPS = ['The guest orders from the table', 'The order is in the kitchen', 'The kitchen is cooking', 'The cashier takes payment', 'The sale is in the report'];
const VIEWS = ['Tables', 'Kitchen', 'Bill', 'Reports'] as const;

/** One order moving from the guest's phone through the restaurant's screen. The filled button is the next step. */
export function HeroDemo() {
  const [s, send] = useReducer(reduce, undefined, initial);
  const [step, setStep] = useState(0);
  const order = s.orders.find((o) => o.table === TABLE);
  const view = (['Tables', 'Kitchen', 'Kitchen', 'Bill', 'Reports'] as const)[step]!;

  const next = () => {
    if (step === 0) send({ type: 'place', table: TABLE, cart: CART, guest: 'Asha' });
    if (step === 1 || step === 2) send({ type: 'advance', no: order!.no });
    if (step === 3) { send({ type: 'advance', no: order!.no }); send({ type: 'pay', table: TABLE, mode: 'UPI' }); }
    if (step === 4) send({ type: 'reset' });
    setStep((step + 1) % 5);
  };

  return (
    <div className="md:grid md:grid-cols-[218px_minmax(0,1fr)] md:items-end">
      <section aria-label="Guest phone" className={`relative z-10 overflow-hidden rounded-[30px] border-[6px] border-ink bg-white shadow-[0_18px_40px_-16px_rgb(24_25_27/0.5)] max-md:mx-auto max-md:max-w-[290px] md:mb-[-28px] ${step === 0 ? '' : 'max-md:hidden'}`}>
        <div className="border-b border-line px-4 pt-4 pb-3"><p className="font-bold">Bloom Bistro</p><p className="text-sm text-muted">Table {TABLE}</p></div>
        <ul className="px-4">
          {lines(CART).map((l) => (
            <li key={l.id} className="flex items-center gap-3 border-b border-line py-2.5 text-sm">
              <Image src={`/dishes/${l.id}.jpg`} alt="" width={88} height={88} priority className="size-11 rounded object-cover" />
              <span className="min-w-0 flex-1 leading-tight"><span className="block font-semibold">{l.name}</span>{l.qty} × {formatPaise(l.price)}</span>
            </li>
          ))}
        </ul>
        <div className="p-4">
          <p className="mb-3 flex justify-between font-bold"><span>Total</span><span>{formatPaise(cartTotal(CART))}</span></p>
          {step === 0 ? <button onClick={next} className="btn-sm w-full">Place order</button>
            : <p className="flex min-h-11 items-center justify-center border-t-2 border-ok font-semibold text-ok">{['', 'Order accepted', 'Being prepared', 'Ready', 'Paid'][step]}</p>}
        </div>
      </section>

      <section aria-label="Restaurant screen" className={`flex flex-col overflow-hidden rounded-lg border border-ink bg-white shadow-[0_24px_60px_-30px_rgb(24_25_27/0.55)] md:-ml-9 md:h-[500px] ${step === 0 ? 'max-md:hidden' : ''}`}>
        <div className="flex h-12 shrink-0 items-stretch bg-ink pr-2 pl-3 text-sm text-white md:pl-14">
          {VIEWS.map((v) => <span key={v} className={`flex items-center border-b-[3px] px-3 font-semibold ${v === view ? 'border-brand' : 'border-transparent text-white/65'}`}>{v}</span>)}
          <span className="ml-auto self-center pr-2 text-white/65 max-sm:hidden">Bloom Bistro</span>
        </div>
        <div className="flex flex-1 flex-col p-4 md:pl-14">
          {view === 'Tables' && <Tables s={s} />}
          {view === 'Kitchen' && <div className="grid flex-1 content-start items-start gap-4 sm:grid-cols-2">{s.orders.filter((o) => o.status === 'new' || o.status === 'preparing').sort((a, b) => b.no - a.no).map((o) => <Ticket key={o.no} o={o} go={o.table === TABLE ? next : undefined} />)}</div>}
          {view === 'Bill' && <Bill pay={next} />}
          {view === 'Reports' && <Report s={s} again={next} />}
        </div>
      </section>
      <p aria-live="polite" className="mt-4 text-sm text-muted md:col-start-2 md:pl-5">Sample order, step {step + 1} of 5. {STEPS[step]}.</p>
    </div>
  );
}

function Tables({ s }: { s: Sim }) {
  return (
    <ul className="grid flex-1 grid-cols-3 grid-rows-4 gap-2 sm:gap-2.5">
      {Array.from({ length: 12 }, (_, i) => i + 1).map((t) => {
        const open = openOrders(s, t), cooking = open.some((o) => o.status !== 'served');
        return (
          <li key={t} className={`flex flex-col justify-between rounded border-l-4 p-2.5 text-sm ${!open.length ? 'border-line bg-[#f7f7f8] text-muted' : cooking ? 'border-[#d98a12] bg-[#fdf3df]' : 'border-ok bg-[#e6f4ee]'}`}>
            <span className="text-base font-bold text-ink">{t}</span>
            <span className="flex flex-wrap justify-between gap-x-2"><span>{!open.length ? 'Free' : cooking ? 'Cooking' : 'Served'}</span>{open.length > 0 && <b>{formatPaise(open.reduce((n, o) => n + cartTotal(o.cart), 0))}</b>}</span>
          </li>
        );
      })}
    </ul>
  );
}

function Ticket({ o, go }: { o: Order; go?: () => void }) {
  return (
    <div className={`border border-ink/30 bg-white ${go ? 'border-t-[6px] border-t-brand' : 'border-t-[6px] border-t-ink/30'}`}>
      <p className="flex items-baseline justify-between px-3.5 pt-3"><b className="text-lg">Table {o.table}</b><span className="text-sm text-muted">KOT {o.no}</span></p>
      <ul className="px-3.5 py-2.5">{lines(o.cart).map((l) => <li key={l.id} className="flex gap-2.5 border-t border-dashed border-ink/25 py-2 leading-tight"><b className="w-4">{l.qty}</b><span>{l.name}<span className="block text-sm text-muted">{l.station}</span></span></li>)}</ul>
      {go ? <div className="px-3.5 pb-3.5"><button onClick={go} className="btn-sm w-full">{o.status === 'new' ? 'Start cooking' : 'Mark ready'}</button></div> : <p className="border-t border-line px-3.5 py-3 text-sm font-semibold">Cooking</p>}
    </div>
  );
}

function Bill({ pay }: { pay: () => void }) {
  const t = totals(cartTotal(CART));
  const row = (a: string, b: number) => <p className="flex justify-between"><span>{a}</span><span>{rupees(b)}</span></p>;
  return (
    <div className="mx-auto flex w-full max-w-[330px] flex-1 flex-col justify-between gap-4">
      <div className="border-x border-t border-line bg-white px-5 py-4 font-mono text-[13px] leading-relaxed shadow-sm">
        <p className="text-center text-base font-bold">Bloom Bistro</p>
        <p className="mb-2 flex justify-between border-b border-dashed border-ink pb-2"><span>Bill 120</span><span>Table {TABLE}</span></p>
        {lines(CART).map((l) => <p key={l.id} className="flex justify-between"><span>{l.qty} {l.name}</span><span>{formatPaise(l.amount)}</span></p>)}
        <div className="mt-2 border-t border-dashed border-ink pt-2">{row('Subtotal', t.subtotal)}{row('CGST 2.5%', t.cgst)}{row('SGST 2.5%', t.sgst)}{t.roundOff !== 0 && row('Round off', t.roundOff)}</div>
        <p className="mt-2 flex justify-between border-t border-dashed border-ink pt-2 text-lg font-bold"><span>Total</span><span>{formatPaise(t.total)}</span></p>
      </div>
      <button onClick={pay} className="btn w-full">Record UPI payment, {formatPaise(t.total)}</button>
    </div>
  );
}

function Report({ s, again }: { s: Sim; again: () => void }) {
  return (
    <div className="flex flex-1 flex-col">
      <p className="text-sm text-muted">Collected today</p>
      <p className="text-4xl font-extrabold tracking-tight">{formatPaise(s.bills.reduce((n, b) => n + b.total, 0))}</p>
      <ul className="mt-5 border-t border-ink">
        {[...s.bills].reverse().map((b, i) => <li key={b.no} className={`flex justify-between border-b border-line py-3 ${i === 0 ? 'font-bold' : ''}`}><span>Bill {b.no}, table {b.table}, {b.mode}</span><span>{formatPaise(b.total)}</span></li>)}
      </ul>
      <button onClick={again} className="btn-sm-line mt-6 self-start">Start again</button>
    </div>
  );
}
