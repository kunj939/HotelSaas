import type { Metadata } from 'next';
import { PageScene } from '@/components/PageScene';
import { Sandbox } from '@/components/Sandbox';

export const metadata: Metadata = { title: 'Product sandbox', description: 'Try a sample restaurant without an account: order, cook, bill and check the reports.', alternates: { canonical: '/sandbox' } };

export default function SandboxPage() {
  return (
    <>
      <PageScene photo="/places/cafes.webp" focus="50% 60%" title="Experience TableBloom in action." text={<p>Bloom Bistro is a sample restaurant. You need no account, and nothing you enter is sent to us.</p>} />
      <section className="wrap pb-18 md:pb-24"><Sandbox /></section>
    </>
  );
}
