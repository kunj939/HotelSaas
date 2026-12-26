import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { formatPaise, MIN_MONTHLY_PAISE } from '@tablebloom/shared';
import { HeroDemo } from '@/components/HeroDemo';
import { Sandbox } from '@/components/Sandbox';
import { DemoBand, Faq, PlanCards } from '@/components/ui';
import { SOLUTIONS } from '@/lib/site';

export const metadata: Metadata = { alternates: { canonical: '/' } };

const PROBLEMS: [string, string, string][] = [
  ['Slow billing', 'The bill builds itself from the table’s orders, so the cashier only checks it and takes payment.', '/products/restaurant-pos'],
  ['Missed kitchen orders', 'Each ticket stays on the kitchen screen until someone moves it forward.', '/products/kitchen-display'],
  ['Inventory wastage', 'Recipes show what should have been used. A stock count shows what was.', '/products/inventory'],
  ['Cash differences', 'Reports separate cash, UPI and card, so the cashier can count the drawer against a figure.', '/products/analytics'],
  ['Guests who do not return', 'Visit history shows who your regulars are and what they spend.', '/products/customer-crm'],
  ['Staff coordination', 'Guests, staff and the counter look at the same order status.', '/products/qr-ordering'],
];

export default function Home() {
  return (
    <>
      <section className="overflow-hidden border-b border-line bg-[#f3f3f4]">
        <div className="wrap grid gap-12 py-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] lg:gap-10 lg:py-16">
          <div className="flex flex-col justify-center">
            <h1 className="h1">Run your entire restaurant.<br className="max-sm:hidden" /> From one place.</h1>
            <p className="lead mt-6">Manage orders, billing, kitchen, inventory and customers with one simple restaurant management platform.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/demo" className="btn">Book a free demo</Link>
              <Link href="#explore" className="btn-line">Explore the product</Link>
            </div>
            <p className="mt-6 font-semibold">Starting at {formatPaise(MIN_MONTHLY_PAISE)}/month per outlet.</p>
          </div>
          <HeroDemo />
        </div>
      </section>

      <section id="explore" className="band">
        <div className="wrap">
          <h2 className="h2">Try a working restaurant</h2>
          <p className="lead mt-4 mb-9">Place an order, cook it, bill it and watch the stock and reports change. This is a small sample that runs in your browser.</p>
          <Sandbox />
        </div>
      </section>

      <section className="band bg-soft">
        <div className="wrap">
          <h2 className="h2">Built around how you serve</h2>
          <ul className="mt-10 grid grid-cols-2 gap-x-5 gap-y-9 lg:grid-cols-4">
            {SOLUTIONS.slice(0, 8).map((s) => (
              <li key={s.slug}><Link href={`/solutions/${s.slug}`} className="group block">
                <Image src={`/dishes/${s.photo}.jpg`} alt="" width={560} height={420} sizes="(min-width:1024px) 280px, 50vw" className="aspect-[4/3] w-full rounded-lg object-cover" />
                <h3 className="mt-4 text-lg group-hover:underline">{s.name}</h3>
                <p className="mt-1 text-muted max-sm:hidden">{s.intro}</p>
              </Link></li>
            ))}
          </ul>
          <p className="mt-10"><Link href="/solutions/restaurant-chains" className="link">Running several outlets? See restaurant chains</Link></p>
        </div>
      </section>

      <section className="band">
        <div className="wrap grid gap-10 lg:grid-cols-[1fr_2fr]">
          <h2 className="h2">The problems that cost you money every day</h2>
          <ul className="grid gap-x-10 sm:grid-cols-2">
            {PROBLEMS.map(([name, text, href]) => (
              <li key={name} className="border-t border-line py-6">
                <h3 className="text-xl"><Link href={href} className="hover:underline">{name}</Link></h3>
                <p className="mt-2 text-muted">{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <h2 className="h2">One price per outlet</h2>
          <p className="lead mt-4 mb-10">Hardware, messaging and payment gateway charges are separate. <Link href="/pricing" className="link">See full pricing</Link></p>
          <PlanCards />
        </div>
      </section>

      <section className="band bg-soft">
        <div className="wrap grid gap-10 lg:grid-cols-[1fr_2fr]"><h2 className="h2">Questions owners ask</h2><Faq /></div>
      </section>
      <DemoBand />
    </>
  );
}
