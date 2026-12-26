// Expected demand: the average of recent days that fell on the same weekday. Simple enough for an owner to check by hand.
export interface Day { date: string; bills: number; sales: number }
export interface Sold { date: string; itemId: string; quantity: number }
export interface Expected { date: string; basedOn: number; bills: number | null; sales: number | null; dishes: Map<string, number> }

/** Fewer same-weekday samples than this give no figure rather than a guess. */
export const MIN_SAMPLES = 2;
const DAY = 86_400_000;
const weekday = (date: string) => new Date(date + 'T00:00:00Z').getUTCDay();

/** `today` is unfinished, so it never counts as a sample. Days without bills are treated as closed. */
export function forecast(today: string, history: Day[], sold: Sold[], days = 7): Expected[] {
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(Date.parse(today + 'T00:00:00Z') + (i + 1) * DAY).toISOString().slice(0, 10);
    const same = history.filter((d) => d.date < today && d.bills > 0 && weekday(d.date) === weekday(date));
    const n = same.length, dates = new Set(same.map((d) => d.date)), dishes = new Map<string, number>();
    if (n < MIN_SAMPLES) return { date, basedOn: n, bills: null, sales: null, dishes };
    for (const s of sold) if (dates.has(s.date)) dishes.set(s.itemId, (dishes.get(s.itemId) ?? 0) + s.quantity / n);
    const mean = (f: (d: Day) => number) => Math.round(same.reduce((t, d) => t + f(d), 0) / n);
    return { date, basedOn: n, bills: mean((d) => d.bills), sales: mean((d) => d.sales), dishes };
  });
}
