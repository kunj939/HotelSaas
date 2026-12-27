import { clock, describe, type Invoice, type OrderItem, rupees } from '@/lib/client';

const Row = ({ a, b, strong }: { a: string; b: string; strong?: boolean }) => <div className={`flex justify-between gap-2 ${strong ? 'text-[1.25em] font-bold' : ''}`}><span>{a}</span><span className="whitespace-nowrap">{b}</span></div>;
const Rule = () => <hr className="my-1.5 border-dashed border-black" />;

export function Receipt({ v, copy }: { v: Invoice; copy?: boolean }) {
  const s = v.snapshot, rate = s.taxBp / 200;
  return (
    <div className="slip">
      {copy && <p className="text-center font-bold">DUPLICATE COPY</p>}
      {v.practice && <p className="text-center font-bold">PRACTICE. NOT A BILL.</p>}
      {v.status === 'cancelled' && <p className="text-center font-bold">CANCELLED BILL</p>}
      <p className="text-center text-[1.35em] font-bold">{s.restaurant.name}</p>
      {s.restaurant.address && <p className="text-center">{s.restaurant.address}</p>}
      {s.restaurant.phone && <p className="text-center">Phone {s.restaurant.phone}</p>}
      {s.restaurant.gstin && <p className="text-center">GSTIN {s.restaurant.gstin}</p>}
      <Rule />
      <Row a={v.practice ? 'No bill number' : `Bill ${v.number}`} b={s.table ? `Table ${s.table}` : s.channel === 'delivery' ? 'Delivery' : 'Takeaway'} />
      {v.offlineRef && <p>{v.number === v.offlineRef ? 'Offline number. The final bill number follows.' : `Offline number ${v.offlineRef}`}</p>}
      <p>{new Date(v.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}, {s.cashier}</p>
      {s.guest.name && <p>{s.guest.name} {s.guest.phone}</p>}
      {s.guest.address && <p>{s.guest.address}</p>}
      <Rule />
      {s.lines.map((l, i) => <div key={i} className="mb-1"><p>{describe(l)}</p><Row a={`${l.quantity} x ${rupees(l.unitPaise)}`} b={rupees(l.quantity * l.unitPaise)} /></div>)}
      <Rule />
      <Row a="Subtotal" b={rupees(v.subtotal)} />
      {v.discount > 0 && <Row a="Discount" b={`-${rupees(v.discount)}`} />}
      {v.cgst > 0 && <><Row a={`CGST ${rate}%`} b={rupees(v.cgst)} /><Row a={`SGST ${rate}%`} b={rupees(v.sgst)} /></>}
      {v.roundOff !== 0 && <Row a="Round off" b={rupees(v.roundOff)} />}
      <Row strong a="Total" b={rupees(v.total)} />
      <Rule />
      {v.payments.map((p, i) => <Row key={i} a={`Paid by ${p.mode === 'upi' ? 'UPI' : p.mode}`} b={rupees(p.amount)} />)}
      {s.loyalty && <p className="mt-1">Points: {s.loyalty.earned} earned{s.loyalty.used > 0 && `, ${s.loyalty.used} used`}, balance {s.loyalty.balance}</p>}
      <p className="mt-2 text-center">Thank you. Please visit again.</p>
    </div>
  );
}

export function KotSlip({ no, place, at, note, items, copy }: { no: number; place: string; at: string; note: string; items: OrderItem[]; copy?: boolean }) {
  const left = items.filter((i) => i.status !== 'cancelled');
  return (
    <div className="slip">
      {copy && <p className="text-center font-bold">DUPLICATE KOT</p>}
      <p className="flex justify-between text-[1.4em] font-bold"><span>{place}</span><span>KOT {no}</span></p>
      <p>{clock(at)}</p><Rule />
      {[...new Set(left.map((i) => i.station))].map((s) => <div key={s} className="mb-2"><p className="font-bold">{s}</p>{left.filter((i) => i.station === s).map((i) => <p key={i.id} className="text-[1.2em]">{i.quantity} x {describe(i)}</p>)}</div>)}
      {note && <><Rule /><p className="font-bold">Note: {note}</p></>}
    </div>
  );
}
