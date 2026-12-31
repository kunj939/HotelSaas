'use client';
import Image from 'next/image';
import Link from 'next/link';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { formatPaise } from '@tablebloom/shared';
import { cartTotal, lines, totals } from '@/lib/sim';
import { CART, Floor, PlayLink, SalesView, STATES, Ticket } from './Hero';
import { Icon } from './Icon';
import { Tagline } from './Logo';

const DUE = totals(cartTotal(CART));
const PARTS: [string, string, () => ReactNode][] = [
  ['Order', 'A guest orders by phone, or your staff take the order at the table.', OrderSheet],
  ['Tables', 'The table shows what it is waiting for.', () => <div className="h-full bg-surface p-5"><Floor s={STATES[3]!} /></div>],
  ['Kitchen', 'The ticket prints in the kitchen.', KitchenSheet],
  ['Bill', 'The same dishes are already added up, with GST.', BillSheet],
  ['Sales', 'The payment is in today’s sales straight away.', () => <div className="h-full bg-surface p-5"><SalesView s={STATES[6]!} /></div>],
];
const part = (p: number, from: number, to: number) => { const t = Math.min(1, Math.max(0, (p - from) / (to - from))); return t * t * (3 - 2 * t); };

/**
 * The opening of the home page. Scrolling moves a camera: through a dark dining room, past the headline that stands
 * in it, to the counter screen, which then comes apart. The layers and their movement are in globals.css (.scene).
 * Without JavaScript, or with reduced motion, it is two still pictures one after the other.
 */
export function Scene({ price, days }: { price: string; days: number }) {
  const root = useRef<HTMLElement>(null), stage = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(-1);

  useEffect(() => {
    const el = root.current!, view = stage.current!, still = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0, now = -1;
    const draw = () => {
      frame = 0;
      const box = el.getBoundingClientRect(), goal = Math.min(1, Math.max(0, -box.top / (box.height - innerHeight)));
      // Eases towards the scroll position, so a mouse wheel does not make the camera jump.
      now = now < 0 || Math.abs(goal - now) < 0.0004 ? goal : now + (goal - now) * 0.16;
      const set = (k: string, v: number) => view.style.setProperty(k, v.toFixed(4));
      set('--walk', part(now, 0, 0.36)); set('--soft', part(now, 0.05, 0.3)); set('--copy', 1 - part(now, 0.05, 0.16));
      set('--come', part(now, 0.24, 0.42)); set('--tilt', part(now, 0.38, 0.54)); set('--open', part(now, 0.42, 0.62));
      view.dataset.act = now < 0.27 ? 'room' : 'screen';
      setActive(now < 0.54 ? -1 : Math.min(PARTS.length - 1, Math.floor((now - 0.54) / 0.088)));
      if (now !== goal) frame = requestAnimationFrame(draw);
    };
    const ask = () => { frame ||= requestAnimationFrame(draw); };
    const start = () => {
      removeEventListener('scroll', ask); removeEventListener('resize', ask); cancelAnimationFrame(frame); frame = 0;
      el.classList.toggle('moving', !still.matches);
      if (still.matches) { view.removeAttribute('style'); delete view.dataset.act; setActive(-1); return; }
      addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); now = -1; ask();
    };
    start(); still.addEventListener('change', start);
    return () => { still.removeEventListener('change', start); removeEventListener('scroll', ask); removeEventListener('resize', ask); cancelAnimationFrame(frame); };
  }, []);

  const photo = (name: string, className = '', first = false) => <Image src={`/scene/${name}.webp`} alt="" fill priority={first} sizes="max(100vw, 145vh)" className={className} />;
  return (
    <section ref={root} id="scene" aria-label="Introduction" className="scene">
      <div ref={stage} className="scene-stage">
        <div className="scene-room">
          <div aria-hidden="true" className="scene-plate scene-back">{photo('room', '', true)}{photo('room-soft', 'scene-soft')}</div>
          <div className="scene-type"><h1>Your <span className="scene-line">restaurant.</span> <span className="scene-sync">In perfect <span className="scene-line">sync.</span></span></h1></div>
          <div aria-hidden="true" className="scene-plate scene-front">{photo('front', '', true)}{photo('front-soft', 'scene-soft')}<i className="scene-glow left-[7%] top-[48.8%]" /><i className="scene-glow left-[49.7%] top-[54%]" /><i className="scene-glow left-[86.1%] top-[62.4%]" /></div>
          <div aria-hidden="true" className="scene-shade" />
          <div className="scene-copy"><div className="wrap flex flex-wrap items-end justify-between gap-x-12 gap-y-5">
            <div><Tagline className="scene-tagline text-lg sm:text-xl" /><p className="mt-2 max-w-[42ch] text-[17px] leading-relaxed text-white/80 sm:text-xl sm:leading-relaxed">Manage billing, orders, kitchen and inventory from one simple platform.</p></div>
            <div className="max-md:w-full"><div className="flex gap-3 max-sm:gap-2 max-sm:[&>*]:flex-1 max-sm:[&>*]:gap-1.5 max-sm:[&>*]:px-2 max-sm:[&>*]:text-[15px]"><Link href="/demo" className="btn whitespace-nowrap">Book a free demo</Link><PlayLink className="btn border border-white/45 bg-transparent! whitespace-nowrap hover:border-white">See how it works</PlayLink></div>
              <p className="mt-4 text-[15px] text-white/80 sm:text-base">{days} days free for every new restaurant. <span className="sm:block">Then from {price}/month per outlet.</span></p></div>
          </div></div>
        </div>

        <div className="scene-screen">
          <div className="wrap scene-grid">
            <div className="scene-words">
              <h2 className="h2 text-white">One order moves through every screen.</h2>
              <ol className="scene-list">{PARTS.map(([name, text], i) => <li key={name} data-on={active === i || undefined}><b className="font-display text-xl font-bold">{name}</b><p>{text}</p></li>)}</ol>
            </div>
            <div aria-hidden="true" inert className="day scene-view"><div className="scene-stack" data-focus={active >= 0 || undefined}>
              <div className="scene-base" />
              {[0, 1, 2, 3].map((n) => <i key={n} className={`scene-rod scene-rod-${n}`} />)}
              {PARTS.map(([name, , Sheet], i) => <div key={name} className="scene-sheet" data-on={active === i || undefined} data-above={i < active || undefined} style={{ '--n': PARTS.length - 1 - i } as React.CSSProperties}><Sheet /></div>)}
            </div></div>
          </div>
        </div>
      </div>
    </section>
  );
}

function OrderSheet() {
  return (
    <div className="flex h-full flex-col bg-white p-5">
      <p className="flex items-baseline justify-between"><b className="font-display text-xl">Bloom Bistro</b><span className="text-muted">Table 12, Asha</span></p>
      <ul className="mt-4 grid flex-1 grid-cols-3 gap-3.5">{lines(CART).map((l) => <li key={l.id} className="flex flex-col overflow-hidden rounded-xl border border-line"><span className="relative block flex-1"><Image src={`/dishes/${l.id}.jpg`} alt="" fill sizes="200px" className="object-cover" /></span><span className="flex justify-between gap-2 p-3 leading-tight"><b className="font-semibold">{l.name}<span className="block pt-1 font-normal text-muted">{formatPaise(l.price)}</span></b><span className="grid size-7 shrink-0 place-items-center rounded-md bg-[#ffe9e0] font-bold text-brand-dark">{l.qty}</span></span></li>)}</ul>
      <p className="mt-4 flex justify-between rounded-lg bg-brand-dark px-4 py-3 font-semibold text-white"><span>Place order</span><span>{formatPaise(cartTotal(CART))}</span></p>
    </div>
  );
}
function KitchenSheet() {
  return (
    <div className="flex h-full gap-6 bg-[#f3ece4] p-6">
      <div className="w-[230px] rotate-[-1.5deg] [&_*]:text-[15px]"><Ticket ready={false} /></div>
      <div className="flex flex-1 flex-col"><b className="font-display text-xl">Kitchen</b><ul className="mt-4 space-y-3">{lines(CART).map((l) => <li key={l.id} className="flex items-center gap-3 rounded-lg bg-white p-2.5 font-semibold"><Image src={`/dishes/${l.id}.jpg`} alt="" width={104} height={104} className="size-11 rounded-md object-cover" />{l.qty} × {l.name}</li>)}</ul><p className="mt-auto rounded-lg bg-ink py-3 text-center font-semibold text-white">Mark ready</p></div>
    </div>
  );
}
function BillSheet() {
  const row = (a: string, b: string, strong = '') => <p className={`flex justify-between ${strong}`}><span>{a}</span><span className="tabular-nums">{b}</span></p>;
  const exact = (n: number) => `₹${(n / 100).toFixed(2)}`;
  return (
    <div className="flex h-full gap-8 bg-white p-6">
      <div className="flex-1 space-y-2.5 text-[15px]"><b className="font-display text-xl">Bill 120</b><div className="space-y-2.5 border-y border-line py-3.5">{lines(CART).map((l) => <div key={l.id}>{row(`${l.qty} ${l.name}`, formatPaise(l.amount))}</div>)}</div><div className="space-y-1.5 text-muted">{row('Subtotal', exact(DUE.subtotal))}{row('CGST 2.5%', exact(DUE.cgst))}{row('SGST 2.5%', exact(DUE.sgst))}</div>{row('Total', formatPaise(DUE.total), 'pt-1 font-display text-2xl font-extrabold')}</div>
      <div className="flex w-[190px] flex-col gap-3"><span className="font-semibold">Paid by</span>{['UPI', 'Cash', 'Card'].map((m, i) => <span key={m} className={`rounded-lg border py-3 text-center font-semibold ${i ? 'border-line' : 'border-2 border-ink bg-soft'}`}>{m}</span>)}<span className="mt-auto flex items-center justify-center gap-2 rounded-lg bg-[#dff3ea] py-3 font-semibold text-[#0f6644]"><Icon name="check" className="size-4" />Paid</span></div>
    </div>
  );
}
