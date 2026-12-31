'use client';
import { useState } from 'react';
import { PhoneShell } from './Hero';

// One sample day in whole rupees. Every other figure on the dashboard is worked out from these rows.
const HOURS: [number, number, number][] = [[11, 3, 1480], [12, 6, 3120], [13, 11, 6240], [14, 9, 4980], [15, 4, 1860], [16, 3, 1290], [17, 4, 1720], [18, 6, 3180], [19, 12, 6930], [20, 15, 8940], [21, 10, 6010], [22, 3, 1610]];
const DISHES: [string, number][] = [['Garlic Naan', 74], ['Paneer Lababdar', 31], ['Sweet Lassi', 28], ['Paneer Malai Tikka', 22], ['Jeera Rice', 19]];
const PAID: [string, number, string][] = [['UPI', 28640, '#d94010'], ['Cash', 10260, '#2a78d6'], ['Card', 8460, '#b8860b']];
const LOW: [string, string][] = [['Butter', '350 g left'], ['Cream', '280 g left']];
const OPENING = 3000, SPENT = 1450, COUNTED = 11790;

const SALES = HOURS.reduce((n, h) => n + h[2], 0), ORDERS = HOURS.reduce((n, h) => n + h[1], 0);
const PEAK = HOURS.reduce((a, b) => (b[2] > a[2] ? b : a));
const EXPECTED = OPENING + PAID[1]![1] - SPENT;
const rs = (n: number) => `${n < 0 ? '−' : ''}₹${Math.abs(n).toLocaleString('en-IN')}`;
const hour = (h: number) => `${h > 12 ? h - 12 : h} ${h >= 12 ? 'pm' : 'am'}`;

export function OwnerView() {
  return (
    <div className="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_250px] lg:gap-8">
      <div className="day overflow-hidden rounded-2xl border border-line bg-white shadow-[0_30px_60px_-40px_rgb(74_38_16/.5)]">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-line px-5 py-4 sm:px-7"><p className="font-display text-lg font-bold">Bloom Bistro, today</p><p className="text-sm text-muted">Sample data</p></div>
        <dl className="grid grid-cols-2 gap-y-6 border-b border-line px-5 py-6 sm:grid-cols-4 sm:px-7">
          {[['Sales', rs(SALES)], ['Orders', String(ORDERS)], ['Average order', rs(Math.round(SALES / ORDERS))], ['Busiest hour', `${hour(PEAK[0])} to ${hour(PEAK[0] + 1)}`]].map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="mt-1 font-display text-[1.6rem] leading-tight font-extrabold tracking-tight sm:text-[1.75rem]">{v}</dd></div>)}
        </dl>
        <div className="border-b border-line px-5 py-6 sm:px-7"><HourChart /></div>
        <div className="grid gap-px bg-line md:grid-cols-2">
          <section className="bg-white px-5 py-6 sm:px-7">
            <h3 className="text-base">Top dishes, plates sold</h3>
            <ul className="mt-4 space-y-3">{DISHES.map(([n, q]) => <li key={n} className="grid grid-cols-[140px_minmax(0,1fr)_28px] items-center gap-3 text-[15px]"><span>{n}</span><span className="h-3.5 rounded-r bg-[#e9835f]" style={{ width: `${(q / DISHES[0]![1]) * 100}%` }} /><span className="text-right font-semibold tabular-nums">{q}</span></li>)}</ul>
          </section>
          <section className="bg-white px-5 py-6 sm:px-7"><h3 className="text-base">How guests paid</h3><Payments /></section>
          <section className="bg-white px-5 py-6 sm:px-7">
            <h3 className="text-base">Cash drawer</h3>
            <dl className="mt-3 space-y-2 text-[15px]">
              {[['Opening cash', OPENING], ['Cash sales', PAID[1]![1]], ['Paid out', -SPENT], ['Should be there', EXPECTED], ['Counted', COUNTED]].map(([k, v], i) => <div key={k} className={`flex justify-between ${i === 3 ? 'border-t border-line pt-2 font-semibold' : ''}`}><dt>{k}</dt><dd className="tabular-nums">{rs(v as number)}</dd></div>)}
            </dl>
            <p className="mt-3 rounded-lg bg-[#fdf0d9] px-3 py-2 text-[15px] font-medium text-warn">{rs(EXPECTED - COUNTED)} short. Check the 9 pm change.</p>
          </section>
          <section className="bg-white px-5 py-6 sm:px-7">
            <h3 className="text-base">Running low</h3>
            <ul className="mt-3 divide-y divide-line text-[15px]">{LOW.map(([n, q]) => <li key={n} className="flex justify-between py-3"><span className="font-medium">{n}</span><span className="text-warn">{q}</span></li>)}</ul>
            <p className="mt-2 text-[15px] text-muted">Both are used in Paneer Malai Tikka or Garlic Naan, so order before dinner tomorrow.</p>
          </section>
        </div>
      </div>
      <div className="mx-auto w-[250px] max-lg:hidden">
        <PhoneShell>
          <div className="px-4 pt-1 pb-5 text-[13px]">
            <p className="text-muted">Bloom Bistro, today</p>
            <p className="font-display text-[28px] font-extrabold tracking-tight">{rs(SALES)}</p>
            <p className="text-muted">{ORDERS} orders, {rs(Math.round(SALES / ORDERS))} average</p>
            <div aria-hidden="true" className="mt-4 flex h-24 items-end gap-1 border-b border-ink/20">{HOURS.map(([h, , v]) => <span key={h} className={`flex-1 rounded-t-[3px] ${h === PEAK[0] ? 'bg-brand' : 'bg-[#f7c3b0]'}`} style={{ height: `${(v / PEAK[2]) * 100}%` }} />)}</div>
            <p className="mt-1.5 flex justify-between text-[11px] text-muted"><span>11 am</span><span>10 pm</span></p>
            <div className="mt-4 space-y-2.5 border-t border-line pt-4">{PAID.map(([n, v, c]) => <p key={n} className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: c }} />{n}<span className="ml-auto tabular-nums">{rs(v)}</span></p>)}</div>
            <p className="mt-4 rounded-lg bg-[#fdf0d9] p-3 font-medium text-warn">Butter and cream are low</p>
            <p className="mt-2 rounded-lg bg-surface p-3">Cash drawer {rs(EXPECTED - COUNTED)} short</p>
          </div>
        </PhoneShell>
        <p className="mt-4 text-center text-[15px] text-muted">The same day on your phone</p>
      </div>
    </div>
  );
}

function HourChart() {
  const [on, setOn] = useState<number | null>(null);
  const [h, orders, value] = HOURS[on ?? HOURS.indexOf(PEAK)]!;
  return (
    <figure>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4"><span className="font-display font-bold">Sales by hour</span><span className="text-[15px] text-muted"><b className="font-semibold text-ink">{hour(h)} to {hour(h + 1)}</b>: {rs(value)}, {orders} orders</span></figcaption>
      <div className="relative mt-5 h-[190px]" onMouseLeave={() => setOn(null)}>
        {[0, 3000, 6000, 9000].map((v) => <div key={v} className={`absolute inset-x-0 border-t ${v ? 'border-line' : 'border-ink/30'}`} style={{ bottom: `${(v / 9000) * 100}%` }}>{v > 0 && <span className="absolute -top-2.5 left-0 bg-white pr-2 text-[13px] text-muted">₹{v / 1000}k</span>}</div>)}
        <ul className="absolute inset-0 left-10 flex">
          {HOURS.map(([x, n, v], i) => (
            <li key={x} tabIndex={0} aria-label={`${hour(x)}: ${rs(v)}, ${n} orders`} onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)} onClick={() => setOn(i)} className="flex flex-1 items-end justify-center px-[2px] outline-offset-0">
              <span className={`w-full max-w-8 rounded-t transition-colors duration-200 ${on === i || (on === null && x === PEAK[0]) ? 'bg-brand' : 'bg-[#f7c3b0]'}`} style={{ height: `${(v / 9000) * 100}%` }} />
            </li>
          ))}
        </ul>
      </div>
      <div aria-hidden="true" className="mt-2 ml-10 flex text-center text-[13px] text-muted">{HOURS.map(([x], i) => <span key={x} className={`flex-1 ${i % 2 ? 'max-sm:invisible' : ''}`}>{x > 12 ? x - 12 : x}</span>)}</div>
    </figure>
  );
}

function Payments() {
  return (
    <>
      <div aria-hidden="true" className="mt-5 flex h-4 gap-[2px]">{PAID.map(([n, v, c]) => <span key={n} title={`${n}: ${rs(v)}`} className="first:rounded-l last:rounded-r" style={{ width: `${(v / SALES) * 100}%`, background: c }} />)}</div>
      <ul className="mt-4 divide-y divide-line text-[15px]">{PAID.map(([n, v, c]) => <li key={n} className="flex items-center gap-2.5 py-2.5"><span className="size-3 rounded-sm" style={{ background: c }} />{n}<span className="ml-auto text-muted">{Math.round((v / SALES) * 100)}%</span><span className="w-20 text-right font-semibold tabular-nums">{rs(v)}</span></li>)}</ul>
    </>
  );
}
