import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { LoginForm } from '@/components/LoginForm';
import { Tagline } from '@/components/Logo';

export const metadata: Metadata = { title: 'Restaurant Login', robots: { index: false } };

export default function Login() {
  return (
    <section className="grid lg:min-h-[calc(100svh-76px)] lg:grid-cols-2">
      <div className="mx-auto flex w-full max-w-[460px] flex-col justify-center px-5 py-14 sm:py-20">
        <Tagline className="mb-3 text-lg" />
        <h1 className="h2">Restaurant login</h1>
        <p className="mt-3 text-lg text-muted">Sign in to open your tables, kitchen and bills.</p>
        <LoginForm />
        <p className="mt-8 text-muted">New to TableBloom? <Link href="/demo" className="link">Book a demo</Link></p>
      </div>
      <div className="relative max-lg:hidden"><Image src="/places/restaurant-chains.webp" alt="" fill priority sizes="50vw" className="object-cover object-[50%_70%]" /></div>
    </section>
  );
}
