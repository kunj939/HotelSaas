# Architecture

## Decision

On 2026-12-26 the owner chose Vercel and Render and allowed any technology. The new platform is TypeScript throughout, in `platform/`. The PHP app is being retired; nothing here depends on it.

```
Browser ── Vercel (Next.js)
             ├─ /, /pricing, /products/*      static pages
             └─ /v1/*                         → Render API → PostgreSQL
```

| Choice | Reason |
|---|---|
| Next.js, static marketing pages | Pages load even when the API is asleep or down |
| Fastify, one service | Small, typed and cheap to run; a modular monolith needs no more |
| Plain SQL with `pg` | Row-level security, locks and constraints stay visible |
| Shared package | Plan features and form rules are defined once for website and API |
| Prices in the `plans` table | The team changes them in `/admin`. Website pages keep their last good prices when the API is asleep |
| `/v1` through Vercel | The sign-in cookie is first-party |

NestJS was considered. Its structure costs more than it returns at this size.

## Layout

| Path | Contents |
|---|---|
| `platform/packages/shared` | Plans, features, form validation |
| `platform/apps/api` | API, migrations, command-line tasks |
| `platform/apps/web` | Website, sandbox, restaurant app (`/app`), team screen (`/admin`) and guest menu (`/t/<code>`) |
| `platform/e2e` | Full-stack browser check |

In `apps/api/src`: `setup.ts` holds menu, tables, staff and settings; `service.ts` holds orders, kitchen, bills and guest QR; `office.ts` holds reports, stock, expenses and customers. `growth.ts` holds suppliers, loyalty, websites, outlets, profit, forecast and insights. `pulse.ts` holds the day's figures for Service Pulse; its rules for states, alerts and explanations are in `apps/web/src/lib/pulse.ts`. `launchpad.ts` holds setup: profile, menu drafts, pictures, designs, practice orders and going live; `extract.ts` is the only file that talks to the menu-reading AI. `admin.ts` is for TableBloom's own team, and `plans.ts` for plan prices and subscriptions. `http.ts` checks membership and permission for all of them.

## Rules

1. Money is integer paise.
2. The server decides prices, tax and discounts.
3. Every tenant query runs inside `scoped()`, which turns on row-level security for that transaction.
4. Another tenant's record returns 404, not 403.
5. API instances keep no state. Sessions and rate limits are in PostgreSQL.
6. A feature is marked `live: true` in `packages/shared/src/plans.ts` or `apps/web/src/lib/site.ts` only after it ships.
7. A route for a paid feature names it as the last argument of `on(...)`. Orders, the kitchen and bills are in every plan and never depend on payment.

## Live screens

Screens ask `GET /live?since=<version>` every two seconds. If anything changed they receive the complete current state, so a screen that was offline cannot miss a ticket. Server-Sent Events could reduce requests later. After a failure a screen asks again after 4, 8 and then every 10 seconds, and at once when the browser comes back online or the page is looked at again. Service Pulse shows "Live", "Out of date" (no answer for 15 seconds) or "Offline" from the time of the last answer. `menu` in the answer changes with the menu, so other devices load it again.

## Offline billing

`public/sw.js` stores the app's files so `/app` opens without internet; it never stores API answers. The menu and settings are kept in the browser. An offline bill is saved in local storage with an operation ID, printed with a temporary number, and sent to `POST /offline-bills`, which stores it once and gives the final number. The server accepts the price the guest paid and records an audit entry if it differs from the menu.

## Launchpad

- **Drafts.** Files and dishes wait in `menu_imports` and `menu_import_files`. Nothing reaches the menu until the owner publishes, and the server refuses while a dish still has a problem. The rules are in `packages/shared/src/launch.ts`, used by both sides.
- **Reading.** A file is saved first and read after the answer is sent, so the screen can be closed. The highest possible cost is reserved before each call and corrected afterwards. A file left half-read by a restart can be tried again.
- **Never guessed.** A price or type the menu does not show stays empty. Printed tax notes are shown to the owner, not applied.
- **Pictures** are in PostgreSQL, because the disk on Render is temporary. Uploads are checked by their contents, not their name. Menu files can be opened only by that restaurant's managers and are deleted on publish; logos and food photos are public.
- **One design source.** `components/RestaurantLook.tsx` draws the website, the guest menu and the preview.
- **Practice orders** are normal visits marked `practice`. They make no bill, sale, customer, points or stock change.

## Still planned

- **Files:** S3-compatible storage behind a small interface, once pictures make the database large.
