import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { LoginForm } from '@/components/LoginForm';
import { Tagline } from '@/components/Logo';

export const metadata: Metadata = { title: 'Restaurant Login', robots: { index: false } };

export default function Login() {
  return (
    <section className="shot grid min-h-svh items-center pt-28 pb-14">
      <div aria-hidden="true" className="shot-photo"><Image src="/places/restaurant-chains.webp" alt="" fill priority sizes="100vw" style={{ objectPosition: '50% 72%' }} /></div>
      <div aria-hidden="true" className="shot-shade" />
      <div className="wrap relative"><div className="max-w-[460px] rounded-2xl border border-line bg-white p-6 sm:p-9">
        <Tagline className="mb-3 text-lg" />
        <h1 className="h2">Restaurant login</h1>
        <p className="mt-3 text-lg text-muted">Sign in to open your tables, kitchen and bills.</p>
        <LoginForm />
        <p className="mt-8 text-muted">New to TableBloom? <Link href="/demo" className="link">Book a demo</Link></p>
      </div></div>
    </section>
  );
}
