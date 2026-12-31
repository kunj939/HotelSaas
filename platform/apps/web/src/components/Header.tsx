'use client';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { PRODUCTS, SOLUTIONS } from '@/lib/site';
import { Icon, type IconName } from './Icon';
import { Logo } from './Logo';

// Only fetched when somebody opens the Products menu.
const ProductVisual = dynamic(() => import('./visuals').then((m) => m.ProductVisual));

interface Item { href: string; name: string; note: string; icon: IconName; slug?: string }
const MENUS: Record<'Products' | 'Solutions' | 'Resources', Item[]> = {
  Products: PRODUCTS.map((p) => ({ href: `/products/${p.slug}`, name: p.name, note: p.short, icon: p.icon, slug: p.slug })),
  Solutions: SOLUTIONS.map((s) => ({ href: `/solutions/${s.slug}`, name: s.name, note: s.short, icon: s.icon, slug: s.slug })),
  Resources: [
    { href: '/help', name: 'Help Centre', note: 'Set up and run your restaurant', icon: 'help' },
    { href: '/help#getting-started', name: 'Getting Started', note: 'From account to first order', icon: 'start' },
    { href: '/help#faq', name: 'Frequently Asked Questions', note: 'Pricing, printers and internet', icon: 'chat' },
    { href: '/demo', name: 'Contact Support', note: 'Ask us to call you', icon: 'phone' },
  ],
};
type Menu = keyof typeof MENUS;
const NAMES = Object.keys(MENUS) as Menu[];

export function Header() {
  const [open, setOpen] = useState<Menu | null>(null);
  const [mobile, setMobile] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [overScene, setOverScene] = useState(true);
  const ref = useRef<HTMLElement>(null);
  const path = usePathname();
  const close = () => { setOpen(null); setMobile(false); };

  useEffect(close, [path]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Closing by keyboard returns focus to the button that opened the menu.
      ref.current?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
      close();
    };
    const click = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const scroll = () => { setScrolled(scrollY > 8); setOverScene((document.getElementById('scene')?.getBoundingClientRect().bottom ?? 0) > 76); };
    scroll();
    document.addEventListener('keydown', key);
    document.addEventListener('click', click);
    addEventListener('scroll', scroll, { passive: true });
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('click', click); removeEventListener('scroll', scroll); };
  }, [path]);
  useEffect(() => { document.body.style.overflow = mobile ? 'hidden' : ''; return () => { document.body.style.overflow = ''; }; }, [mobile]);

  // Over the dark opening of the home page the header is clear, with white text.
  const dark = path === '/' && overScene && !open && !mobile;
  const here = (m: Menu) => path.startsWith(`/${m.toLowerCase()}`) || (m === 'Resources' && path === '/help');
  const link = (active: boolean) => `relative flex min-h-11 items-center gap-1 px-2.5 font-medium whitespace-nowrap xl:px-3.5 transition-colors hover:text-brand-dark after:absolute after:inset-x-2.5 xl:after:inset-x-3.5 after:bottom-1 after:h-0.5 after:origin-left after:rounded-full after:bg-brand after:transition-transform after:duration-200 ${active ? 'after:scale-x-100' : 'after:scale-x-0'}`;
  const button = (m: Menu) => (
    <button key={m} aria-expanded={open === m} aria-controls={`menu-${m}`} onClick={() => setOpen(open === m ? null : m)} className={link(open === m || here(m))}>
      {m}<Icon name="down" className={`size-4 transition-transform duration-200 ${open === m ? 'rotate-180' : ''}`} />
    </button>
  );

  return (
    <header ref={ref} className={`sticky top-0 z-50 border-b text-ink transition-colors duration-200 ${dark ? 'border-transparent [--color-ink:#fff]' : `bg-white ${scrolled || open || mobile ? 'border-line' : 'border-transparent'}`}`}
      onBlur={(e) => { if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(null); }}>
      <div className="wrap flex h-[76px] items-center justify-between gap-4 lg:grid lg:grid-cols-[1fr_auto_1fr]">
        <Link href="/" onClick={close} aria-label="TableBloom home" className="justify-self-start"><Logo /></Link>
        <nav aria-label="Main" className="hidden items-center lg:flex">
          {button('Products')}{button('Solutions')}
          <Link href="/pricing" aria-current={path === '/pricing' ? 'page' : undefined} className={link(path === '/pricing')}>Pricing</Link>
          {button('Resources')}
        </nav>
        <div className="hidden items-center gap-2 justify-self-end lg:flex">
          <Link href="/login" className="flex min-h-11 items-center px-2.5 font-medium whitespace-nowrap transition-colors hover:text-brand-dark">Restaurant Login</Link>
          <Link href="/demo" className="btn min-h-11 px-5 whitespace-nowrap">Book a Demo</Link>
        </div>
        <button className="-mr-2.5 grid size-11 place-items-center rounded-lg lg:hidden" aria-label={mobile ? 'Close' : 'Menu'} aria-expanded={mobile} aria-controls="mobile-menu" onClick={() => setMobile(!mobile)}><Icon name={mobile ? 'close' : 'bars'} className="size-6" /></button>
      </div>

      {open && <Mega key={open} name={open} close={close} path={path} />}

      {mobile && (
        <nav id="mobile-menu" aria-label="Main" className="enter fixed inset-x-0 top-[77px] bottom-0 flex flex-col overflow-y-auto bg-white lg:hidden">
          <div className="wrap flex-1 py-3">
            {NAMES.map((m) => (
              <details key={m} name="mobile-menu" className="smooth group border-b border-line">
                <summary className="flex min-h-15 cursor-pointer list-none items-center justify-between font-display text-xl font-bold [&::-webkit-details-marker]:hidden">{m}<Icon name="down" className="size-5 transition-transform duration-200 group-open:rotate-180" /></summary>
                <ul className="grid pb-4 sm:grid-cols-2">{MENUS[m].map((i) => <li key={i.href}><Link href={i.href} onClick={close} className="flex min-h-12 items-center gap-3.5"><Icon name={i.icon} className="size-5 text-brand-dark" />{i.name}</Link></li>)}</ul>
              </details>
            ))}
            <Link href="/pricing" onClick={close} className="flex min-h-15 items-center border-b border-line font-display text-xl font-bold">Pricing</Link>
          </div>
          <div className="sticky bottom-0 grid grid-cols-2 gap-3 border-t border-line bg-white p-5">
            <Link href="/login" onClick={close} className="btn-line px-3">Login<span className="sr-only"> for restaurants</span></Link>
            <Link href="/demo" onClick={close} className="btn px-3">Book a Demo</Link>
          </div>
        </nav>
      )}
    </header>
  );
}

function Mega({ name, close, path }: { name: Menu; close: () => void; path: string }) {
  const items = MENUS[name];
  const [shown, setShown] = useState(items[0]!);
  const product = PRODUCTS.find((p) => name === 'Products' && p.slug === shown.slug);
  return (
    <div id={`menu-${name}`} className="enter absolute inset-x-0 top-full hidden border-y border-line bg-white shadow-[0_30px_40px_-30px_rgb(23_23_23/.35)] [animation-duration:240ms] lg:block">
      <div className="wrap grid grid-cols-[minmax(0,1fr)_340px] gap-10 py-8">
        <ul className="grid content-start grid-cols-2 gap-x-6 gap-y-1">
          {items.map((i) => (
            <li key={i.href}>
              <Link href={i.href} onClick={close} onMouseEnter={() => setShown(i)} onFocus={() => setShown(i)} aria-current={path === i.href ? 'page' : undefined}
                className={`flex gap-4 rounded-xl p-3 transition-colors hover:bg-soft ${path === i.href ? 'bg-soft' : ''}`}>
                <Icon name={i.icon} className="mt-0.5 size-6 text-brand-dark" />
                <span><span className="block font-semibold">{i.name}</span><span className="mt-0.5 block text-sm text-muted">{i.note}</span></span>
              </Link>
            </li>
          ))}
        </ul>
        <div aria-hidden="true" className="self-start overflow-hidden rounded-2xl bg-soft">
          {product ? (
            <div className="relative h-[252px] overflow-hidden"><div key={product.slug} className="absolute top-5 left-5 h-[490px] w-[700px] origin-top-left scale-[.43]"><ProductVisual kind={product.visual} /></div></div>
          ) : (
            <Image key={shown.slug ?? 'service'} src={`/places/${name === 'Solutions' ? shown.slug : 'service'}.webp`} alt="" width={680} height={528} sizes="340px" className="enter h-[264px] w-full object-cover" />
          )}
          <p className="border-t border-line bg-white px-5 py-3.5 text-sm font-semibold">{name === 'Resources' ? 'We help you set up before you open to guests' : shown.name}</p>
        </div>
      </div>
    </div>
  );
}
