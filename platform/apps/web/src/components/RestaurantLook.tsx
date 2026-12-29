// The three designs a restaurant can choose. The website, the guest's phone menu and the preview all draw from here,
// so they cannot drift apart. Layout follows the width of the container, which lets the preview show a phone or a desktop.
import type { CSSProperties, ReactNode } from 'react';
import { brandColors, type Design, formatPaise, normaliseMobile, type Template } from '@tablebloom/shared';
import { FoodMark } from './FoodMark';

export interface LookItem { id: string; categoryId: string; name: string; description: string; foodType: 'veg' | 'nonveg' | 'egg'; pricePaise: number; variants: { name: string; pricePaise: number }[]; photo?: string | null }
export interface LookMenu { categories: { id: string; name: string }[]; items: LookItem[] }
export interface LookInfo { name: string; city: string | null; address: string | null; phone: string | null; about: string; hours: string }

export const media = (id: string) => `/v1/public/media/${id}`;
export const PAPER: Record<Template, string> = { cafe: '#fbf7f0', dining: '#fffdf9', quick: '#ffffff' };
const LINES: Record<Template, string> = { cafe: '#ebe1d3', dining: '#e4dccf', quick: '#e8e8e8' };
/** Recolours everything inside, shared buttons and links included. */
export function lookStyle(d: Design): CSSProperties {
  const c = brandColors(d.color, PAPER[d.template]);
  return { '--color-brand-dark': c.text, '--fill': c.fill, '--on-fill': c.on, '--color-line': LINES[d.template], '--color-soft': `color-mix(in srgb, ${c.text} 7%, ${PAPER[d.template]})`, backgroundColor: PAPER[d.template] } as CSSProperties;
}
const serif = 'font-(family-name:--font-serif) tracking-normal';
export const titleFont = (d: Design) => (d.template === 'dining' ? serif : '');

const Price = ({ i, className = '' }: { i: LookItem; className?: string }) => (
  <span className={`font-semibold tabular-nums ${className}`}>{i.variants.length ? i.variants.map((v, n) => <span key={v.name} className="whitespace-nowrap">{n > 0 && <span className="px-1.5 text-muted">/</span>}<span className="font-normal text-muted">{v.name}</span> {formatPaise(v.pricePaise)}</span>) : formatPaise(i.pricePaise)}</span>
);
const Photo = ({ i, className }: { i: LookItem; className: string }) => (i.photo ? <img src={media(i.photo)} alt="" loading="lazy" decoding="async" className={`shrink-0 bg-black/5 object-cover ${className}`} /> : null);

/** Every category and dish. `action` adds a button to each dish on the ordering page. */
export function MenuList({ design: d, menu, action, wide }: { design: Design; menu: LookMenu; action?: (i: LookItem) => ReactNode; wide?: boolean }) {
  const t = d.template, photos = d.layout === 'photos';
  const groups = menu.categories.map((c) => ({ ...c, list: menu.items.filter((i) => i.categoryId === c.id) })).filter((g) => g.list.length > 0);
  const text = (i: LookItem) => i.description && <span className="mt-0.5 block text-sm leading-snug text-muted">{i.description}</span>;
  const card = (i: LookItem) => (
    <li key={i.id} className={`flex min-w-0 flex-col overflow-hidden ${t === 'cafe' ? 'rounded-2xl bg-white shadow-[0_1px_2px_rgb(60_40_20/0.06)]' : t === 'quick' ? 'rounded-lg border border-line' : 'border-b border-line'}`}>
      <Photo i={i} className="aspect-4/3 w-full" />
      <div className={`flex flex-1 flex-col gap-2 ${t === 'dining' ? 'items-center py-4 text-center' : 'p-3.5'}`}>
        <p className={`leading-snug font-semibold ${t === 'dining' ? `text-xl ${serif}` : ''}`}><FoodMark type={i.foodType} /> {i.name}{text(i) && <span className="font-sans font-normal">{text(i)}</span>}</p>
        <div className={`mt-auto flex w-full flex-wrap items-center gap-2 ${t === 'dining' ? 'justify-center' : 'justify-between'}`}><Price i={i} className={t === 'quick' ? 'text-lg' : ''} />{action?.(i)}</div>
      </div>
    </li>
  );
  const row = (i: LookItem) => (t === 'dining'
    ? <li key={i.id} className="break-inside-avoid py-3.5"><div className="flex items-baseline gap-2"><span className={`min-w-0 text-xl leading-tight font-semibold ${serif}`}><FoodMark type={i.foodType} /> {i.name}</span><span aria-hidden="true" className="min-w-4 flex-1 translate-y-[-3px] border-b border-dotted border-[#a89a86]" /><Price i={i} className="max-w-[55%] shrink-0 text-right" /></div><div className="flex items-end justify-between gap-4"><span className="min-w-0">{text(i)}</span>{action && <span className="shrink-0 pt-2">{action(i)}</span>}</div></li>
    : <li key={i.id} className={`flex break-inside-avoid items-center gap-3.5 ${t === 'cafe' ? 'mb-3 rounded-2xl bg-white p-3.5 shadow-[0_1px_2px_rgb(60_40_20/0.06)]' : 'border-b border-line py-3'}`}><Photo i={i} className={t === 'cafe' ? 'size-18 rounded-xl' : 'size-16 rounded-md'} /><div className="min-w-0 flex-1"><p className="leading-snug font-semibold"><FoodMark type={i.foodType} /> {i.name}</p>{text(i)}<Price i={i} className={`mt-1 inline-block ${t === 'quick' ? 'text-lg font-bold' : ''}`} /></div>{action?.(i)}</li>);
  return (
    <div className={wide ? '' : 'px-5'}>{groups.map((g) => (
      <section key={g.id} id={`c-${g.id}`} className={wide ? 'scroll-mt-20 pt-10' : 'scroll-mt-28 pt-7'}>
        <h2 className={t === 'dining' ? `mb-3 flex items-center gap-4 text-3xl font-semibold ${serif} before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line` : t === 'quick' ? 'mb-2 text-2xl font-extrabold' : 'mb-3.5 text-xl'}>{g.name}</h2>
        {photos ? <ul className="grid grid-cols-2 gap-3 @3xl:grid-cols-3 @3xl:gap-5 @5xl:grid-cols-4">{g.list.map(card)}</ul> : <ul className={wide ? 'gap-x-14 @3xl:columns-2' : ''}>{g.list.map(row)}</ul>}
      </section>))}</div>
  );
}

const Logo = ({ d, name, className }: { d: Design; name: string; className: string }) => (d.logo ? <img src={media(d.logo)} alt={`${name} logo`} className={`object-contain ${className}`} /> : null);

/** The top of the guest's phone menu. */
export function GuestHead({ design: d, name, line, children }: { design: Design; name: string; line: string; children?: ReactNode }) {
  if (d.template === 'dining') return <header className="px-5 pt-8 pb-5 text-center"><Logo d={d} name={name} className="mx-auto mb-4 h-16 max-w-40" /><h1 className={`text-[40px] leading-none font-semibold ${serif}`}>{name}</h1><p className="mt-2 text-lg text-muted">{line}</p>{d.hero && <img src={media(d.hero)} alt="" className="mt-5 aspect-21/9 w-full object-cover" />}{children}</header>;
  if (d.template === 'quick') return <header className="bg-(--fill) px-5 py-6 text-(--on-fill)"><div className="flex items-center justify-between gap-4"><div className="min-w-0"><h1 className="text-[34px] leading-none font-extrabold">{name}</h1><p className="mt-2 text-lg font-semibold">{line}</p></div><Logo d={d} name={name} className="size-16 shrink-0 rounded-lg bg-white p-1" /></div>{children}</header>;
  return <header className="px-5 pt-5 pb-4">{d.hero && <img src={media(d.hero)} alt="" className="mb-5 aspect-16/9 w-full rounded-3xl object-cover" />}<div className="flex items-center gap-3.5"><Logo d={d} name={name} className="size-14 shrink-0 rounded-full bg-white p-1" /><div className="min-w-0"><h1 className="text-[28px] leading-tight">{name}</h1><p className="text-lg text-muted">{line}</p></div></div>{children}</header>;
}

/** The restaurant's website. `orderAt` is set while it takes online orders. */
export function RestaurantSite({ design: d, info: r, menu, orderAt, foot }: { design: Design; info: LookInfo; menu: LookMenu; orderAt?: string; foot?: ReactNode }) {
  const mobile = normaliseMobile(r.phone ?? ''), place = [r.address, r.address?.includes(r.city ?? '') ? '' : r.city].filter(Boolean).join(', '), map = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.name}, ${place}`)}`;
  const t = d.template, center = t === 'dining';
  const first = t === 'quick' ? 'btn bg-(--on-fill)! text-(--fill)!' : 'btn', rest = t === 'quick' ? 'btn border border-(--on-fill)/40 bg-transparent!' : 'btn-line bg-transparent';
  const links = (
    <div className={`mt-7 flex flex-wrap gap-3 ${center ? 'justify-center' : ''}`}>
      {orderAt && <a href={orderAt} className={first}>Order online</a>}
      {r.phone && <a href={`tel:${r.phone.replace(/[^\d+]/g, '')}`} className={orderAt ? rest : first}>Call {r.phone}</a>}
      {/^[6-9]\d{9}$/.test(mobile) && <a href={`https://wa.me/91${mobile}`} rel="noreferrer" className={rest}>WhatsApp</a>}
      {place && <a href={map} rel="noreferrer" className={rest}>Directions</a>}
    </div>
  );
  const about = r.about && <p className={`mt-5 max-w-[56ch] text-lg leading-relaxed ${center ? 'mx-auto' : ''} ${t === 'quick' ? '' : 'text-ink/75'}`}>{r.about}</p>;
  const facts = (place || r.hours) && <dl className={`grid gap-6 border-line py-8 @2xl:grid-cols-2 ${center ? 'border-y text-center' : 'border-b'}`}>{r.hours && <div><dt className="font-bold">Open</dt><dd className="mt-1">{r.hours}</dd></div>}{place && <div><dt className="font-bold">Find us</dt><dd className="mt-1">{place}</dd></div>}</dl>;
  const inside = 'mx-auto w-full max-w-[1080px] px-5 @3xl:px-8';
  const jump = t === 'quick' && menu.categories.length > 1 && <nav aria-label="Menu categories" className="sticky top-0 z-10 border-b border-line bg-white"><div className={`${inside} flex gap-2 overflow-x-auto py-3`}>{menu.categories.filter((c) => menu.items.some((i) => i.categoryId === c.id)).map((c) => <a key={c.id} href={`#c-${c.id}`} className="flex min-h-11 shrink-0 items-center rounded-full border border-line px-4 font-semibold hover:border-ink">{c.name}</a>)}</div></nav>;
  return (
    <main style={lookStyle(d)} className="branded @container min-h-dvh">
      {t === 'cafe' && <header className={`${inside} grid items-center gap-8 pt-8 pb-10 @3xl:pt-14 ${d.hero ? '@3xl:grid-cols-[1fr_1.05fr]' : ''}`}><div><Logo d={d} name={r.name} className="mb-6 size-20 rounded-full bg-white p-1.5" /><h1 className="text-[40px] leading-[1.05] font-extrabold tracking-[-0.035em] @3xl:text-6xl">{r.name}</h1>{about}{links}</div>{d.hero && <img src={media(d.hero)} alt="" className="aspect-4/3 w-full rounded-[28px] object-cover @max-3xl:order-first" />}</header>}
      {t === 'dining' && <header className={`pt-10 text-center @3xl:pt-16 ${d.hero ? '' : 'pb-10'}`}><div className={inside}><Logo d={d} name={r.name} className="mx-auto mb-6 h-20 max-w-48" /><h1 className={`text-5xl leading-none font-semibold @3xl:text-7xl ${serif}`}>{r.name}</h1>{about}{links}</div>{d.hero && <img src={media(d.hero)} alt="" className="mt-10 aspect-4/3 w-full object-cover @3xl:aspect-21/9" />}</header>}
      {t === 'quick' && <header className="overflow-hidden bg-(--fill) text-(--on-fill)"><div className={`${inside} grid items-center gap-8 py-9 @3xl:py-14 ${d.hero ? '@3xl:grid-cols-[1.1fr_1fr]' : ''}`}><div><Logo d={d} name={r.name} className="mb-5 size-20 rounded-xl bg-white p-1.5" /><h1 className="text-5xl leading-[0.98] font-extrabold tracking-[-0.045em] @3xl:text-7xl">{r.name}</h1>{about}{links}</div>{d.hero && <img src={media(d.hero)} alt="" className="aspect-4/3 w-full rounded-xl object-cover" />}</div></header>}
      {jump}
      <div className={`${inside} pb-16`}>{facts}{menu.items.length > 0 ? <MenuList design={d} menu={menu} wide /> : <p className="py-12 text-center text-muted">The menu will be here soon.</p>}{foot}</div>
    </main>
  );
}
