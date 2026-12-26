# Feature matrix

"Existing app" is the PHP app restaurants use today. "Platform" is the new code in `platform/`.

| Feature | Restaurant problem | Existing app | To build | Priority | Plan | Depends on | Done when | Platform status |
|---|---|---|---|---|---|---|---|---|
| Website, pricing, demo booking | Owners cannot evaluate the product | Sign-in card only | Site, sandbox, leads | P1 | All | None | A lead reaches the database | Built, not deployed |
| Tenancy and roles | Staff see too much | Owner and staff | Eight roles, outlet limits | P1 | Basic | None | Cross-tenant tests pass | Built |
| Menu | Prices go out of date | Yes | Port, CSV/Excel import | P1 | Basic | Tenancy | Import reports each bad row | Built; CSV import, no Excel files or dish photos |
| Tables and floors | Unclear table status | Open table bills | Floors, transfer, merge | P1 | Basic | Menu | Two waiters cannot overwrite each other | Built |
| QR ordering | Waiting to order | Yes | Port, sessions, table PIN | P1 | Basic | Tables | A copied QR cannot order after the session ends | Built; no table session or PIN yet |
| POS billing | Slow counter | Table bills, one tax rate | Bill numbers, GST split, discounts, payment modes, splits | P1 | Basic | Menu, tables | A repeated payment is recorded once | Built; one tax rate per outlet, no part payment |
| KOT and kitchen display | Missed orders | No | Stations, live tickets, recovery | P1 | Basic | Orders | A screen offline for 5 minutes misses nothing | Built |
| Printing | Wrong or missing slips | 80 mm and A4 bills | 58 mm, KOT, job log | P1 | Basic | POS | A retry is marked as a duplicate | Built through the browser; no job log |
| Offline POS | Internet drops | No | Local queue and sync | P1 | Basic | POS | A restart loses no bill | Built for takeaway bills |
| Inventory and recipes | Wastage | No | Stock ledger, recipes, purchases | P2 | Basic / Growth | Menu, KOT | A cancellation adds a reversing entry | Built, with suppliers; one recipe per dish |
| Shifts and expenses | Cash differences | No | Opening and closing cash | P2 | Basic / Growth | POS | Expected cash matches the entries | Expenses built; shifts not started |
| CRM and loyalty | Few repeat visits | Name and phone on orders | Profiles, points, consent | P3 | Growth | POS | No message without consent | Built: customers, feedback, points; no campaigns |
| Subscriptions | Manual renewals | PayU and UPI | Plans, grace period | P3 | All | Tenancy | Expiry never stops an open bill | Plans built |
| Delivery apps | Re-typing orders | No | Partner connections | P4 | Growth | POS, approval | Tested with a partner account | Not started; needs partner approval |
| Multi-outlet reports | No overview | Combined order list | Comparisons | P4 | Premium | Reports | Totals equal each outlet's | Built |

## Petpooja, from its public pages

Read on 2026-12-26: [home](https://www.petpooja.com/), [POS](https://www.petpooja.com/poss), [pricing](https://www.petpooja.com/poss/pricing). Check again before any public comparison.

| Topic | What the pages say |
|---|---|
| Base plan | ₹12,000 before tax. **The billing period is not stated.** Prices are "indicative and subject to change" |
| Base includes | Billing, inventory, menu, reports, delivery-app integrations, unlimited users and terminals, online setup and support |
| Operations add-on | ₹20,000 or ₹30,000. Lists captain app, tokens, QR ordering, kitchen display and Tally |
| Marketing add-on | ₹10,000, ₹20,000 or ₹30,000. Lists CRM, loyalty, feedback, e-bill and WhatsApp credits |
| Outlet types | Ten, from fine dining to large chains |
| Demo form | Name, email, phone, city, PIN code, restaurant name, role |

**What this means for TableBloom**

- Basic is ₹9,999 a year since 2026-12-26. If ₹12,000 is an annual price, Basic is about ₹2,000 lower, which alone will not win customers.
- QR ordering and kitchen display are in Petpooja's add-on and in TableBloom Basic. This is the clearest difference.
- Petpooja's base plan lists delivery-app integrations; TableBloom has none. Expect this question in demos.
