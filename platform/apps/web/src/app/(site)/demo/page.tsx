import type { Metadata } from 'next';
import Image from 'next/image';
import { DemoForm } from '@/components/DemoForm';
import { Icon } from '@/components/Icon';
import { SUPPORT_EMAIL } from '@/lib/site';

export const metadata: Metadata = { title: 'Book a free demo', description: 'Tell us about your restaurant and choose a time for a free TableBloom demo.', alternates: { canonical: '/demo' } };

export default function Demo() {
  return (
    <section className="wrap grid gap-10 py-10 md:py-16 lg:grid-cols-[1fr_1.15fr] lg:gap-16">
      <div>
        <h1 className="h1">Book a free demo</h1>
        <p className="lead mt-5">We will call to confirm a time, then walk through your menu, tables and billing with you.</p>
        <p className="mt-4 text-muted">Prefer email? Write to <a className="link" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
        <div className="max-lg:hidden">
          <Image src="/places/cafes.webp" alt="" width={1000} height={692} priority sizes="45vw" className="mt-9 aspect-[16/9] w-full rounded-2xl object-cover" />
          <h2 className="mt-8 text-xl">Useful to have ready</h2>
          <ul className="mt-4 space-y-3">{['Your current menu, on paper or as a photo', 'How many tables and kitchen stations you have', 'The printer model at your counter'].map((x) => <li key={x} className="flex gap-3"><Icon name="check" className="mt-0.5 size-5 text-brand-dark" />{x}</li>)}</ul>
        </div>
      </div>
      <div className="self-start rounded-2xl border border-line bg-white p-5 shadow-[0_30px_60px_-45px_rgb(74_38_16/.5)] sm:p-9"><DemoForm /></div>
    </section>
  );
}
