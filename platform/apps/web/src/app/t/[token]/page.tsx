import type { Metadata } from 'next';
import { Guest } from '@/components/Guest';

export const metadata: Metadata = { title: 'Menu', robots: { index: false }, referrer: 'no-referrer' };
export default async function TablePage({ params }: { params: Promise<{ token: string }> }) {
  return <Guest token={encodeURIComponent((await params).token)} />;
}
