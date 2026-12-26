import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Sandbox } from '@/components/Sandbox';
import { Availability, DemoBand } from '@/components/ui';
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
  return (
    <>
      <section className="bg-soft"><div className="wrap py-14 md:py-20">
        <Availability live={p.live} />
        <h1 className="h1 mt-4">{p.name}</h1>
        <p className="lead mt-5">{p.intro}</p>
        <div className="mt-8 flex flex-wrap gap-3"><Link href="/demo" className="btn">Book a free demo</Link><Link href="/pricing" className="btn-line">See pricing</Link></div>
      </div></section>
      <section className="wrap grid gap-8 py-14 md:grid-cols-3">
        {p.points.map(([title, text]) => <div key={title}><h2 className="text-xl">{title}</h2><p className="mt-2 text-muted">{text}</p></div>)}
      </section>
      <section className="wrap pb-20">
        <h2 className="h2 mb-3">Try it with sample data</h2>
        <p className="lead mb-8">{p.live ? 'A small sample that shows how orders move through the restaurant.' : 'This preview shows the workflow we are building. It is not yet available to restaurants.'}</p>
        <Sandbox start={p.tab} />
      </section>
      <DemoBand />
    </>
  );
}
