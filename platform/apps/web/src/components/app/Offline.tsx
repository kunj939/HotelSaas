'use client';
import { useState } from 'react';
import { billTotals, normaliseMobile, PAY_MODES, type PayMode } from '@tablebloom/shared';
import { clock, describe, type Invoice, type MenuItem, newOperation, rupees } from '@/lib/client';
import { nextOfflineRef, type OfflineBill } from '@/lib/offline';
import { FoodMark } from '../FoodMark';
import { Empty, Page, useApp } from './kit';
import { Choose } from './Service';
import { Receipt } from './slips';

export function OfflinePage() {
  const { menu, settings, print, say, offline, bills, userName } = useApp();
  const [lines, setLines] = useState<OfflineBill['lines']>([]);
  const [find, setFind] = useState('');
  const [pick, setPick] = useState<MenuItem | null>(null);
  const [mode, setMode] = useState<PayMode>('cash');
  const [phone, setPhone] = useState('');
  const t = billTotals(lines.reduce((n, l) => n + l.unitPaise * l.quantity, 0), 0, settings.taxBp);
  const mobile = normaliseMobile(phone), badPhone = phone.trim() !== '' && !/^[6-9]\d{9}$/.test(mobile);

  const add = (i: MenuItem, variant = '', addons: string[] = []) => {
    const unitPaise = (i.variants.find((v) => v.name === variant)?.pricePaise ?? i.pricePaise) + i.addons.filter((a) => addons.includes(a.name)).reduce((n, a) => n + a.pricePaise, 0);
    setLines((c) => { const at = c.findIndex((l) => l.itemId === i.id && l.variant === variant && l.addons.join() === addons.join()); return at < 0 ? [...c, { itemId: i.id, name: i.name, variant, addons, unitPaise, quantity: 1 }] : c.map((l, n) => (n === at ? { ...l, quantity: Math.min(50, l.quantity + 1) } : l)); });
  };
  const change = (n: number, by: number) => setLines((c) => c.map((l, i) => (i === n ? { ...l, quantity: Math.min(50, l.quantity + by) } : l)).filter((l) => l.quantity > 0));
  const asInvoice = (b: OfflineBill): Invoice => {
    const x = billTotals(b.lines.reduce((n, l) => n + l.unitPaise * l.quantity, 0), 0, b.taxBp);
    return { id: b.operationId, number: b.ref, offlineRef: b.ref, date: b.at.slice(0, 10), createdAt: b.at, subtotal: x.subtotal, discount: 0, cgst: x.cgst, sgst: x.sgst, roundOff: x.roundOff, total: x.total, status: 'issued', cancelReason: null, payments: [{ mode: b.mode, amount: x.total }],
      snapshot: { restaurant: settings, taxBp: b.taxBp, table: null, channel: 'takeaway', cashier: userName, guest: { name: null, phone: b.guest?.phone ?? null, address: null }, lines: b.lines } };
  };
  const save = () => {
    let b: OfflineBill;
    try {
      b = { operationId: newOperation(), ref: nextOfflineRef(), at: new Date().toISOString(), mode, totalPaise: t.total, taxBp: settings.taxBp, guest: mobile ? { name: '', phone: mobile } : undefined, lines };
      bills.add(b);
    } catch { return say('This device could not save the bill. Write it on paper.', true); }
    setLines([]); setPhone(''); say(`Bill ${b.ref} saved on this device`); print(<Receipt v={asInvoice(b)} />);
  };

  const shown = menu.items.filter((i) => i.name.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <Page title="Offline bills">
      {bills.queue.length > 0 && <section aria-label="Bills on this device" className="mb-8 border-2 border-ink p-4">
        <h2 className="text-lg">{bills.queue.length} {bills.queue.length === 1 ? 'bill' : 'bills'} only on this device</h2>
        <p className="mt-1 text-muted">They are sent when the connection returns. Do not clear this browser’s data before then.</p>
        <ul className="mt-3">{bills.queue.map((b) => <li key={b.operationId} className="flex flex-wrap items-center justify-between gap-x-4 border-t border-line py-2"><span><b>{b.ref}</b>, {clock(b.at)}, {b.lines.map((l) => `${l.quantity} × ${describe(l)}`).join(', ')}{b.error && <span className="block font-medium text-[#b42318]">{b.error}</span>}</span>
          <span className="flex items-center gap-2"><b>{rupees(b.totalPaise)}</b><button className="btn-sm-line" onClick={() => print(<Receipt copy v={asInvoice(b)} />)}>Reprint</button>{b.error && <button className="btn-sm-line" onClick={() => { if (confirm(`Remove ${b.ref} from this device? It is not in your reports. Note it down first.`)) bills.discard(b.operationId); }}>Remove</button>}</span></li>)}</ul>
        {!offline && bills.queue.some((b) => b.error) && <button className="btn-sm mt-3" onClick={bills.retry}>Try again</button>}
      </section>}
      {!offline ? <Empty>You are connected. {bills.queue.length ? '' : 'Every bill has reached the server. '}Use Tables for new orders.</Empty> : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div><input value={find} onChange={(e) => setFind(e.target.value)} aria-label="Search dishes" placeholder="Search dishes" className="field mb-3" />
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3">{shown.map((i) => <button key={i.id} disabled={!i.available} onClick={() => (i.variants.length || i.addons.length ? setPick(i) : add(i))} className="flex min-h-24 flex-col justify-between rounded-lg border border-line bg-white p-3 text-left hover:border-ink disabled:opacity-50"><span className="font-semibold leading-snug"><FoodMark type={i.foodType} /> {i.name}</span><b className="text-lg">{i.available ? rupees(i.variants[0]?.pricePaise ?? i.pricePaise) : 'Sold out'}</b></button>)}</div></div>
          <section aria-label="Offline bill" className="self-start border-t-2 border-ink pt-3">
            <h2 className="text-lg">Takeaway bill</h2>
            {lines.map((l, n) => <div key={n} className="flex items-center justify-between gap-2 border-b border-line py-1.5"><span>{describe(l)}<span className="block text-sm text-muted">{rupees(l.unitPaise * l.quantity)}</span></span><span className="flex shrink-0 items-center rounded-md border border-ink/25"><button aria-label={`Remove one ${l.name}`} onClick={() => change(n, -1)} className="size-11 text-xl">−</button><b className="w-6 text-center">{l.quantity}</b><button aria-label={`Add one ${l.name}`} onClick={() => change(n, 1)} className="size-11 text-xl">+</button></span></div>)}
            {!lines.length ? <p className="py-6 text-muted">Tap a dish to add it. Tell the kitchen yourself; its screen is not updated.</p> : <>
              <p className="mt-3 flex justify-between"><span>Subtotal</span><span>{rupees(t.subtotal)}</span></p><p className="flex justify-between"><span>GST and round off</span><span>{rupees(t.total - t.subtotal)}</span></p><p className="mt-1 flex justify-between text-2xl font-bold"><span>Total</span><span>{rupees(t.total)}</span></p>
              <div className="mt-3 grid grid-cols-3 gap-2">{PAY_MODES.map((m) => <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)} className={`min-h-12 rounded-md border-2 font-semibold capitalize ${mode === m ? 'border-ink bg-soft' : 'border-line'}`}>{m === 'upi' ? 'UPI' : m}</button>)}</div>
              <input type="tel" aria-label="Guest mobile (optional)" placeholder="Guest mobile (optional)" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={badPhone || undefined} className="field mt-3" />
              <button disabled={badPhone} onClick={save} className="btn mt-3 w-full">Save and print, {rupees(t.total)}</button></>}
          </section>
        </div>
      )}
      {pick && <Choose item={pick} onClose={() => setPick(null)} onAdd={(v, a) => { add(pick, v, a); setPick(null); }} />}
    </Page>
  );
}
