import type { Metadata } from 'next';
import { SUPPORT_EMAIL } from '@/lib/site';

export const metadata: Metadata = { title: 'Privacy Policy', alternates: { canonical: '/privacy' } };

// Draft. Describes what the software does today; needs legal review before launch (see docs/PROGRESS.md).
const PARTS: [string, string][] = [
  ['When you book a demo', 'We store your name, restaurant name, mobile number, city, restaurant type, number of outlets and preferred time, with the date you agreed to be contacted. We use this to arrange and follow up on your demo.'],
  ['When you use the sandbox', 'The sample restaurant runs in your browser. What you enter there is not sent to us.'],
  ['When you order from a restaurant', 'The restaurant receives your order, table, requests and feedback. If you give staff your mobile number for the bill, the restaurant also sees your visits, spending and loyalty points there. The restaurant decides how long to keep its records. Your browser remembers your recent orders for up to six hours so you can follow them.'],
  ['Cookies', 'We use a cookie to keep restaurant staff signed in. This website does not use advertising cookies.'],
  ['Protecting the service', 'To limit abuse we keep a scrambled form of internet addresses and phone numbers for a short period. Our hosting providers may also keep standard access logs.'],
];

export default function Privacy() {
  return (
    <article className="wrap max-w-[820px]! py-16">
      <h1 className="h1">Privacy Policy</h1>
      {PARTS.map(([t, d]) => <section key={t} className="mt-9"><h2 className="text-xl">{t}</h2><p className="mt-2 leading-relaxed text-muted">{d}</p></section>)}
      <section className="mt-9"><h2 className="text-xl">Your choices</h2><p className="mt-2 leading-relaxed text-muted">You can ask to see, correct or delete your demo request{SUPPORT_EMAIL ? <> by writing to <a className="link" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></> : ' when we contact you'}. For an order, contact the restaurant.</p></section>
    </article>
  );
}
