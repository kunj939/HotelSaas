import type { Metadata } from 'next';
import { DemoBand, Faq, PlanCards } from '@/components/ui';

export const metadata: Metadata = { title: 'Pricing', description: 'TableBloom plans start at ₹999 per month per outlet. See what each plan includes and what costs extra.', alternates: { canonical: '/pricing' } };

const EXTRAS: [string, string][] = [
  ['Hardware', 'Printers, tablets and cash drawers are bought separately.'],
  ['WhatsApp and SMS', 'Provider charges depend on how many messages you send.'],
  ['Payment gateway', 'The provider charges its own fee on online payments.'],
  ['Paid AI features', 'Any usage charge will be shown before you turn a feature on.'],
];

export default function Pricing() {
  return (
    <>
      <section className="wrap pt-14 pb-20 md:pt-20">
        <h1 className="h1">One price per outlet</h1>
        <p className="lead mt-5 mb-12">Orders are not limited or charged per bill. Features under “Coming later” are not available yet.</p>
        <PlanCards />
      </section>
      <section className="bg-soft"><div className="wrap grid gap-10 py-16 lg:grid-cols-[1fr_2fr]">
        <h2 className="h2">What costs extra</h2>
        <dl className="grid gap-8 sm:grid-cols-2">{EXTRAS.map(([k, v]) => <div key={k}><dt className="text-lg font-bold">{k}</dt><dd className="mt-1 text-muted">{v}</dd></div>)}</dl>
      </div></section>
      <section className="wrap grid gap-10 py-20 lg:grid-cols-[1fr_2fr]"><h2 className="h2">Questions</h2><Faq /></section>
      <DemoBand />
    </>
  );
}
