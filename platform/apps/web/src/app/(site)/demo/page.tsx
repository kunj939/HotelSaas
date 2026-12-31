import type { Metadata } from 'next';
import { DemoForm } from '@/components/DemoForm';
import { Icon } from '@/components/Icon';
import { PageScene } from '@/components/PageScene';
import { SUPPORT_EMAIL } from '@/lib/site';

export const metadata: Metadata = { title: 'Book a free demo', description: 'Tell us about your restaurant and choose a time for a free TableBloom demo.', alternates: { canonical: '/demo' } };

export default function Demo() {
  return (
    <PageScene photo="/places/cafes.webp" focus="50% 60%" title="Book a free demo" text={<>
        <p>We will call to confirm a time, then walk through your menu, tables and billing with you.</p>
        <p className="mt-4">Prefer email? Write to <a className="link" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
        <div className="max-lg:hidden">
          <h2 className="mt-10 text-xl text-ink">Useful to have ready</h2>
          <ul className="mt-4 space-y-3">{['Your current menu, on paper or as a photo', 'How many tables and kitchen stations you have', 'The printer model at your counter'].map((x) => <li key={x} className="flex gap-3"><Icon name="check" className="mt-0.5 size-5 text-brand-dark" />{x}</li>)}</ul>
        </div></>}>
      <div className="self-start rounded-2xl border border-line bg-white p-5 shadow-[0_30px_60px_-45px_rgb(74_38_16/.5)] sm:p-9"><DemoForm /></div>
    </PageScene>
  );
}
