import type { Metadata } from 'next';
import { Guest } from '@/components/Guest';

export const metadata: Metadata = { title: 'Order online', robots: { index: false } };
export default async function OrderPage({ params }: { params: Promise<{ slug: string }> }) {
  return <Guest slug={encodeURIComponent((await params).slug)} />;
}
