import Image from 'next/image';
import Link from 'next/link';
import { annualSaving, FEATURES, formatPaise, getPlan, type PlanCode, planFeatures } from '@tablebloom/shared';
import { getPlans } from '@/lib/prices';
import { faqs, PRODUCTS, SOLUTIONS, SUPPORT_EMAIL } from '@/lib/site';
import { Icon } from './Icon';
import { Logo, Tagline } from './Logo';

export function Availability({ live }: { live: boolean }) {
  return <span className={`inline-block rounded-md px-2 py-0.5 text-sm font-semibold ${live ? 'bg-[#e6f4ee] text-[#0f6644]' : 'bg-[#f1f1f3] text-[#4b4f56]'}`}>{live ? 'Available now' : 'Coming later'}</span>;
}

const FOR: Record<PlanCode, string> = {
  basic: 'For one restaurant that wants fast billing and a calm kitchen.',
  growth: 'For owners who want to control food cost and see guests return.',
  premium: 'For groups that run more than one outlet.',
};
const SHOWN = 7;

export async function PlanCards() {
  const plans = await getPlans();
  return (
    <div className="grid gap-5 lg:grid-cols-3 lg:gap-6">
      {plans.map((p) => {
        const live = p.features.filter((f) => FEATURES[f].live), later = p.features.filter((f) => !FEATURES[f].live), all = planFeatures(p.code), main = p.code === 'growth';
        return (
          <section key={p.code} aria-labelledby={`plan-${p.code}`} className={`flex flex-col rounded-2xl border p-6 sm:p-8 ${main ? 'border-brand/40 bg-soft shadow-[0_30px_50px_-40px_rgb(203_58_12/.6)]' : 'border-line bg-white'}`}>
            <h3 id={`plan-${p.code}`} className="text-2xl font-extrabold">{p.name}</h3>
            <p className="mt-2 min-h-12 text-muted">{FOR[p.code]}</p>
            <p className="mt-6 flex items-baseline gap-2"><span className="font-display text-[3.25rem] leading-none font-extrabold tracking-[-0.045em]">{formatPaise(p.monthlyPaise)}</span><span className="text-muted">/ month</span></p>
            <p className="mt-4 text-[17px]">or <b>{formatPaise(p.annualPaise)}</b> for a year {annualSaving(p) > 0 && <span className="ml-1 inline-block rounded-md bg-[#e6f4ee] px-2 py-0.5 text-sm font-semibold whitespace-nowrap text-[#0f6644]">Save {formatPaise(annualSaving(p))}</span>}</p>
            <p className="mt-2 text-[15px] text-muted">Per outlet. A year is paid at once.</p>
            <Link href={`/buy?plan=${p.code}`} className={`mt-7 ${main ? 'btn' : 'btn-line'}`}>Buy {p.name}</Link>
            <p className="mt-8 font-semibold">{p.includes ? `Everything in ${getPlan(p.includes).name}, and` : p.summary}</p>
            <ul className="mt-4 space-y-3">
              {live.slice(0, SHOWN).map((f) => <li key={f} className="flex gap-3"><Icon name="check" className="mt-0.5 size-5 text-brand-dark" />{FEATURES[f].label}</li>)}
            </ul>
            {later.length > 0 && <p className="mt-5 text-[15px] text-muted"><b className="font-semibold">Coming later:</b> {later.map((f) => FEATURES[f].label).join(', ')}</p>}
            <div className="mt-auto pt-7">
              <details className="smooth group border-t border-ink/10">
                <summary className="flex min-h-13 cursor-pointer list-none items-center justify-between font-semibold [&::-webkit-details-marker]:hidden">All {all.length} features<span className="sr-only"> in {p.name}</span><Icon name="down" className="size-5 transition-transform duration-200 group-open:rotate-180" /></summary>
                <ul className="space-y-2 pb-2 text-[15px]">{all.map((f) => <li key={f} className={FEATURES[f].live ? '' : 'text-muted'}>{FEATURES[f].label}{!FEATURES[f].live && ' (coming later)'}</li>)}</ul>
              </details>
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Every feature against every plan. A real table, so it reads correctly on a phone and with a screen reader. */
export async function PlanTable() {
  const plans = await getPlans(), own = plans.map((p) => new Set(planFeatures(p.code)));
  return (
    <table className="w-full table-fixed border-collapse text-left text-[15px] sm:text-base">
      <caption className="sr-only">Features in each plan</caption>
      <colgroup><col className="w-[46%] sm:w-[52%]" /><col /><col /><col /></colgroup>
      <thead><tr className="border-b border-ink/25"><th scope="col" className="py-4 font-semibold">Feature</th>{plans.map((p) => <th key={p.code} scope="col" className="py-4 text-center font-display text-[13px] font-bold sm:text-lg">{p.name}<span className="block font-sans font-normal text-muted sm:text-sm">{formatPaise(p.monthlyPaise)}</span></th>)}</tr></thead>
      <tbody>
        {planFeatures('premium').map((f) => (
          <tr key={f} className="border-b border-line">
            <th scope="row" className="py-3.5 pr-3 font-normal">{FEATURES[f].label}</th>
            {plans.map((p, i) => <td key={p.code} className="text-center">{own[i]!.has(f) ? FEATURES[f].live ? <><Icon name="check" className="mx-auto size-5 text-ok" /><span className="sr-only">Included</span></> : <span className="text-[13px] text-muted">Later</span> : <><span aria-hidden="true" className="text-ink/30">–</span><span className="sr-only">Not included</span></>}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export async function Faq() {
  const list = faqs(await getPlans());
  return (
    <div className="border-t border-line">
      {list.map(([q, a]) => (
        <details key={q} className="smooth group border-b border-line">
          <summary className="flex min-h-17 cursor-pointer list-none items-center justify-between gap-6 py-4 text-lg font-semibold transition-colors hover:text-brand-dark [&::-webkit-details-marker]:hidden">
            {q}<Icon name="down" className="size-5 transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <p className="max-w-[66ch] pb-6 leading-relaxed text-muted">{a}</p>
        </details>
      ))}
    </div>
  );
}

export function DemoBand() {
  return (
    <section className="wrap pb-18 md:pb-28">
      <div className="grid overflow-hidden rounded-3xl bg-soft md:grid-cols-2">
        <div className="flex flex-col items-start justify-center p-8 sm:p-12 lg:p-16">
          <h2 className="h2">See it with your own menu.</h2>
          <p className="mt-4 max-w-[42ch] text-lg leading-relaxed text-muted">Tell us about your restaurant. We will call at a time that does not clash with service.</p>
          <Link href="/demo" className="btn mt-8">Book a free demo</Link>
        </div>
        <Image src="/places/service.webp" alt="" width={1000} height={667} sizes="(min-width:768px) 50vw, 100vw" className="h-full min-h-60 w-full object-cover md:min-h-[400px]" />
      </div>
    </section>
  );
}

/** The restaurant types, as photographs. The first is tall and wide so the set reads like a page, not a grid of cards. */
export function Places() {
  const at = (slug: string) => SOLUTIONS.find((s) => s.slug === slug)!;
  const tiles: [string, string][] = [
    ['fine-dining', 'lg:col-span-5 lg:row-span-2'], ['cafes', 'lg:col-span-4'], ['sweet-shops', 'lg:col-span-3'],
    ['quick-service', 'lg:col-span-3'], ['cloud-kitchens', 'lg:col-span-4'],
    ['bakeries', 'lg:col-span-4'], ['food-courts', 'lg:col-span-4'], ['restaurant-chains', 'lg:col-span-4'],
  ];
  return (
    <ul className="grid auto-rows-[190px] grid-cols-2 gap-3 sm:auto-rows-[250px] sm:gap-4 lg:auto-rows-[290px] lg:grid-cols-12">
      {tiles.map(([slug, span]) => (
        <li key={slug} className={`${span} ${slug === 'fine-dining' || slug === 'restaurant-chains' ? 'max-lg:col-span-2' : ''} ${slug === 'cloud-kitchens' ? 'max-lg:col-span-1' : ''}`}>
          <Link href={`/solutions/${slug}`} className="group relative block h-full overflow-hidden rounded-2xl">
            <Image src={`/places/${slug}.webp`} alt="" fill sizes="(min-width:1024px) 40vw, (min-width:640px) 50vw, 100vw" className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]" />
            <span className="absolute inset-0 bg-[linear-gradient(180deg,transparent_40%,rgb(23_12_6/.78))]" />
            <span className="absolute inset-x-0 bottom-0 p-4 text-white sm:p-6"><span className="block font-display text-lg leading-tight font-bold sm:text-2xl">{at(slug).name}</span><span className="mt-1 block text-white/90 max-sm:hidden">{at(slug).short}</span></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Footer() {
  const col = (title: string, items: [string, string][]) => (
    <div>
      <h2 className="text-base">{title}</h2>
      <ul className="mt-3">{items.map(([href, name]) => <li key={href + name}><Link href={href} className="inline-flex min-h-10 items-center py-1.5 leading-snug text-muted transition-colors hover:text-brand-dark">{name}</Link></li>)}</ul>
    </div>
  );
  return (
    <footer className="border-t border-line bg-surface">
      <div className="wrap grid grid-cols-2 gap-x-6 gap-y-10 py-16 lg:grid-cols-[1.7fr_1fr_1fr_1fr]">
        <div className="max-lg:col-span-2">
          <Logo className="text-[32px]" />
          <Tagline className="mt-4 text-lg" />
          <p className="mt-5 max-w-[32ch] text-lg leading-relaxed text-muted">Restaurant management software for India. Billing, orders, kitchen and stock in one place.</p>
          <p className="mt-4"><a className="link" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></p>
          <Link href="/demo" className="btn-line mt-7">Book a demo</Link>
        </div>
        {col('Products', PRODUCTS.map((p) => [`/products/${p.slug}`, p.name]))}
        {col('Solutions', SOLUTIONS.map((s) => [`/solutions/${s.slug}`, s.name]))}
        {col('Company', [['/pricing', 'Pricing'], ['/sandbox', 'Try the sandbox'], ['/help', 'Help Centre'], ['/demo', 'Contact'], ['/login', 'Restaurant Login'], ['/privacy', 'Privacy Policy'], ['/terms', 'Terms']])}
      </div>
      <div className="wrap"><p className="border-t border-line py-7 text-sm leading-relaxed text-muted">© {new Date().getFullYear()} TableBloom. Restaurant photos are from Pexels and do not show our customers. Dish photos are AI-generated samples.</p></div>
    </footer>
  );
}
