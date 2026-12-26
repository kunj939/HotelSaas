import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { Availability, DemoBand } from '@/components/ui';
import { PRODUCTS, SOLUTIONS } from '@/lib/site';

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
      <section className="wrap grid items-center gap-10 py-8 md:py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:gap-16">
        <div><h1 className="h1">{s.name}</h1><p className="lead mt-5 md:text-xl">{s.intro}</p><div className="mt-8 flex flex-wrap gap-3"><Link href="/demo" className="btn">Book a free demo</Link><Link href="/sandbox" className="btn-line">Try the sandbox</Link></div></div>
        <Image src={`/places/${s.slug}.webp`} alt="" width={1400} height={1000} priority sizes="(min-width:1024px) 55vw, 100vw" className="aspect-[4/3] w-full rounded-3xl object-cover lg:aspect-[7/5]" />
      </section>
      <section className="band mt-6 bg-soft"><div className="wrap grid gap-10 lg:grid-cols-[1fr_1.7fr] lg:gap-16">
        <h2 className="h2">How a service runs.</h2>
        <ol>{s.flow.map(([title, text], i) => (
          <li key={title} className="relative flex gap-6 pb-10 last:pb-0 not-last:before:absolute not-last:before:top-12 not-last:before:bottom-1 not-last:before:left-[21px] not-last:before:w-0.5 not-last:before:bg-[#f3cdbd]">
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
