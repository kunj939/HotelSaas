# Deployment

Nothing in `platform/` has been deployed. Provider plans and prices change; check them before you choose.

## Run locally

Needs Node 22 or newer.

```
cd platform
npm install
npm run dev:web          # website at http://localhost:3000
docker compose up        # API and database at http://localhost:4000
```

Full check (needs Chrome, not Docker). Set the variable first, in PowerShell:

```
$env:API_ORIGIN='http://127.0.0.1:4100'
npm run build:api; npm run build:web; npm test; npm run e2e
```

If the project is in OneDrive, keep it outside the synced folder: `node_modules` holds thousands of files.

## Demo deployment

**1. Render:** New > Blueprint, choose this repository, set the path to `platform/render.yaml`. Set `WEB_ORIGINS` to `https://tablebloom.in,https://www.tablebloom.in`, and add the Vercel address once you know it. Free services sleep when idle, and free databases are time-limited, so use demo data only.

**2. Vercel:** import the repository with Root Directory `platform/apps/web`. Set:

| Variable | Value |
|---|---|
| `API_ORIGIN` | The Render API address |
| `NEXT_PUBLIC_SITE_URL` | `https://tablebloom.in` |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | `support@tablebloom.in` (also the default) |

**3. Check:** open `/ready` on the API, send a demo request, then create your admin login from a trusted computer using the database's external address:

```
ADMIN_EMAIL=.. ADMIN_NAME=.. ADMIN_PASSWORD=.. DATABASE_URL=.. DATABASE_SSL=true node apps/api/dist/cli.js create-admin
```

Sign in at `/login` with it. It opens `/admin`, where you add restaurants.

**4. Confirm the caller address.** Requests pass through Vercel and then Render. Check that two people on different networks get separate rate limits. If not, adjust `TRUST_PROXY_HOPS`; never trust more proxies than there are.

## Before pointing tablebloom.in at Vercel

The new site replaces the PHP app; the two do not run together. Test on the free Vercel address first.

- [ ] The PHP files and the MySQL database are backed up and kept somewhere private, not in Git.
- [ ] On the test address: add a restaurant, change its password, scan a printed QR code with a phone, take an order, print a bill.
- [ ] The plans under "Commercial production" are in place.
- [ ] Privacy policy and terms are reviewed.
- [ ] The old DNS values are written down. Change only the website records; **leave the MX records alone or email stops**.
- [ ] `WEB_ORIGINS` on Render includes `https://tablebloom.in` and `https://www.tablebloom.in`.
- [ ] QR cards are printed again from the final address.

**Undo:** restore the old DNS values. Keep the PHP app on Hostinger until the new site has run well for some days.

## Commercial production

- Vercel plan that permits commercial use
- Always-on Render service
- Paid PostgreSQL with backups, and a restore you have tested
- Error monitoring and an uptime check on `/ready`

Changing plans needs no code change. To undo a release, redeploy the previous one in Vercel or Render. Migrations should stay compatible with the previous release; the `rollback/` scripts delete data and need a backup first.
