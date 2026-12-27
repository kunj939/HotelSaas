'use client';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { type DraftRow, draftProblems, type Problem, readCsv, STATIONS } from '@tablebloom/shared';
import { newOperation, request, rupees, toPaise } from '@/lib/client';
import type { DraftFile, DraftState } from '@/lib/useDraft';
import { FoodMark } from '../FoodMark';
import { Icon } from '../Icon';
import { Field, Modal, useAction, useApp } from './kit';

const PAGE = 40;
const TONE = { fix: 'text-[#b42318]', look: 'text-warn', twice: 'text-warn' };
const TYPES = [['veg', 'Veg'], ['nonveg', 'Non-veg'], ['egg', 'Egg']] as const;
const emptyRow = (category: string): DraftRow => ({ id: newOperation(), fileId: null, page: null, category, name: '', description: '', pricePaise: null, foodType: null, station: '', variants: [], addons: [], unsure: [], keepBoth: false });

/** Keeps what is typed even while it is not a price yet. The dish has no price until it is one. */
function PriceInput({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  const [text, setText] = useState(value === null ? '' : String(value / 100)), mine = useRef(value);
  useEffect(() => { if (value !== mine.current) { mine.current = value; setText(value === null ? '' : String(value / 100)); } }, [value]);
  return <span className="relative block"><span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted">₹</span><input aria-label={label} inputMode="decimal" value={text} aria-invalid={value === null || undefined} onChange={(e) => { setText(e.target.value); mine.current = toPaise(e.target.value); onChange(mine.current); }} className="field min-h-11! pl-7 tabular-nums" /></span>;
}

export function MenuReview({ d, onPublished, onImport }: { d: DraftState; onPublished: () => void; onImport: () => void }) {
  const { base, role, menu, say, reloadMenu } = useApp();
  const { busy, act } = useAction();
  const [show, setShow] = useState<'all' | 'todo' | string>('all');
  // Dishes that needed attention when the filter was opened stay in view, so a row does not vanish halfway through a price.
  const [kept, setKept] = useState<Set<string>>(new Set());
  const [find, setFind] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(PAGE);
  const [source, setSource] = useState<{ file: string; page: number | null } | null>(null);
  const [ask, setAsk] = useState<'publish' | 'discard' | null>(null);
  const categoryList = useId(), stationList = useId();
  const { draft, onMenu, put, drop } = d, rows = useMemo(() => draft?.rows ?? [], [draft]);
  const problems = useMemo(() => draftProblems(rows, onMenu), [rows, onMenu]);
  const categories = useMemo(() => [...new Set([...rows.map((r) => r.category), ...menu.categories.map((c) => c.name)])].filter(Boolean), [rows, menu]);
  const shown = useMemo(() => { const q = find.trim().toLowerCase(); return rows.filter((r) => (show === 'all' || (show === 'todo' ? problems.has(r.id) || kept.has(r.id) : r.fileId === show)) && (!q || r.name.toLowerCase().includes(q) || r.category.toLowerCase().includes(q))); }, [rows, show, find, problems, kept]);
  const look = useCallback((r: DraftRow) => { if (r.fileId) setSource((s) => (s?.file === r.fileId && s?.page === r.page ? s : { file: r.fileId!, page: r.page })); }, []);
  const pick = useCallback((id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; }), []);
  const save = useCallback((r: DraftRow) => put([r]), [put]);
  const remove = useCallback((id: string) => { drop([id]); setPicked((p) => { const n = new Set(p); n.delete(id); return n; }); }, [drop]);
  if (!draft) return null;

  const chosen = rows.filter((r) => picked.has(r.id)), files = draft.files, current = files.find((f) => f.id === source?.file) ?? files[0];
  const bulk = (change: (r: DraftRow) => DraftRow) => put(chosen.map(change));
  const all = shown.length > 0 && shown.every((r) => picked.has(r.id));
  const chip = (on: boolean) => `flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors ${on ? 'border-ink bg-ink text-white' : 'border-line bg-white hover:border-ink'}`;
  const filter = (k: string, label: string, n: number) => <button key={k} aria-pressed={show === k} onClick={() => { setShow(k); setKept(new Set(problems.keys())); setLimit(PAGE); if (files.some((f) => f.id === k)) setSource({ file: k, page: null }); }} className={chip(show === k)}><span className="max-w-44 truncate">{label}</span> <span className="tabular-nums">{n}</span></button>;
  const taxNotes = files.filter((f) => f.taxNote);
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p role="status" className={`flex items-center gap-2 text-sm font-semibold ${d.state === 'failed' ? 'text-[#b42318]' : 'text-muted'}`}>
          {d.state === 'saved' ? <><Icon name="check" className="size-4 text-ok" />Draft saved</> : d.state === 'saving' ? 'Saving' : <>Not saved. Trying again.<button className="link min-h-11" onClick={() => void d.flush()}>Try now</button></>}
        </p>
        <div className="flex flex-wrap gap-2"><button className="btn-sm-line" onClick={() => setAsk('discard')}>Discard draft</button><button className="btn-sm" disabled={!rows.length} onClick={() => setAsk('publish')}>Publish menu</button></div>
      </div>
      {d.reading && <p className="mb-4 rounded-xl bg-soft px-4 py-3">Some files are still being read. Their dishes appear here by themselves.</p>}
      {taxNotes.map((f) => <p key={f.id} className="mb-3 rounded-xl bg-soft px-4 py-3"><b>Printed on {f.name}:</b> “{f.taxNote}”. This was not applied. Set your GST rate under Settings.</p>)}
      <div className={`grid grid-cols-[minmax(0,1fr)] items-start gap-6 ${files.length ? 'xl:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]' : ''}`}>
        {current && <Source file={current} files={files} page={source?.file === current.id ? source.page : null} choose={(id) => setSource({ file: id, page: null })} />}
        <section aria-label="Dishes in this draft" className="min-w-0">
          <div className="mb-3 flex gap-2 overflow-x-auto pb-1">{filter('all', 'All', rows.length)}{filter('todo', 'Needs attention', problems.size)}{files.length > 1 && files.filter((f) => f.status === 'done').map((f) => filter(f.id, f.name, rows.filter((r) => r.fileId === f.id).length))}</div>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <label className="flex min-h-11 items-center gap-2.5 font-semibold"><input type="checkbox" checked={all} disabled={!shown.length} onChange={() => setPicked(all ? new Set() : new Set(shown.map((r) => r.id)))} className="size-5 accent-brand-dark" />Select all shown</label>
            <input aria-label="Search this draft" placeholder="Search this draft" value={find} onChange={(e) => { setFind(e.target.value); setLimit(PAGE); }} className="field min-h-11! min-w-40 flex-1" />
            <button className="btn-sm-line" onClick={() => { put([emptyRow(rows.at(-1)?.category ?? '')]); setShow('all'); setFind(''); setLimit(rows.length + 1); }}>Add dish</button>
          </div>
          {chosen.length > 0 && <div role="group" aria-label="Change selected dishes" className="sticky top-[calc(var(--bar)+8px)] z-10 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-ink bg-white p-2.5 shadow-lg">
            <b className="px-1.5">{chosen.length} selected</b>
            <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get('category')).trim(); if (v) { bulk((r) => ({ ...r, category: v, unsure: r.unsure.filter((u) => u !== 'category') })); e.currentTarget.reset(); } }}><input name="category" list={categoryList} maxLength={80} aria-label="Category for selected dishes" placeholder="Category" className="field min-h-11! w-36" /><button className="btn-sm-line px-3!">Set</button></form>
            <select aria-label="Type for selected dishes" value="" onChange={(e) => bulk((r) => ({ ...r, foodType: e.target.value as DraftRow['foodType'], unsure: r.unsure.filter((u) => u !== 'type') }))} className="field min-h-11! w-auto"><option value="" disabled>Set type</option>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <select aria-label="Kitchen station for selected dishes" value="" onChange={(e) => bulk((r) => ({ ...r, station: e.target.value }))} className="field min-h-11! w-auto"><option value="" disabled>Set station</option>{STATIONS.map((s) => <option key={s}>{s}</option>)}</select>
            <button className="btn-sm-line" onClick={() => bulk((r) => ({ ...r, unsure: [] }))}>Mark as checked</button>
            <button className="btn-sm-line" onClick={() => { drop(chosen.map((r) => r.id)); setPicked(new Set()); say(`${chosen.length} removed from the draft`); }}>Remove</button>
          </div>}
          <datalist id={categoryList}>{categories.map((c) => <option key={c} value={c} />)}</datalist><datalist id={stationList}>{STATIONS.map((s) => <option key={s} value={s} />)}</datalist>
          {!rows.length ? <div className="rounded-2xl border border-dashed border-[#d9d3ca] p-8 text-center"><p className="text-lg font-semibold">This draft has no dishes yet.</p><p className="mt-1 text-muted">Add a file, or type your dishes here.</p><button className="btn-sm mt-4" onClick={onImport}>Add a file</button></div>
            : !shown.length ? <p className="rounded-2xl bg-soft p-6 text-center">{show === 'todo' && !find ? 'Every dish has been checked.' : 'No dish found.'}</p>
              : <ul className="space-y-2.5">{shown.slice(0, limit).map((r) => <Row key={r.id} r={r} problems={problems.get(r.id)} picked={picked.has(r.id)} categories={categoryList} stations={stationList} save={save} pick={pick} remove={remove} look={look} />)}</ul>}
          {shown.length > limit && <button className="btn-line mt-4 w-full" onClick={() => setLimit(limit + PAGE)}>Show more, {shown.length - limit} left</button>}
        </section>
      </div>
      {ask === 'discard' && <Modal title="Discard this draft?" onClose={() => setAsk(null)}><p>{rows.length} {rows.length === 1 ? 'dish' : 'dishes'} and the uploaded files will be deleted. Your live menu does not change.</p><button disabled={busy} className="btn mt-5 w-full" onClick={() => act(async () => { await request(`${base}/menu-import/discard`, { importId: draft.id }); setAsk(null); await d.load(); onImport(); })}>Discard draft</button></Modal>}
      {ask === 'publish' && <Publish rows={rows} left={problems.size} reading={d.reading} owner={role === 'owner'} busy={busy} onClose={() => setAsk(null)} onReview={() => { setAsk(null); setShow('todo'); setKept(new Set(problems.keys())); setFind(''); }}
        onPublish={() => act(async () => { if (!(await d.flush())) throw new Error('Your last changes are not saved yet. Check your connection and try again.'); const r = await request<{ published: number }>(`${base}/menu-import/publish`, { importId: draft.id, approved: true }); await Promise.all([reloadMenu(), d.load()]); setAsk(null); say(`${r.published} ${r.published === 1 ? 'dish is' : 'dishes are'} on your menu`); onPublished(); })} />}
    </div>
  );
}

function Publish({ rows, left, reading, owner, busy, onClose, onReview, onPublish }: { rows: DraftRow[]; left: number; reading: boolean; owner: boolean; busy: boolean; onClose: () => void; onReview: () => void; onPublish: () => void }) {
  const [sure, setSure] = useState(false);
  if (!owner) return <Modal title="Publish menu" onClose={onClose}><p>Only the owner can publish. Your draft is saved, so ask the owner to open this screen and approve it.</p></Modal>;
  if (left || reading) return <Modal title="Not ready to publish" onClose={onClose}><p>{reading ? 'Some files are still being read. Wait for them, or remove them.' : `${left} ${left === 1 ? 'dish still needs' : 'dishes still need'} your attention.`} Nothing is published until every dish is complete.</p>{left > 0 && <button className="btn mt-5 w-full" onClick={onReview}>Show what is left</button>}</Modal>;
  const prices = rows.map((r) => r.variants[0]?.pricePaise ?? r.pricePaise!);
  return (
    <Modal title="Publish menu" onClose={onClose}>
      <dl className="grid grid-cols-3 gap-4">{[['Dishes', rows.length], ['Categories', new Set(rows.map((r) => r.category)).size], ['Prices', `${rupees(Math.min(...prices))} to ${rupees(Math.max(...prices))}`]].map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="text-xl font-bold">{v}</dd></div>)}</dl>
      <p className="mt-4">Guests and staff will see these dishes at once. The uploaded files are deleted after publishing.</p>
      <label className="mt-4 flex items-start gap-3 font-semibold"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-brand-dark" />I have checked the dishes and prices against my menu</label>
      <button disabled={!sure || busy} onClick={onPublish} className="btn mt-5 w-full">{busy ? 'Publishing' : 'Publish now'}</button>
    </Modal>
  );
}

function Source({ file: f, files, page, choose }: { file: DraftFile; files: DraftFile[]; page: number | null; choose: (id: string) => void }) {
  const { base } = useApp();
  const [big, setBig] = useState(false), [csv, setCsv] = useState<Record<string, string>[] | null>(null), [failed, setFailed] = useState(false);
  const url = `${base}/menu-import/files/${f.id}`, isCsv = f.mime === 'text/csv';
  useEffect(() => { setCsv(null); setFailed(false); if (!isCsv) return; let gone = false; fetch(url).then((r) => (r.ok ? r.text() : Promise.reject())).then((t) => { if (!gone) setCsv(readCsv(t)); }, () => { if (!gone) setFailed(true); }); return () => { gone = true; }; }, [url, isCsv]);
  return (
    <section aria-label="Original menu" className="min-w-0 xl:sticky xl:top-[calc(var(--bar)+16px)]">
      <div className="mb-3 flex items-center gap-2">{files.length > 1 ? <select aria-label="File" value={f.id} onChange={(e) => choose(e.target.value)} className="field min-h-11! min-w-0 flex-1">{files.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select> : <h2 className="min-w-0 flex-1 truncate text-base">{f.name}</h2>}
        {f.mime.startsWith('image/') && <button className="btn-sm-line" aria-pressed={big} onClick={() => setBig(!big)}>{big ? 'Fit' : 'Zoom'}</button>}<a className="btn-sm-line" href={url} target="_blank" rel="noreferrer">Open</a></div>
      <div tabIndex={0} aria-label={`${f.name}, original`} className="h-[46dvh] overflow-auto rounded-2xl border border-[#e4dccf] bg-[#f4efe7] xl:h-[calc(100dvh-var(--bar)-110px)]">
        {failed ? <p className="p-6 text-center">The original could not be shown. Use Open to see it.</p>
          : f.mime === 'application/pdf' ? <iframe key={`${f.id}-${page}`} title={`Original: ${f.name}${page ? `, page ${page}` : ''}`} src={`${url}#page=${page ?? 1}&view=FitH&toolbar=0`} className="size-full" />
            : isCsv ? <table className="w-full bg-white text-left text-sm [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2 [&_tr]:border-b [&_tr]:border-line"><thead><tr>{Object.keys(csv?.[0] ?? {}).map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{csv?.slice(0, 1000).map((r, i) => <tr key={i}>{Object.values(r).map((v, n) => <td key={n}>{v}</td>)}</tr>)}</tbody></table>
              : <img src={url} alt={`Original: ${f.name}`} onError={() => setFailed(true)} className={big ? 'w-[220%] max-w-none' : 'w-full'} />}
      </div>
    </section>
  );
}

const Row = memo(function Row({ r, problems, picked, categories, stations, save, pick, remove, look }: { r: DraftRow; problems?: Problem[]; picked: boolean; categories: string; stations: string; save: (r: DraftRow) => void; pick: (id: string) => void; remove: (id: string) => void; look: (r: DraftRow) => void }) {
  const [more, setMore] = useState(false), name = r.name || 'New dish', fix = problems?.some((p) => p.kind === 'fix');
  // Changing a value means a person has looked at it, so its warning goes.
  const set = (change: Partial<DraftRow>, seen?: DraftRow['unsure'][number]) => save({ ...r, ...change, unsure: seen ? r.unsure.filter((u) => u !== seen) : r.unsure });
  const options = (key: 'variants' | 'addons', label: string, add: string) => <fieldset className="sm:col-span-2"><legend className="mb-1 font-semibold">{label}</legend><div className="space-y-2">{r[key].map((o, i) => { const change = (c: Partial<typeof o>) => set({ [key]: r[key].map((x, n) => (n === i ? { ...x, ...c } : x)) }, 'options'); return <div key={i} className="grid grid-cols-[minmax(0,1fr)_120px_44px] gap-2"><input aria-label={`${label} ${i + 1}, name`} maxLength={60} value={o.name} onChange={(e) => change({ name: e.target.value })} className="field min-h-11!" /><PriceInput label={`${label} ${i + 1}, price`} value={o.pricePaise} onChange={(v) => change({ pricePaise: v })} /><button aria-label={`Remove ${o.name || label}`} onClick={() => set({ [key]: r[key].filter((_, n) => n !== i) }, 'options')} className="grid size-11 place-items-center rounded-md text-muted hover:bg-soft hover:text-ink"><Icon name="close" className="size-4" /></button></div>; })}<button className="link min-h-11" onClick={() => set({ [key]: [...r[key], { name: '', pricePaise: null }] })}>{add}</button></div></fieldset>;
  return (
    <li onFocus={() => look(r)} className={`rounded-xl border bg-white p-3 ${picked ? 'border-ink' : fix ? 'border-[#e3a79f]' : problems ? 'border-[#e2c48f]' : 'border-line'}`}>
      <div className="grid grid-cols-[28px_minmax(0,1fr)_44px] items-center gap-2 sm:grid-cols-[28px_minmax(0,1.6fr)_minmax(0,1fr)_112px_112px_44px]">
        <input type="checkbox" aria-label={`Select ${name}`} checked={picked} onChange={() => pick(r.id)} className="size-5 accent-brand-dark" />
        <input aria-label={`Name of ${name}`} maxLength={120} placeholder="Dish name" value={r.name} aria-invalid={!r.name || undefined} onChange={(e) => set({ name: e.target.value, keepBoth: false }, 'name')} className="field min-h-11! font-semibold" />
        <button aria-expanded={more} aria-label={`More about ${name}`} onClick={() => setMore(!more)} className="grid size-11 place-items-center rounded-md text-muted hover:bg-soft hover:text-ink sm:order-last"><Icon name="down" className={`size-5 transition-transform ${more ? 'rotate-180' : ''}`} /></button>
        <input aria-label={`Category of ${name}`} list={categories} maxLength={80} placeholder="Category" value={r.category} aria-invalid={!r.category || undefined} onChange={(e) => set({ category: e.target.value }, 'category')} className="field min-h-11! max-sm:col-span-3" />
        <div className="max-sm:col-span-3 max-sm:grid max-sm:grid-cols-2 max-sm:gap-2 sm:contents"><div className="min-w-0">{r.variants.length ? <button className="field min-h-11! truncate text-left text-sm" onClick={() => setMore(true)}>{r.variants.map((v) => (v.pricePaise ? rupees(v.pricePaise) : '?')).join(' / ')}</button> : <PriceInput label={`Price of ${name}`} value={r.pricePaise} onChange={(v) => set({ pricePaise: v }, 'price')} />}</div>
        <select aria-label={`Type of ${name}`} value={r.foodType ?? ''} aria-invalid={!r.foodType || undefined} onChange={(e) => set({ foodType: e.target.value as DraftRow['foodType'] }, 'type')} className="field min-h-11! px-2!"><option value="" disabled>Type</option>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
      </div>
      {(problems || r.description || r.page) && <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 pl-9 text-sm">
        {r.foodType && <FoodMark type={r.foodType} />}
        {problems?.map((p) => <span key={p.text} className={`font-semibold ${TONE[p.kind]}`}>{p.text}{p.kind === 'look' && <button className="link ml-2 min-h-9" onClick={() => save({ ...r, unsure: [] })}>It is right</button>}{p.kind === 'twice' && <button className="link ml-2 min-h-9" onClick={() => save({ ...r, keepBoth: true })}>Keep both</button>}</span>)}
        {r.description && <span className="min-w-0 text-muted">{r.description}</span>}{r.page && <span className="text-muted">Page {r.page}</span>}
      </div>}
      {more && <div className="mt-3 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
        <Field label="Description, as printed"><input maxLength={400} value={r.description} onChange={(e) => set({ description: e.target.value })} className="field min-h-11!" /></Field>
        <Field label="Kitchen station"><input list={stations} maxLength={40} placeholder="Main kitchen" value={r.station} onChange={(e) => set({ station: e.target.value })} className="field min-h-11!" /></Field>
        {options('variants', 'Sizes', 'Add a size')}{options('addons', 'Add-ons', 'Add an add-on')}
        <button className="btn-sm-line justify-self-start" onClick={() => remove(r.id)}>Remove dish</button>
      </div>}
    </li>
  );
});
