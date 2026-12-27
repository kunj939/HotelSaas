import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { notFound } from 'next/navigation';
import { type Design, formatPaise, normaliseMobile } from '@tablebloom/shared';
import { FoodMark } from '@/components/FoodMark';
import { media, RestaurantSite } from '@/components/RestaurantLook';
import type { Menu } from '@/lib/client';

interface Site extends Menu { restaurant: { name: string; city: string | null; address: string | null; phone: string | null; about: string; hours: string }; design: Design | null; ordering: boolean }
type Props = { params: Promise<{ slug: string }> };

async function load(slug: string): Promise<Site> {
  const api = (process.env.API_ORIGIN ?? 'http://127.0.0.1:4000').replace(/\/$/, '');
  const r = await fetch(`${api}/v1/public/sites/${encodeURIComponent(slug)}`, { cache: 'no-store' });
  if (r.status === 404) notFound();
  if (!r.ok) throw new Error(`Restaurant website: the API answered ${r.status}`);
  return r.json();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { restaurant: r, design } = await load((await params).slug);
  return { title: { absolute: `${r.name}${r.city ? `, ${r.city}` : ''}: menu, address and hours` }, description: r.about || `Menu and contact details of ${r.name}.`, openGraph: { siteName: r.name, ...(design?.hero ? { images: [media(design.hero)] } : {}) } };
}

export default async function RestaurantPage({ params }: Props) {
  const { slug } = await params;
  const { restaurant: r, design, ordering, categories, items } = await load(slug);
  const foot = <p className="mt-14 text-center text-sm text-muted">Website by <Link href="/" className="ml-1 inline-flex min-h-11 items-center align-middle"><Logo className="text-lg" /></Link></p>;
  if (design) return <RestaurantSite design={design} info={r} menu={{ categories, items }} orderAt={ordering ? `/order/${encodeURIComponent(slug)}` : undefined} foot={foot} />;
  const mobile = normaliseMobile(r.phone ?? ''), hasMobile = /^[6-9]\d{9}$/.test(mobile);
  const place = [r.address, r.address?.includes(r.city ?? '') ? '' : r.city].filter(Boolean).join(', ');
  return (
    <main>
      <header className="bg-ink text-white"><div className="mx-auto max-w-[900px] px-5 py-14 md:py-20">
        <h1 className="text-4xl md:text-6xl">{r.name}</h1>
        {r.about && <p className="mt-5 max-w-[55ch] text-lg leading-relaxed text-white/85">{r.about}</p>}
        <div className="mt-8 flex flex-wrap gap-3">
          {ordering && <Link href={`/order/${encodeURIComponent(slug)}`} className="btn">Order online</Link>}
          {r.phone && <a href={`tel:${r.phone.replace(/[^\d+]/g, '')}`} className={ordering ? 'btn-line' : 'btn'}>Call {r.phone}</a>}
          {hasMobile && <a href={`https://wa.me/91${mobile}`} rel="noreferrer" className="btn-line">WhatsApp</a>}
          {place && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.name}, ${place}`)}`} rel="noreferrer" className="btn-line">Directions</a>}
        </div>
      </div></header>
      <div className="mx-auto max-w-[900px] px-5 pb-16">
        {(place || r.hours) && <dl className="grid gap-6 border-b border-line py-8 sm:grid-cols-2">{place && <div><dt className="font-bold">Address</dt><dd className="mt-1">{place}</dd></div>}{r.hours && <div><dt className="font-bold">Open</dt><dd className="mt-1">{r.hours}</dd></div>}</dl>}
        <h2 className="pt-10 text-3xl">Menu</h2>
        {categories.map((c) => { const list = items.filter((i) => i.categoryId === c.id); return list.length > 0 && (
          <section key={c.id} className="pt-8"><h3 className="border-b-2 border-ink pb-2 text-xl">{c.name}</h3><ul className="gap-x-12 md:columns-2">{list.map((i) => (
            <li key={i.id} className="flex break-inside-avoid justify-between gap-4 border-b border-line py-3"><span><FoodMark type={i.foodType} /> {i.name}{i.description && <span className="block text-sm text-muted">{i.description}</span>}</span><b className="shrink-0 text-right">{i.variants.length ? i.variants.map((v) => <span key={v.name} className="block"><span className="font-normal text-muted">{v.name}</span> {formatPaise(v.pricePaise)}</span>) : formatPaise(i.pricePaise)}</b></li>))}</ul></section>); })}
        <p className="mt-14 text-sm text-muted">Website by <Link href="/" className="ml-1 inline-flex min-h-11 items-center align-middle"><Logo className="text-lg" /></Link></p>
      </div>
    </main>
  );
}
