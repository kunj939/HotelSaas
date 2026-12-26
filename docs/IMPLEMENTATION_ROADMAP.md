# Implementation roadmap

Each slice includes database, API, screens and tests, and is finished before the next begins.

**Phase 1: foundation and website.** Built and tested locally. Deployment is waiting for the owner.

**Phase 2: run one restaurant**

1. Import from MySQL, new sign-in, restaurant setup, menu with CSV/Excel import
2. Floors, tables, opaque QR codes and table sessions
3. Orders with event history, kitchen tickets and live kitchen display
4. Cashier POS: bills, GST, discounts, payments, splits
5. Printing: 58 mm and 80 mm, KOT, duplicate marking
6. Offline cashier billing

Slices 1 to 5 must run a full service in a test restaurant before any real restaurant moves.

**Phase 3: control.** Stock ledger, recipes, purchases, shifts, expenses, staff PINs, owner reports.

**Phase 4: growth.** Subscriptions and entitlements, platform admin, CRM, loyalty, WhatsApp, restaurant websites.

**Phase 5: scale.** Delivery apps, multi-outlet reports, forecasting, optional AI summaries.

## Failure cases to test in Phase 2

| Case | Expected result |
|---|---|
| Place Order clicked twice | One order |
| Internet drops during billing | Bill is kept and shown as unsent |
| Two waiters edit one table | The second sees the change and retries |
| Kitchen screen returns after 5 minutes | It receives every missed ticket |
| Payment webhook repeats | One payment |
| Price changes during an order | The order keeps its price |
| Printer runs out of paper | Job shows as unconfirmed; reprint is marked duplicate |
| Browser closes before sync | The queue survives and sends later |
| Server restarts mid-order | Saved completely or not at all |
| Subscription expires during service | Open bills can still be finished |

## Outside help needed

- **Accountant:** GST rates, invoice fields, numbering, offline series, round-off, service charge
- **Lawyer:** privacy policy and terms
- **Swiggy, Zomato, WhatsApp:** partner or business approval
- **Load testing:** no restaurant capacity can be promised before it is measured
