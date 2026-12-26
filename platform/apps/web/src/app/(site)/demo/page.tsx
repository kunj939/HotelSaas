import type { Metadata } from 'next';
import { DemoForm } from '@/components/DemoForm';

export const metadata: Metadata = { title: 'Book a free demo', description: 'Tell us about your restaurant and choose a time for a free TableBloom demo.', alternates: { canonical: '/demo' } };

export default function Demo() {
  return (
    <section className="wrap grid gap-12 py-14 md:py-20 lg:grid-cols-[1fr_1.3fr]">
      <div>
        <h1 className="h1">Book a free demo</h1>
        <p className="lead mt-5">We will call to confirm a time, then walk through your menu, tables and billing with you.</p>
        <h2 className="mt-10 text-xl">Useful to have ready</h2>
        <ul className="mt-3 divide-y divide-line border-y border-line">{['Your current menu, on paper or as a photo', 'How many tables and kitchen stations you have', 'The printer model at your counter'].map((x) => <li key={x} className="py-3">{x}</li>)}</ul>
      </div>
      <DemoForm />
    </section>
  );
}
