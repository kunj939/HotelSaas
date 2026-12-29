'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { can, type Permission } from '@tablebloom/shared';
import { type Menu, request, RequestError, type Settings, useLive } from '@/lib/client';
import { Icon, type IconName } from '../Icon';
import { LogoMark } from '../Logo';
import { AccountDialog } from './Account';
import { AppProvider, Gate, usePrinter, type Viewing } from './kit';
import { NavBar, type NavItem } from './NavBar';
import { forgetCopies, prepareOffline, saved, unsentAnywhere, useOfflineBills } from '@/lib/offline';
import { type OutletPlan, planNotice } from '@/lib/planNotice';
import { CustomersTabs, ReportsTabs, SettingsTabs, StockTabs } from './Growth';
import { Launchpad } from './Launchpad';
import { BillsPage, ExpensesPage, MenuPage, TablesPage } from './Office';
import { OfflinePage } from './Offline';
import { Pulse } from './Pulse';
import { Floor, Kitchen } from './Service';
import { roleName, StaffPage } from './Staff';
import { useBell } from './useBell';

const Expenses = () => <Gate title="Expenses" feature="expense_management" why="Record rent, gas, repairs and other costs, and see them in your reports."><ExpensesPage /></Gate>;
const VIEWS: { id: string; name: string; icon: IconName; needs: Permission; View: () => React.ReactNode }[] = [
  { id: 'pulse', icon: 'pulse', name: 'Pulse', needs: 'reports', View: Pulse },
  { id: 'tables', icon: 'dining', name: 'Tables', needs: 'order', View: Floor }, { id: 'kitchen', icon: 'kitchen', name: 'Kitchen', needs: 'kitchen', View: Kitchen }, { id: 'bills', icon: 'captain', name: 'Bills', needs: 'bill', View: BillsPage },
  { id: 'reports', icon: 'chart', name: 'Reports', needs: 'reports', View: ReportsTabs }, { id: 'menu', icon: 'menu', name: 'Menu', needs: 'manage', View: MenuPage }, { id: 'stock', icon: 'stock', name: 'Stock', needs: 'stock', View: StockTabs },
  { id: 'customers', icon: 'guests', name: 'Customers', needs: 'bill', View: CustomersTabs }, { id: 'expenses', icon: 'wallet', name: 'Expenses', needs: 'reports', View: Expenses }, { id: 'staff', icon: 'staff', name: 'Staff', needs: 'manage', View: StaffPage },
  { id: 'qr', icon: 'qr', name: 'Tables and QR', needs: 'manage', View: TablesPage }, { id: 'launch', icon: 'start', name: 'Launchpad', needs: 'manage', View: Launchpad }, { id: 'settings', icon: 'settings', name: 'Settings', needs: 'manage', View: SettingsTabs },
];
interface Place extends OutletPlan { base: string; outletName: string; role: string; userName: string }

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
      const lists = await Promise.all(me.organizations.map(async (o) => { const r = await request<{ role: string; outlets: (OutletPlan & { id: string; name: string })[] }>(`/v1/organizations/${o.id}/outlets`); return r.outlets.map((x) => ({ base: `/v1/organizations/${o.id}/outlets/${x.id}`, outletName: x.name, role: r.role, userName: me.user.fullName, plan: x.plan, subscriptionStatus: x.subscriptionStatus, currentPeriodEnd: x.currentPeriodEnd })); }));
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
  const { base } = place;
  const [viewing, setViewing] = useState<Viewing | null>(null);
  const role = viewing?.role ?? place.role;
  const { live, offline, ended, refresh, lastOk } = useLive(base);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState('');
  const views = VIEWS.filter((v) => can(role, v.needs));
  const [view, setView] = useState(() => (views.some((v) => v.id === location.hash.slice(1)) || (location.hash === '#offline' && can(role, 'bill')) ? location.hash.slice(1) : views[0]?.id ?? ''));
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const [account, setAccount] = useState(false);
  const { print, area } = usePrinter(settings?.receiptMm ?? 80);

  const reloadMenu = useCallback(async () => setMenu(await saved(`${base}/menu`, () => request<Menu>(`${base}/menu`))), [base]);
  const reloadSettings = useCallback(async () => setSettings(await saved(`${base}/settings`, () => request<Settings>(`${base}/settings`))), [base]);
  const start = useCallback(() => { setError(''); Promise.all([reloadMenu(), reloadSettings()]).catch((e: Error) => setError(e.message)); }, [reloadMenu, reloadSettings]);
  useEffect(start, [start]);
  // Someone changed the menu on another device: load it again.
  const menuAt = useRef<string | undefined>(undefined);
  useEffect(() => { if (!live?.menu) return; if (menuAt.current && menuAt.current !== live.menu) reloadMenu().catch(() => { menuAt.current = undefined; }); menuAt.current = live.menu; }, [live?.menu, reloadMenu]);
  useEffect(() => { if (ended) location.replace('/login'); }, [ended]);
  useEffect(() => { if (!message) return; const t = setTimeout(() => setMessage(null), message.bad ? 8000 : 3500); return () => clearTimeout(t); }, [message]);
  const say = useCallback((text: string, bad = false) => setMessage({ text, bad }), []);
  const bills = useOfflineBills(base, offline, (n) => { say(`${n} offline ${n === 1 ? 'bill' : 'bills'} sent`); void refresh(true); });
  const go = (id: string) => { setView(id); history.replaceState(null, '', `#${id}`); };
  const viewAs = (member: Viewing) => { setViewing(member); go(VIEWS.find((v) => can(member.role, v.needs))?.id ?? ''); scrollTo(0, 0); };
  const stopViewing = () => { setViewing(null); go('staff'); };

  const bell = useBell(live, can(role, 'order'), say);

  if (error) return <Notice text={error} retry={start} />;
  if (!menu || !settings) return <Notice text="Loading menu and settings" />;
  const plan = place.role === 'owner' && !viewing && (view === 'pulse' || view === 'settings') ? planNotice(place) : null;
  const Current = view === 'offline' ? OfflinePage : views.find((v) => v.id === view)?.View;
  const waiting = (live?.orders.filter((o) => o.status === 'pending').length ?? 0) + bell.calls;
  const nav: NavItem[] = views.map(({ id, name, icon }) => ({ id, name, icon, badge: id === 'tables' ? waiting : 0 }));
  if (can(role, 'bill') && (offline || bills.queue.length > 0 || view === 'offline')) nav.unshift({ id: 'offline', name: 'Offline bills', icon: 'captain', badge: bills.queue.length, alert: true });
  return (
    <AppProvider value={{ base, role, userName: place.userName, viewing, viewAs, live, offline, bills, refresh: () => refresh(true), lastOk, go, menu, reloadMenu, settings, reloadSettings, print, say }}>
      <div id="screen" className="min-h-dvh pb-[var(--dock)] [--bar:112px] [--dock:0px] max-md:[--bar:57px] max-md:[--dock:64px] xl:[--bar:64px]">
        <header className="sticky top-0 z-20 flex h-[var(--bar)] flex-wrap content-start items-center gap-x-4 border-b border-line bg-white px-4 max-xl:justify-between max-md:flex-nowrap max-md:content-center max-md:gap-x-3 xl:gap-x-3 xl:px-6 xl:flex-nowrap xl:content-center">
          <LogoMark className="text-[22px]" />
          {places.length > 1 ? <select aria-label="Outlet" value={places.indexOf(place)} onChange={(e) => choose(Number(e.target.value))} className="field w-auto max-w-44 min-w-0 font-bold max-xl:mr-auto">{places.map((p, i) => <option key={p.base} value={i}>{p.outletName}</option>)}</select> : <b className="max-w-40 truncate max-sm:max-w-32 text-lg max-xl:mr-auto max-xl:h-14 max-xl:content-center xl:mr-3">{settings.name}</b>}
          <NavBar items={nav} view={view} go={go} />
          <button data-bell title={bell.on && !bell.ready ? 'Tap for sound' : 'Sound for guest calls and orders'} aria-pressed={bell.on && bell.ready} aria-label={bell.on ? (bell.ready ? 'Sound on' : 'Tap for sound') : 'Sound off'} onClick={bell.toggle} className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-md px-2 text-sm font-semibold ${bell.on && !bell.ready ? 'bg-[#fdf5e6]' : ''}`}><Icon name={bell.on && bell.ready ? 'bell' : 'bellOff'} />{bell.on && !bell.ready && <span className="max-md:hidden">Tap for sound</span>}</button>
          <button onClick={() => setAccount(true)} aria-label="Account" title={`Account, ${place.userName}`} className="grid size-11 shrink-0 place-items-center rounded-full"><span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-ink text-sm font-bold text-white uppercase">{place.userName.trim().charAt(0) || 'A'}</span></button>
        </header>
        {offline && <p role="alert" className="sticky top-[var(--bar)] z-10 bg-[#8f1d13] px-4 py-2.5 text-center font-semibold text-white">No connection. New orders are not reaching the kitchen, and this screen may be out of date.{can(role, 'bill') && view !== 'offline' && <button onClick={() => go('offline')} className="ml-3 underline underline-offset-4">Make a bill offline</button>}</p>}
        {viewing && <div role="status" className={`z-10 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-b border-line bg-[#fdf5e6] px-4 py-2 text-center ${offline ? '' : 'sticky top-[var(--bar)]'}`}><p><b className="font-semibold">You see what {viewing.name} sees ({roleName(viewing.role).toLowerCase()}).</b> Anything you do here is saved in your name.</p><button className="btn-sm-line" onClick={stopViewing}>Back to my screens</button></div>}
        {plan && <section aria-label="Your plan" className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-b border-line px-4 py-2 text-center ${plan.urgent ? 'bg-[#fdf5e6]' : 'bg-white'}`}><p className="font-semibold">{plan.text}</p><a className="btn-sm-line" href={`/buy${place.plan ? `?plan=${place.plan}` : ''}`}>{plan.action}</a></section>}
        <main>{Current ? <Current key={view} /> : <p className="p-8">Your role has no screens yet. Ask the owner.</p>}</main>
        {account && <AccountDialog name={place.userName} onClose={() => setAccount(false)} signOut={signOut} />}
        <div aria-live="polite">{message && <p popover="manual" ref={(el) => { if (el && !el.matches(':popover-open')) el.showPopover(); }} className={`fixed inset-auto bottom-[calc(var(--dock)+24px)] left-1/2 m-0 w-max max-w-[92vw] -translate-x-1/2 rounded-lg px-5 py-3.5 font-semibold text-white shadow-lg ${message.bad ? 'bg-[#8f1d13]' : 'bg-ink'}`}>{message.text}</p>}</div>
      </div>
      {area}
    </AppProvider>
  );
}
