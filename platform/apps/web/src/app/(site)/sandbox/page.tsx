import type { Metadata } from 'next';
import { Sandbox } from '@/components/Sandbox';

export const metadata: Metadata = { title: 'Product sandbox', description: 'Try a sample restaurant without an account: order, cook, bill and check the reports.', alternates: { canonical: '/sandbox' } };

export default function SandboxPage() {
  return (
    <section className="wrap py-10 md:py-14">
      <h1 className="h2">Bloom Bistro sandbox</h1>
      <p className="lead mt-3 mb-8">Start in Orders, then follow the order to Kitchen and Billing. No account is needed, and nothing you enter is sent to us.</p>
      <Sandbox />
    </section>
  );
}
