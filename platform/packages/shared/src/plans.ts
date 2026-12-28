// Plan features, and the prices a new database starts with. After that the team sets prices in /admin and
// the plans table holds them; the API and the website both read them from there.
export const PLAN_CODES = ['basic', 'growth', 'premium'] as const;
export type PlanCode = (typeof PLAN_CODES)[number];

/** No plan may be sold below these. The owner set the yearly prices on 2026-12-26; before that a year cost twelve months. */
export const MIN_MONTHLY_PAISE = 99_900;
export const MIN_ANNUAL_PAISE = 999_900;

/** Free days for every new restaurant or outlet. A plan bought at the start is added after them. Older trials keep their end date. */
export const TRIAL_DAYS = 7;

/** `live: false` means the feature is planned. The website must label it that way. */
export const FEATURES = {
  unlimited_orders: { label: 'Unlimited orders', live: true },
  pos_billing: { label: 'POS billing', live: true },
  qr_ordering: { label: 'QR menu and ordering', live: true },
  table_management: { label: 'Table management', live: true },
  kitchen_display: { label: 'Kitchen display and KOT', live: true },
  thermal_printing: { label: 'Thermal printing', live: true },
  offline_pos: { label: 'Offline cashier billing', live: true },
  basic_staff: { label: 'Basic staff management', live: true },
  basic_inventory: { label: 'Basic inventory', live: true },
  sales_reports: { label: 'Sales reports', live: true },
  customer_database: { label: 'Customer database and feedback', live: true },
  captain_ordering: { label: 'Captain ordering', live: true },
  advanced_inventory: { label: 'Recipe-based stock', live: true },
  supplier_management: { label: 'Supplier management', live: true },
  expense_management: { label: 'Expense management', live: true },
  crm_loyalty: { label: 'Loyalty points', live: true },
  restaurant_website: { label: 'Restaurant website', live: true },
  whatsapp: { label: 'WhatsApp bill sharing', live: true },
  delivery_integrations: { label: 'Supported delivery integrations', live: false },
  multi_outlet_reporting: { label: 'Multi-outlet reporting', live: true },
  advanced_analytics: { label: 'Profit by dish', live: true },
  demand_forecasting: { label: 'Demand forecasting', live: true },
  ai_insights: { label: 'Business insights', live: true },
  priority_support: { label: 'Priority support', live: false },
} as const;
export type FeatureKey = keyof typeof FEATURES;

export interface Plan {
  code: PlanCode;
  name: string;
  summary: string;
  monthlyPaise: number;
  annualPaise: number;
  includes: PlanCode | null;
  features: FeatureKey[];
}

export interface PlanPrice { monthlyPaise: number; annualPaise: number }
export type PlanPrices = Record<PlanCode, PlanPrice>;

/** What paying for a year saves against twelve single months. */
export const annualSaving = (p: PlanPrice): number => p.monthlyPaise * 12 - p.annualPaise;

export const PLANS: readonly Plan[] = [
  {
    code: 'basic', name: 'Basic', summary: 'Billing, tables and kitchen for one outlet.',
    monthlyPaise: 99_900, annualPaise: 999_900, includes: null,
    features: ['unlimited_orders', 'pos_billing', 'qr_ordering', 'table_management', 'kitchen_display', 'thermal_printing',
      'offline_pos', 'basic_staff', 'basic_inventory', 'sales_reports', 'customer_database'],
  },
  {
    code: 'growth', name: 'Growth', summary: 'Control food cost and bring guests back.',
    monthlyPaise: 149_900, annualPaise: 1_499_900, includes: 'basic',
    features: ['captain_ordering', 'advanced_inventory', 'supplier_management', 'expense_management', 'crm_loyalty',
      'restaurant_website', 'whatsapp', 'delivery_integrations'],
  },
  {
    code: 'premium', name: 'Premium', summary: 'Run several outlets from one account.',
    monthlyPaise: 249_900, annualPaise: 1_999_900, includes: 'growth',
    features: ['multi_outlet_reporting', 'advanced_analytics', 'demand_forecasting', 'ai_insights', 'priority_support'],
  },
];

/** The plans at today's prices. */
export const withPrices = (prices: PlanPrices): Plan[] => PLANS.map((p) => ({ ...p, ...prices[p.code] }));

export function getPlan(code: PlanCode): Plan {
  const found = PLANS.find((p) => p.code === code);
  if (!found) throw new Error(`Unknown plan ${code}`);
  return found;
}

/** Every feature a plan grants, including those of the plans it builds on. */
export function planFeatures(code: PlanCode): FeatureKey[] {
  const p = getPlan(code);
  return [...(p.includes ? planFeatures(p.includes) : []), ...p.features];
}

export const hasFeature = (plan: PlanCode, f: FeatureKey): boolean => planFeatures(plan).includes(f);
/** The smallest plan that includes a feature. */
export const planWith = (f: FeatureKey): Plan => PLANS.find((p) => p.features.includes(f))!;

export function formatPaise(paise: number): string {
  return '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}
