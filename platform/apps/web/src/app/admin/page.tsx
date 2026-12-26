import type { Metadata } from 'next';
import { Admin } from '@/components/app/Admin';

export const metadata: Metadata = { title: 'TableBloom admin', robots: { index: false } };
export default function AdminPage() { return <Admin />; }
