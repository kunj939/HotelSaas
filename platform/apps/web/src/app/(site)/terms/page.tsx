import type { Metadata } from 'next';

import { PageScene } from '@/components/PageScene';

export const metadata: Metadata = { title: 'Terms', alternates: { canonical: '/terms' } };

// Draft. Needs legal review before launch (see docs/PROGRESS.md).
const PARTS: [string, string][] = [
  ['This website', 'The sandbox uses sample data and is a preview. Features listed under “Coming later” are not available and may change.'],
  ['Subscriptions', 'Prices are per outlet. The amount is shown before you pay. A plan starts after we have checked the payment, and it does not renew by itself.'],
  ['Your restaurant’s information', 'You are responsible for the accuracy of your menu, prices, tax settings, allergen information and photos. Ask your accountant to check tax settings and invoice formats.'],
  ['Orders and payments', 'The restaurant accepts, prepares and is paid for each order. TableBloom provides the software.'],
  ['Availability', 'The service needs a working device and internet connection. Keep a manual way to take orders during an outage.'],
];

export default function Terms() {
  return (
    <article>
      <PageScene photo="/places/cafes.webp" focus="50% 60%" title="Terms" />
      <div className="wrap pb-24 [&>section]:max-w-[720px]">
      {PARTS.map(([t, d]) => <section key={t} className="mt-9"><h2 className="text-xl">{t}</h2><p className="mt-2 leading-relaxed text-muted">{d}</p></section>)}
      </div>
    </article>
  );
}
