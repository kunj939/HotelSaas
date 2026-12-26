import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { Sandbox } from '@/components/Sandbox';
import { Availability, DemoBand } from '@/components/ui';
import { ProductVisual } from '@/components/visuals';
import { PRODUCTS } from '@/lib/site';

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => PRODUCTS.map((p) => ({ slug: p.slug }));
const find = async (params: Props['params']) => { const { slug } = await params; return PRODUCTS.find((p) => p.slug === slug); };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await find(params);
  return p ? { title: p.name, description: p.intro, alternates: { canonical: `/products/${p.slug}` } } : {};
}

export default async function ProductPage({ params }: Props) {
  const p = await find(params);
  if (!p) notFound();
  const at = PRODUCTS.indexOf(p), more = [1, 2, 3].map((n) => PRODUCTS[(at + n) % PRODUCTS.length]!);
  return (
    <>
      <section className="bg-[linear-gradient(180deg,#fff,#fff7f2)]"><div className="wrap grid items-center gap-12 py-10 md:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:gap-16">
        <div>
          {!p.live && <Availability live={false} />}
          <h1 className="h1">{p.name}</h1>
          <p className="lead mt-5 md:text-xl">{p.intro}</p>
          <div className="mt-8 flex flex-wrap gap-3"><Link href="/demo" className="btn">Book a free demo</Link><Link href="#try" className="btn-line">Try it here</Link></div>
        </div>
        <div className="min-w-0"><ProductVisual kind={p.visual} /></div>
      </div></section>
      <section className="border-y border-line"><div className="wrap grid gap-x-12 gap-y-9 py-14 md:grid-cols-3 md:py-18">
        {p.points.map(([title, text]) => <div key={title}><h2 className="text-[1.4rem]">{title}</h2><p className="mt-2.5 text-[17px] leading-relaxed text-muted">{text}</p></div>)}
      </div></section>
      <section id="try" className="band wrap">
        <h2 className="h2">Try it with sample data.</h2>
        <p className="lead mt-4 mb-9">{p.live ? 'This is a sample restaurant. Follow one order, or explore on your own.' : 'This preview shows the workflow we are building. It is not yet available to restaurants.'}</p>
        <Sandbox start={p.tab} />
      </section>
      <section className="wrap pb-18 md:pb-28">
        <h2 className="h2">Works together with.</h2>
        <ul className="mt-8 border-t border-line">
          {more.map((m) => <li key={m.slug}><Link href={`/products/${m.slug}`} className="group flex items-center gap-5 border-b border-line py-6 transition-colors hover:text-brand-dark"><Icon name={m.icon} className="size-7 text-brand-dark" /><span className="min-w-0 flex-1"><span className="block font-display text-xl font-bold">{m.name}</span><span className="text-muted">{m.short}</span></span><Icon name="arrow" className="size-5 transition-transform group-hover:translate-x-1" /></Link></li>)}
        </ul>
      </section>
      <DemoBand />
    </>
  );
}
