import type { Metadata } from 'next';
import { DemoBand, Faq } from '@/components/ui';
import { SUPPORT_EMAIL } from '@/lib/site';

export const metadata: Metadata = { title: 'Help Centre', description: 'Set up TableBloom and find answers about printers, internet, QR ordering and renewals.', alternates: { canonical: '/help' } };

const STEPS: [string, string][] = [
  ['Sign in', 'Use the details from your TableBloom contact.'],
  ['Add your restaurant details', 'Set your address, GSTIN, GST rate and receipt paper under Settings.'],
  ['Build your menu', 'Import a CSV file, or add categories and dishes with prices, sizes and add-ons.'],
  ['Add tables and print QR cards', 'Every table gets its own code.'],
  ['Place a test order', 'Scan the printed code with a phone, order one dish and move it to served.'],
  ['Open to guests', 'Keep Tables and Kitchen open during service and turn on sound.'],
];

export default function Help() {
  return (
    <>
      <section className="border-b border-line bg-soft"><div className="wrap py-14 md:py-20"><h1 className="h1">Help Centre</h1><p className="lead mt-5">Set up your restaurant and find quick answers. Still stuck? Write to <a className="link" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p></div></section>
      <section id="getting-started" className="band wrap grid gap-10 lg:grid-cols-[1fr_1.7fr] lg:gap-16">
        <div><h2 className="h2">Getting started.</h2><p className="mt-4 max-w-[32ch] text-lg text-muted">Do these in order, before you open to guests.</p></div>
        <ol className="border-t border-line">{STEPS.map(([t, d], i) => <li key={t} className="flex gap-6 border-b border-line py-6"><span className="w-8 shrink-0 font-display text-2xl font-extrabold text-brand-dark">{i + 1}</span><div><h3 className="text-xl">{t}</h3><p className="mt-1 text-muted">{d}</p></div></li>)}</ol>
      </section>
      <section id="faq" className="wrap grid gap-10 pb-18 md:pb-28 lg:grid-cols-[1fr_1.7fr] lg:gap-16"><h2 className="h2">Frequently asked questions.</h2><Faq /></section>
      <DemoBand />
    </>
  );
}
