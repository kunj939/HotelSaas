import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { formatPaise, TRIAL_DAYS } from '@tablebloom/shared';
import { HeroStage } from '@/components/Hero';
import { OwnerView } from '@/components/OwnerView';
import { Sandbox } from '@/components/Sandbox';
import { Scene } from '@/components/Scene';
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
      <Scene price={start} days={TRIAL_DAYS} />

      <section className="band">
        <div className="wrap"><h2 className="h2 mb-10 text-center">Follow one order.</h2><HeroStage /></div>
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
