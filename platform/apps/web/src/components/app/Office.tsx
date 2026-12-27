'use client';
import { useState } from 'react';
import { can, ROLES, STATIONS } from '@tablebloom/shared';
import { clock, type Invoice, type MenuItem, type Option, request, RequestError, rupees, toPaise, useLoad } from '@/lib/client';
import { Empty, Field, form, Modal, Page, Table, useAction, useApp, Gate, useFeature } from './kit';
import { FoodMark } from '../FoodMark';
import { Icon } from '../Icon';
import { Qr, QrCard } from './QrCard';
import { SendBill } from './SendBill';
import { Receipt } from './slips';

export const today = () => new Date().toLocaleDateString('en-CA');
export const Problem = ({ text }: { text: string }) => (text ? <p role="alert" className="mb-4 font-medium text-[#b42318]">{text}</p> : null);
export const paiseOrThrow = (v: string, what = 'price') => { const p = toPaise(v); if (p === null) throw new Error(`Enter a valid ${what}, such as 120 or 99.50`); return p; };
const asText = (o: Option[]) => o.map((x) => `${x.name} = ${x.pricePaise / 100}`).join('\n');
const asOptions = (t: string): Option[] => t.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const at = l.lastIndexOf('='); if (at < 1) throw new Error(`Write each option as Name = price. Check “${l}”.`); return { name: l.slice(0, at).trim(), pricePaise: paiseOrThrow(l.slice(at + 1)) }; });

/** Handles quoted cells, commas and line breaks inside quotes. */
export function readCsv(source: string): Record<string, string>[] {
  const rows: string[][] = [[]]; let cell = '', quoted = false;
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) { if (ch !== '"') cell += ch; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (ch === '"') quoted = true;
    else if (ch === ',' || ch === '\n') { rows.at(-1)!.push(cell.trim()); cell = ''; if (ch === '\n') rows.push([]); }
    else cell += ch;
  }
  rows.at(-1)!.push(cell.trim());
  const [head = [], ...body] = rows;
  return body.filter((r) => r.some(Boolean)).map((r) => Object.fromEntries(head.map((h, i) => [h.toLowerCase(), r[i] ?? ''])));
}

export function MenuPage() {
  const { base, menu, reloadMenu, say } = useApp();
  const { busy, act } = useAction();
  const [edit, setEdit] = useState<Partial<MenuItem> | null>(null);
  const [dialog, setDialog] = useState<'category' | 'import' | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const save = (e: React.FormEvent<HTMLFormElement>) => { const f = form(e); void act(async () => {
    const variants = asOptions(f.variants!);
    await request(`${base}/menu/items`, { id: edit?.id, name: f.name, description: f.description, categoryId: f.categoryId, foodType: f.foodType, station: f.station, available: edit?.available ?? true, variants, addons: asOptions(f.addons!), pricePaise: variants[0]?.pricePaise ?? paiseOrThrow(f.price!) });
    await reloadMenu(); setEdit(null);
  }); };
  return (
    <Page title="Menu" action={<div className="flex flex-wrap gap-2"><button className="btn-sm-line" onClick={() => { setRowErrors({}); setDialog('import'); }}>Import CSV</button><button className="btn-sm-line" onClick={() => setDialog('category')}>Add category</button><button className="btn-sm" disabled={!menu.categories.length} onClick={() => setEdit({})}>Add dish</button></div>}>
      {!menu.categories.length && <Empty>Add a category first, or import your menu from a CSV file.</Empty>}
      {menu.categories.map((c) => (
        <section key={c.id} className="mb-8"><h2 className="border-b-2 border-ink pb-2 text-lg">{c.name}</h2>
          <ul>{menu.items.filter((i) => i.categoryId === c.id).map((i) => (
            <li key={i.id} className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 border-b border-line py-2">
              <span className="font-medium"><FoodMark type={i.foodType} /> {i.name} <span className="text-sm text-muted">{i.station}</span></span>
              <span className="flex items-center gap-2"><b>{i.variants.length ? i.variants.map((v) => rupees(v.pricePaise)).join(' / ') : rupees(i.pricePaise)}</b>
                <button disabled={busy} className="btn-sm-line" onClick={() => act(async () => { await request(`${base}/menu/items/${i.id}/available`, { available: !i.available }); await reloadMenu(); })}>{i.available ? 'Mark sold out' : 'Make available'}</button>
                <button className="btn-sm-line" onClick={() => setEdit(i)}>Edit</button></span>
            </li>))}</ul>
        </section>
      ))}
      {dialog === 'category' && <Modal title="Add category" onClose={() => setDialog(null)}><form className="space-y-4" onSubmit={(e) => { const f = form(e); void act(async () => { await request(`${base}/menu/categories`, f); await reloadMenu(); setDialog(null); }); }}><Field label="Name"><input name="name" required maxLength={80} className="field" /></Field><button disabled={busy} className="btn w-full">Save category</button></form></Modal>}
      {dialog === 'import' && <Modal title="Import menu" onClose={() => setDialog(null)}>
        <p>Use a CSV file with these columns: <b>category, name, price, type, station</b>. Type is veg, nonveg or egg. From Excel, choose Save As, then CSV UTF-8.</p>
        <input type="file" accept=".csv,text/csv" aria-label="CSV file" disabled={busy} className="mt-4 block w-full" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void act(async () => {
          setRowErrors({});
          try { const r = await request<{ imported: number }>(`${base}/menu/import`, { rows: readCsv(await file.text()) }); await reloadMenu(); setDialog(null); say(`${r.imported} ${r.imported === 1 ? 'dish' : 'dishes'} imported`); }
          catch (err) { if (err instanceof RequestError) setRowErrors(err.fields); throw err; }
        }); }} />
        <ul className="mt-4 space-y-1">{Object.entries(rowErrors).slice(0, 30).map(([k, v]) => <li key={k}><b>{k}:</b> {v}</li>)}</ul>
      </Modal>}
      {edit && <Modal wide title={edit.id ? `Edit ${edit.name}` : 'Add dish'} onClose={() => setEdit(null)}><form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><input name="name" required maxLength={120} defaultValue={edit.name} className="field" /></Field>
        <Field label="Price in rupees"><input name="price" inputMode="decimal" defaultValue={edit.pricePaise !== undefined ? edit.pricePaise / 100 : ''} className="field" /></Field>
        <Field label="Category"><select name="categoryId" defaultValue={edit.categoryId} className="field">{menu.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Type"><select name="foodType" defaultValue={edit.foodType ?? 'veg'} className="field"><option value="veg">Veg</option><option value="nonveg">Non-veg</option><option value="egg">Egg</option></select></Field>
        <Field label="Kitchen station"><input name="station" list="stations" required maxLength={40} defaultValue={edit.station ?? STATIONS[0]} className="field" /></Field><datalist id="stations">{STATIONS.map((s) => <option key={s} value={s} />)}</datalist>
        <Field label="Description"><input name="description" maxLength={400} defaultValue={edit.description} className="field" /></Field>
        <Field label="Sizes, one per line (Half = 170)"><textarea name="variants" rows={3} defaultValue={asText(edit.variants ?? [])} className="field py-2" /></Field>
        <Field label="Add-ons, one per line (Extra cheese = 40)"><textarea name="addons" rows={3} defaultValue={asText(edit.addons ?? [])} className="field py-2" /></Field>
        <div className="flex gap-2 sm:col-span-2"><button disabled={busy} className="btn flex-1">Save dish</button>{edit.id && <button type="button" disabled={busy} className="btn-line" onClick={() => { if (confirm(`Remove ${edit.name} from the menu? Past bills keep it.`)) void act(async () => { await request(`${base}/menu/items/${edit.id}/archive`, {}); await reloadMenu(); setEdit(null); }); }}>Remove</button>}</div>
      </form></Modal>}
    </Page>
  );
}

interface TableRow { id: string; name: string; floor: string; seats: number; token: string }
export function TablesPage() {
  const { base, print, settings } = useApp();
  const { busy, act } = useAction();
  const { data, error, reload } = useLoad<{ tables: TableRow[] }>(`${base}/tables`);
  const url = (t: TableRow) => `${location.origin}/t/${t.token}`;
  const card = (t: TableRow) => <QrCard key={t.id} name={settings.name} title={`Table ${t.name}`} url={url(t)} />;
  const [feedback, setFeedback] = useState<TableRow | null>(null);
  const feedbackUrl = (t: TableRow) => `${location.origin}/f/${t.token}`;
  const feedbackCard = (t: TableRow) => <QrCard key={t.id} name={settings.name} title="How was your meal?" note={`Table ${t.name}. Only the restaurant sees your answer.`} url={feedbackUrl(t)} />;
  return (
    <Page title="Tables and QR" action={<div className="flex flex-wrap gap-2"><button className="btn-sm-line disabled:opacity-50" disabled={!data?.tables.length} onClick={() => print(<div className="qr-sheet">{data!.tables.map(feedbackCard)}</div>)}>Print feedback cards</button><button className="btn-sm" disabled={!data?.tables.length} onClick={() => print(<div className="qr-sheet">{data!.tables.map(card)}</div>)}>Print all QR cards</button></div>}>
      <Problem text={error} />
      <form className="mb-8 grid items-end gap-3 sm:grid-cols-[1fr_1fr_110px_auto]" onSubmit={(e) => { const el = e.currentTarget, f = form(e); void act(async () => { await request(`${base}/tables`, { name: f.name, floor: f.floor, seats: Number(f.seats) }); el.reset(); await reload(); }); }}>
        <Field label="Table name"><input name="name" required maxLength={20} className="field" /></Field><Field label="Floor or area"><input name="floor" required defaultValue="Main floor" maxLength={40} className="field" /></Field><Field label="Seats"><input name="seats" type="number" min={1} max={100} defaultValue={4} required className="field" /></Field><button disabled={busy} className="btn">Add table</button>
      </form>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{data?.tables.map((t) => (
        <li key={t.id} className="rounded-lg border border-line p-4 text-center"><Qr url={url(t)} className="mx-auto w-40" /><p className="mt-2 font-bold">Table {t.name}</p><p className="text-sm text-muted">{t.floor}, {t.seats} seats</p>
          <button className="btn-sm-line mt-3 w-full gap-2" onClick={() => setFeedback(t)}><Icon name="chat" />Feedback QR</button>
          <div className="mt-3 flex flex-wrap justify-center gap-x-4"><a className="link flex min-h-10 items-center" href={url(t)} target="_blank" rel="noreferrer">Open</a><button className="link min-h-10" onClick={() => print(<div className="qr-sheet">{card(t)}</div>)}>Print</button>
            <button className="link min-h-10" onClick={() => { if (confirm(`Make a new code for table ${t.name}? Its printed order and feedback codes will stop working.`)) void act(async () => { await request(`${base}/tables/${t.id}/new-code`, {}); await reload(); }); }}>New code</button>
            <button className="link min-h-10" onClick={() => { if (confirm(`Remove table ${t.name}?`)) void act(async () => { await request(`${base}/tables/${t.id}/archive`, {}); await reload(); }); }}>Remove</button></div></li>))}</ul>
      {feedback && <Modal title={`Feedback, table ${feedback.name}`} onClose={() => setFeedback(null)}>
        <p>Guests at this table scan this code to rate their visit. Only you see the answers, under Customers.</p>
        <Qr url={feedbackUrl(feedback)} className="mx-auto my-4 w-60" />
        <div className="flex gap-2"><button className="btn-sm flex-1" onClick={() => print(<div className="qr-sheet">{feedbackCard(feedback)}</div>)}>Print</button><a className="btn-sm-line flex-1" href={feedbackUrl(feedback)} target="_blank" rel="noreferrer">Open</a></div>
      </Modal>}
    </Page>
  );
}

export function BillsPage() {
  const { base, role, print } = useApp();
  const { busy, act } = useAction();
  const [date, setDate] = useState(today);
  const { data, error, reload } = useLoad<{ invoices: Invoice[] }>(`${base}/invoices?date=${date}`);
  const [open, setOpen] = useState<Invoice | null>(null);
  return (
    <Page title="Bills" action={<input type="date" aria-label="Date" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} className="field w-auto" />}>
      <Problem text={error} />
      {data?.invoices.length === 0 && <Empty>No bills on this date.</Empty>}
      {!!data?.invoices.length && <Table head={['Bill', 'Time', 'For', 'Paid by', 'Total', '']}>{data.invoices.map((v) => <tr key={v.id} className={v.status === 'cancelled' ? 'text-muted' : ''}><td className="font-semibold">{v.number}</td><td>{clock(v.createdAt)}</td><td>{v.snapshot.table ? `Table ${v.snapshot.table}` : v.snapshot.channel}</td><td>{v.payments.map((p) => (p.mode === 'upi' ? 'UPI' : p.mode)).join(', ')}</td><td className="font-semibold">{v.status === 'cancelled' ? 'Cancelled' : rupees(v.total)}</td><td><button className="btn-sm-line" onClick={() => setOpen(v)}>View</button></td></tr>)}</Table>}
      {open && <Modal title={`Bill ${open.number}`} onClose={() => setOpen(null)}><div className="slip-preview"><Receipt v={open} /></div>{open.cancelReason && <p className="mt-3">Cancelled: {open.cancelReason}</p>}
        {open.status === 'issued' && <div className="mt-4"><SendBill v={open} /></div>}
        <div className="mt-4 flex gap-2"><button className="btn-sm flex-1" onClick={() => print(<Receipt v={open} copy />)}>Reprint</button>{can(role, 'manage') && open.status === 'issued' && <button disabled={busy} className="btn-sm-line" onClick={() => { const reason = prompt('Why is this bill being cancelled?')?.trim(); if (reason) void act(async () => { await request(`${base}/invoices/${open.id}/cancel`, { reason }); setOpen(null); await reload(); }); }}>Cancel bill</button>}</div></Modal>}
    </Page>
  );
}

interface Ingredient { id: string; name: string; unit: string; lowLevel: number; quantity: number }
interface Stock { ingredients: Ingredient[]; recipes: { itemId: string; ingredientId: string; quantity: number }[]; history: { id: string; kind: string; quantity: number; note: string; at: string; name: string; unit: string }[] }
export const amount = (n: number, unit: string) => (unit !== 'pcs' && Math.abs(n) >= 1000 ? `${+(n / 1000).toFixed(2)} ${unit === 'g' ? 'kg' : 'litre'}` : `${n} ${unit}`);
export function StockPage() {
  const { base, menu, say } = useApp();
  const { busy, act } = useAction();
  const { data, error, reload } = useLoad<Stock>(`${base}/stock`);
  const [move, setMove] = useState<Ingredient | null>(null);
  const [dish, setDish] = useState('');
  const recipe = data?.recipes.filter((r) => r.itemId === dish) ?? [];
  return (
    <Page title="Stock">
      <Problem text={error} />
      {data && <div className="grid gap-10 xl:grid-cols-[1.3fr_1fr]">
        <div>
          <ul className="border-t border-line">{data.ingredients.map((i) => <li key={i.id} className="flex min-h-14 items-center justify-between gap-4 border-b border-line"><span className="font-semibold">{i.name}{i.quantity <= i.lowLevel && <span className="ml-3 rounded bg-[#fdf0d9] px-2 py-0.5 text-sm text-warn">Low</span>}</span><span className="flex items-center gap-3">{amount(i.quantity, i.unit)}<button className="btn-sm-line" onClick={() => setMove(i)}>Update<span className="sr-only"> {i.name}</span></button></span></li>)}</ul>
          <h2 className="mt-8 mb-3 text-lg">Add ingredient</h2>
          <form className="grid items-end gap-3 sm:grid-cols-[1.4fr_1fr_1fr_auto]" onSubmit={(e) => { const el = e.currentTarget, f = form(e); void act(async () => { await request(`${base}/stock/ingredients`, { name: f.name, unit: f.unit, lowLevel: Number(f.low) }); el.reset(); await reload(); }); }}>
            <Field label="Name"><input name="name" required maxLength={80} className="field" /></Field><Field label="Unit"><select name="unit" className="field"><option value="g">Grams</option><option value="ml">Millilitres</option><option value="pcs">Pieces</option></select></Field><Field label="Alert below"><input name="low" type="number" min={0} step={1} defaultValue={0} required className="field" /></Field><button disabled={busy} className="btn">Add</button></form>
        </div>
        <div>
          <h2 className="mb-3 text-lg">Recipe for one portion</h2>
          <Gate feature="advanced_inventory" why="Stock goes down by itself as the kitchen cooks each dish."><select aria-label="Dish" value={dish} onChange={(e) => setDish(e.target.value)} className="field"><option value="">Choose a dish</option>{menu.items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>
          {dish && <form key={dish + recipe.length} className="mt-3" onSubmit={(e) => { const f = form(e); void act(async () => { await request(`${base}/stock/recipes`, { itemId: dish, lines: data.ingredients.filter((i) => Number(f[i.id]) > 0).map((i) => ({ ingredientId: i.id, quantity: Number(f[i.id]) })) }); await reload(); say('Recipe saved'); }); }}>
            {data.ingredients.map((i) => <label key={i.id} className="flex items-center justify-between gap-4 border-b border-line py-1.5"><span>{i.name}</span><span className="flex items-center gap-2"><input name={i.id} type="number" min={0} step={1} defaultValue={recipe.find((r) => r.ingredientId === i.id)?.quantity ?? ''} className="field w-28" /><span className="w-8">{i.unit}</span></span></label>)}
            <button disabled={busy} className="btn-sm mt-3 w-full">Save recipe</button><p className="mt-2 text-sm text-muted">Stock drops when the kitchen starts the dish. Every size uses the same recipe.</p></form>}</Gate>
          <h2 className="mt-8 mb-2 text-lg">Recent changes</h2>
          <ul className="max-h-80 overflow-y-auto">{data.history.map((h) => <li key={h.id} className="flex justify-between gap-3 border-b border-line py-2"><span>{h.name} <span className="text-muted capitalize">{h.kind}{h.note && `, ${h.note}`}</span></span><b>{h.quantity > 0 ? '+' : ''}{amount(h.quantity, h.unit)}</b></li>)}</ul>
        </div>
      </div>}
      {move && <Modal title={move.name} onClose={() => setMove(null)}><form className="space-y-4" onSubmit={(e) => { const f = form(e); void act(async () => { await request(`${base}/stock/movements`, { ingredientId: move.id, kind: f.kind, quantity: Number(f.quantity), note: f.note }); await reload(); setMove(null); }); }}>
        <Field label="What happened"><select name="kind" className="field"><option value="purchase">Bought more</option><option value="wastage">Wasted</option><option value="count">Counted the actual stock</option></select></Field><Field label={`Quantity in ${move.unit}`}><input name="quantity" type="number" min={0} step={1} required className="field" /></Field><Field label="Note"><input name="note" maxLength={200} className="field" /></Field><button disabled={busy} className="btn w-full">Save</button></form></Modal>}
    </Page>
  );
}

export function CustomersPage() {
  const { base } = useApp();
  const { data, error } = useLoad<{ customers: { id: string; name: string | null; phone: string; visits: number; spent: number; points: number; lastVisit: string }[]; feedback: { id: string; rating: number; comment: string; createdAt: string; table: string | null }[] }>(`${base}/customers`);
  return (
    <Page title="Customers"><Problem text={error} />
      {data?.customers.length === 0 && <Empty>Guests appear here when you add a mobile number to their bill.</Empty>}
      {!!data?.customers.length && <Table head={['Name', 'Mobile', 'Visits', 'Spent', 'Points', 'Last visit']}>{data.customers.map((c) => <tr key={c.id}><td className="font-semibold">{c.name ?? 'Guest'}</td><td>{c.phone}</td><td>{c.visits}</td><td>{rupees(c.spent)}</td><td>{c.points}</td><td>{new Date(c.lastVisit).toLocaleDateString('en-IN')}</td></tr>)}</Table>}
      <h2 className="mt-10 mb-3 text-lg">Private feedback</h2>
      {data?.feedback.length === 0 && <p className="text-muted">Guests can send feedback from their phone after an order.</p>}
      <ul>{data?.feedback.map((f) => <li key={f.id} className="border-b border-line py-3"><b>{f.rating} of 5</b>{f.table && `, table ${f.table}`}, {new Date(f.createdAt).toLocaleDateString('en-IN')}{f.comment && <p className="mt-1">{f.comment}</p>}</li>)}</ul>
    </Page>
  );
}

interface Report { from: string; to: string; bills: number; collected: number; netSales: number; discounts: number; tax: number; cancelledBills: number; expenses: number; modes: { mode: string; amount: number }[]; items: { name: string; quantity: number; amount: number }[]; hours: { hour: number; amount: number }[]; days: { date: string; bills: number; amount: number }[] }
export function ReportsPage() {
  const { base, settings } = useApp();
  const [range, setRange] = useState(() => ({ from: today(), to: today() }));
  const { data: r, error } = useLoad<Report>(`${base}/reports?from=${range.from}&to=${range.to}`);
  const back = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA'); };
  const stat = (k: string, v: string | number) => <div><dt className="text-muted">{k}</dt><dd className="mt-0.5 text-2xl font-extrabold tracking-tight">{v}</dd></div>;
  const max = Math.max(1, ...(r?.items.map((i) => i.quantity) ?? [])), peak = Math.max(1, ...(r?.hours.map((h) => h.amount) ?? []));
  const download = () => {
    if (!r) return;
    // A leading ' stops a spreadsheet from running a dish name as a formula.
    const cell = (v: string | number) => `"${String(v).replace(/^([=+\-@])/, typeof v === 'string' ? "'$1" : '$1').replace(/"/g, '""')}"`;
    const rows: (string | number)[][] = [['Date', 'Bills', 'Collected'], ...r.days.map((d) => [d.date, d.bills, d.amount / 100]), [], ['Dish', 'Quantity', 'Before discount and tax'], ...r.items.map((i) => [i.name, i.quantity, i.amount / 100])];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.map((x) => x.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
    a.download = `${settings.name} ${r.from} to ${r.to}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  return (
    <Page title="Reports" action={<button className="btn-sm-line" onClick={download} disabled={!r}>Download CSV</button>}>
      <div className="mb-7 flex flex-wrap items-center gap-2">{([['Today', 0, 0], ['Yesterday', 1, 1], ['Last 7 days', 6, 0], ['Last 30 days', 29, 0]] as const).map(([n, a, b]) => { const on = range.from === back(a) && range.to === back(b); return <button key={n} aria-pressed={on} onClick={() => setRange({ from: back(a), to: back(b) })} className={`min-h-11 rounded-md border px-3 font-medium ${on ? 'border-ink bg-ink text-white' : 'border-ink/25'}`}>{n}</button>; })}
        <input type="date" aria-label="From" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} className="field w-auto" /><input type="date" aria-label="To" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} className="field w-auto" /></div>
      <Problem text={error} />
      {r && <><dl className="grid grid-cols-2 gap-6 border-y border-line py-6 sm:grid-cols-4">{stat('Net sales', rupees(r.netSales))}{stat('Collected with tax', rupees(r.collected))}{stat('Bills', r.bills)}{stat('Average bill', rupees(r.bills ? Math.round(r.collected / r.bills / 100) * 100 : 0))}{stat('GST', rupees(r.tax))}{stat('Discounts', rupees(r.discounts))}{stat('Expenses', rupees(r.expenses))}{stat('Cancelled bills', r.cancelledBills)}</dl>
        {r.bills === 0 ? <div className="mt-6"><Empty>No bills in this period.</Empty></div> : <div className="mt-8 grid gap-10 lg:grid-cols-[1.5fr_1fr]">
          <div><h2 className="mb-3 text-lg">Dishes sold</h2><ul className="space-y-2.5">{r.items.map((i) => <li key={i.name} className="grid grid-cols-[minmax(0,150px)_minmax(0,1fr)_32px_80px] items-center gap-3"><span>{i.name}</span><span className="h-4 rounded-sm bg-brand" style={{ width: `${(i.quantity / max) * 100}%` }} /><b className="text-right">{i.quantity}</b><span className="text-right">{rupees(i.amount)}</span></li>)}</ul></div>
          <div><h2 className="mb-3 text-lg">Collected by</h2>{r.modes.map((m) => <p key={m.mode} className="flex justify-between border-b border-line py-2 capitalize"><span>{m.mode === 'upi' ? 'UPI' : m.mode}</span><b>{rupees(m.amount)}</b></p>)}
            <h2 className="mt-8 mb-3 text-lg">Collected by hour</h2><ul className="space-y-2">{r.hours.map((h) => <li key={h.hour} className="grid grid-cols-[56px_minmax(0,1fr)_80px] items-center gap-3"><span>{((h.hour + 11) % 12) + 1} {h.hour < 12 ? 'am' : 'pm'}</span><span className="h-4 rounded-sm bg-ink" style={{ width: `${(h.amount / peak) * 100}%` }} /><span className="text-right">{rupees(h.amount)}</span></li>)}</ul></div>
        </div>}<p className="mt-8 text-sm text-muted">Expenses are only those you recorded, without supplier bills. See Profit for ingredient costs.</p></>}
    </Page>
  );
}

export function ExpensesPage() {
  const { base } = useApp();
  const { busy, act } = useAction();
  const { data, error, reload } = useLoad<{ expenses: { id: string; category: string; amount: number; note: string; date: string }[] }>(`${base}/expenses`);
  return (
    <Page title="Expenses"><Problem text={error} />
      <form className="mb-8 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1.4fr_auto]" onSubmit={(e) => { const el = e.currentTarget, f = form(e); void act(async () => { await request(`${base}/expenses`, { category: f.category, amountPaise: paiseOrThrow(f.amount!, 'amount'), date: f.date, note: f.note }); el.reset(); await reload(); }); }}>
        <Field label="Category"><input name="category" list="expense-types" required maxLength={60} className="field" /></Field><datalist id="expense-types">{['Vegetables', 'Dairy', 'Gas', 'Salary', 'Rent', 'Repairs'].map((x) => <option key={x} value={x} />)}</datalist><Field label="Amount in rupees"><input name="amount" inputMode="decimal" required className="field" /></Field><Field label="Date"><input name="date" type="date" defaultValue={today()} required className="field" /></Field><Field label="Note"><input name="note" maxLength={200} className="field" /></Field><button disabled={busy} className="btn">Add expense</button></form>
      {data?.expenses.length === 0 ? <Empty>No expenses recorded.</Empty> : <Table head={['Date', 'Category', 'Note', 'Amount']}>{data?.expenses.map((x) => <tr key={x.id}><td>{x.date}</td><td className="font-semibold">{x.category}</td><td>{x.note}</td><td>{rupees(x.amount)}</td></tr>)}</Table>}
    </Page>
  );
}

const roleName = (r: string) => r.replace('_', ' ').replace(/^./, (c) => c.toUpperCase());
export function StaffPage() {
  const captains = useFeature('captain_ordering');
  const { base, role, say } = useApp();
  const { busy, act } = useAction();
  const [reset, setReset] = useState<{ id: string; name: string } | null>(null);
  const { data, error, reload } = useLoad<{ staff: { id: string; name: string; email: string; role: string; isYou: boolean }[] }>(`${base}/staff`);
  return (
    <Page title="Staff"><Problem text={error} />
      <form autoComplete="off" className="mb-8 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1.3fr_1fr_1fr_auto]" onSubmit={(e) => { const el = e.currentTarget, f = form(e); void act(async () => { await request(`${base}/staff`, f); el.reset(); await reload(); }); }}>
        <Field label="Name"><input name="name" required maxLength={80} className="field" /></Field><Field label="Email for sign-in"><input name="email" type="email" required className="field" /></Field><Field label="Starting password"><input name="password" type="text" minLength={10} maxLength={72} required className="field" /></Field><Field label="Role"><select name="role" defaultValue="waiter" className="field">{ROLES.filter((r) => role === 'owner' || !['owner', 'manager'].includes(r)).map((r) => <option key={r} value={r} disabled={r === 'captain' && !captains}>{roleName(r)}{r === 'captain' && !captains && ' (Growth plan)'}</option>)}</select></Field><button disabled={busy} className="btn">Add</button></form>
      <Table head={['Name', 'Email', 'Role', '']}>{data?.staff.map((s) => <tr key={s.id}><td className="font-semibold">{s.name}{s.isYou && ' (you)'}</td><td>{s.email}</td><td>{roleName(s.role)}</td><td>{!s.isYou && <div className="flex gap-2"><button className="btn-sm-line" onClick={() => setReset(s)}>New password</button><button disabled={busy} className="btn-sm-line" onClick={() => { if (confirm(`Remove ${s.name}? They will be signed out now.`)) void act(async () => { await request(`${base}/staff/${s.id}/remove`, {}); await reload(); }); }}>Remove</button></div>}</td></tr>)}</Table>
      {reset && <Modal title={`New password for ${reset.name}`} onClose={() => setReset(null)}><form autoComplete="off" className="space-y-4" onSubmit={(e) => { const f = form(e); void act(async () => { await request(`${base}/staff/${reset.id}/password`, f); say(`Password set. ${reset.name} must sign in again.`); setReset(null); }); }}><Field label="New password, at least 10 characters"><input name="password" required minLength={10} maxLength={72} className="field" /></Field><button disabled={busy} className="btn w-full">Set password</button></form></Modal>}
    </Page>
  );
}

export function SettingsPage() {
  const { base, settings: s, reloadSettings, say } = useApp();
  const { busy, act } = useAction();
  return (
    <Page title="Settings"><form className="grid max-w-3xl gap-5 sm:grid-cols-2" onSubmit={(e) => { const f = form(e); void act(async () => { await request(`${base}/settings`, { name: f.name, address: f.address, phone: f.phone, gstin: f.gstin, taxBp: Math.round(Number(f.tax) * 100), billPrefix: f.billPrefix, receiptMm: Number(f.receiptMm), qrOrdering: f.qrOrdering === 'on' }); await reloadSettings(); say('Settings saved'); }); }}>
      <Field label="Restaurant name"><input name="name" required maxLength={120} defaultValue={s.name} className="field" /></Field><Field label="Phone on bills"><input name="phone" maxLength={30} defaultValue={s.phone ?? ''} className="field" /></Field>
      <div className="sm:col-span-2"><Field label="Address on bills"><input name="address" maxLength={300} defaultValue={s.address ?? ''} className="field" /></Field></div>
      <Field label="GSTIN"><input name="gstin" maxLength={15} defaultValue={s.gstin ?? ''} className="field uppercase" /></Field><Field label="GST percent (CGST and SGST together)"><input name="tax" type="number" min={0} max={28} step={0.01} required defaultValue={s.taxBp / 100} className="field" /></Field>
      <Field label="Bill number prefix"><input name="billPrefix" required maxLength={3} defaultValue={s.billPrefix} className="field uppercase" /></Field><Field label="Receipt paper"><select name="receiptMm" defaultValue={s.receiptMm} className="field"><option value={80}>80 mm</option><option value={58}>58 mm</option></select></Field>
      <label className="flex items-center gap-3 font-semibold sm:col-span-2"><input name="qrOrdering" type="checkbox" defaultChecked={s.qrOrdering} className="size-5 accent-brand-dark" />Guests can order from the table QR code</label>
      <p className="text-muted sm:col-span-2">Ask your accountant to confirm the GST rate and bill format before you use them with guests.</p><button disabled={busy} className="btn sm:justify-self-start">Save settings</button>
    </form></Page>
  );
}
