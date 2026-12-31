'use client';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { formatPaise } from '@tablebloom/shared';
import { rupees } from '@/lib/client';
import { type Cart, cartTotal, initial, lines, openOrders, reduce, type Sim, totals } from '@/lib/sim';
import { Icon, type IconName } from './Icon';
import { LogoMark } from './Logo';

export const CART: Cart = { 'paneer-lababdar': 1, 'garlic-naan': 2, 'sweet-lassi': 2 };
const TABLE = 12, ORDER = 45, BILL = 120;
const DUE = totals(cartTotal(CART));
// Sales before the sample evening starts, so the day looks like a day.
const EARLIER = { sales: 4_218_000, bills: 68, UPI: 2_512_000, Cash: 1_006_000, Card: 700_000 };

const SCENES: [string, string][] = [
  ['Menu', 'A guest at table 12 picks dishes on their phone.'],
  ['Order', 'The order is sent. No app, no waiting for a waiter.'],
  ['Table', 'Table 12 opens on the counter screen with the same three dishes.'],
  ['Kitchen', 'Order 45 prints in the kitchen.'],
  ['Ready', 'The chef marks it ready, and the table turns green.'],
  ['Bill', 'Bill 120 is already added up: ₹609 with GST.'],
  ['Sales', 'The payment is in today’s sales straight away.'],
];

// Each scene is a real state of the sample restaurant, so numbers cannot disagree between screens.
export const STATES: Sim[] = (() => {
  const free = initial();
  const placed = reduce(free, { type: 'place', table: TABLE, cart: CART, guest: 'Asha' });
  const next = (s: Sim) => reduce(s, { type: 'advance', no: ORDER });
  const cooking = next(placed), ready = next(cooking), served = next(ready);
  return [free, free, placed, cooking, ready, served, reduce(served, { type: 'pay', table: TABLE, mode: 'UPI' })];
})();
const sales = (s: Sim) => EARLIER.sales + s.bills.reduce((n, b) => n + b.total, 0);

const MODES = [['UPI', '#d94010'], ['Cash', '#2a78d6'], ['Card', '#b8860b']] as const;
const paid = (s: Sim, mode: 'UPI' | 'Cash' | 'Card') => EARLIER[mode] + s.bills.filter((b) => b.mode === mode).reduce((n, b) => n + b.total, 0);

type Props = { step: number; go: (n: number) => void };

export function HeroStage() {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const last = SCENES.length - 1;

  // Plays through once when it comes into view, then rests on the last scene.
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const io = new IntersectionObserver(([e]) => { if (e!.isIntersecting) { setPlaying(true); io.disconnect(); } }, { threshold: 0.4 });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => { setStep(step + 1); if (step + 1 === last) setPlaying(false); }, 3600);
    return () => clearTimeout(t);
  }, [playing, step, last]);

  useEffect(() => {
    const play = () => { setStep(0); setPlaying(true); };
    addEventListener('play-sample', play);
    return () => removeEventListener('play-sample', play);
  }, []);

  const go = (n: number) => { setPlaying(false); setStep(n); };
  const toggle = () => { if (step === last) { setStep(0); setPlaying(true); } else setPlaying(!playing); };
  const control = step === last ? 'Replay' : playing ? 'Pause' : 'Play';

  return (
    <div ref={ref} id="how-it-works" className="mx-auto max-w-[900px] min-w-0">
      <section aria-label="Sample order" className="day relative isolate">
        <Room />
        <Compact step={step} go={go} />
        <Counter step={step} go={go} />
      </section>
      <div className="mt-5 flex items-center gap-4">
        <button onClick={toggle} aria-label={`${control} the sample order`} className="grid size-11 shrink-0 place-items-center rounded-full border border-ink/20 bg-white transition hover:border-ink">
          <Icon name={step === last ? 'replay' : playing ? 'pause' : 'play'} className="size-[18px]" />
        </button>
        <div className="min-w-0 flex-1">
          <ol className="grid grid-cols-7 gap-1.5">
            {SCENES.map(([name], i) => (
              <li key={name}>
                <button onClick={() => go(i)} aria-label={`Scene ${i + 1}: ${name}`} aria-current={i === step ? 'step' : undefined} className="group flex h-9 w-full flex-col justify-center gap-1.5 text-left">
                  <span className={`h-[3px] w-full rounded-full transition-colors duration-500 ${i <= step ? 'bg-brand' : 'bg-ink/15 group-hover:bg-ink/40'}`} />
                  <span className={`text-[13px] max-sm:hidden ${i === step ? 'font-semibold' : 'text-muted'}`}>{name}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <p aria-live={playing ? 'off' : 'polite'} className="mt-2 min-h-12 text-[15px] text-muted sm:pl-15">{SCENES[step]![1]} <span className="whitespace-nowrap">Sample data.</span></p>
    </div>
  );
}

/** Goes to the sample order and starts it, so the button does something even when the stage is already in view. */
export function PlayLink({ children, className = 'btn-line max-sm:w-full' }: { children: React.ReactNode; className?: string }) {
  return <a href="#how-it-works" onClick={() => dispatchEvent(new Event('play-sample'))} className={className}><Icon name="play" className="size-4" />{children}</a>;
}

/** The restaurant behind the counter: one soft photograph and a counter top. */
function Room() {
  return (
    <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden rounded-3xl bg-[#1d110a]">
      <Image src="/places/counter.webp" alt="" fill sizes="(min-width:960px) 900px, 100vw" className="object-cover object-[50%_30%]" />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(11_6_4/.35),rgb(11_6_4/.62))]" />
      <div className="absolute inset-x-0 bottom-0 h-[21%] border-t border-[#8a5b3a]/60 bg-[linear-gradient(180deg,#4a2c1a,#1d100a)]" />
    </div>
  );
}

/* ---------- Wide screens: terminal, phone and printer on one counter ---------- */

function Counter({ step, go }: Props) {
  const s = STATES[step]!;
  return (
    <div className="relative hidden h-[590px] md:block">
      {/* Terminal */}
      <div className="absolute top-7 right-3.5 left-[142px]">
        <div className="relative z-10 rounded-[18px] bg-[linear-gradient(160deg,#3a3a3c,#1b1b1d_30%,#111)] p-[9px] shadow-[inset_0_1px_0_rgb(255_255_255/.25),0_30px_50px_-20px_rgb(74_38_16/.55)]">
          <div className="flex h-[400px] overflow-hidden rounded-[10px] bg-white text-[12px]">
            <Rail active={step === 6 ? 'chart' : step === 5 ? 'pos' : 'dining'} />
            <div className="flex min-w-0 flex-1 flex-col">
              <TopBar />
              <div className="flex min-h-0 flex-1">
                <div className="min-w-0 flex-1 bg-surface p-3">{step === 6 ? <SalesView s={s} /> : <Floor s={s} />}</div>
                <div className="w-[178px] shrink-0 border-l border-line p-3"><Side step={step} s={s} go={go} /></div>
              </div>
            </div>
          </div>
        </div>
        <div className="mx-auto h-[70px] w-[92px] bg-[linear-gradient(90deg,#8f8f92,#d9d9dc_30%,#c4c4c8_65%,#8a8a8d)] shadow-[inset_0_18px_16px_-8px_rgb(0_0_0/.5)] [clip-path:polygon(14%_0,86%_0,100%_100%,0_100%)]" />
        <div className="relative mx-auto h-[13px] w-[230px] rounded-[50%/60%] bg-[linear-gradient(180deg,#ececee,#a9a9ad)] shadow-[0_14px_18px_-4px_rgb(74_38_16/.5)]" />
      </div>

      {/* Guest phone */}
      {/* The phone ends before the screen content starts: 8 + 184 is less than 142 + 9 (bezel) + 50 (rail). */}
      <div data-part="phone" className="absolute bottom-6 left-2 z-20 w-[184px]">
        <PhoneShell><PhoneScreen step={step} go={go} /></PhoneShell>
        <div aria-hidden="true" className="mx-auto mt-[-2px] h-3 w-[88%] rounded-[50%] bg-[#4a2610]/45 blur-[6px]" />
      </div>

      {/* Kitchen printer */}
      <div className="absolute right-9 bottom-7 z-20 w-[186px]">
        <div className="mx-3.5 overflow-hidden">{(step === 3 || step === 4) && <div className="print-out"><Ticket ready={step === 4} /></div>}</div>
        <div className="relative rounded-[10px] bg-[linear-gradient(180deg,#3b3b3e,#1c1c1e)] px-3.5 pt-2 pb-3 shadow-[inset_0_1px_0_rgb(255_255_255/.25),0_16px_20px_-6px_rgb(74_38_16/.6)]">
          <div className="h-[5px] rounded-full bg-black" />
          <p className="mt-2 flex items-center justify-between text-[11px] text-white/80">Kitchen printer<span className="size-1.5 rounded-full bg-[#4fd08a]" /></p>
        </div>
      </div>
    </div>
  );
}

function Rail({ active }: { active: IconName }) {
  const items: IconName[] = ['dining', 'pos', 'kitchen', 'stock', 'chart'];
  return (
    <div aria-hidden="true" className="flex w-[50px] shrink-0 flex-col items-center gap-1.5 bg-ink py-3 text-white/60">
      <LogoMark className="mb-2 text-[20px]" />
      {items.map((n) => <span key={n} className={`grid size-9 place-items-center rounded-lg transition-colors duration-300 ${n === active ? 'bg-white/15 text-white' : ''}`}><Icon name={n} className="size-[18px]" /></span>)}
    </div>
  );
}

function TopBar() {
  return (
    <div className="flex h-11 shrink-0 items-center justify-between border-b border-line px-3">
      <p><b className="font-display text-[13px]">Bloom Bistro</b> <span className="text-muted max-md:hidden">C-Scheme, Jaipur</span></p>
      <p className="flex items-center gap-2.5 text-muted">Fri 8:42 pm<span className="grid size-6 place-items-center rounded-full bg-[#fde4da] text-[11px] font-bold text-brand-dark">R</span></p>
    </div>
  );
}

const TABLES: [number, 'round' | 'square' | 'long', number, number][] = [
  [1, 'round', 11, 15], [2, 'round', 34, 15], [3, 'square', 60, 15], [4, 'square', 86, 15],
  [5, 'long', 17, 49], [6, 'round', 50, 49], [7, 'long', 83, 49],
  [8, 'square', 11, 83], [9, 'square', 33, 83], [10, 'round', 54, 83], [11, 'round', 0, 0], [12, 'long', 81, 83],
];
const TONE = {
  Free: 'border-[#d9d9d9] bg-white text-muted', New: 'border-brand bg-[#ffe9e0] text-ink', Cooking: 'border-[#d99a2b] bg-[#fff3dc] text-ink',
  Ready: 'border-ok bg-[#dff3ea] text-ink', Served: 'border-[#9db8d6] bg-[#eaf2fb] text-ink',
};
function status(s: Sim, table: number): keyof typeof TONE {
  const st = openOrders(s, table).map((o) => o.status);
  return st.includes('new') ? 'New' : st.includes('preparing') ? 'Cooking' : st.includes('ready') ? 'Ready' : st.length ? 'Served' : 'Free';
}

/** The dining room as it is laid out, not a list of boxes. */
export function Floor({ s }: { s: Sim }) {
  const shown = TABLES.filter(([n]) => n !== 11);
  const busy = shown.filter(([n]) => status(s, n) !== 'Free').length;
  return (
    <div className="flex h-full flex-col">
      <p className="flex items-center justify-between"><b className="font-display text-[14px]">Main hall</b><span className="text-muted">{busy} open, {shown.length - busy} free</span></p>
      <div className="relative mt-2 min-h-0 flex-1 rounded-lg bg-[linear-gradient(#0000_calc(100%-1px),#ececec_0),linear-gradient(90deg,#0000_calc(100%-1px),#ececec_0)] bg-[length:26px_26px]">
        {shown.map(([n, shape, x, y]) => {
          const st = status(s, n), sum = openOrders(s, n).reduce((a, o) => a + cartTotal(o.cart), 0);
          return (
            <div key={n} style={{ left: `${x}%`, top: `${y}%` }} className={`absolute -translate-x-1/2 -translate-y-1/2 ${shape === 'long' ? 'w-[27%] max-w-[110px] min-w-[68px]' : shape === 'round' ? 'w-[50px]' : 'w-[42px]'}`}>
              <Chairs n={shape === 'long' ? 3 : 1} />
              <div className={`flex h-[50px] flex-col items-center justify-center border-[1.5px] leading-[1.25] transition-colors duration-500 ${shape === 'round' ? 'rounded-full' : 'rounded-lg'} ${TONE[st]}`}>
                <b className="font-display text-[14px] text-ink">{n}</b>
                {st !== 'Free' && <span className="text-[10.5px] font-medium">{st}</span>}
                {st !== 'Free' && shape === 'long' && <span className="text-[10.5px]">{formatPaise(sum)}</span>}
              </div>
              <Chairs n={shape === 'long' ? 3 : 1} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
const Chairs = ({ n }: { n: number }) => <div aria-hidden="true" className="my-[3px] flex justify-evenly">{Array.from({ length: n }, (_, i) => <span key={i} className="h-[5px] w-[18px] rounded-full bg-[#d5d2cf]" />)}</div>;

const act = 'flex w-full min-h-9 items-center justify-center rounded-lg bg-brand-dark px-2 font-semibold text-white transition hover:bg-[#a92d0d] active:scale-[.98]';
const Row = ({ a, b, strong }: { a: React.ReactNode; b: string; strong?: boolean }) => <p className={`flex justify-between gap-2 ${strong ? 'font-bold' : ''}`}><span>{a}</span><span className="tabular-nums">{b}</span></p>;

/** The right-hand panel of the terminal. It always shows what the cashier would look at next. */
function Side({ step, s, go }: Props & { s: Sim }) {
  if (step === 0 || step === 6) {
    const recent = [...s.bills].reverse().slice(0, 2);
    return (
      <div key={step} className="enter">
        <p className="text-muted">Sales today</p>
        <p className="font-display text-[23px] font-extrabold tracking-tight">{formatPaise(sales(s))}</p>
        <p className="text-muted">{EARLIER.bills + s.bills.length} bills</p>
        <p className="mt-4 mb-1 font-semibold">Last bills</p>
        {recent.map((b) => <p key={b.no} className={`flex justify-between border-t border-line py-2 ${b.no === BILL ? '-mx-1.5 rounded bg-[#dff3ea] px-1.5 font-semibold' : ''}`}><span>Bill {b.no}, table {b.table}</span><span>{formatPaise(b.total)}</span></p>)}
        <p className="mt-5 font-semibold">Paid by</p>
        <div aria-hidden="true" className="mt-2 flex h-2 gap-[2px]">{MODES.map(([m, c]) => <span key={m} className="first:rounded-l last:rounded-r transition-[width] duration-500" style={{ width: `${(paid(s, m) / sales(s)) * 100}%`, background: c }} />)}</div>
        <div className="mt-2.5 space-y-1.5">{MODES.map(([m, c]) => <p key={m} className="flex items-center gap-2"><span className="size-2 rounded-sm" style={{ background: c }} />{m}<span className="ml-auto tabular-nums">{formatPaise(paid(s, m))}</span></p>)}</div>
      </div>
    );
  }
  if (step === 1) {
    return (
      <div className="enter">
        <p className="flex items-center gap-2 font-semibold"><span className="size-2 rounded-full bg-brand" />New order by phone</p>
        <p className="mt-2 font-display text-[19px] font-bold">Table {TABLE}</p>
        <p className="text-muted">Order {ORDER}, 5 items, {formatPaise(cartTotal(CART))}</p>
        <button onClick={() => go(2)} className={`${act} mt-3`}>Accept order</button>
      </div>
    );
  }
  if (step === 5) return <BillPanel go={go} />;
  const [label, note] = ({ 2: ['Send to kitchen', 'Accepted 8:42 pm'], 3: ['Mark ready', 'Cooking'], 4: ['Make the bill', 'Ready to serve'] } as Record<number, [string, string]>)[step]!;
  return (
    <div className="enter">
      <p className="flex items-baseline justify-between"><b className="font-display text-[17px]">Table {TABLE}</b><span className="text-muted">Order {ORDER}</span></p>
      <p className="text-muted">Asha. {note}</p>
      <ul className="my-2.5 space-y-1.5 border-y border-line py-2.5">{lines(CART).map((l) => <li key={l.id}><Row a={<>{l.qty} {l.name}</>} b={formatPaise(l.amount)} /></li>)}</ul>
      <button onClick={() => go(step + 1)} className={act}>{label}</button>
    </div>
  );
}

function BillPanel({ go }: { go: (n: number) => void }) {
  return (
    <div className="enter">
      <p className="flex items-baseline justify-between"><b className="font-display text-[17px]">Bill {BILL}</b><span className="text-muted">Table {TABLE}</span></p>
      <div className="my-2.5 space-y-1.5 border-y border-line py-2.5">
        {lines(CART).map((l) => <Row key={l.id} a={<>{l.qty} {l.name}</>} b={formatPaise(l.amount)} />)}
      </div>
      <div className="space-y-1 text-muted"><Row a="Subtotal" b={rupees(DUE.subtotal)} /><Row a="CGST 2.5%" b={rupees(DUE.cgst)} /><Row a="SGST 2.5%" b={rupees(DUE.sgst)} /></div>
      <div className="mt-2 text-[17px]"><Row strong a="Total" b={formatPaise(DUE.total)} /></div>
      <button onClick={() => go(6)} className={`${act} mt-3`}>Record UPI, {formatPaise(DUE.total)}</button>
    </div>
  );
}

const HOURS = [['12', 28], ['1', 64], ['2', 52], ['3', 20], ['4', 14], ['5', 18], ['6', 34], ['7', 72], ['8', 88]] as const;
export function SalesView({ s }: { s: Sim }) {
  return (
    <div className="enter flex h-full flex-col">
      <b className="font-display text-[14px] max-md:hidden">Today</b>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {[['Average bill', formatPaise(Math.round(sales(s) / (EARLIER.bills + s.bills.length) / 100) * 100)], ['Last payment', `${formatPaise(DUE.total)} UPI`]].map(([k, v]) => <div key={k} className="rounded-lg border border-line bg-white p-2.5"><p className="text-muted">{k}</p><p className="font-display text-[17px] font-bold">{v}</p></div>)}
      </div>
      <div className="mt-2 flex min-h-0 flex-1 flex-col rounded-lg border border-line bg-white p-2.5">
        <p className="text-muted">Sales by hour, pm</p>
        <div className="mt-2 flex min-h-[110px] flex-1 items-end gap-2">
          {HOURS.map(([h, v], i) => <div key={h} className="flex h-full flex-1 flex-col justify-end text-center text-[11px] text-muted"><span className={`mx-auto w-full max-w-5 rounded-t ${i === HOURS.length - 1 ? 'bg-brand' : 'bg-[#f7c3b0]'}`} style={{ height: `${v}%` }} /><span className="mt-1">{h}</span></div>)}
        </div>
      </div>
    </div>
  );
}

export function Ticket({ ready }: { ready: boolean }) {
  return (
    <div className="bg-[#fffdf9] px-3 pt-3 pb-4 font-mono text-[12px] leading-[1.5] text-ink shadow-[0_-2px_10px_rgb(74_38_16/.18)]">
      <p className="flex justify-between text-[14px] font-bold"><span>Table {TABLE}</span><span>{ORDER}</span></p>
      <p className="border-b border-dashed border-ink/50 pb-1">8:42 pm, dine-in</p>
      <div className="pt-1.5">{lines(CART).map((l) => <p key={l.id}>{l.qty} {l.name}</p>)}</div>
      <p className={`mt-1.5 border-2 text-center font-bold transition-colors duration-300 ${ready ? 'border-ok text-ok' : 'border-transparent'}`}>{ready ? 'READY' : 'Cooking'}</p>
    </div>
  );
}

/* ---------- Guest phone ---------- */

export function PhoneShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="day relative rounded-[30px] bg-[linear-gradient(145deg,#6d6d70,#2a2a2c_35%,#19191a)] p-[4px] shadow-[0_24px_36px_-14px_rgb(74_38_16/.6)]">
      <div className="relative overflow-hidden rounded-[26px] bg-white text-[12px]">
        <div aria-hidden="true" className="flex h-7 items-center justify-between px-4 text-[11px] font-semibold"><span>8:42</span><span className="absolute top-2 left-1/2 h-3 w-12 -translate-x-1/2 rounded-full bg-black" /><span className="h-2 w-4 rounded-[2px] border border-ink/60 bg-ink/70" /></div>
        {children}
      </div>
    </div>
  );
}

function PhoneScreen({ step, go }: Props) {
  if (step === 0) return <PhoneMenu action={<button onClick={() => go(1)} className="flex min-h-10 w-full items-center justify-between rounded-lg bg-brand-dark px-3 font-semibold text-white transition hover:bg-[#a92d0d]"><span>Place order</span><span>{formatPaise(cartTotal(CART))}</span></button>} />;
  const done = [0, 1, 2, 2, 3, 3, 4][step]!;
  return (
    <div className="enter flex h-[376px] flex-col px-3.5 pb-4">
      <p className="mt-2 text-muted">Bloom Bistro, table {TABLE}</p>
      <p className="mt-1 font-display text-[19px] leading-tight font-extrabold tracking-tight">{['', 'Order sent', 'Order accepted', 'Being cooked', 'Ready to serve', 'Enjoy your meal', 'Paid. Thank you'][step]}</p>
      <ol className="mt-3.5 space-y-2.5">
        {['Sent', 'Accepted', 'Ready', 'Paid'].map((x, i) => (
          <li key={x} className="flex items-center gap-2.5"><span className={`grid size-5 place-items-center rounded-full transition-colors duration-500 ${i < done ? 'bg-ok text-white' : 'border border-ink/25'}`}>{i < done && <Icon name="check" className="size-3" />}</span><span className={i < done ? 'font-semibold' : 'text-muted'}>{x}</span></li>
        ))}
      </ol>
      <div aria-hidden="true" className="mt-auto mb-3 flex gap-1.5">{lines(CART).map((l) => <Image key={l.id} src={`/dishes/${l.id}.jpg`} alt="" width={104} height={104} className="h-10 min-w-0 flex-1 rounded-lg object-cover" />)}</div>
      <div className="space-y-1.5 border-t border-line pt-3">{lines(CART).map((l) => <Row key={l.id} a={<>{l.qty} {l.name}</>} b={formatPaise(l.amount)} />)}<div className="pt-1.5">{step === 6 ? <Row strong a="Paid with GST" b={formatPaise(DUE.total)} /> : <Row strong a="Total" b={formatPaise(cartTotal(CART))} />}</div></div>
    </div>
  );
}

export function PhoneMenu({ action }: { action?: React.ReactNode }) {
  return (
    <div className="flex h-[376px] flex-col">
      <div className="px-3.5 pb-2.5"><p className="font-display text-[17px] font-extrabold tracking-tight">Bloom Bistro</p><p className="text-muted">Table {TABLE}</p></div>
      <div aria-hidden="true" className="flex gap-3.5 border-b border-line px-3.5 font-semibold text-muted"><span className="border-b-2 border-brand pb-1.5 text-ink">Popular</span><span>Mains</span><span>Breads</span></div>
      <ul className="flex-1 px-3.5">
        {lines(CART).map((l) => (
          <li key={l.id} className="flex items-center gap-2 border-b border-line py-2.5">
            <Image src={`/dishes/${l.id}.jpg`} alt="" width={104} height={104} className="size-12 rounded-[10px] object-cover" />
            <span className="min-w-0 flex-1 leading-[1.35]"><b className="font-semibold">{l.name}</b><br /><span className="text-muted">{formatPaise(l.price)}</span></span>
            <span className="grid size-6 place-items-center rounded-md bg-[#ffe9e0] font-bold text-brand-dark">{l.qty}</span>
          </li>
        ))}
      </ul>
      {action && <div className="p-3.5">{action}</div>}
    </div>
  );
}

/* ---------- Phones: one device at a time, at a readable size ---------- */

function Compact({ step, go }: Props) {
  const s = STATES[step]!;
  const device = (children: React.ReactNode) => <div className="enter w-full rounded-2xl bg-[linear-gradient(160deg,#3a3a3c,#1b1b1d_30%,#111)] p-[7px] shadow-[0_26px_40px_-18px_rgb(74_38_16/.65)]"><div className="overflow-hidden rounded-[10px] bg-white text-[13px]"><TopBar />{children}</div></div>;
  return (
    <div className="grid h-[472px] place-items-center px-4 md:hidden">
      {step < 2 && <div className="w-[214px]"><PhoneShell><PhoneScreen step={step} go={go} /></PhoneShell></div>}
      {step === 2 && device(<><div className="h-[248px] bg-surface p-3"><Floor s={s} /></div><div className="flex items-center justify-between gap-3 border-t border-line p-3"><p><b>Table {TABLE}, order {ORDER}</b><br /><span className="text-muted">{formatPaise(cartTotal(CART))}</span></p><button onClick={() => go(3)} className={`${act} w-auto! min-h-11 px-4`}>Send to kitchen</button></div></>)}
      {(step === 3 || step === 4) && (
        <div className="w-[250px]">
          <div className="mx-5 overflow-hidden [&_*]:text-[15px]"><div className="print-out"><Ticket ready={step === 4} /></div></div>
          <div className="rounded-xl bg-[linear-gradient(180deg,#3b3b3e,#1c1c1e)] p-4 pt-2.5 shadow-[0_18px_24px_-8px_rgb(74_38_16/.6)]"><div className="h-1.5 rounded-full bg-black" /><p className="mt-2.5 text-[13px] text-white/80">Kitchen printer</p></div>
          <button onClick={() => go(step + 1)} className={`${act} mt-4 min-h-11 text-[15px]`}>{step === 3 ? 'Mark ready' : 'Make the bill'}</button>
        </div>
      )}
      {step === 5 && <div className="w-full max-w-[330px]">{device(<div className="p-4 text-[14px]"><BillPanel go={go} /></div>)}</div>}
      {step === 6 && device(<div className="flex h-[344px] flex-col p-3"><p className="text-muted">Sales today</p><p className="mb-2 font-display text-[26px] font-extrabold tracking-tight">{formatPaise(sales(s))}</p><div className="min-h-0 flex-1"><SalesView s={s} /></div></div>)}
    </div>
  );
}
