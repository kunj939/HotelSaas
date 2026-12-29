import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '../Icon';

export interface NavItem { id: string; name: string; icon: IconName; badge?: number; alert?: boolean }
const DAILY = 5, PHONE = 4; // screens kept in the bar; the rest go under More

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
  // A phone has room for four and More, so the fifth is shown in one place or the other.
  const fifth = split ? usual[PHONE]! : null;
  const tab = 'max-md:min-h-14 max-md:flex-1 max-md:min-w-0 max-md:flex-col max-md:justify-center max-md:gap-0.5 max-md:px-0.5 max-md:text-xs';
  return (
    <nav aria-label="Dashboard" className="flex min-w-0 items-center gap-1 max-xl:order-last max-xl:w-full max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-20 max-md:h-[var(--dock)] max-md:gap-0 max-md:border-t max-md:border-line max-md:bg-white max-md:px-1 xl:flex-1">
      <div className="flex min-w-0 gap-1 overflow-x-auto max-md:flex-4 max-md:gap-0">{bar.map((i) => (
        <button key={i.id} aria-current={view === i.id ? 'page' : undefined} onClick={() => go(i.id)} className={`relative flex min-h-11 items-center gap-2 rounded-lg px-2.5 text-[15px] transition-colors md:shrink-0 xl:px-3.5 ${tab} ${i === fifth ? 'max-md:hidden' : ''} ${i.alert && view !== i.id ? 'font-bold text-[#8f1d13] hover:bg-soft' : look(view === i.id)}`}>
          <Icon name={i.icon} className="size-[18px] max-md:size-[22px] md:max-xl:hidden" /><span className="max-md:max-w-full max-md:truncate">{i.name}</span>{!!i.badge && <span className="max-md:absolute max-md:top-1 max-md:left-[calc(50%+6px)] min-w-5 rounded-full bg-brand-dark px-1.5 text-center text-xs leading-5 font-bold text-white">{i.badge}</span>}
        </button>))}</div>
      {rest.length > 0 && <div ref={more} className="relative shrink-0 max-xl:ml-auto max-md:flex-1">
        <button ref={button} aria-expanded={open} aria-controls="more-screens" onClick={() => setOpen(!open)} className={`flex min-h-11 items-center gap-1 rounded-lg px-2.5 text-[15px] transition-colors max-md:w-full xl:px-3.5 ${tab} ${look(open || rest.some((i) => i.id === view))} ${fifth?.id === view ? 'max-md:bg-[#fdece6] max-md:font-semibold max-md:text-brand-dark' : ''}`}><Icon name="more" className="size-[22px] md:hidden" />More<Icon name="down" className={`size-4 transition-transform max-md:hidden ${open ? 'rotate-180' : ''}`} /></button>
        {open && <div id="more-screens" className="absolute top-full right-0 z-30 mt-2 grid w-[min(23rem,calc(100vw-2rem))] grid-cols-2 gap-1 rounded-xl border border-line bg-white p-2 shadow-lg max-md:top-auto max-md:bottom-full xl:right-auto xl:left-0 max-md:mb-2">{[...(fifth ? [fifth] : []), ...rest].map((i) => (
          <button key={i.id} aria-current={view === i.id ? 'page' : undefined} onClick={() => { setOpen(false); go(i.id); }} className={`flex min-h-12 items-center gap-3 rounded-lg px-3 text-left ${i === fifth ? 'md:hidden' : ''} text-[15px] transition-colors ${look(view === i.id)}`}><Icon name={i.icon} />{i.name}</button>))}</div>}
      </div>}
    </nav>
  );
}
