export const ROLES = ['owner', 'manager', 'cashier', 'captain', 'waiter', 'chef', 'inventory_manager', 'accountant'] as const;
export type Role = (typeof ROLES)[number];
export const PERMISSIONS = ['order', 'kitchen', 'bill', 'manage', 'stock', 'reports'] as const;
export type Permission = (typeof PERMISSIONS)[number];

const GRANTS: Record<Role, readonly Permission[]> = {
  owner: PERMISSIONS,
  manager: PERMISSIONS,
  cashier: ['order', 'kitchen', 'bill'],
  captain: ['order', 'kitchen'],
  waiter: ['order'],
  chef: ['kitchen'],
  inventory_manager: ['stock'],
  accountant: ['reports'],
};
export const can = (role: string, p: Permission) => (GRANTS[role as Role] ?? []).includes(p);

/** Above this share of the bill, a discount needs someone with `manage`. */
export const MAX_STAFF_DISCOUNT_PERCENT = 10;
export const STATIONS = ['Main kitchen', 'Tandoor', 'Beverages', 'Desserts'] as const;
export const PAY_MODES = ['cash', 'upi', 'card'] as const;
export type PayMode = (typeof PAY_MODES)[number];

export interface BillTotals { subtotal: number; discount: number; taxable: number; cgst: number; sgst: number; roundOff: number; total: number }

/** Paise in, paise out. taxBp is basis points: 500 means 5% GST, split equally into CGST and SGST. */
export function billTotals(subtotal: number, discount: number, taxBp: number): BillTotals {
  const taxable = subtotal - discount;
  const half = Math.round((taxable * taxBp) / 20_000);
  const exact = taxable + half * 2;
  const total = Math.round(exact / 100) * 100;
  return { subtotal, discount, taxable, cgst: half, sgst: half, roundOff: total - exact, total };
}
