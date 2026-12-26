import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '../Icon';

export interface NavItem { id: string; name: string; icon: IconName; badge?: number; alert?: boolean }
const DAILY = 5; // screens kept in the bar; the rest go under More

const look = (on: boolean) => (on ? 'bg-[#fdece6] font-semibold text-brand-dark' : 'font-medium text-ink/80 hover:bg-surface hover:text-ink');

export function NavBar({ items, view, go }: { items: NavItem[]; view: string; go: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const more = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!more.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);

  const urgent = items.filter((i) => i.alert), usual = items.filter((i) => !i.alert);
  const split = usual.length > DAILY + 1; // a More menu with one entry would only hide it
  const bar = [...urgent, ...(split ? usual.slice(0, DAILY) : usual)], rest = split ? usual.slice(DAILY) : [];
  return (
    <nav aria-label="Dashboard" className="flex min-w-0 items-center gap-1 max-xl:order-last max-xl:w-full xl:flex-1">
      <div className="flex min-w-0 gap-1 overflow-x-auto">{bar.map((i) => (
        <button key={i.id} aria-current={view === i.id ? 'page' : undefined} onClick={() => go(i.id)} className={`flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-2.5 text-[15px] transition-colors xl:px-3.5 ${i.alert && view !== i.id ? 'font-bold text-[#8f1d13] hover:bg-soft' : look(view === i.id)}`}>
          <Icon name={i.icon} className="size-[18px] max-xl:hidden" />{i.name}{!!i.badge && <span className="min-w-5 rounded-full bg-brand-dark px-1.5 text-center text-xs leading-5 font-bold text-white">{i.badge}</span>}
        </button>))}</div>
      {rest.length > 0 && <div ref={more} className="relative shrink-0 max-xl:ml-auto">
        <button ref={button} aria-expanded={open} aria-controls="more-screens" onClick={() => setOpen(!open)} className={`flex min-h-11 items-center gap-1 rounded-lg px-2.5 text-[15px] transition-colors xl:px-3.5 ${look(open || rest.some((i) => i.id === view))}`}>More<Icon name="down" className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} /></button>
        {open && <div id="more-screens" className="absolute top-full right-0 z-30 mt-2 grid w-[min(23rem,calc(100vw-2rem))] grid-cols-2 gap-1 rounded-xl border border-line bg-white p-2 shadow-lg xl:right-auto xl:left-0">{rest.map((i) => (
          <button key={i.id} aria-current={view === i.id ? 'page' : undefined} onClick={() => { setOpen(false); go(i.id); }} className={`flex min-h-12 items-center gap-3 rounded-lg px-3 text-left text-[15px] transition-colors ${look(view === i.id)}`}><Icon name={i.icon} />{i.name}</button>))}</div>}
      </div>}
    </nav>
  );
}
