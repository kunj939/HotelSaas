# Progress

Read this first when resuming. Last updated 2026-12-27.

## State

**Phases 1 to 3 and parts of 4 and 5 are built and tested on a local machine. The code is on the `platform` branch. The website is live at https://tablebloom.in on Vercel, with the API and a free database on Render. Both are free plans: move to paid ones before a real restaurant uses it. A push to `platform` publishes the website; the API is deployed by hand in Render.** The PHP app was removed from this working folder on 2026-12-26 at the owner's request. The domain left it on 2026-12-26; its files stay on Hostinger and in Git at commit `24c0b48`. The owner has decided to retire it and confirmed that no real restaurant uses it, so no data or QR codes are carried over.

**Leave the domain's MX and TXT records at Hostinger alone: email depends on them.** The old `main` branch still holds the PHP app.

| Part | State |
|---|---|
| Website, pricing, help, sandbox, demo booking | Done |
| Sign-in, eight roles, tenant isolation | Done |
| Menu with sizes, add-ons, sold-out and CSV import | Done |
| Tables, floors, printable QR cards | Done |
| Guest menu: order, track, call staff, feedback | Done |
| Staff orders, move and merge, takeaway, delivery | Done |
| Kitchen screen by station | Done |
| Service Pulse: the owner's first screen, with today's money, floor plan, action center and insights. In every plan; margins need Premium | Done. The floor plan groups tables by area; tables cannot be dragged. Failed prints are not shown, because a browser does not report them |
| Launchpad: profile, menu import, review, three designs, table codes, practice order, go live. In every plan; the public website needs Growth | Built and tested on the branch `feature/service-pulse`, not deployed. Reading photos and PDFs was tested against a stand-in for the AI service, **never against the real one**. It is off until a key is set |
| Bills: GST split, discount, split payment, cancel, reprint | Done |
| 58 mm and 80 mm slips through the browser | Done; **not tried on a real printer** |
| Stock, recipes, expenses, customers, reports with CSV | Done |
| Offline takeaway billing, sent once when the connection returns | Done; tested in Chrome only |
| Suppliers, supplier bills and balances | Done |
| Loyalty points, WhatsApp bill sharing, restaurant website | Done |
| Several outlets, profit by dish, forecast, insights | Done |
| Plan payments through PayU, or by UPI with a reference; the team approves in `/admin` | Built and tested against a stand-in for PayU. Needs the PayU key and salt; no real or PayU test payment made yet. Autopay is not built |
| Online order link for pickup and delivery, `/order/<address>`, accepted by staff on Tables | Done. Guests pay at pickup or on delivery |
| Bell for guest calls and orders on every staff screen; repeats until answered; on by default | Done. A browser needs one tap on the page before it can play sound |
| A table code asks for name and mobile before ordering; the first guest is filled in on the bill. The number is not verified by OTP | Done |
| Feedback QR code for each table, `/f/<code>`: one answer per visit, seen under Customers | Done |
| Demo restaurant for showing to owners: `/admin`, Restaurants, Demo restaurant | Done. Sample data, new password each time |
| Send a bill to the guest's mobile: one click, or through the cashier's own WhatsApp | One click is off until a Meta bill template is set up on Render; no real message sent yet. The other way works now |
| WhatsApp alert for demo requests | Built and tested against a stand-in for Meta. Off until set up on Render; no real message sent yet |
| Team screen `/admin`: add restaurants, reset owner passwords, demo requests | Done |
| `/admin`, Prices: monthly and yearly price of each plan, used by the website and for new payments | Done |
| `/admin`, Subscriptions: plan, status, end date and agreed price of every outlet | Done |
| Every new restaurant or outlet gets 7 days free (`TRIAL_DAYS`); time bought at the start runs after them. Trials that began earlier keep their end date | Done. When a trial ends nothing stops; the team calls, as for any plan |
| Owners see the days left in a trial, or in the last week of a paid plan, on Pulse and Settings, with a link to `/buy` | Done. Dates are counted in India time |
| Sign-in and the payment page wait up to 90 seconds for a sleeping server and say so | Done. The real fix is a paid Render plan, which does not sleep |
| Features are locked by plan, on the server and on screen | Done. A smaller plan hides features but deletes nothing. When a plan ends or is cancelled, the restaurant keeps working with the same features; the team calls to renew |
| Password change for everyone; managers can reset staff | Done |
| Staff: create a login and share it, see one person's orders, bills and cancellations for a day, and open their screens without their password. Actions there are saved in the owner's or manager's own name | Built on the branch `feature/service-pulse`, not deployed. Deploy the API before the website |
| `render.yaml`, `Dockerfile`, `docker-compose.yml` | Written, **not run** |

## Last test run

| Check | Result |
|---|---|
| API tests on real PostgreSQL | 101 of 101 pass |
| Website logic | 12 of 12 pass |
| Browser checks in Chrome | 35 of 35 pass |
| Type check and builds | Pass |

| Lighthouse, home page on a phone, five local runs | 98 to 100 for performance; 100 for accessibility, best practices and SEO |

Lighthouse ran against a local build, so the live site may score differently. Not measured: load, screen-reader use, Safari and Firefox.

## Website redesign

Live since 2026-12-26. It changed the public website, the shared fonts and colours, and the browser tests. The API, database, prices and addresses are unchanged. Colours and type live in `apps/web/src/app/globals.css`; the sample order in the hero and the sandbox share `src/lib/sim.ts`. Photo sources are in `MEDIA.md`.

## Database migrations

`0001_foundation.sql`, `0002_operations.sql`, `0003_growth.sql`, `0004_plan_payments.sql`, `0005_online_orders.sql`, `0006_yearly_prices.sql`, `0007_service_pulse.sql` and `0008_launchpad.sql`, each with a script in `rollback/`. Roll back in reverse order. 0008 deletes designs, pictures and menu drafts, and voids open practice visits; 0007 only removes two indexes; 0006 sets a year back to twelve months; 0005 turns off online order links; 0004 deletes the plan payment records; 0003 deletes suppliers, points and website text; 0002 deletes all orders, bills and stock. Take a backup first.

## Not built

Shown as "Coming later" on the pricing page:

- **Delivery integrations:** need partner approval from Swiggy and Zomato.
- **Priority support:** needs people and promised hours, not code.

Also missing: restaurants signing up by themselves, "forgot password" by email, plan limits, automatic renewal, table sessions or PIN, cash shifts.

## Decisions waiting for the owner

1. Support phone for the website. The email is set: support@tablebloom.in.
2. Legal review of the draft privacy policy and terms; accountant's review of GST, the bill format, points as a discount, and offline numbers (a bill printed offline shows a temporary number and gets its final one later).
3. Approval to push the code and deploy a demo to Render and Vercel.

## Known limits

- Without internet, only new takeaway bills work, on a device that was already signed in. Table orders, open table bills, points and kitchen screens wait for the connection.
- Unsent offline bills exist only in that browser. Clearing its data deletes them.
- WhatsApp opens with the bill written out and the cashier presses send. Nothing is sent automatically.
- Insights use fixed rules, not AI, so they are named "Business insights".
- The forecast is an average of past weekdays. Its accuracy has not been measured.
- UPI and card payments from guests are recorded, not collected. Plan payments go to TableBloom's PayU account or UPI ID.
- An outlet can store 80 MB of pictures. Pictures are not copied to a new outlet.
- One GST rate per outlet and one recipe per dish.
- A table's QR code works until it is replaced, so a guest who has left could still send an order. Staff must accept each one.
- The live domain must not move until the checklist in `DEPLOYMENT.md` is complete.

## Next

Deploy to a test address, then plan limits and renewals.

## Working on this machine

Git, Docker, PHP and PostgreSQL are not installed. Tests download their own PostgreSQL through `embedded-postgres`. The repository is inside OneDrive, so install and test in a copy outside it.

`npm run local` creates the sample restaurant. Sign in as `admin@bloom.test` for the team screen, or as `owner@bloom.test`, `manager@`, `cashier@`, `captain@` or `chef@bloom.test` with `bloom-demo-1234`. It includes four weeks of made-up past bills, numbered `SAMPLE/…`. The command that creates it refuses to run in production.
