import type { Metadata } from 'next';
import Link from 'next/link';
import { LoginForm } from '@/components/LoginForm';

export const metadata: Metadata = { title: 'Restaurant Login', robots: { index: false } };

export default function Login() {
  return (
    <section className="wrap max-w-[500px]! py-20 md:py-28">
      <h1 className="h2">Restaurant login</h1>
      <LoginForm />
      <p className="mt-8 text-muted">New to TableBloom? <Link href="/demo" className="link">Book a demo</Link></p>
    </section>
  );
}
