'use client';
import { useState } from 'react';
import { normaliseMobile } from '@tablebloom/shared';
import { type Invoice, request, useLoad, whatsappBill } from '@/lib/client';
import { useAction, useApp } from './kit';

/** Sends a bill to the guest's mobile. One click when TableBloom's WhatsApp number is set up; otherwise it opens WhatsApp with the bill written out. */
export function SendBill({ v }: { v: Invoice }) {
  const { base } = useApp();
  const { busy, act } = useAction();
  const { data } = useLoad<{ on: boolean }>(`${base}/bill-sending`);
  const [phone, setPhone] = useState(v.snapshot.guest.phone ?? '');
  const [sentTo, setSentTo] = useState('');
  const mobile = normaliseMobile(phone), valid = /^[6-9]\d{9}$/.test(mobile);
  return (
    <form className="max-w-md" onSubmit={(e) => { e.preventDefault(); if (data?.on) void act(async () => { await request(`${base}/invoices/${v.id}/send`, { phone: mobile }); setSentTo(mobile); }); }}>
      <label htmlFor="send-to" className="mb-1 block font-semibold">Send bill to mobile</label>
      <div className="flex flex-wrap gap-2">
        <input id="send-to" type="tel" autoComplete="off" maxLength={20} placeholder="10-digit mobile" value={phone} onChange={(e) => { setPhone(e.target.value); setSentTo(''); }} className="field w-auto min-w-0 flex-1 basis-40" />
        {data?.on && <button disabled={busy || !valid || sentTo === mobile} className="btn-sm">{busy ? 'Sending' : sentTo === mobile && valid ? 'Sent' : 'Send bill'}</button>}
        <a className="btn-sm-line" href={whatsappBill(v, valid ? mobile : '')} target="_blank" rel="noreferrer">Send on WhatsApp</a>
      </div>
      <p role="status" className="mt-2 text-sm text-muted">{sentTo ? `Bill sent to ${sentTo} on WhatsApp.` : data?.on ? 'Send bill sends it straight away. Send on WhatsApp opens your own WhatsApp.' : 'WhatsApp opens with the bill written out. Press send there.'}</p>
    </form>
  );
}
