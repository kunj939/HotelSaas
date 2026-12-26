'use client';
import { useState } from 'react';
import { can } from '@tablebloom/shared';
import { request, useLoad } from '@/lib/client';
import { Icon } from '../Icon';
import { Modal, useAction, useApp } from './kit';
import { Qr, QrCard } from './QrCard';

interface Link { slug: string; on: boolean; delivery: boolean }

/** The restaurant's own link for pickup and delivery orders: turn it on, share it, print it. */
export function OnlineLink() {
  const [open, setOpen] = useState(false);
  return <><button className="btn-sm-line gap-2" onClick={() => setOpen(true)}><Icon name="web" />Online order link</button>{open && <LinkDialog onClose={() => setOpen(false)} />}</>;
}

function LinkDialog({ onClose }: { onClose: () => void }) {
  const { base, role, settings, print, say } = useApp();
  const { busy, act } = useAction();
  const { data, error, reload } = useLoad<Link>(`${base}/online-orders`);
  const [copied, setCopied] = useState(false);
  const url = data ? `${location.origin}/order/${data.slug}` : '';
  const save = (on: boolean, delivery: boolean) => act(async () => { await request(`${base}/online-orders`, { on, delivery }); await reload(); say(on ? 'Online orders are on' : 'Online orders are off'); });
  return (
    <Modal title="Online order link" onClose={onClose}>
      {error && <p role="alert" className="font-medium text-[#b42318]">{error === 'Not found' ? 'The TableBloom server is an older version that does not have online orders yet. Update the server, then open this again.' : error}</p>}
      {!data ? !error && <p>Loading</p> : <>
        <p>Guests open this link, choose dishes and send an order. It appears on the Tables screen for you to accept.</p>
        {can(role, 'manage')
          ? <div className="mt-4 divide-y divide-line rounded-lg border border-line px-4">
              <label className="flex min-h-13 items-center justify-between gap-4 font-semibold">Take online orders<input type="checkbox" checked={data.on} disabled={busy} onChange={(e) => void save(e.target.checked, data.delivery)} className="size-5 accent-brand-dark" /></label>
              <label className="flex min-h-13 items-center justify-between gap-4 font-semibold">Offer delivery too<input type="checkbox" checked={data.delivery} disabled={busy || !data.on} onChange={(e) => void save(true, e.target.checked)} className="size-5 accent-brand-dark" /></label>
            </div>
          : !data.on && <p className="mt-4 rounded-lg bg-soft p-4 font-semibold">Online orders are off. A manager can turn them on here.</p>}
        {data.on && <>
          <p className="mt-5 rounded-lg bg-surface p-3.5 font-semibold break-all">{url}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn-sm" onClick={() => { void navigator.clipboard?.writeText(url).then(() => setCopied(true)); }}>{copied ? 'Copied' : 'Copy link'}</button>
            <a className="btn-sm-line" href={`https://wa.me/?text=${encodeURIComponent(`Order from ${settings.name} here: ${url}`)}`} target="_blank" rel="noreferrer">Share on WhatsApp</a>
            <a className="btn-sm-line" href={url} target="_blank" rel="noreferrer">Open</a>
            <button className="btn-sm-line" onClick={() => print(<div className="qr-sheet"><QrCard name={settings.name} title={`Order for pickup${data.delivery ? ' or delivery' : ''}`} url={url} /></div>)}>Print QR</button>
          </div>
          <Qr url={url} className="mx-auto mt-5 w-52" />
          <p className="mt-4 text-sm text-muted">Guests pay you at pickup{data.delivery && ' or on delivery'}. The link does not collect money. Turn it off when the kitchen closes.</p>
        </>}
      </>}
    </Modal>
  );
}
