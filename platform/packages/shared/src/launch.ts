// Rules for Restaurant Launchpad, used by the API and the website: menu drafts, what still needs a person, and design choices.
import { z } from 'zod';

const paise = z.number().int().min(0).max(10_000_000).nullable();
const option = z.object({ name: z.string().trim().max(60), pricePaise: paise });
export const UNSURE = ['name', 'price', 'category', 'type', 'options'] as const;
/** One dish in a draft. A null price or type means the menu did not show it; nothing fills it in except a person. */
export const draftRow = z.object({
  id: z.uuid(), fileId: z.uuid().nullable(), page: z.number().int().min(1).max(999).nullable(),
  category: z.string().trim().max(80), name: z.string().trim().max(120), description: z.string().trim().max(400),
  pricePaise: paise, foodType: z.enum(['veg', 'nonveg', 'egg']).nullable(), station: z.string().trim().max(40),
  variants: z.array(option).max(10), addons: z.array(option).max(20),
  /** What the reader was not sure about. Cleared when a person has looked. */
  unsure: z.array(z.enum(UNSURE)).max(UNSURE.length),
  /** A person decided to keep this dish although its name is used twice. */
  keepBoth: z.boolean(),
});
export type DraftRow = z.output<typeof draftRow>;
export type Problem = { kind: 'fix' | 'look' | 'twice'; text: string };

export const sameName = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const UNSURE_TEXT = { name: 'name', price: 'price', category: 'category', type: 'veg or non-veg mark', options: 'sizes or add-ons' };

/** What stands between each dish and the live menu. A draft can be published only when this is empty. */
export function draftProblems(rows: DraftRow[], onMenu: string[]): Map<string, Problem[]> {
  const out = new Map<string, Problem[]>(), live = new Set(onMenu.map(sameName)), used = new Map<string, number>();
  for (const r of rows) used.set(sameName(r.name), (used.get(sameName(r.name)) ?? 0) + 1);
  for (const r of rows) {
    const p: Problem[] = [], fix = (text: string) => p.push({ kind: 'fix', text });
    if (!r.name) fix('Enter the dish name');
    if (!r.category) fix('Choose a category');
    if (!r.foodType) fix('Choose veg, non-veg or egg');
    if (r.variants.length ? r.variants.some((v) => !v.pricePaise) : !r.pricePaise) fix(r.variants.length ? 'A size has no price' : 'No price');
    if (r.addons.some((a) => a.pricePaise === null)) fix('An add-on has no price');
    for (const list of [r.variants, r.addons]) if (list.some((o) => !o.name) || new Set(list.map((o) => o.name)).size !== list.length) fix('Give each size and add-on its own name');
    if (r.unsure.length) p.push({ kind: 'look', text: `Hard to read: ${r.unsure.map((u) => UNSURE_TEXT[u]).join(', ')}` });
    if (r.name && !r.keepBoth) {
      if (live.has(sameName(r.name))) p.push({ kind: 'twice', text: 'Already on your menu' });
      else if (used.get(sameName(r.name))! > 1) p.push({ kind: 'twice', text: 'Listed twice in this draft' });
    }
    if (p.length) out.set(r.id, p);
  }
  return out;
}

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

/** Paise from a printed price such as "₹1,250", "Rs. 120/-" or "99.50". Anything else is null, never a guess. */
export function printedPrice(v: string): number | null {
  const m = /^(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d{1,2})?\s*(?:\/-?)?$/i.exec(v.trim());
  const n = m ? Math.round(Number(m[1]!.replaceAll(',', '') + (m[2] ?? '')) * 100) : 0;
  return n > 0 && n <= 10_000_000 ? n : null;
}
const csvOptions = (v: string) => v.split(';').map((x) => x.trim()).filter(Boolean).map((x) => { const at = x.lastIndexOf('='); return { name: (at < 0 ? x : x.slice(0, at)).trim().slice(0, 60), pricePaise: at < 0 ? null : printedPrice(x.slice(at + 1)) }; });
/** Draft dishes from a CSV file: category, name, price, type, and optionally station, description, sizes and addons (Half=170; Full=300). */
export function csvDraft(source: string, fileId: string, newId: () => string): DraftRow[] {
  return readCsv(source).map((r) => {
    const type = (r.type ?? '').toLowerCase().replace(/[^a-z]/g, '');
    return { id: newId(), fileId, page: null, category: (r.category ?? '').slice(0, 80).trim(), name: (r.name ?? '').slice(0, 120).trim(), description: (r.description ?? '').slice(0, 400).trim(), pricePaise: printedPrice(r.price ?? ''),
      foodType: type === 'veg' || type === 'nonveg' || type === 'egg' ? type : null, station: (r.station ?? '').slice(0, 40).trim(), variants: csvOptions(r.sizes ?? '').slice(0, 10), addons: csvOptions(r.addons ?? '').slice(0, 20), unsure: [], keepBoth: false };
  });
}

export const TEMPLATES = {
  cafe: { name: 'Modern Cafe', about: 'Warm and open. Photos lead, with rounded cards.', color: '#8a4b2a' },
  dining: { name: 'Elegant Dining', about: 'Quiet and formal. Serif type, centred, with a classic price list.', color: '#5b1f2b' },
  quick: { name: 'Quick Service', about: 'Bold and fast. Big prices and short rows.', color: '#c62f1d' },
} as const;
export type Template = keyof typeof TEMPLATES;
export const designSchema = z.object({
  template: z.enum(['cafe', 'dining', 'quick'], 'Choose a design'), color: z.string().toLowerCase().regex(/^#[0-9a-f]{6}$/, 'Choose a colour'),
  layout: z.enum(['list', 'photos'], 'Choose a menu layout'), logo: z.uuid().nullable(), hero: z.uuid().nullable(),
});
export type Design = z.output<typeof designSchema>;

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const light = (hex: string) => { const [r, g, b] = channels(hex).map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
export const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
/** Any brand colour, made readable: the text that sits on it, and a version of it dark enough to be text on paper. */
export function brandColors(color: string, paper = '#ffffff') {
  let text = color;
  for (let k = 0.95; contrast(text, paper) < 4.6 && k > 0; k -= 0.05) text = '#' + channels(color).map((v) => Math.round(v * k).toString(16).padStart(2, '0')).join('');
  return { fill: color, on: contrast(color, '#ffffff') >= contrast(color, '#171717') ? '#ffffff' : '#171717', text };
}

/** Steps an owner confirms by hand, because no program can. */
export const CONFIRMS = ['preview', 'prices', 'tables', 'printer'] as const;
export type Confirm = (typeof CONFIRMS)[number];
