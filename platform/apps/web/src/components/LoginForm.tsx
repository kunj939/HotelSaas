'use client';
import { type FormEvent, useEffect, useState } from 'react';
import { patient, request } from '@/lib/client';

export function LoginForm() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  // An idle server takes up to a minute to start. Opening this page wakes it, so it is often ready by the time someone signs in.
  useEffect(() => { fetch('/v1/plans').catch(() => {}); }, []);
  useEffect(() => { if (!busy) return; const t = setTimeout(() => setSlow(true), 4000); return () => { clearTimeout(t); setSlow(false); }; }, [busy]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError('');
    try { await patient(() => request('/v1/auth/login', { email: f.get('email'), password: f.get('password') })); location.assign('/app'); }
    catch (x) { setError((x as Error).message); setBusy(false); }
  }
  return (
    <form method="post" onSubmit={submit} className="mt-8 space-y-5">
      <label className="block font-semibold">Email<input name="email" type="email" autoComplete="username" required className="field mt-1.5 font-normal" /></label>
      <label className="block font-semibold">Password<input name="password" type="password" autoComplete="current-password" required className="field mt-1.5 font-normal" /></label>
      {error && <p role="alert" className="font-medium text-[#b42318]">{error}</p>}
      {slow && <p role="status" className="text-muted">The server is starting. This can take a minute. Keep this page open.</p>}
      <button disabled={busy} className="btn w-full">{busy ? 'Signing in' : 'Sign in'}</button>
    </form>
  );
}
