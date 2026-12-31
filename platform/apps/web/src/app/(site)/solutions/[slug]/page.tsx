import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { PageScene } from '@/components/PageScene';
import { Availability, DemoBand } from '@/components/ui';
import { PRODUCTS, SOLUTIONS } from '@/lib/site';

// The upright photos are cropped to where the tables or the sweets are.
const FOCUS: Record<string, string> = { 'fine-dining': '50% 84%', 'restaurant-chains': '50% 74%', 'sweet-shops': '50% 60%' };

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => SOLUTIONS.map((s) => ({ slug: s.slug }));
const find = async (params: Props['params']) => { const { slug } = await params; return SOLUTIONS.find((s) => s.slug === slug); };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const s = await find(params);
  return s ? { title: `${s.name} software`, description: s.intro, alternates: { canonical: `/solutions/${s.slug}` } } : {};
}

export default async function SolutionPage({ params }: Props) {
  const s = await find(params);
  if (!s) notFound();
  return (
    <>
      <PageScene tall photo={`/places/${s.slug}.webp`} focus={FOCUS[s.slug]} title={s.name} text={<p>{s.intro}</p>} actions={<><Link href="/demo" className="btn">Book a free demo</Link><Link href="/sandbox" className="btn-line">Try the sandbox</Link></>} />
      <section className="band bg-soft"><div className="wrap grid gap-10 lg:grid-cols-[1fr_1.7fr] lg:gap-16">
        <h2 className="h2">How a service runs.</h2>
        <ol>{s.flow.map(([title, text], i) => (
          <li key={title} className="relative flex gap-6 pb-10 last:pb-0 not-last:before:absolute not-last:before:top-12 not-last:before:bottom-1 not-last:before:left-[21px] not-last:before:w-0.5 not-last:before:bg-brand/45">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-dark font-display text-lg font-extrabold text-white">{i + 1}</span>
            <div className="pt-1.5"><h3 className="text-2xl">{title}</h3><p className="mt-1.5 text-lg text-muted">{text}</p></div>
          </li>
        ))}</ol>
      </div></section>
      <section className="band wrap">
        <h2 className="h2">What you can use.</h2>
        <ul className="mt-8 grid gap-x-12 border-t border-line md:grid-cols-2">{PRODUCTS.map((p) => <li key={p.slug} className="border-b border-line"><Link href={`/products/${p.slug}`} className="group flex min-h-20 items-center gap-4 transition-colors hover:text-brand-dark"><Icon name={p.icon} className="size-6 text-brand-dark" /><span className="flex-1"><span className="block font-semibold">{p.name}</span><span className="block text-[15px] text-muted">{p.short}</span></span>{!p.live && <Availability live={false} />}<Icon name="arrow" className="size-5 transition-transform group-hover:translate-x-1" /></Link></li>)}</ul>
      </section>
      <DemoBand />
    </>
  );
}
