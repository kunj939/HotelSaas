'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { can, type Permission } from '@tablebloom/shared';
import { type Menu, request, RequestError, type Settings, useLive } from '@/lib/client';
import { LogoMark } from '../Logo';
import { AccountDialog } from './Account';
import { AppProvider, usePrinter } from './kit';
import { forgetCopies, prepareOffline, saved, unsentAnywhere, useOfflineBills } from '@/lib/offline';
import { CustomersTabs, ReportsTabs, SettingsTabs, StockTabs } from './Growth';
import { BillsPage, ExpensesPage, MenuPage, StaffPage, TablesPage } from './Office';
import { OfflinePage } from './Offline';
import { Floor, Kitchen } from './Service';

const VIEWS: { id: string; name: string; needs: Permission; View: () => React.ReactNode }[] = [
  { id: 'tables', name: 'Tables', needs: 'order', View: Floor }, { id: 'kitchen', name: 'Kitchen', needs: 'kitchen', View: Kitchen }, { id: 'bills', name: 'Bills', needs: 'bill', View: BillsPage },
  { id: 'reports', name: 'Reports', needs: 'reports', View: ReportsTabs }, { id: 'menu', name: 'Menu', needs: 'manage', View: MenuPage }, { id: 'stock', name: 'Stock', needs: 'stock', View: StockTabs },
  { id: 'customers', name: 'Customers', needs: 'bill', View: CustomersTabs }, { id: 'expenses', name: 'Expenses', needs: 'reports', View: ExpensesPage }, { id: 'staff', name: 'Staff', needs: 'manage', View: StaffPage },
  { id: 'qr', name: 'Tables and QR', needs: 'manage', View: TablesPage }, { id: 'settings', name: 'Settings', needs: 'manage', View: SettingsTabs },
];
interface Place { base: string; outletName: string; role: string; userName: string }

export function Dashboard() {
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [at, setAt] = useState(0);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      setPlaces(await saved('places', async () => {
      const me = await request<{ user: { fullName: string; isPlatformAdmin: boolean }; organizations: { id: string }[] }>('/v1/me');
      if (!me.organizations.length && me.user.isPlatformAdmin) { location.replace('/admin'); return new Promise<never>(() => {}); }
      const lists = await Promise.all(me.organizations.map(async (o) => { const r = await request<{ role: string; outlets: { id: string; name: string }[] }>(`/v1/organizations/${o.id}/outlets`); return r.outlets.map((x) => ({ base: `/v1/organizations/${o.id}/outlets/${x.id}`, outletName: x.name, role: r.role, userName: me.user.fullName })); }));
      return lists.flat();
      }));
    } catch (e) { if (e instanceof RequestError && e.status === 401) location.replace('/login'); else setError((e as Error).message); }
  }, []);
  useEffect(() => { void load(); prepareOffline(); }, [load]);
  if (error) return <Notice text={error} retry={load} />;
  if (!places) return <Notice text="Opening your restaurant" />;
  const place = places[at];
  if (!place) return <Notice text="This login is not linked to a restaurant." retry={signOut} label="Sign out" />;
  return <Workspace key={place.base} place={place} places={places} choose={setAt} />;
}
async function signOut() {
  const unsent = unsentAnywhere();
  if (unsent && !confirm(`${unsent} offline ${unsent === 1 ? 'bill is' : 'bills are'} still only on this device. They are sent after a cashier signs in here again. Sign out anyway?`)) return;
  // Leaving the page without ending the session would only look like signing out.
  try { await request('/v1/auth/logout', {}); } catch { alert('Signing out needs a connection. Try again when you are back online.'); return; }
  forgetCopies(); location.replace('/login');
}
const Notice = ({ text, retry, label = 'Try again' }: { text: string; retry?: () => void; label?: string }) => <main className="grid min-h-dvh place-items-center p-6 text-center"><div><p className="text-lg">{text}</p>{retry && <button onClick={retry} className="btn mt-5">{label}</button>}</div></main>;

function Workspace({ place, places, choose }: { place: Place; places: Place[]; choose: (i: number) => void }) {
  const { base, role } = place;
  const { live, offline, ended, refresh } = useLive(base);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState('');
  const views = VIEWS.filter((v) => can(role, v.needs));
  const [view, setView] = useState(() => (views.some((v) => v.id === location.hash.slice(1)) || (location.hash === '#offline' && can(role, 'bill')) ? location.hash.slice(1) : views[0]?.id ?? ''));
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const [sound, setSound] = useState(false);
  const [account, setAccount] = useState(false);
  const audio = useRef<AudioContext | null>(null), seen = useRef<Set<string> | null>(null);
  const { print, area } = usePrinter(settings?.receiptMm ?? 80);

  const reloadMenu = useCallback(async () => setMenu(await saved(`${base}/menu`, () => request<Menu>(`${base}/menu`))), [base]);
  const reloadSettings = useCallback(async () => setSettings(await saved(`${base}/settings`, () => request<Settings>(`${base}/settings`))), [base]);
  const start = useCallback(() => { setError(''); Promise.all([reloadMenu(), reloadSettings()]).catch((e: Error) => setError(e.message)); }, [reloadMenu, reloadSettings]);
  useEffect(start, [start]);
  useEffect(() => { if (ended) location.replace('/login'); }, [ended]);
  useEffect(() => { if (!message) return; const t = setTimeout(() => setMessage(null), message.bad ? 8000 : 3500); return () => clearTimeout(t); }, [message]);
  const say = useCallback((text: string, bad = false) => setMessage({ text, bad }), []);
  const bills = useOfflineBills(base, offline, (n) => { say(`${n} offline ${n === 1 ? 'bill' : 'bills'} sent`); void refresh(true); });
  const go = (id: string) => { setView(id); history.replaceState(null, '', `#${id}`); };

  useEffect(() => {
    if (!live) return;
    // A guest order rings when it arrives and again when it reaches the kitchen. A guest's request rings too.
    const ids = new Set([...live.orders.map((o) => o.id + o.status), ...live.tables.filter((t) => t.assist).map((t) => t.id + t.assist)]);
    if (seen.current && sound && audio.current && [...ids].some((i) => !seen.current!.has(i))) {
      const a = audio.current;
      [660, 880].forEach((f, i) => { const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + i * 0.25; o.frequency.value = f; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.24); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.25); });
    }
    seen.current = ids;
  }, [live, sound]);

  if (error) return <Notice text={error} retry={start} />;
  if (!menu || !settings) return <Notice text="Loading menu and settings" />;
  const Current = view === 'offline' ? OfflinePage : views.find((v) => v.id === view)?.View;
  const waiting = live?.orders.filter((o) => o.status === 'pending').length ?? 0;
  return (
    <AppProvider value={{ base, role, userName: place.userName, live, offline, bills, refresh: () => refresh(true), menu, reloadMenu, settings, reloadSettings, print, say }}>
      <div id="screen" className="min-h-dvh [--bar:112px] xl:[--bar:64px]">
        <header className="sticky top-0 z-20 flex h-[var(--bar)] flex-wrap content-start items-center gap-x-4 border-b border-line bg-white px-4 max-xl:justify-between xl:gap-x-2 xl:flex-nowrap xl:content-center">
          <LogoMark className="text-[22px]" />
          {places.length > 1 ? <select aria-label="Outlet" value={places.indexOf(place)} onChange={(e) => choose(Number(e.target.value))} className="field w-auto max-w-44 font-bold">{places.map((p, i) => <option key={p.base} value={i}>{p.outletName}</option>)}</select> : <b className="max-w-40 truncate text-lg max-xl:mr-auto max-xl:h-14 max-xl:content-center">{settings.name}</b>}
          <nav aria-label="Dashboard" className="flex gap-0.5 overflow-x-auto max-xl:order-last max-xl:w-full xl:flex-1">{views.map((v) => <button key={v.id} aria-current={view === v.id ? 'page' : undefined} onClick={() => go(v.id)} className={`min-h-11 shrink-0 rounded-md px-2.5 text-[15px] font-medium ${view === v.id ? 'bg-ink text-white' : 'hover:bg-soft'}`}>{v.name}{v.id === 'tables' && waiting > 0 && <span className="ml-1.5 rounded bg-brand-dark px-1.5 text-white">{waiting}</span>}</button>)}{can(role, 'bill') && (offline || bills.queue.length > 0 || view === 'offline') && <button aria-current={view === 'offline' ? 'page' : undefined} onClick={() => go('offline')} className={`order-first min-h-11 shrink-0 rounded-md px-2.5 text-[15px] font-bold ${view === 'offline' ? 'bg-ink text-white' : 'text-[#8f1d13] hover:bg-soft'}`}>Offline bills{bills.queue.length > 0 && ` (${bills.queue.length})`}</button>}</nav>
          <button aria-pressed={sound} onClick={() => { audio.current ??= new AudioContext(); void audio.current.resume(); setSound(!sound); }} className="min-h-11 shrink-0 px-2 text-sm font-semibold max-md:hidden">Sound {sound ? 'on' : 'off'}</button>
          <button onClick={() => setAccount(true)} className="min-h-11 shrink-0 px-2 text-sm font-semibold">Account</button>
        </header>
        {offline && <p role="alert" className="sticky top-[var(--bar)] z-10 bg-[#8f1d13] px-4 py-2.5 text-center font-semibold text-white">No connection. New orders are not reaching the kitchen, and this screen may be out of date.{can(role, 'bill') && view !== 'offline' && <button onClick={() => go('offline')} className="ml-3 underline underline-offset-4">Make a bill offline</button>}</p>}
        <main>{Current ? <Current key={view} /> : <p className="p-8">Your role has no screens yet. Ask the owner.</p>}</main>
        {account && <AccountDialog name={place.userName} onClose={() => setAccount(false)} signOut={signOut} />}
        <div aria-live="polite">{message && <p popover="manual" ref={(el) => { if (el && !el.matches(':popover-open')) el.showPopover(); }} className={`fixed inset-auto bottom-6 left-1/2 m-0 w-max max-w-[92vw] -translate-x-1/2 rounded-lg px-5 py-3.5 font-semibold text-white shadow-lg ${message.bad ? 'bg-[#8f1d13]' : 'bg-ink'}`}>{message.text}</p>}</div>
      </div>
      {area}
    </AppProvider>
  );
}
