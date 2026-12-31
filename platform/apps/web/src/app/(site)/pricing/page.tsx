import type { Metadata } from 'next';
import Link from 'next/link';
import { formatPaise, TRIAL_DAYS } from '@tablebloom/shared';
import { PageScene } from '@/components/PageScene';
import { DemoBand, Faq, PlanCards, PlanTable } from '@/components/ui';
import { getPlans } from '@/lib/prices';

export async function generateMetadata(): Promise<Metadata> {
  const from = formatPaise(Math.min(...(await getPlans()).map((p) => p.monthlyPaise)));
  return { title: 'Pricing', description: `TableBloom plans start at ${from} per month per outlet, after a ${TRIAL_DAYS}-day free trial. See what each plan includes and what costs extra.`, alternates: { canonical: '/pricing' } };
}

const EXTRAS: [string, string][] = [
  ['Hardware', 'Printers, tablets and cash drawers are bought separately.'],
  ['WhatsApp and SMS', 'Provider charges depend on how many messages you send.'],
  ['Payment gateway', 'The provider charges its own fee on online payments.'],
  ['Paid AI features', 'Any usage charge will be shown before you turn a feature on.'],
];

export default function Pricing() {
  return (
    <>
      <PageScene photo="/places/restaurant-chains.webp" focus="50% 72%" title="One price per outlet." text={<p>Orders are not limited or charged per bill. Pay by the month, or for a year at once. <b className="font-semibold text-ink">Every new restaurant gets {TRIAL_DAYS} days free.</b></p>} />
      <section className="wrap pt-4 pb-18 md:pb-24">
        <h2 className="sr-only">Plans</h2>
        <PlanCards />
      </section>
      <section className="border-y border-line bg-surface"><div className="wrap grid gap-10 py-16 md:py-20 lg:grid-cols-[1fr_1.7fr] lg:gap-16">
        <h2 className="h2">What costs extra.</h2>
        <dl className="grid gap-x-12 gap-y-8 sm:grid-cols-2">{EXTRAS.map(([k, v]) => <div key={k}><dt className="font-display text-xl font-bold">{k}</dt><dd className="mt-1.5 leading-relaxed text-muted">{v}</dd></div>)}</dl>
      </div></section>
      <section className="band wrap">
        <h2 className="h2">Compare every feature.</h2>
        <p className="lead mt-4 mb-8">“Later” means it is planned and not available yet.</p>
        <PlanTable />
        <div className="sticky bottom-0 -mx-5 mt-6 border-t border-line bg-white px-5 py-3 sm:hidden"><Link href="/demo" className="btn w-full">Book a free demo</Link></div>
      </section>
      <section className="wrap grid gap-10 pb-18 md:pb-28 lg:grid-cols-[1fr_1.7fr] lg:gap-16"><h2 className="h2">Questions owners ask.</h2><Faq /></section>
      <DemoBand />
    </>
  );
}
