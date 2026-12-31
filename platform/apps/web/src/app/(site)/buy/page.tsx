import type { Metadata } from 'next';
import { PLAN_CODES, type PlanCode, PLANS, TRIAL_DAYS } from '@tablebloom/shared';
import { BuyForm, type PaymentResult } from '@/components/BuyForm';
import { PageScene } from '@/components/PageScene';
import { getPlans } from '@/lib/prices';
import { SUPPORT_EMAIL } from '@/lib/site';

export const metadata: Metadata = { title: 'Buy a plan', description: 'Choose a TableBloom plan and pay online.', alternates: { canonical: '/buy' } };

const RESULTS: PaymentResult[] = ['success', 'pending', 'failed'];

export default async function Buy({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { plan, payment } = await searchParams;
  return (
    <>
    <PageScene photo="/places/fine-dining.webp" focus="50% 70%" title="Buy a plan" text={<p>Choose a plan and pay online. We set up your account once the payment is confirmed. A new restaurant gets {TRIAL_DAYS} free days first, and the time you pay for starts after them.</p>} />
    <section className="wrap pb-16">
      <BuyForm plans={await getPlans().catch(() => PLANS)} initial={PLAN_CODES.includes(plan as PlanCode) ? (plan as PlanCode) : 'basic'} result={RESULTS.find((r) => r === payment)} />
      <p className="mt-10 text-muted">Need help with a payment? Write to <a className="link" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
    </section>
    </>
  );
}
