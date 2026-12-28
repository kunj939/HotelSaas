import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { formatPaise, TRIAL_DAYS } from '@tablebloom/shared';
import { HeroStage, PlayLink } from '@/components/Hero';
import { Tagline } from '@/components/Logo';
import { OwnerView } from '@/components/OwnerView';
import { Sandbox } from '@/components/Sandbox';
import { Showcase } from '@/components/Showcase';
import { DemoBand, Faq, Places, PlanCards } from '@/components/ui';
import { getPlans } from '@/lib/prices';

const from = async () => formatPaise(Math.min(...(await getPlans()).map((p) => p.monthlyPaise)));
export async function generateMetadata(): Promise<Metadata> {
  return { description: `Manage orders, billing, kitchen, inventory and customers with one simple restaurant management platform. From ${await from()} per month per outlet.`, alternates: { canonical: '/' } };
}

export default async function Home() {
  const start = await from();
  return (
    <>
      <section className="overflow-hidden bg-[linear-gradient(180deg,#fff,#fff_70%,#fffaf7)]">
        <div className="wrap grid items-center gap-10 pt-8 pb-14 md:pt-12 xl:min-h-[calc(100svh-76px)] xl:grid-cols-[minmax(0,44fr)_minmax(0,56fr)] xl:gap-8 xl:py-8">
          <div className="xl:relative xl:z-10">
            <Tagline className="mb-4 text-lg sm:text-xl" />
            <h1 className="hero-title">Your restaurant. <span className="block text-brand-hover">In perfect sync.</span></h1>
            <p className="mt-6 max-w-[34ch] text-lg leading-relaxed text-muted sm:text-xl sm:leading-relaxed">Manage billing, orders, kitchen and inventory from one simple platform.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/demo" className="btn max-sm:w-full">Book a free demo</Link>
              <PlayLink>See how it works</PlayLink>
            </div>
            <p className="mt-6 text-[17px] font-medium">{TRIAL_DAYS} days free for every new restaurant. <span className="block">Then from {start}/month per outlet.</span></p>
          </div>
          <HeroStage />
        </div>
      </section>

      <section id="products" className="band border-t border-line">
        <div className="wrap"><h2 className="h2">Everything your restaurant needs.</h2><Suspense><Showcase /></Suspense></div>
      </section>

      <section className="later pb-18 md:pb-28">
        <div className="wrap"><h2 className="h2 mb-10 max-w-[16ch]">Built for every kind of restaurant.</h2><Places /></div>
      </section>

      <section className="later band bg-soft">
        <div className="wrap">
          <h2 className="h2 max-w-[18ch]">Know how your restaurant is performing.</h2>
          <p className="lead mt-5 mb-12">Sales, cash and stock for the day, on the counter screen or on your phone at home.</p>
          <Suspense><OwnerView /></Suspense>
        </div>
      </section>

      <section id="explore" className="later band">
        <div className="wrap">
          <h2 className="h2">Experience TableBloom in action.</h2>
          <p className="lead mt-5 mb-10">A sample restaurant you can really use. Place an order, cook it, take the payment and watch the stock change.</p>
          <Suspense><Sandbox /></Suspense>
        </div>
      </section>

      <section className="later pb-18 md:pb-28">
        <div className="wrap">
          <h2 className="h2">One price per outlet.</h2>
          <p className="lead mt-5 mb-10">No charge per bill. Hardware, messages and payment gateway fees are separate. <Link href="/pricing" className="link">Compare plans</Link></p>
          <PlanCards />
        </div>
      </section>

      <section className="later pb-18 md:pb-28">
        <div className="wrap grid gap-10 lg:grid-cols-[1fr_1.7fr] lg:gap-16"><h2 className="h2">Questions owners ask.</h2><Faq /></div>
      </section>
      <DemoBand />
    </>
  );
}
