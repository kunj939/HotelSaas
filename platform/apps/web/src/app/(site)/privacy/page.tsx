import type { Metadata } from 'next';
import { PageScene } from '@/components/PageScene';
import { SUPPORT_EMAIL } from '@/lib/site';

export const metadata: Metadata = { title: 'Privacy Policy', alternates: { canonical: '/privacy' } };

// Draft. Describes what the software does today; needs legal review before launch (see docs/PROGRESS.md).
const PARTS: [string, string][] = [
  ['When you book a demo', 'We store your name, restaurant name, mobile number, city, restaurant type, number of outlets and preferred time, with the date you agreed to be contacted. We use this to arrange and follow up on your demo. These details may be sent to our team as a WhatsApp message.'],
  ['When you buy a plan', 'You pay on PayU’s page or in your own UPI app. We store your name, restaurant name, mobile number, email, city, plan and payment reference to match the payment and set up your account. We send PayU your name, email, mobile number and the amount. Your card number, UPI PIN and bank login never reach us.'],
  ['When you use the sandbox', 'The sample restaurant runs in your browser. What you enter there is not sent to us.'],
  ['When a restaurant sets up its menu', 'Menu photos and PDFs that a restaurant uploads in Launchpad are sent to Anthropic, whose AI service Claude reads the dishes and prices. We delete these files from our database when the restaurant publishes or discards the draft. Anthropic may keep what it receives for a limited time under its own terms. CSV files are not sent to it. Logos and food photos are shown to guests and are public.'],
  ['When you order from a restaurant', 'The restaurant receives your order, table, requests and feedback. When you order from a table code or an online order link, it also receives the name and mobile number you enter, and your address for delivery. If your mobile number is on the bill, the restaurant sees your visits, spending and loyalty points there, and may send you the bill on WhatsApp. The restaurant decides how long to keep its records. Your browser remembers your recent orders for up to six hours so you can follow them, and the name and number you entered at a table so you do not type them again.'],
  ['Cookies', 'We use a cookie to keep restaurant staff signed in. This website does not use advertising cookies.'],
  ['Protecting the service', 'To limit abuse we keep a scrambled form of internet addresses and phone numbers for a short period. Our hosting providers may also keep standard access logs.'],
];

export default function Privacy() {
  return (
    <article>
      <PageScene photo="/places/cafes.webp" focus="50% 60%" title="Privacy Policy" />
      <div className="wrap pb-24 [&>section]:max-w-[720px]">
      {PARTS.map(([t, d]) => <section key={t} className="mt-9"><h2 className="text-xl">{t}</h2><p className="mt-2 leading-relaxed text-muted">{d}</p></section>)}
      <section className="mt-9"><h2 className="text-xl">Your choices</h2><p className="mt-2 leading-relaxed text-muted">You can ask to see, correct or delete your demo request by writing to <a className="link" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. For an order, contact the restaurant.</p></section>
      </div>
    </article>
  );
}
