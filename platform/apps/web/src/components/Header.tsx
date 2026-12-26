'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { PRODUCTS, SOLUTIONS } from '@/lib/site';

const MENUS = {
  Products: PRODUCTS.map((p) => ({ href: `/products/${p.slug}`, name: p.name, note: p.short })),
  Solutions: SOLUTIONS.map((s) => ({ href: `/solutions/${s.slug}`, name: s.name, note: s.intro })),
  Resources: [
    { href: '/help', name: 'Help Centre', note: 'Set up and run your restaurant' },
    { href: '/help#getting-started', name: 'Getting Started', note: 'From account to first order' },
    { href: '/help#faq', name: 'Frequently Asked Questions', note: 'Pricing, printers and internet' },
    { href: '/demo', name: 'Contact Support', note: 'Ask us to call you' },
  ],
};
type Menu = keyof typeof MENUS;

export function Logo() {
  return (
    <span className="inline-block text-[27px] leading-none font-extrabold tracking-[-0.035em] whitespace-nowrap">
      <span className="sr-only">TableBloom</span>
      <span aria-hidden="true">Table<span className="text-brand-dark">Bl<span className="relative">o<svg viewBox="0 0 24 14" className="absolute bottom-[.58em] left-1/2 h-[.3em] w-[.5em] -translate-x-1/2"><path d="M12 14C5 14 1 9.5 1 2c7 0 11 4.5 11 12zM12 14c7 0 11-4.5 11-12-7 0-11 4.5-11 12z" className="fill-ok" /></svg></span>om</span></span>
    </span>
  );
}

export function Header() {
  const [open, setOpen] = useState<Menu | null>(null);
  const [mobile, setMobile] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const path = usePathname();
  const close = () => { setOpen(null); setMobile(false); };

  useEffect(close, [path]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const click = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    document.addEventListener('keydown', key);
    document.addEventListener('click', click);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('click', click); };
  }, []);

  const names = Object.keys(MENUS) as Menu[];
  const navLink = 'flex min-h-11 items-center rounded-md px-3 font-medium hover:bg-soft';
  return (
    <header ref={ref} className="sticky top-0 z-50 border-b border-line bg-white">
      <div className="wrap flex h-[72px] items-center justify-between gap-4">
        <Link href="/" onClick={close} aria-label="TableBloom home"><Logo /></Link>
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {names.slice(0, 2).map((m) => <MenuButton key={m} name={m} open={open === m} toggle={() => setOpen(open === m ? null : m)} />)}
          <Link href="/pricing" className={navLink}>Pricing</Link>
          <MenuButton name="Resources" open={open === 'Resources'} toggle={() => setOpen(open === 'Resources' ? null : 'Resources')} />
        </nav>
        <div className="hidden items-center gap-3 lg:flex">
          <Link href="/login" className={navLink}>Restaurant Login</Link>
          <Link href="/demo" className="btn min-h-11 px-5">Book a Demo</Link>
        </div>
        <button className="btn-sm-line lg:hidden" aria-expanded={mobile} aria-controls="mobile-menu" onClick={() => setMobile(!mobile)}>{mobile ? 'Close' : 'Menu'}</button>
      </div>

      {open && (
        <div id={`menu-${open}`} className="absolute inset-x-0 top-full hidden border-b border-line bg-white shadow-[0_24px_40px_-24px_rgb(24_25_27/0.35)] lg:block">
          <ul className="wrap grid grid-cols-3 gap-x-6 gap-y-1 py-7 xl:grid-cols-4">
            {MENUS[open].map((i) => (
              <li key={i.href}>
                <Link href={i.href} onClick={close} className="block h-full rounded-lg p-3 hover:bg-soft">
                  <span className="block font-semibold">{i.name}</span>
                  <span className="mt-0.5 block text-sm text-muted">{i.note}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {mobile && (
        <nav id="mobile-menu" aria-label="Main" className="max-h-[calc(100dvh-72px)] overflow-y-auto border-t border-line bg-white lg:hidden">
          <div className="wrap py-4">
            {names.map((m) => (
              <details key={m} className="border-b border-line">
                <summary className="flex min-h-12 cursor-pointer items-center font-semibold">{m}</summary>
                <ul className="pb-3">{MENUS[m].map((i) => <li key={i.href}><Link href={i.href} onClick={close} className="flex min-h-11 items-center pl-3">{i.name}</Link></li>)}</ul>
              </details>
            ))}
            <Link href="/pricing" onClick={close} className="flex min-h-12 items-center border-b border-line font-semibold">Pricing</Link>
            <div className="mt-5 grid gap-3">
              <Link href="/demo" onClick={close} className="btn">Book a Demo</Link>
              <Link href="/login" onClick={close} className="btn-line">Restaurant Login</Link>
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}

function MenuButton({ name, open, toggle }: { name: Menu; open: boolean; toggle: () => void }) {
  return (
    <button aria-expanded={open} aria-controls={`menu-${name}`} onClick={toggle} className={`flex min-h-11 items-center gap-1.5 rounded-md px-3 font-medium hover:bg-soft ${open ? 'bg-soft' : ''}`}>
      {name}
      <svg viewBox="0 0 12 12" className={`size-3 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
    </button>
  );
}
