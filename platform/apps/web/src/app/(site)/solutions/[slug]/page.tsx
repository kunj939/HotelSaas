import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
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
      <section className="bg-soft"><div className="wrap grid items-center gap-10 py-12 md:grid-cols-2 md:py-16">
        <div><h1 className="h1">{s.name}</h1><p className="lead mt-5">{s.intro}</p><Link href="/demo" className="btn mt-8">Book a free demo</Link></div>
        <Image src={`/dishes/${s.photo}.jpg`} alt="" width={1024} height={768} priority sizes="(min-width:768px) 50vw, 100vw" className="aspect-[4/3] w-full rounded-xl object-cover" />
      </div></section>
      <section className="wrap py-16">
        <h2 className="h2">How a service runs</h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3">{s.flow.map(([title, text]) => <li key={title} className="border-t-2 border-ink pt-5"><h3 className="text-xl">{title}</h3><p className="mt-2 text-muted">{text}</p></li>)}</ol>
      </section>
      <section className="wrap pb-20">
        <h2 className="h2">What you can use</h2>
        <ul className="mt-6 grid gap-x-12 md:grid-cols-2">{PRODUCTS.map((p) => <li key={p.slug} className="flex min-h-16 items-center justify-between gap-4 border-b border-line"><Link href={`/products/${p.slug}`} className="font-semibold hover:underline">{p.name}</Link><Availability live={p.live} /></li>)}</ul>
      </section>
      <DemoBand />
    </>
  );
}
