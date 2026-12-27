'use client';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type Confirm, type Design, designSchema, draftProblems, RESTAURANT_TYPES, type Template, TEMPLATES } from '@tablebloom/shared';
import { clock, type MenuItem, request, rupees, useLoad } from '@/lib/client';
import { downloadCard } from '@/lib/qrcard';
import { isCsv, isPdf, menuFile, shrink, upload } from '@/lib/upload';
import { type DraftState, useDraft } from '@/lib/useDraft';
import { FoodMark } from '../FoodMark';
import { Icon } from '../Icon';
import { GuestHead, type LookInfo, type LookMenu, lookStyle, media, MenuList, RestaurantSite } from '../RestaurantLook';
import { Field, form, Modal, useAction, useApp } from './kit';
import { MenuReview } from './MenuReview';
import { Problem } from './Office';
import { Qr, QrCard } from './QrCard';
import { KotSlip } from './slips';

interface Table { id: string; name: string; floor: string; token: string; openedAt: string | null; busy: boolean }
interface Practice { id: string; status: 'open' | 'closed'; tableId: string; table: string; token: string; ordered: boolean; accepted: boolean; cooked: boolean; endedAt: string | null }
interface Pad {
  profile: { name: string; city: string; address: string; phone: string; hours: string; type: string; about: string };
  design: Design | null; slug: string; launchedAt: string | null; checks: Partial<Record<Confirm, { at: string; by: string }>>; isOwner: boolean;
  menu: { dishes: number; categories: number; photos: number; free: number }; draft: { dishes: number } | null; tables: Table[];
  site: { allowed: boolean; published: boolean }; ordering: boolean; practice: Practice | null;
}
const STEPS = [['profile', 'Profile'], ['import', 'Import menu'], ['review', 'Review menu'], ['design', 'Design'], ['qr', 'Table codes'], ['launch', 'Launch']] as const;
type Step = (typeof STEPS)[number][0];
const card = 'rounded-2xl border border-[#ebe5dc] bg-white';
const profileDone = (p: Pad) => !!(p.profile.name && p.profile.city && p.profile.address && p.profile.phone && p.profile.hours && p.profile.type && p.tables.length);

export function Launchpad() {
  const { base, live } = useApp();
  const { data: pad, error, reload } = useLoad<Pad>(`${base}/launchpad`);
  const draft = useDraft(base);
  const key = `tb-launch:${base}`;
  const [step, setStep] = useState<Step | null>(() => { try { const s = sessionStorage.getItem(key); return STEPS.some(([k]) => k === s) ? (s as Step) : null; } catch { return null; } });
  const top = useRef<HTMLHeadingElement>(null);
  const version = live?.version, first = useRef(true);
  // The practice order and the opened codes move while this screen is open.
  useEffect(() => { if (first.current) { first.current = false; return; } const t = setTimeout(() => void reload(), 500); return () => clearTimeout(t); }, [version, reload]);
  const steps = useRef<HTMLOListElement>(null), ready = !!pad && draft.loaded;
  // On a phone the current step may be outside the visible part of the bar.
  useEffect(() => { const bar = steps.current, on = bar?.querySelector<HTMLElement>('[aria-current=step]'); if (bar && on) bar.scrollLeft = on.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2; }, [step, ready]);
  const open = (s: Step) => { setStep(s); try { sessionStorage.setItem(key, s); } catch { /* starts at the first open step next time */ } void reload(); requestAnimationFrame(() => { top.current?.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); }); };
  if (!pad || !draft.loaded) return <div className="p-6 md:p-8"><h1 className="text-[28px]">Launchpad</h1><div className="mt-4">{error || draft.error ? <><Problem text={error || draft.error} /><button className="btn-sm-line" onClick={() => { void reload(); void draft.load(); }}>Try again</button></> : <p className="text-muted">Loading</p>}</div></div>;

  const hasDraft = !!draft.draft;
  const done: Record<Step, boolean> = { profile: profileDone(pad), import: pad.menu.dishes > 0 || hasDraft, review: pad.menu.dishes > 0 && !hasDraft, design: !!pad.design, qr: pad.tables.some((t) => t.openedAt), launch: !!pad.launchedAt };
  const at = step ?? STEPS.find(([k]) => !done[k])?.[0] ?? 'launch', n = STEPS.findIndex(([k]) => k === at), next = STEPS[n + 1]?.[0];
  const forward = () => next && open(next);
  return (
    <div className="min-h-[calc(100dvh-var(--bar))] bg-[#fdfbf7] px-4 py-6 md:px-7 md:py-8"><div className="mx-auto max-w-[1480px]">
      <header className="mb-6"><h1 className="text-[28px] leading-tight md:text-[32px]">Launchpad</h1><p className="mt-1 text-muted">{pad.launchedAt ? `Live since ${new Date(pad.launchedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}. You can change anything here.` : 'Set up your menu, design and table codes, then go live when you are ready.'}</p></header>
      <nav aria-label="Setup steps" className="mb-8 border-b border-[#ebe5dc]"><ol ref={steps} className="relative -mb-px flex gap-1 overflow-x-auto">{STEPS.map(([k, label], i) => <li key={k} className="shrink-0"><button aria-current={k === at ? 'step' : undefined} onClick={() => open(k)} className={`flex min-h-13 items-center gap-2.5 border-b-[3px] px-3 font-semibold ${k === at ? 'border-brand' : 'border-transparent text-muted hover:text-ink'}`}><span aria-hidden="true" className={`grid size-6 place-items-center rounded-full text-[13px] ${done[k] ? 'bg-ok text-white' : k === at ? 'bg-ink text-white' : 'border border-[#b9afa2]'}`}>{done[k] ? <Icon name="check" className="size-3.5" /> : i + 1}</span>{label}{done[k] && <span className="sr-only"> done</span>}</button></li>)}</ol></nav>
      <h2 ref={top} tabIndex={-1} className="mb-1 text-2xl outline-none">{{ profile: 'About your restaurant', import: 'Bring in your menu', review: 'Check every dish', design: 'Choose how guests see you', qr: 'Print and test your table codes', launch: pad.launchedAt ? 'Launch checklist' : 'Before you go live' }[at]}</h2>
      <Problem text={error} />
      {at === 'profile' && <Profile pad={pad} reload={reload} next={forward} />}
      {at === 'import' && <Import d={draft} pad={pad} review={() => open('review')} next={() => open('design')} />}
      {at === 'review' && (hasDraft ? <div className="mt-5"><MenuReview d={draft} onPublished={() => open('design')} onImport={() => open('import')} /></div> : <div className={`mt-5 p-8 text-center ${card}`}><p className="text-lg font-semibold">{pad.menu.dishes ? `Nothing to review. ${pad.menu.dishes} dishes are on your menu.` : 'There is no draft to review yet.'}</p><div className="mt-4 flex flex-wrap justify-center gap-2"><button className="btn-sm-line" onClick={() => open('import')}>{pad.menu.dishes ? 'Add more dishes' : 'Import a menu'}</button>{pad.menu.dishes > 0 && <button className="btn-sm" onClick={forward}>Continue</button>}</div></div>)}
      {at === 'design' && <DesignStep pad={pad} reload={reload} next={forward} />}
      {at === 'qr' && <Codes pad={pad} reload={reload} next={forward} profile={() => open('profile')} />}
      {at === 'launch' && <Launch pad={pad} done={done} reload={reload} open={open} />}
    </div></div>
  );
}

function Profile({ pad, reload, next }: { pad: Pad; reload: () => Promise<void>; next: () => void }) {
  const { base, reloadSettings, say, refresh } = useApp();
  const { busy, act } = useAction();
  const p = pad.profile;
  return (
    <form className={`mt-5 grid max-w-4xl gap-5 p-5 sm:grid-cols-2 md:p-7 ${card}`} onSubmit={(e) => { const f = form(e); void act(async () => {
      const r = await request<{ added: number }>(`${base}/launchpad/profile`, { name: f.name, city: f.city, address: f.address, phone: f.phone, hours: f.hours, type: f.type, about: f.about, tables: Number(f.tables) });
      await Promise.all([reload(), reloadSettings(), refresh()]); say(r.added ? `Saved. ${r.added} ${r.added === 1 ? 'table' : 'tables'} added` : 'Saved'); next();
    }); }}>
      <Field label="Restaurant name"><input name="name" required maxLength={120} defaultValue={p.name} className="field" /></Field>
      <Field label="Restaurant type"><select name="type" required defaultValue={p.type} className="field"><option value="" disabled>Choose a type</option>{RESTAURANT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
      <div className="sm:col-span-2"><Field label="Address"><input name="address" required maxLength={300} autoComplete="street-address" defaultValue={p.address} className="field" /></Field></div>
      <Field label="City"><input name="city" required maxLength={80} defaultValue={p.city} className="field" /></Field>
      <Field label="Phone for guests"><input name="phone" type="tel" required maxLength={30} defaultValue={p.phone} className="field" /></Field>
      <Field label="Opening hours"><input name="hours" required maxLength={300} placeholder="Every day, 11 am to 11 pm" defaultValue={p.hours} className="field" /></Field>
      <Field label="Number of tables"><input name="tables" type="number" required min={Math.max(pad.tables.length, 0)} max={200} defaultValue={pad.tables.length || ''} className="field" /></Field>
      <div className="sm:col-span-2"><Field label="About the restaurant (optional)"><textarea name="about" rows={3} maxLength={1000} defaultValue={p.about} className="field py-2" /></Field></div>
      <p className="text-sm text-muted sm:col-span-2">New tables are numbered for you, each with its own code. Rename or remove tables under Tables and QR. Add your logo in the Design step.</p>
      <button disabled={busy} className="btn sm:justify-self-start">{busy ? 'Saving' : 'Save and continue'}</button>
    </form>
  );
}

interface Sending { key: number; file: File; state: 'sending' | 'failed'; error: string }
function Import({ d, pad, review, next }: { d: DraftState; pad: Pad; review: () => void; next: () => void }) {
  const { base } = useApp();
  const { busy, act } = useAction();
  const [list, setList] = useState<Sending[]>([]), [over, setOver] = useState(false);
  const count = useRef(0), files = d.draft?.files ?? [];
  const send = async (s: Sending) => {
    setList((l) => [...l.filter((x) => x.key !== s.key), { ...s, state: 'sending', error: '' }]);
    try { await upload(`${base}/menu-import/files?name=${encodeURIComponent(s.file.name.slice(0, 200))}`, await menuFile(s.file)); await d.load(); setList((l) => l.filter((x) => x.key !== s.key)); } catch (e) { setList((l) => l.map((x) => (x.key === s.key ? { ...x, state: 'failed', error: (e as Error).message } : x))); }
  };
  const add = async (chosen: File[]) => { for (const file of chosen) { const s: Sending = { key: ++count.current, file, state: 'sending', error: '' }; if (!d.ai && !isCsv(file)) { setList((l) => [...l, { ...s, state: 'failed', error: 'Reading photos and PDFs is not switched on yet. Use a CSV file, or type your menu.' }]); continue; } await send(s); } };
  const left = d.draft ? draftProblems(d.draft.rows, d.onMenu).size : 0, dishes = d.draft?.rows.length ?? 0;
  const finished = files.filter((f) => f.status === 'done' || f.status === 'failed').length;
  return (
    <div className="mt-5 grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="space-y-5">
        <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void add([...e.dataTransfer.files]); }} className={`flex cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed px-6 py-11 text-center transition-colors has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink ${over ? 'border-brand bg-soft' : 'border-[#d3c9bb] bg-white hover:border-ink'}`}>
          <Icon name="upload" className="size-9 text-brand-dark" /><span className="mt-3 text-lg font-bold">{d.ai ? 'Add photos, a PDF or a CSV file' : 'Add a CSV file'}</span><span className="mt-1 text-muted">Choose files or drop them here. Up to 4 MB each for PDF and CSV.</span>
          <input type="file" multiple aria-label="Menu files" accept={d.ai ? 'image/jpeg,image/png,image/webp,application/pdf,.csv' : '.csv,text/csv'} className="sr-only" onChange={(e) => { const chosen = [...(e.target.files ?? [])]; e.target.value = ''; void add(chosen); }} />
        </label>
        {(files.length > 0 || list.length > 0) && <section aria-label="Your files" className={card}>
          {d.reading && <div className="border-b border-line p-4"><p className="flex justify-between font-semibold"><span>Reading your menu</span><span className="tabular-nums">{finished} of {files.length}</span></p><progress aria-label="Files read" value={finished} max={files.length} className="mt-2 h-2 w-full accent-brand-dark" /><p className="mt-2 text-sm text-muted">You can leave this screen. The reading continues and your draft is kept.</p></div>}
          <ul className="divide-y divide-line">{files.map((f) => <li key={f.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"><span className="min-w-0 flex-1 basis-48"><span className="block truncate font-semibold">{f.name}</span><span role="status" className={`text-sm ${f.status === 'failed' ? 'font-medium text-[#b42318]' : 'text-muted'}`}>{f.status === 'waiting' ? 'Waiting to be read' : f.status === 'reading' ? 'Reading' : f.status === 'done' ? `${f.dishes} ${f.dishes === 1 ? 'dish' : 'dishes'} found` : f.error}</span></span>
            {f.status === 'failed' && <button disabled={busy} className="btn-sm-line" onClick={() => act(async () => { await request(`${base}/menu-import/files/${f.id}/retry`, {}); await d.load(); })}>Try again</button>}
            <button disabled={busy} className="btn-sm-line" onClick={() => { if (!f.dishes || confirm(`Remove ${f.name} and its ${f.dishes} dishes from the draft?`)) void act(async () => { await d.flush(); await request(`${base}/menu-import/files/${f.id}/remove`, {}); await d.load(); }); }}>Remove<span className="sr-only"> {f.name}</span></button></li>)}
            {list.map((s) => <li key={s.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"><span className="min-w-0 flex-1 basis-48"><span className="block truncate font-semibold">{s.file.name}</span><span role="status" className={`text-sm ${s.state === 'failed' ? 'font-medium text-[#b42318]' : 'text-muted'}`}>{s.state === 'sending' ? 'Uploading' : s.error}</span></span>{s.state === 'failed' && <><button className="btn-sm-line" onClick={() => void send(s)}>Try again</button><button className="btn-sm-line" onClick={() => setList((l) => l.filter((x) => x.key !== s.key))}>Remove</button></>}</li>)}</ul>
        </section>}
        {dishes > 0 && <div className="flex flex-wrap items-center gap-4"><button className="btn" onClick={review}>Review {dishes} {dishes === 1 ? 'dish' : 'dishes'}</button><span className="text-muted">{left ? `${left} need your attention` : 'Ready for your approval'}</span></div>}
      </div>
      <aside className="space-y-5">
        <div><h3 className="text-base">What happens to your menu</h3><ul className="mt-2 list-disc space-y-1.5 pl-5 text-muted"><li>Everything goes into a draft. Guests see nothing until the owner publishes it.</li><li>A price that is missing or hard to read is left for you. It is never guessed.</li><li>Your files are deleted when you publish or discard the draft.</li>{d.ai && <li>Photos and PDFs are read by Claude, an AI service from Anthropic. Upload only your menu.</li>}</ul></div>
        <div><h3 className="text-base">CSV file</h3><p className="mt-2 text-muted">Columns: <b className="text-ink">category, name, price, type</b>. You can add <b className="text-ink">station, description, sizes, addons</b>. Write sizes as Half=170; Full=300.</p></div>
        {!d.draft && <button disabled={busy} className="btn-sm-line" onClick={() => act(async () => { await request(`${base}/menu-import/start`, {}); await d.load(); review(); })}>Type the menu instead</button>}
        {pad.menu.dishes > 0 && !d.draft && <div className={`p-4 ${card}`}><p><b>{pad.menu.dishes} dishes</b> in {pad.menu.categories} {pad.menu.categories === 1 ? 'category is' : 'categories are'} already on your menu.</p><button className="btn-sm mt-3" onClick={next}>Continue to design</button></div>}
      </aside>
    </div>
  );
}

/** One picture: shows it, replaces it or takes it away. */
function Picture({ label, hint, value, kind, longest, onChange }: { label: string; hint: string; value: string | null; kind: 'logo' | 'hero' | 'dish'; longest: number; onChange: (id: string | null) => void | Promise<void> }) {
  const { base } = useApp();
  const { busy, act } = useAction();
  return (
    <div className="flex items-center gap-4"><span className={`grid shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-surface text-muted ${kind === 'hero' ? 'h-16 w-24' : 'size-16'}`}>{value ? <img src={media(value)} alt="" className={`size-full ${kind === 'logo' ? 'object-contain p-1' : 'object-cover'}`} /> : <Icon name="image" />}</span>
      <div className="min-w-0"><p className="truncate font-semibold">{label}</p>{hint && <p className="text-sm text-muted">{hint}</p>}<div className="flex gap-4"><label className="link flex min-h-11 cursor-pointer items-center has-focus-visible:underline">{busy ? 'Uploading' : value ? 'Replace' : 'Add'}<span className="sr-only"> {label}</span><input type="file" accept="image/jpeg,image/png,image/webp" aria-label={label} disabled={busy} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void act(async () => { if (isPdf(f)) throw new Error('Use a JPG or PNG picture.'); const { id } = await upload<{ id: string }>(`${base}/media?kind=${kind}`, await shrink(f, longest, kind === 'logo')); await onChange(id); }); }} /></label>{value && <button disabled={busy} className="link min-h-11" onClick={() => void act(async () => { await onChange(null); })}>Remove<span className="sr-only"> {label}</span></button>}</div></div></div>
  );
}
export function DishPhoto({ item, label }: { item: Pick<MenuItem, 'id' | 'name' | 'photo'>; label?: string }) {
  const { base, reloadMenu } = useApp();
  return <Picture label={label ?? item.name} hint="" kind="dish" longest={1000} value={item.photo ?? null} onChange={async (photoId) => { await request(`${base}/menu/items/${item.id}/photo`, { photoId }); await reloadMenu(); }} />;
}

/** The real templates at the width of a phone or a desktop, scaled to fit. */
function Preview({ design, info, menu, device }: { design: Design; info: LookInfo; menu: LookMenu; device: 'phone' | 'desktop' }) {
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0), full = device === 'phone' ? 390 : 1280;
  useEffect(() => { const o = new ResizeObserver(([e]) => setWidth(e!.contentRect.width)); o.observe(box.current!); return () => o.disconnect(); }, []);
  const shown = device === 'phone' ? Math.min(390, width) : width;
  return <div ref={box} className="w-full"><div role="img" aria-label={`Preview on a ${device}: ${TEMPLATES[design.template].name}`} tabIndex={0} className={`mx-auto h-[72dvh] overflow-y-auto overscroll-contain border-ink/80 bg-white ${device === 'phone' ? 'rounded-[30px] border-[9px]' : 'rounded-xl border-[7px]'}`} style={{ width: shown || undefined }}>
    {shown > 0 && <div inert style={{ width: full, zoom: (shown - (device === 'phone' ? 18 : 14)) / full }}>{device === 'phone' ? <div className="branded @container min-h-dvh pb-10" style={lookStyle(design)}><GuestHead design={design} name={info.name} line="Table 1" /><MenuList design={design} menu={menu} action={() => <span className="btn-sm-line">Add</span>} /></div> : <RestaurantSite design={design} info={info} menu={menu} />}</div>}
  </div></div>;
}

function DesignStep({ pad, reload, next }: { pad: Pad; reload: () => Promise<void>; next: () => void }) {
  const { base, menu, say, reloadSettings } = useApp();
  const { busy, act } = useAction();
  const [d, setD] = useState<Design>(() => pad.design ?? { template: 'cafe', color: TEMPLATES.cafe.color, layout: 'list', logo: null, hero: null });
  const [device, setDevice] = useState<'phone' | 'desktop'>('phone'), [hex, setHex] = useState(d.color), [photos, setPhotos] = useState(false);
  const info: LookInfo = pad.profile, items = menu.items.filter((i) => i.available), changed = !pad.design || (Object.keys(d) as (keyof Design)[]).some((k) => d[k] !== pad.design![k]);
  const color = (v: string) => { setHex(v); if (/^#[0-9a-f]{6}$/i.test(v)) setD((x) => ({ ...x, color: v.toLowerCase() })); };
  const own = Object.values(TEMPLATES).some((t) => t.color === d.color); // still a suggested colour, so it may follow the template
  const choose = (t: Template) => { const c = own && !pad.design ? TEMPLATES[t].color : d.color; setD({ ...d, template: t, color: c }); setHex(c); };
  const ok = designSchema.safeParse(d).success && /^#[0-9a-f]{6}$/i.test(hex);
  return (
    <div className="mt-5 grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
      <div className="space-y-7">
        <fieldset><legend className="mb-2.5 font-semibold">Template</legend><div className="space-y-2.5">{(Object.keys(TEMPLATES) as Template[]).map((t) => <label key={t} className={`flex cursor-pointer items-center gap-3.5 rounded-2xl border bg-white p-3.5 has-checked:border-ink has-checked:ring-1 has-checked:ring-ink has-focus-visible:outline-3 has-focus-visible:outline-ink ${d.template === t ? '' : 'border-[#ebe5dc] hover:border-ink/40'}`}><input type="radio" name="template" checked={d.template === t} onChange={() => choose(t)} className="size-5 shrink-0 accent-brand-dark" /><span><span className="block font-bold">{TEMPLATES[t].name}</span><span className="block text-sm text-muted">{TEMPLATES[t].about}</span></span></label>)}</div></fieldset>
        <div><label htmlFor="brand-hex" className="mb-1 block font-semibold">Brand colour</label><div className="flex gap-2"><input type="color" aria-label="Pick a colour" value={d.color} onChange={(e) => color(e.target.value)} className="h-12 w-14 shrink-0 cursor-pointer rounded-lg border border-[#8b9098] bg-white p-1" /><input id="brand-hex" value={hex} maxLength={7} spellCheck={false} aria-invalid={!/^#[0-9a-f]{6}$/i.test(hex) || undefined} onChange={(e) => color(e.target.value.trim())} className="field w-32 tabular-nums" /></div><p className="mt-1.5 text-sm text-muted">Text is made darker or lighter by itself, so it stays readable on any colour.</p></div>
        <div className="space-y-4"><Picture label="Logo" hint="PNG with a clear background works best" kind="logo" longest={600} value={d.logo} onChange={(logo) => setD((x) => ({ ...x, logo }))} /><Picture label="Main photo" hint="Your food or your dining room, wide" kind="hero" longest={1800} value={d.hero} onChange={(hero) => setD((x) => ({ ...x, hero }))} /></div>
        <fieldset><legend className="mb-2 font-semibold">Menu layout</legend><div className="grid grid-cols-2 gap-2">{([['list', 'List'], ['photos', 'Photo cards']] as const).map(([v, l]) => <label key={v} className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border border-ink/25 bg-white font-semibold has-checked:border-ink has-checked:ring-1 has-checked:ring-ink"><input type="radio" name="layout" checked={d.layout === v} onChange={() => setD({ ...d, layout: v })} className="size-4 accent-brand-dark" />{l}</label>)}</div></fieldset>
        <button className="btn-sm-line" onClick={() => setPhotos(true)}>Food photos, {menu.items.filter((i) => i.photo).length} of {menu.items.length}</button>
        <div className="flex flex-wrap items-center gap-3 border-t border-[#ebe5dc] pt-6"><button disabled={busy || !ok || !changed} className="btn" onClick={() => act(async () => { await request(`${base}/design`, d); await Promise.all([reload(), reloadSettings()]); say('Design saved'); })}>{busy ? 'Saving' : 'Use this design'}</button>{!changed && <button className="btn-line" onClick={next}>Continue</button>}<p className="w-full text-sm text-muted">{changed ? 'Guests see the new design as soon as you save it.' : 'This design is in use on your website, guest menu and table cards.'}</p></div>
      </div>
      <div className="min-w-0 lg:sticky lg:top-[calc(var(--bar)+16px)]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><div role="group" aria-label="Preview" className="flex rounded-lg border border-line bg-white p-1">{([['phone', 'Guest menu on a phone'], ['desktop', 'Website on a desktop']] as const).map(([k, l]) => <button key={k} aria-pressed={device === k} onClick={() => setDevice(k)} className={`min-h-11 rounded-md px-3.5 text-sm font-semibold ${device === k ? 'bg-ink text-white' : 'hover:bg-surface'}`}>{l}</button>)}</div>{!items.length && <p className="text-sm text-muted">Your dishes appear here after you publish a menu.</p>}</div>
        <Preview key={device} design={d} info={info} menu={{ categories: menu.categories, items }} device={device} />
      </div>
      {photos && <Modal wide title="Food photos" onClose={() => setPhotos(false)}><p className="mb-4 text-muted">Use your own photos of the dish you serve.</p>{!menu.items.length && <p>Publish a menu first.</p>}<ul className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{menu.items.map((i) => <li key={i.id}><DishPhoto item={i} /></li>)}</ul></Modal>}
    </div>
  );
}

const tableUrl = (t: { token: string }) => `${location.origin}/t/${t.token}`;
const when = (iso: string) => { const m = Math.floor((Date.now() - Date.parse(iso)) / 60_000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); };

function Codes({ pad, reload, next, profile }: { pad: Pad; reload: () => Promise<void>; next: () => void; profile: () => void }) {
  const { base, print, say } = useApp();
  const { busy, act } = useAction();
  const [test, setTest] = useState<string | null>(null), shown = pad.tables.find((t) => t.id === test);
  useEffect(() => { if (!test) return; const t = setInterval(() => void reload(), 2500); return () => clearInterval(t); }, [test, reload]);
  const opened = pad.tables.filter((t) => t.openedAt).length;
  const paper = (list: Table[]) => <div className="qr-sheet">{list.map((t) => <QrCard key={t.id} name={pad.profile.name} title={`Table ${t.name}`} url={tableUrl(t)} design={pad.design} />)}</div>;
  if (!pad.tables.length) return <div className={`mt-5 p-8 text-center ${card}`}><p className="text-lg font-semibold">You have no tables yet.</p><button className="btn-sm mt-4" onClick={profile}>Enter your number of tables</button></div>;
  return (
    <div className="mt-5">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><p className="max-w-[60ch] text-muted">Print the cards, then scan each one with a phone. The table shows here as tested once its menu has opened. <b className="text-ink">{opened} of {pad.tables.length} tested.</b></p><button className="btn-sm" onClick={() => print(paper(pad.tables))}>Print all cards</button></div>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{pad.tables.map((t) => <li key={t.id} className={`flex gap-4 p-4 ${card}`}><Qr url={tableUrl(t)} className="w-24 shrink-0" /><div className="min-w-0 flex-1"><p className="font-bold">Table {t.name}</p><p className="truncate text-sm text-muted">{t.floor}</p><p className={`mt-1 flex items-center gap-1.5 text-sm font-semibold ${t.openedAt ? 'text-ok' : 'text-warn'}`}>{t.openedAt && <Icon name="check" className="size-4" />}{t.openedAt ? `Opened ${when(t.openedAt)}` : 'Not tested'}</p>
        <div className="mt-1 flex flex-wrap gap-x-4"><button className="link min-h-10" onClick={() => setTest(t.id)}>Test<span className="sr-only"> table {t.name}</span></button><button className="link min-h-10" onClick={() => void act(async () => { await downloadCard({ name: pad.profile.name, title: `Table ${t.name}`, url: tableUrl(t), design: pad.design }); })}>Download<span className="sr-only"> card for table {t.name}</span></button><button disabled={busy} className="link min-h-10" onClick={() => { if (confirm(`Make a new code for table ${t.name}? Its printed order and feedback codes will stop working.`)) void act(async () => { await request(`${base}/tables/${t.id}/new-code`, {}); await reload(); say(`Table ${t.name} has a new code. Print its card again.`); }); }}>New code<span className="sr-only"> for table {t.name}</span></button></div></div></li>)}</ul>
      <button className="btn mt-7" onClick={next}>Continue</button>
      {shown && <Modal title={`Test table ${shown.name}`} onClose={() => setTest(null)}><Qr url={tableUrl(shown)} className="mx-auto w-60" /><p className="mt-3 text-center">Scan this with a phone. It must open the menu for <b>table {shown.name}</b>.</p><p role="status" className={`mt-3 text-center font-semibold ${shown.openedAt ? 'text-ok' : 'text-muted'}`}>{shown.openedAt ? `Opened ${when(shown.openedAt)}` : 'Waiting for the first scan'}</p><a className="btn-sm-line mt-4 w-full" href={tableUrl(shown)} target="_blank" rel="noreferrer">Open on this device</a></Modal>}
    </div>
  );
}

function Check({ done, title, children, side }: { done: boolean; title: string; children: ReactNode; side?: ReactNode }) {
  return <li className="flex gap-4 p-5"><span className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-full ${done ? 'bg-ok text-white' : 'border-2 border-[#cfc5b7]'}`}>{done && <Icon name="check" className="size-4" />}<span className="sr-only">{done ? 'Done' : 'Not done'}</span></span><div className="min-w-0 flex-1 md:flex md:items-start md:justify-between md:gap-6"><div className="min-w-0"><h3 className="text-base">{title}</h3><div className="mt-1 max-w-[64ch] text-muted [&_.btn-sm-line]:text-ink">{children}</div></div>{side && <div className="mt-3 flex shrink-0 flex-wrap gap-2 md:mt-0 md:justify-end">{side}</div>}</div></li>;
}

function Launch({ pad, done, reload, open }: { pad: Pad; done: Record<Step, boolean>; reload: () => Promise<void>; open: (s: Step) => void }) {
  const { base, print, say, go, reloadSettings, refresh } = useApp();
  const { busy, act } = useAction();
  const free = pad.tables.filter((t) => !t.busy), p = pad.practice;
  const [table, setTable] = useState(''), [website, setWebsite] = useState(pad.site.allowed), [sure, setSure] = useState(false);
  const confirmStep = (step: Confirm, label: string) => { const c = pad.checks[step]; return <label className="mt-2.5 flex min-h-11 items-center gap-2.5 font-semibold text-ink"><input type="checkbox" disabled={busy} checked={!!c} onChange={(e) => { const on = e.target.checked; void act(async () => { await request(`${base}/launchpad/confirm`, { step, done: on }); await reload(); }); }} className="size-5 shrink-0 accent-brand-dark" /><span>{label}{c && <span className="block text-sm font-normal text-muted">{c.by}, {when(c.at)}</span>}</span></label>; };
  const practised = p?.status === 'closed', ready = done.profile && done.review && done.design && pad.tables.length > 0 && practised && (['preview', 'prices', 'tables', 'printer'] as const).every((k) => pad.checks[k]);
  const guest = pad.tables[0] && tableUrl(pad.tables[0]);
  const stage = (ok: boolean, text: string, action?: ReactNode) => <li className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1"><span className={`grid size-6 shrink-0 place-items-center rounded-full ${ok ? 'bg-ok text-white' : 'border-2 border-[#cfc5b7]'}`}>{ok && <Icon name="check" className="size-3.5" />}</span><span className={`flex-1 ${ok ? 'text-muted' : 'font-semibold text-ink'}`}>{text}<span className="sr-only">{ok ? ', done' : ', waiting'}</span></span>{!ok && action}</li>;
  const slip = () => print(<KotSlip no={1} place="Test print" at={new Date().toISOString()} note="Printer test. Not an order." items={[{ id: 'test', name: 'Test dish', variant: '', addons: [], station: 'Main kitchen', quantity: 1, unitPaise: 0, status: 'new' }]} />);
  return (
    <div className="mt-5 grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <ol className={`divide-y divide-[#efe9e0] ${card}`}>
        {!done.profile && <Check done={false} title="Complete your profile" side={<button className="btn-sm-line" onClick={() => open('profile')}>Open profile</button>}>Guests need your address, phone and opening hours.</Check>}
        {!done.review && <Check done={false} title={pad.draft ? 'Publish your menu' : 'Add your menu'} side={<button className="btn-sm-line" onClick={() => open(pad.draft ? 'review' : 'import')}>{pad.draft ? 'Review draft' : 'Import menu'}</button>}>{pad.draft ? `${pad.draft.dishes} dishes are waiting in a draft.` : 'There are no dishes yet.'}</Check>}
        {!done.design && <Check done={false} title="Choose a design" side={<button className="btn-sm-line" onClick={() => open('design')}>Open design</button>}>Pick one of the three templates.</Check>}
        <Check done={!!pad.checks.preview} title="Look at your pages" side={<>{guest && <a className="btn-sm-line" href={guest} target="_blank" rel="noreferrer">Open guest menu</a>}{pad.site.published && <a className="btn-sm-line" href={`/restaurant/${pad.slug}`} target="_blank" rel="noreferrer">Open website</a>}</>}>{pad.site.published || !pad.site.allowed ? 'Open them on a phone as well.' : 'Your website is not public yet. Its preview is in the Design step.'}{confirmStep('preview', 'The pages look right')}</Check>
        <Check done={!!pad.checks.prices} title="Check the menu and prices" side={<button className="btn-sm-line" onClick={() => go('menu')}>Open menu</button>}>{pad.menu.dishes} dishes in {pad.menu.categories} {pad.menu.categories === 1 ? 'category' : 'categories'}.{pad.menu.free > 0 && <b className="text-[#b42318]"> {pad.menu.free} cost ₹0.</b>}{confirmStep('prices', 'Every price is correct')}</Check>
        <Check done={!!pad.checks.tables} title="Check your table codes" side={<button className="btn-sm-line" onClick={() => open('qr')}>Open table codes</button>}>{pad.tables.filter((t) => t.openedAt).length} of {pad.tables.length} codes have been opened on a phone.{confirmStep('tables', 'Each card is on the right table')}</Check>
        <Check done={!!pad.checks.printer} title="Print a test slip" side={<button className="btn-sm-line" onClick={slip}>Print test slip</button>}>The browser cannot tell whether paper came out, so please look.{confirmStep('printer', 'The slip printed clearly, or I do not use a printer')}</Check>
        <Check done={!!practised} title="Send one practice order" side={p?.status === 'open' && <button disabled={busy} className="btn-sm-line" onClick={() => act(async () => { await request(`${base}/practice/stop`, {}); await Promise.all([refresh(), reload()]); say('Practice ended'); })}>End practice</button>}>
          It goes from a guest’s phone to the kitchen and the cashier. It is marked as practice, and makes no bill number, sale, customer or stock change.
          {p?.status === 'open' ? <div className="mt-4 grid gap-5 sm:grid-cols-[150px_minmax(0,1fr)]"><div className="text-center"><Qr url={tableUrl(p)} className="mx-auto w-36" /><a className="link inline-flex min-h-11 items-center" href={tableUrl(p)} target="_blank" rel="noreferrer">Open here</a></div><ol aria-label="Practice order" className="space-y-1">{stage(p.ordered, `Scan the code for table ${p.table} and order a dish`)}{stage(p.accepted, 'Accept it on the Tables screen', <button className="btn-sm-line" onClick={() => go('tables')}>Open Tables</button>)}{stage(p.cooked, 'Mark it ready in the kitchen', <button className="btn-sm-line" onClick={() => go('kitchen')}>Open Kitchen</button>)}{stage(false, 'Record its payment on the Tables screen', p.cooked && <button className="btn-sm-line" onClick={() => go('tables')}>Open Tables</button>)}</ol></div>
            : <>{practised && <p className="mt-2 font-semibold text-ok">Table {p.table} finished a practice order{p.endedAt && ` at ${clock(p.endedAt)}`}.</p>}<form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void act(async () => { await request(`${base}/practice`, { tableId: table || free[0]?.id }); await Promise.all([refresh(), reload()]); }); }}><select aria-label="Free table for the practice order" value={table || free[0]?.id || ''} onChange={(e) => setTable(e.target.value)} className="field min-h-11! w-auto text-ink">{free.map((t) => <option key={t.id} value={t.id}>Table {t.name}</option>)}</select><button disabled={busy || !free.length || !pad.menu.dishes} className="btn-sm">{practised ? 'Practise again' : 'Start practice'}</button></form></>}
        </Check>
      </ol>
      <section aria-label="Go live" className={`p-6 xl:sticky xl:top-[calc(var(--bar)+16px)] ${card}`}>
        {pad.launchedAt ? <><p className="flex items-center gap-2 text-lg font-bold"><Icon name="check" className="size-6 text-ok" />You are live</p><p className="mt-2 text-muted">Guests can order from {pad.tables.length} {pad.tables.length === 1 ? 'table' : 'tables'}.{pad.site.published && ' Your website is public.'}</p><div className="mt-4 flex flex-col gap-2">{guest && <a className="btn-sm-line" href={guest} target="_blank" rel="noreferrer">Open guest menu</a>}{pad.site.published && <a className="btn-sm-line" href={`/restaurant/${pad.slug}`} target="_blank" rel="noreferrer">Open website</a>}</div></>
          : <><h3 className="text-lg">Go live</h3><p className="mt-1.5 text-muted">Guests will be able to order from their phones at every table.</p>
            {pad.site.allowed ? <label className="mt-4 flex items-start gap-3 font-semibold"><input type="checkbox" checked={website} onChange={(e) => setWebsite(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-brand-dark" />Also make my website public</label> : <p className="mt-4 rounded-xl bg-soft p-3.5 text-sm">A public website is part of the Growth plan. Your guest menu works on every plan.</p>}
            {pad.isOwner ? <><label className="mt-4 flex items-start gap-3 font-semibold"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} disabled={!ready} className="mt-0.5 size-5 shrink-0 accent-brand-dark" />I am the owner and I want to go live</label><button disabled={busy || !ready || !sure} className="btn mt-5 w-full" onClick={() => act(async () => { await request(`${base}/launchpad/launch`, { confirmed: true, website: website && pad.site.allowed }); await Promise.all([reload(), reloadSettings()]); say('You are live'); })}>Go live</button>{!ready && <p className="mt-2.5 text-sm text-muted">Finish the steps on this page first.</p>}</> : <p className="mt-4 rounded-xl bg-soft p-3.5">Only the owner can go live. Ask the owner to open this screen.</p>}</>}
      </section>
      <p className="sr-only" role="status">{ready ? 'All steps are done' : ''}</p>
    </div>
  );
}
