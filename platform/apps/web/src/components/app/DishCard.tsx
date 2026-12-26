import { type MenuItem, rupees } from '@/lib/client';
import { FoodMark } from '../FoodMark';

/** One dish on the order screens. `count` is how many of it are in the order being typed. */
export function DishCard({ item: i, count, onClick }: { item: MenuItem; count: number; onClick: () => void }) {
  const from = i.variants.length ? Math.min(...i.variants.map((v) => v.pricePaise)) : i.pricePaise;
  const extra = [i.variants.length > 0 && `${i.variants.length} sizes`, i.addons.length > 0 && 'Add-ons'].filter(Boolean).join(', ');
  return (
    <button disabled={!i.available} onClick={onClick} className={`relative flex min-h-26 flex-col justify-between gap-3 rounded-xl border bg-white p-3.5 text-left transition-[border-color,box-shadow] hover:border-ink/40 hover:shadow-[0_4px_14px_rgb(0_0_0/0.07)] disabled:bg-transparent disabled:text-muted disabled:shadow-none ${count ? 'border-brand-dark ring-1 ring-brand-dark' : 'border-line'}`}>
      <span className={`flex items-start gap-1.5 font-semibold leading-snug ${count ? 'pr-7' : ''}`}><span className="mt-px shrink-0"><FoodMark type={i.foodType} /></span><span className="min-w-0 break-words">{i.name}</span></span>
      <span className="flex items-baseline justify-between gap-2"><span className="text-lg leading-none font-bold tabular-nums">{i.available ? <>{i.variants.length > 1 && <span className="text-sm font-medium text-muted">from </span>}{rupees(from)}</> : 'Sold out'}</span>{i.available && extra && <span className="text-xs text-muted">{extra}</span>}</span>
      {count > 0 && <span className="absolute top-2.5 right-2.5 grid h-6 min-w-6 place-items-center rounded-full bg-brand-dark px-1.5 text-sm font-bold text-white">{count}</span>}
    </button>
  );
}
