'use client';
import Link from 'next/link';
import { useState } from 'react';
import { PRODUCTS } from '@/lib/site';
import { Icon } from './Icon';
import { ProductVisual } from './visuals';

const TABS = ([['restaurant-pos', 'POS Billing'], ['qr-ordering', 'QR Ordering'], ['kitchen-display', 'Kitchen Display'], ['inventory', 'Inventory'], ['customer-crm', 'Customers'], ['analytics', 'Analytics']] as const)
  .map(([slug, label]) => ({ label, ...PRODUCTS.find((p) => p.slug === slug)! }));

export function Showcase() {
  const [at, setAt] = useState(0);
  const p = TABS[at]!;
  const onKey = (e: React.KeyboardEvent) => {
    const move = ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 0;
    if (!move) return;
    e.preventDefault();
    const to = (at + move + TABS.length) % TABS.length;
    setAt(to);
    document.getElementById(`show-${TABS[to]!.slug}`)?.focus();
  };
  return (
    <>
      <div role="tablist" aria-label="Products" onKeyDown={onKey} className="-mx-5 mt-10 flex overflow-x-auto border-b border-line px-5 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:justify-between">
        {TABS.map((t, i) => (
          <button key={t.slug} id={`show-${t.slug}`} role="tab" aria-selected={i === at} aria-controls="showcase" tabIndex={i === at ? 0 : -1}
            onClick={(e) => { setAt(i); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); }}
            className={`-mb-px flex min-h-14 shrink-0 items-center gap-2.5 border-b-[3px] px-4 font-semibold transition-colors duration-200 lg:px-5 ${i === at ? 'border-brand text-ink' : 'border-transparent text-muted hover:text-ink'}`}>
            <Icon name={t.icon} className={`size-5 ${i === at ? 'text-brand-dark' : ''}`} />{t.label}
          </button>
        ))}
      </div>
      <div id="showcase" role="tabpanel" aria-labelledby={`show-${p.slug}`} className="mt-8 grid items-center gap-10 lg:mt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)] lg:gap-16">
        <div key={p.slug} className="enter">
          <h3 className="text-[1.75rem] leading-[1.2] md:text-[2rem]">{p.intro}</h3>
          <ul className="mt-7 space-y-5">
            {p.points.map(([title, text]) => <li key={title} className="flex gap-3.5"><Icon name="check" className="mt-0.5 size-5 text-brand-dark" /><span><b className="font-semibold">{title}</b><span className="mt-0.5 block text-muted">{text}</span></span></li>)}
          </ul>
          <Link href={`/products/${p.slug}`} className="link group mt-8 inline-flex min-h-11 items-center gap-2">See {p.name}<Icon name="arrow" className="size-4 transition-transform group-hover:translate-x-1" /></Link>
        </div>
        <div className="order-first min-w-0 lg:order-none lg:min-h-[520px] [&>div]:lg:h-[520px]"><ProductVisual key={p.slug} kind={p.visual} /></div>
      </div>
    </>
  );
}
