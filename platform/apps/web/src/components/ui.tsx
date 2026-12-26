import Link from 'next/link';
import { FEATURES, formatPaise, getPlan, PLANS } from '@tablebloom/shared';
import { FAQS, PRODUCTS, SOLUTIONS, SUPPORT_EMAIL } from '@/lib/site';
import { Logo } from './Header';

export function Availability({ live }: { live: boolean }) {
  return <span className={`inline-block rounded px-2 py-0.5 text-sm font-semibold ${live ? 'bg-[#e6f4ee] text-[#0f6644]' : 'bg-[#f1f1f3] text-[#4b4f56]'}`}>{live ? 'Available now' : 'Coming later'}</span>;
}

export function PlanCards() {
  return (
    <div className="grid border-y border-line lg:grid-cols-3">
      {PLANS.map((p) => (
        <section key={p.code} aria-labelledby={`plan-${p.code}`} className="flex flex-col border-line py-9 not-first:border-t lg:px-8 lg:not-first:border-t-0 lg:not-first:border-l lg:first:pl-0 lg:last:pr-0">
          <h3 id={`plan-${p.code}`} className="text-xl">{p.name}</h3>
          <p className="mt-1 text-muted">{p.summary}</p>
          <p className="mt-6 text-5xl font-extrabold tracking-tight">{formatPaise(p.monthlyPaise)}</p>
          <p className="mt-2 text-muted">per outlet, per month<br />{formatPaise(p.annualPaise)} billed annually</p>
          <Link href="/demo" className={`mt-6 ${p.code === 'growth' ? 'btn' : 'btn-line'}`}>Book a demo<span className="sr-only"> of {p.name}</span></Link>
          <p className="mt-7 font-semibold">{p.includes ? `Everything in ${getPlan(p.includes).name}${p.features.some((f) => FEATURES[f].live) ? ', plus' : ''}` : 'Includes'}</p>
          <ul className="mt-3 space-y-2.5">
            {p.features.filter((f) => FEATURES[f].live).map((f) => <li key={f}>{FEATURES[f].label}</li>)}
          </ul>
          {p.features.some((f) => !FEATURES[f].live) && <>
            <p className="mt-6 font-semibold text-muted">Coming later</p>
            <ul className="mt-2 space-y-1.5 text-muted">{p.features.filter((f) => !FEATURES[f].live).map((f) => <li key={f}>{FEATURES[f].label}</li>)}</ul>
          </>}
        </section>
      ))}
    </div>
  );
}

export function Faq() {
  return (
    <div className="border-t border-line">
      {FAQS.map(([q, a]) => (
        <details key={q} className="group border-b border-line">
          <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-6 py-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
            {q}<span aria-hidden="true" className="text-2xl font-normal text-brand-dark group-open:rotate-45">+</span>
          </summary>
          <p className="max-w-[68ch] pb-6 leading-relaxed text-muted">{a}</p>
        </details>
      ))}
    </div>
  );
}

export function DemoBand() {
  return (
    <section className="bg-brand-dark text-white">
      <div className="wrap flex flex-col items-start justify-between gap-7 py-14 md:flex-row md:items-center">
        <div>
          <h2 className="h2">See it with your own menu.</h2>
          <p className="mt-3 max-w-[52ch] text-lg text-white/90">Tell us about your restaurant and we will call you at a time that suits service.</p>
        </div>
        <Link href="/demo" className="inline-flex min-h-12 shrink-0 items-center rounded-lg bg-white px-6 font-semibold text-ink hover:bg-soft">Book a free demo</Link>
      </div>
    </section>
  );
}

export function Footer() {
  const col = (title: string, items: [string, string][]) => (
    <div>
      <h2 className="text-base">{title}</h2>
      <ul className="mt-3">{items.map(([href, name]) => <li key={href + name}><Link href={href} className="inline-flex min-h-9 items-center text-muted hover:text-ink">{name}</Link></li>)}</ul>
    </div>
  );
  return (
    <footer className="border-t border-line bg-white">
      <div className="wrap grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-[34ch] text-muted">Complete restaurant management software for Indian restaurants.</p>
          {SUPPORT_EMAIL && <a className="link mt-4 inline-block" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>}
        </div>
        {col('Products', PRODUCTS.map((p) => [`/products/${p.slug}`, p.name]))}
        {col('Solutions', SOLUTIONS.map((s) => [`/solutions/${s.slug}`, s.name]))}
        {col('Company', [['/pricing', 'Pricing'], ['/sandbox', 'Try the sandbox'], ['/help', 'Help Centre'], ['/demo', 'Contact'], ['/login', 'Restaurant Login'], ['/privacy', 'Privacy Policy'], ['/terms', 'Terms']])}
      </div>
      <p className="wrap border-t border-line py-6 text-sm text-muted">© {new Date().getFullYear()} TableBloom. Dish photos on this site are AI-generated samples.</p>
    </footer>
  );
}
