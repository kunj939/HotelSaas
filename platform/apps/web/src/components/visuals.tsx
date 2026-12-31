import Image from 'next/image';
import { formatPaise } from '@tablebloom/shared';
import { type Cart, cartTotal, DISHES, initial, lines, totals } from '@/lib/sim';
import { Floor, PhoneMenu, PhoneShell } from './Hero';
import { Icon } from './Icon';

/** Large, readable pictures of the product, used by the showcase, the menus and the product pages. Sample data. */
export type Visual = 'billing' | 'qr' | 'kitchen' | 'floor' | 'inventory' | 'customers' | 'analytics' | 'website' | 'outlets';

export function ProductVisual({ kind }: { kind: Visual }) {
  const V = { billing: Billing, qr: Qr, kitchen: Kitchen, floor: Hall, inventory: Inventory, customers: Customers, analytics: Analytics, website: Website, outlets: Outlets }[kind];
  return <div className="day enter h-full text-[15px]"><V /></div>;
}

const panel = 'h-full rounded-2xl border border-line bg-white shadow-[0_24px_50px_-34px_rgb(74_38_16/.45)]';
const Line = ({ a, b, className = '' }: { a: React.ReactNode; b: React.ReactNode; className?: string }) => <p className={`flex justify-between gap-3 ${className}`}><span>{a}</span><span className="tabular-nums">{b}</span></p>;

const exact = (paise: number) => '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 });
const BILL: Cart = { 'paneer-malai-tikka': 1, 'channa-masala': 1, 'jeera-rice': 2, 'cold-coffee': 2 };
function Billing() {
  const t = totals(cartTotal(BILL));
  return (
    <div className={`${panel} grid overflow-hidden sm:grid-cols-[minmax(0,1fr)_250px]`}>
      <div className="bg-surface p-5 max-sm:hidden">
        <p className="font-display text-lg font-bold">Table 6</p>
        <div className="mt-3 flex gap-2 text-sm font-semibold"><span className="rounded-lg bg-ink px-3 py-1.5 text-white">All</span>{['Mains', 'Tandoor', 'Drinks'].map((x) => <span key={x} className="rounded-lg border border-line bg-white px-3 py-1.5">{x}</span>)}</div>
        <ul className="mt-4 grid grid-cols-3 gap-3">
          {DISHES.slice(0, 7).filter((d) => d.id !== 'garlic-naan').map((d) => (
            <li key={d.id} className={`overflow-hidden rounded-xl border bg-white ${BILL[d.id] ? 'border-brand' : 'border-line'}`}>
              <Image src={`/dishes/${d.id}.jpg`} alt="" width={240} height={160} className="aspect-[3/2] w-full object-cover" />
              <p className="p-2.5 text-[13px] leading-tight font-semibold">{d.name}<span className="mt-1 block font-normal text-muted">{formatPaise(d.price)}</span></p>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col border-l border-line p-5">
        <p className="font-display text-lg font-bold">Bill 121</p>
        <div className="mt-3 space-y-2.5 border-b border-line pb-4">{lines(BILL).map((l) => <Line key={l.id} a={`${l.qty} ${l.name}`} b={formatPaise(l.amount)} />)}</div>
        <div className="mt-4 space-y-1.5 text-muted"><Line a="Subtotal" b={exact(t.subtotal)} /><Line a="GST 5%" b={exact(t.cgst + t.sgst)} />{t.roundOff !== 0 && <Line a="Round off" b={exact(t.roundOff)} />}</div>
        <Line a="Total" b={formatPaise(t.total)} className="mt-3 font-display text-2xl font-extrabold tracking-tight" />
        <div className="mt-auto pt-5"><p className="text-sm font-semibold">Paid in two parts</p><div className="mt-2 grid grid-cols-2 gap-2 text-sm">{[['UPI', 60_000], ['Cash', t.total - 60_000]].map(([m, v]) => <p key={m} className="rounded-lg bg-[#dff3ea] p-2.5">{m}<b className="block text-base">{formatPaise(v as number)}</b></p>)}</div></div>
      </div>
    </div>
  );
}

function Qr() {
  return (
    <div className="relative isolate flex h-full min-h-[440px] items-center justify-center gap-6 overflow-hidden rounded-2xl p-6 sm:gap-14">
      <Image src="/places/cafes.webp" alt="" fill sizes="(min-width:1024px) 760px, 100vw" className="-z-10 object-cover" />
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgb(255_247_242/.2),rgb(60_28_8/.45))]" />
      <div className="w-[190px] max-sm:hidden">
        <div className="rounded-xl bg-white p-5 text-center shadow-[0_24px_40px_-14px_rgb(30_12_2/.7)]">
          <p className="font-display text-lg font-extrabold tracking-tight">Bloom Bistro</p>
          {/* A working code: it opens the public sandbox. */}
          <Image src="/qr-sandbox.svg" alt="QR code that opens the TableBloom sample restaurant" width={150} height={150} unoptimized className="mx-auto my-3" />
          <p className="font-semibold">Table 12</p><p className="text-sm text-muted">Scan to order</p>
        </div>
        <div className="mx-auto h-2.5 w-[92%] rounded-b-lg bg-[#c9a184] shadow-[0_10px_14px_-2px_rgb(30_12_2/.6)]" />
      </div>
      <div className="w-[214px]"><PhoneShell><PhoneMenu action={<p className="flex min-h-10 items-center justify-between rounded-lg bg-brand-dark px-3 font-semibold text-white"><span>5 items</span><span>₹580</span></p>} /></PhoneShell></div>
    </div>
  );
}

const TICKETS: [string, number, string, string, string, [number, string][]][] = [
  ['Table 12', 45, '2 min', 'New', 'bg-brand', [[1, 'Paneer Lababdar'], [2, 'Garlic Naan'], [2, 'Sweet Lassi']]],
  ['Table 6', 46, '6 min', 'Cooking', 'bg-[#d99a2b]', [[1, 'Paneer Malai Tikka'], [1, 'Channa Masala'], [2, 'Jeera Rice']]],
  ['Takeaway', 44, '11 min', 'Ready', 'bg-ok', [[2, 'Cold Coffee'], [1, 'Chocolate Brownie']]],
];
function Kitchen() {
  return (
    <div className={`${panel} flex flex-col bg-surface! p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="font-display text-lg font-bold">Kitchen</p><p className="flex gap-2 text-sm font-semibold"><span className="rounded-lg bg-ink px-3 py-1.5 text-white">All stations</span><span className="rounded-lg border border-line bg-white px-3 py-1.5">Tandoor</span><span className="rounded-lg border border-line bg-white px-3 py-1.5 max-sm:hidden">Beverages</span></p></div>
      <ul className="mt-5 grid flex-1 gap-4 sm:grid-cols-3">
        {TICKETS.map(([name, no, age, state, tone, items], i) => (
          <li key={no} className={`flex min-h-[270px] flex-col overflow-hidden rounded-xl border border-line bg-white max-sm:min-h-0 ${i ? 'max-sm:hidden' : ''}`}>
            <span className={`h-1.5 ${tone}`} />
            <div className="flex flex-1 flex-col p-4">
              <p className="flex justify-between"><b className="font-display text-lg">{name}</b><span className="text-muted">{no}</span></p>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-muted"><Icon name="clock" className="size-4" />{age}</p>
              <ul className="mt-5 space-y-4 text-[17px]">{items.map(([q, n]) => <li key={n} className="flex gap-3 leading-snug"><b className="w-3">{q}</b>{n}</li>)}</ul>
              <p className="mt-auto pt-4 font-semibold">{state}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

const STATE = initial();
function Hall() { return <div className={`${panel} h-[460px]! p-5 text-[13px]`}><Floor s={STATE} /></div>; }

const STOCK: [string, number, number, number][] = [['Paneer', 1.9, 5, 0.8], ['Tomato gravy', 2.6, 6, 1], ['Butter', 0.35, 2, 0.4], ['Rice', 3.9, 8, 1.5], ['Curd', 2.6, 5, 1]];
function Inventory() {
  return (
    <div className={`${panel} grid overflow-hidden sm:grid-cols-[230px_minmax(0,1fr)]`}>
      <div className="border-line bg-soft p-5 sm:border-r">
        <Image src="/dishes/paneer-lababdar.jpg" alt="" width={380} height={250} className="aspect-[3/2] w-full rounded-xl object-cover" />
        <p className="mt-4 font-display text-lg leading-tight font-bold">Paneer Lababdar</p><p className="mt-1 text-sm text-muted">One plate uses</p>
        <div className="mt-3 space-y-2">{Object.entries(DISHES[0].recipe).map(([k, g]) => <Line key={k} a={k} b={`${g} g`} />)}</div>
      </div>
      <div className="p-6">
        <p className="font-display text-lg font-bold">Stock now</p>
        <ul className="mt-5 space-y-6">
          {STOCK.map(([name, kg, full, low]) => (
            <li key={name}>
              <Line a={<b className="font-semibold">{name}</b>} b={<>{kg <= low && <span className="mr-2 rounded bg-[#fdf0d9] px-2 py-0.5 text-sm font-medium text-warn">Low, order today</span>}{kg.toFixed(2)} kg</>} />
              <div className="relative mt-2 h-2 rounded-full bg-[#f0f0f0]"><span className={`absolute inset-y-0 left-0 rounded-full ${kg <= low ? 'bg-[#d99a2b]' : 'bg-ink'}`} style={{ width: `${(kg / full) * 100}%` }} /><span className="absolute -inset-y-1 w-0.5 bg-ink/35" style={{ left: `${(low / full) * 100}%` }} /></div>
            </li>
          ))}
        </ul>
        <p className="mt-5 text-sm text-muted">The small mark is the level where you reorder.</p>
      </div>
    </div>
  );
}

function Customers() {
  return (
    <div className={`${panel} flex flex-col p-6 sm:p-8`}>
      <div className="flex items-center gap-4"><span className="grid size-14 place-items-center rounded-full bg-[#fde4da] font-display text-xl font-extrabold text-brand-dark">A</span><div><p className="font-display text-xl font-bold">Asha</p><p className="text-muted">Usually Friday evenings</p></div></div>
      <dl className="mt-6 grid grid-cols-3 border-y border-line py-5">{[['Visits', '9'], ['Spent', '₹6,840'], ['Points', '342']].map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="font-display text-2xl font-extrabold tracking-tight">{v}</dd></div>)}</dl>
      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <div><p className="font-semibold">Orders most</p><ul className="mt-3 space-y-3">{(['paneer-lababdar', 'sweet-lassi'] as const).map((id) => <li key={id} className="flex items-center gap-3"><Image src={`/dishes/${id}.jpg`} alt="" width={96} height={96} className="size-12 rounded-lg object-cover" />{DISHES.find((d) => d.id === id)!.name}</li>)}</ul></div>
        <div className="rounded-xl bg-soft p-5"><p className="font-semibold">Private feedback, 4 of 5</p><p className="mt-2 leading-relaxed text-muted">“Food was good. The naan came a little late.”</p></div>
      </div>
      <div className="mt-6"><p className="font-semibold">Last visits</p><div className="mt-2 divide-y divide-line">{[["18 December, table 12", "₹609"], ["11 December, table 4", "₹792"]].map(([a, b]) => <Line key={a} a={a} b={b} className="py-2.5" />)}</div></div>
    </div>
  );
}

const WEEK: [string, number][] = [['Mon', 31], ['Tue', 29], ['Wed', 34], ['Thu', 38], ['Fri', 47], ['Sat', 62], ['Sun', 58]];
function Analytics() {
  const sum = WEEK.reduce((n, [, v]) => n + v, 0);
  return (
    <div className={`${panel} flex flex-col p-6 sm:p-8`}>
      <p className="text-muted">Sales this week</p>
      <p className="font-display text-4xl font-extrabold tracking-tight">₹{sum / 100} lakh</p>
      <div className="mt-6 flex min-h-[230px] flex-1 items-end gap-3 border-b border-ink/20 sm:gap-6">
        {WEEK.map(([d, v]) => <div key={d} className="flex h-full flex-1 flex-col justify-end text-center text-sm"><span className="mb-1.5 text-muted">{v}k</span><span className={`mx-auto w-full max-w-9 rounded-t ${v === 62 ? 'bg-brand' : 'bg-[#f7c3b0]'}`} style={{ height: `${(v / 62) * 82}%` }} /></div>)}
      </div>
      <div className="mt-2 flex gap-3 text-center text-sm text-muted sm:gap-6">{WEEK.map(([d]) => <span key={d} className="flex-1">{d}</span>)}</div>
      <p className="mt-5">Saturday was the best day. It brought in twice as much as Monday.</p>
    </div>
  );
}

function Website() {
  return (
    <div className={`${panel} overflow-hidden`}>
      <p className="flex items-center gap-2 border-b border-line px-4 py-3 text-sm text-muted"><Icon name="web" className="size-4" />tablebloom.in/restaurant/bloom-bistro</p>
      <div className="relative h-[190px]"><Image src="/places/fine-dining.webp" alt="" fill sizes="760px" className="object-cover object-[50%_60%]" /></div>
      <div className="p-6"><p className="font-display text-2xl font-extrabold tracking-tight">Bloom Bistro</p><p className="mt-1 text-muted">C-Scheme, Jaipur. Every day, 11 am to 11 pm.</p>
        <ul className="mt-5 grid grid-cols-3 gap-3">{DISHES.slice(0, 3).map((d) => <li key={d.id}><Image src={`/dishes/${d.id}.jpg`} alt="" width={240} height={160} className="aspect-[3/2] w-full rounded-lg object-cover" /><p className="mt-2 text-sm leading-tight font-semibold">{d.name}<span className="block font-normal text-muted">{formatPaise(d.price)}</span></p></li>)}</ul>
      </div>
    </div>
  );
}

const SHOPS: [string, number, number, string][] = [['C-Scheme', 47360, 86, '4.6'], ['Malviya Nagar', 38920, 74, '4.4'], ['Vaishali Nagar', 29410, 61, '4.5']];
function Outlets() {
  return (
    <div className={`${panel} p-6 sm:p-8`}>
      <p className="font-display text-lg font-bold">All outlets, today</p>
      <ul className="mt-5 divide-y divide-line border-y border-line">
        {SHOPS.map(([n, v, bills, rating]) => <li key={n} className="py-5"><Line a={<b className="font-display text-lg">{n}</b>} b={<b className="text-lg">₹{v.toLocaleString('en-IN')}</b>} /><div className="mt-3 h-2.5 rounded-full bg-[#f0f0f0]"><span className="block h-full rounded-full bg-brand" style={{ width: `${(v / SHOPS[0]![1]) * 100}%` }} /></div><p className="mt-2.5 text-sm text-muted">{bills} bills, rated {rating} of 5</p></li>)}
      </ul>
      <Line className="mt-5 font-display text-xl font-extrabold" a="Together" b={`₹${SHOPS.reduce((n, x) => n + x[1], 0).toLocaleString('en-IN')}`} />
    </div>
  );
}
