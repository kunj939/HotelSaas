'use client';
import { useState } from 'react';
import { request, RequestError } from '@/lib/client';
import { Field, form, Modal } from './kit';

export const problem = (e: unknown) => { const x = e as RequestError; const more = Object.values(x.fields ?? {}); return more.length ? more.join('. ') : x.message; };

/** Used by restaurant staff and by TableBloom's own team, so it does not depend on an open restaurant. */
export function AccountDialog({ name, onClose, signOut }: { name: string; onClose: () => void; signOut: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  return (
    <Modal title="Your account" onClose={onClose}>
      <div className="mb-6 flex items-center justify-between gap-4 border-b border-line pb-5"><p className="font-semibold">{name}</p><button className="btn-sm-line" onClick={signOut}>Sign out</button></div>
      {done ? <p role="status" className="font-semibold">Password changed. Your other devices have been signed out.</p> : (
        <form className="space-y-4" onSubmit={async (e) => {
          const f = form(e); setError('');
          if (f.next !== f.again) { setError('The two new passwords are different.'); return; }
          setBusy(true);
          try { await request('/v1/auth/password', { current: f.current, password: f.next }); setDone(true); } catch (x) { setError(problem(x)); }
          setBusy(false);
        }}>
          <h3 className="text-lg">Change password</h3>
          <Field label="Current password"><input name="current" type="password" autoComplete="current-password" required className="field" /></Field>
          <Field label="New password, at least 10 characters"><input name="next" type="password" autoComplete="new-password" required minLength={10} maxLength={72} className="field" /></Field>
          <Field label="New password again"><input name="again" type="password" autoComplete="new-password" required className="field" /></Field>
          {error && <p role="alert" className="font-medium text-[#b42318]">{error}</p>}
          <button disabled={busy} className="btn w-full">Change password</button>
        </form>
      )}
    </Modal>
  );
}
