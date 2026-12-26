import type { Metadata } from 'next';
import { Feedback } from '@/components/Feedback';

export const metadata: Metadata = { title: 'Feedback', robots: { index: false }, referrer: 'no-referrer' };
export default async function FeedbackPage({ params }: { params: Promise<{ token: string }> }) {
  return <Feedback token={encodeURIComponent((await params).token)} />;
}
