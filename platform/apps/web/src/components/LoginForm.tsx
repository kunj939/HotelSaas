'use client';
import { type FormEvent, useState } from 'react';
import { request } from '@/lib/client';

export function LoginForm() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError('');
    try { await request('/v1/auth/login', { email: f.get('email'), password: f.get('password') }); location.assign('/app'); }
    catch (x) { setError((x as Error).message); setBusy(false); }
  }
  return (
    <form method="post" onSubmit={submit} className="mt-8 space-y-5">
      <label className="block font-semibold">Email<input name="email" type="email" autoComplete="username" required className="field mt-1.5 font-normal" /></label>
      <label className="block font-semibold">Password<input name="password" type="password" autoComplete="current-password" required className="field mt-1.5 font-normal" /></label>
      {error && <p role="alert" className="font-medium text-[#b42318]">{error}</p>}
      <button disabled={busy} className="btn w-full">{busy ? 'Signing in' : 'Sign in'}</button>
    </form>
  );
}
