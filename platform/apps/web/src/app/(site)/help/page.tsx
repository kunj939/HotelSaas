import type { Metadata } from 'next';
import { DemoBand, Faq } from '@/components/ui';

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
      <section className="wrap pt-14 md:pt-20"><h1 className="h1">Help Centre</h1><p className="lead mt-5">Set up your restaurant and find quick answers.</p></section>
      <section id="getting-started" className="wrap py-16"><h2 className="h2">Getting started</h2>
        <ol className="mt-8 grid list-decimal gap-x-16 gap-y-7 pl-6 marker:font-bold md:grid-cols-2">{STEPS.map(([t, d]) => <li key={t} className="pl-2"><h3 className="text-lg">{t}</h3><p className="mt-1 text-muted">{d}</p></li>)}</ol>
      </section>
      <section id="faq" className="wrap grid gap-10 pb-20 lg:grid-cols-[1fr_2fr]"><h2 className="h2">Frequently asked questions</h2><Faq /></section>
      <DemoBand />
    </>
  );
}
