# Database design

PostgreSQL 17. Migrations are numbered SQL files in `platform/apps/api/migrations`; each has a script in `rollback/`.

## Built (0001_foundation)

| Table | Purpose |
|---|---|
| `organizations`, `outlets` | One business, many outlets. `outlets.slug` is the public QR address |
| `users`, `memberships`, `membership_outlets` | One sign-in, a role per organization, optional outlet limits |
| `sessions` | Hashed session tokens |
| `plans`, `plan_features`, `subscriptions` | Filled from the shared package. `agreed_monthly_paise` keeps an existing customer's price |
| `demo_leads` | Demo requests with consent |
| `rate_events`, `audit_logs` | Abuse limits and history |

## Tenant isolation

1. The API checks membership for every organization request.
2. Row-level security on `outlets`, `memberships`, `membership_outlets` and `subscriptions` hides other tenants even when a query omits its filter.
3. Composite foreign keys stop a row from pointing at another tenant's outlet.

Superusers bypass row-level security. The API refuses to start in production with such a role. Every new tenant table needs `organization_id`, a forced policy, a composite foreign key and an isolation test.

## Built (0002_operations)

| Table | Key rule |
|---|---|
| `menu_categories`, `menu_items` | Items are archived, never deleted. Sizes and add-ons are JSON on the item |
| `restaurant_tables`, `qr_codes` | Each table has a random, replaceable code |
| `checks` | One open bill per table |
| `orders`, `order_items` | One order per operation ID; name and price are copied in |
| `order_events` | Append-only; tells live screens to refresh |
| `counters` | Daily ticket numbers and yearly bill numbers |
| `invoices`, `payments` | Bills are never edited, only cancelled. Payments are append-only |
| `customers`, `feedback` | Customers are created from a mobile number on a bill |
| `ingredients`, `recipes`, `stock_movements` | Stock is the sum of append-only movements |
| `expenses` | Recorded by hand |

`qr_codes` has no row-level security, because a guest's code is looked up before the tenant is known.

## Built (0005_online_orders)

`order_links` holds the public address of each outlet that takes online orders. The order itself is a normal takeaway or delivery visit that waits for staff.

## Built (0004_plan_payments)

`plan_payments` holds each PayU attempt and each UPI reference until the team uses it for a restaurant. A PayU row becomes `paid` only from PayU's own answer. `platform_settings` holds TableBloom's own UPI ID. Both are read only by the team and only add to the schema.

## Built (0003_growth)

| Table or column | Key rule |
|---|---|
| `suppliers`, `purchases`, `supplier_payments` | One row per operation ID. A purchase adds its lines to `stock_movements` with their cost |
| `loyalty_transactions` | Append-only; the balance is the sum. A cancelled bill adds a reversing row |
| `public_sites` | Holds a website address only while it is published. No row-level security, because visitors have no tenant |
| `invoices.offline_ref` | The temporary number printed when the bill was made offline |

Later: `table_sessions`, `refunds`, `cash_shifts`, `outbox_events`.

## Moving existing data

Not needed. The owner confirmed on 2026-12-26 that no real restaurant uses the PHP app. The unused `legacy_*` columns can stay empty.
