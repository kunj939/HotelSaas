// The sample restaurant behind the hero demo and the sandbox. Runs only in the visitor's browser.
// Money is integer paise throughout.
export const DISHES = [
  { id: 'paneer-lababdar', name: 'Paneer Lababdar', price: 28_000, station: 'Main kitchen', recipe: { Paneer: 150, 'Tomato gravy': 80, Butter: 20 } },
  { id: 'paneer-malai-tikka', name: 'Paneer Malai Tikka', price: 26_000, station: 'Tandoor', recipe: { Paneer: 180, Cream: 30 } },
  { id: 'channa-masala', name: 'Channa Masala', price: 19_000, station: 'Main kitchen', recipe: { Chickpeas: 140, 'Tomato gravy': 60 } },
  { id: 'garlic-naan', name: 'Garlic Naan', price: 6_000, station: 'Tandoor', recipe: { Flour: 90, Butter: 8 } },
  { id: 'jeera-rice', name: 'Jeera Rice', price: 14_000, station: 'Main kitchen', recipe: { Rice: 160, Butter: 10 } },
  { id: 'sweet-lassi', name: 'Sweet Lassi', price: 9_000, station: 'Beverages', recipe: { Curd: 200 } },
  { id: 'cold-coffee', name: 'Cold Coffee', price: 12_000, station: 'Beverages', recipe: { Milk: 220 } },
  { id: 'chocolate-brownie', name: 'Chocolate Brownie', price: 15_000, station: 'Desserts', recipe: { Flour: 40, Butter: 25 } },
] as const satisfies readonly { id: string; name: string; price: number; station: string; recipe: Record<string, number> }[];
export type DishId = (typeof DISHES)[number]['id'];
export const dish = (id: DishId) => DISHES.find((d) => d.id === id)!;

export type Cart = Partial<Record<DishId, number>>;
export type Status = 'new' | 'preparing' | 'ready' | 'served';
export type PayMode = 'UPI' | 'Cash' | 'Card';
export interface Order { no: number; table: number; cart: Cart; status: Status; guest: string; billNo?: number }
export interface Bill extends Totals { no: number; table: number; mode: PayMode; guest: string }
export interface Totals { subtotal: number; discount: number; cgst: number; sgst: number; roundOff: number; total: number }
export interface Sim { orders: Order[]; bills: Bill[]; stock: Record<string, number>; nextOrder: number; nextBill: number }

export const LOW_STOCK: Record<string, number> = { Paneer: 800, 'Tomato gravy': 1000, Butter: 400, Cream: 300, Chickpeas: 800, Flour: 1500, Rice: 1500, Curd: 1000, Milk: 1000 };

export const lines = (cart: Cart) => DISHES.filter((d) => (cart[d.id] ?? 0) > 0).map((d) => ({ ...d, qty: cart[d.id]!, amount: d.price * cart[d.id]! }));
export const cartTotal = (cart: Cart) => lines(cart).reduce((n, l) => n + l.amount, 0);

/** Sample bill: 5% GST split equally, then rounded to the nearest rupee. */
export function totals(subtotal: number, discountPercent = 0): Totals {
  const discount = Math.round((subtotal * discountPercent) / 100);
  const half = Math.round((subtotal - discount) * 0.025);
  const exact = subtotal - discount + half * 2;
  const total = Math.round(exact / 100) * 100;
  return { subtotal, discount, cgst: half, sgst: half, roundOff: total - exact, total };
}

const NEXT: Partial<Record<Status, Status>> = { new: 'preparing', preparing: 'ready', ready: 'served' };

export type Action =
  | { type: 'place'; table: number; cart: Cart; guest?: string }
  | { type: 'advance'; no: number }
  | { type: 'pay'; table: number; mode: PayMode; discountPercent?: number }
  | { type: 'restock'; item: string }
  | { type: 'reset' };

export const openOrders = (s: Sim, table?: number) => s.orders.filter((o) => o.billNo === undefined && (table === undefined || o.table === table));

export function reduce(s: Sim, a: Action): Sim {
  switch (a.type) {
    case 'place': {
      if (!lines(a.cart).length) return s;
      return { ...s, nextOrder: s.nextOrder + 1, orders: [...s.orders, { no: s.nextOrder, table: a.table, cart: a.cart, status: 'new', guest: a.guest ?? 'Guest' }] };
    }
    case 'advance': {
      const o = s.orders.find((x) => x.no === a.no), status = o && NEXT[o.status];
      if (!o || !status) return s;
      const stock = { ...s.stock };
      // Ingredients leave stock once, when cooking starts.
      if (status === 'preparing') for (const l of lines(o.cart)) for (const [k, g] of Object.entries(l.recipe)) stock[k] = Math.max(0, (stock[k] ?? 0) - g * l.qty);
      return { ...s, stock, orders: s.orders.map((x) => (x === o ? { ...o, status } : x)) };
    }
    case 'pay': {
      const due = openOrders(s, a.table);
      if (!due.length || due.some((o) => o.status !== 'served')) return s;
      const t = totals(due.reduce((n, o) => n + cartTotal(o.cart), 0), a.discountPercent);
      return {
        ...s, nextBill: s.nextBill + 1,
        bills: [...s.bills, { ...t, no: s.nextBill, table: a.table, mode: a.mode, guest: due[0]!.guest }],
        orders: s.orders.map((o) => (due.includes(o) ? { ...o, billNo: s.nextBill } : o)),
      };
    }
    case 'restock': return { ...s, stock: { ...s.stock, [a.item]: (s.stock[a.item] ?? 0) + 2000 } };
    case 'reset': return initial();
  }
}

export function initial(): Sim {
  let s: Sim = {
    orders: [], bills: [], nextOrder: 41, nextBill: 118,
    stock: { Paneer: 1900, 'Tomato gravy': 2600, Butter: 900, Cream: 700, Chickpeas: 1800, Flour: 4200, Rice: 3900, Curd: 2600, Milk: 2400 },
  };
  const go = (a: Action) => { s = reduce(s, a); };
  const serve = (no: number) => { for (let i = 0; i < 3; i++) go({ type: 'advance', no }); };
  go({ type: 'place', table: 3, guest: 'Meera', cart: { 'paneer-malai-tikka': 1, 'garlic-naan': 3, 'sweet-lassi': 2 } }); serve(41); go({ type: 'pay', table: 3, mode: 'UPI' });
  go({ type: 'place', table: 8, guest: 'Imran', cart: { 'channa-masala': 2, 'jeera-rice': 2 } }); serve(42); go({ type: 'pay', table: 8, mode: 'Cash' });
  go({ type: 'place', table: 5, guest: 'Kavya', cart: { 'paneer-lababdar': 1, 'garlic-naan': 2 } }); serve(43);
  go({ type: 'place', table: 2, guest: 'Rohan', cart: { 'cold-coffee': 2, 'chocolate-brownie': 1 } }); go({ type: 'advance', no: 44 });
  return s;
}
