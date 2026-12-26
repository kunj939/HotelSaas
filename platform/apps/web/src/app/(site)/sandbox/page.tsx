import type { Metadata } from 'next';
import { Sandbox } from '@/components/Sandbox';

export const metadata: Metadata = { title: 'Product sandbox', description: 'Try a sample restaurant without an account: order, cook, bill and check the reports.', alternates: { canonical: '/sandbox' } };

export default function SandboxPage() {
  return (
    <section className="wrap pt-8 pb-18 md:pt-12 md:pb-24">
      <h1 className="h2">Experience TableBloom in action.</h1>
      <p className="lead mt-4 mb-8">Bloom Bistro is a sample restaurant. You need no account, and nothing you enter is sent to us.</p>
      <Sandbox />
    </section>
  );
}
