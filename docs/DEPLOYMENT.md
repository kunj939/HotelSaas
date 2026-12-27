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

## Demo restaurant

Set `DEMO_PASSWORD` on Render (10 characters or more, never in Git) and deploy. The API makes Bloom Bistro with sample data if there is no demo yet. Sign in with `owner@`, `manager@`, `cashier@`, `captain@` or `chef@demo.tablebloom.in`. These are sign-in names, not mailboxes. To start again with fresh data and a new password, open `/admin`, Restaurants, Demo restaurant.

## Taking plan payments

Deploy the API on Render first (it adds two tables), then the website. Until a method is set up, the payment page asks visitors to book a demo.

**PayU:**

1. On Render, under the API's Environment, set `PAYU_KEY` and `PAYU_SALT` from the PayU dashboard. The old site kept them in `public/api/config.local.php` on Hostinger. Never put them in Git or in Vercel.
2. Leave `PAYU_MODE` as `test` with PayU's test key first, and make one payment. `/admin` marks it as a test and it cannot start a plan.
3. Set the live key and salt with `PAYU_MODE=live`.
4. If the account is in another business name, set `PAYU_MERCHANT_NAME`. If it also serves another website, ask PayU to allow `tablebloom.in`, and do not replace that website's webhook.
5. Otherwise add this webhook in the PayU dashboard for success and failure: `https://tablebloom.in/v1/payu/return?webhook=1`. It records payments when a buyer closes the browser early. Without it, use "Check with PayU" in `/admin`.

**UPI without PayU:** sign in to `/admin`, open Payments and save your UPI ID. Approve a payment only after you see its reference and amount in your bank account.

## Reading menus in Launchpad

Optional. Without a key, restaurants can still import a CSV file or type their menu.

1. Create an API key at platform.claude.com, in an account with a payment method. The service is paid by use.
2. The default model, `claude-opus-5-6`, needs an account that allows 30 days of data retention. If yours does not, set `MENU_AI_MODEL` to `claude-opus-5-5`.
3. On Render set `ANTHROPIC_API_KEY` and deploy. Never put it in Git or in Vercel.
4. Import one real menu photo and one PDF, and compare every price with the original before offering it to restaurants.

`MENU_AI_FILES_PER_DAY` (20) limits each outlet and `MENU_AI_MONTHLY_USD` (20) limits all restaurants together. When a limit is reached, reading stops and the restaurant is told to use CSV or type. Clear the key to turn it off. The shared demo restaurant never uses it.

## WhatsApp alert for demo requests

Optional. Each demo request can also be sent to one private WhatsApp number through Meta's Cloud API. The number is never sent to the website. Keep it out of this repository too: set it only on Render. Requests are always saved under `/admin`, even when an alert fails.

1. At developers.facebook.com create a Business app and add WhatsApp. Its API Setup page shows a test sending number and its **Phone number ID**. Add the receiving number there and confirm the code.
2. In WhatsApp Manager create a **Utility** template named `demo_request`, language English (`en`), with this body, and wait for approval:

   ```
   New TableBloom demo request.
   Restaurant: {{1}}
   Name: {{2}}
   Mobile: {{3}}
   City: {{4}}
   Type: {{5}}
   Outlets: {{6}}
   Preferred time: {{7}}
   Please call to confirm.
   ```
3. Create a system user token with `whatsapp_business_messaging`. The token on the API Setup page is only for a first try. Note when the token expires: alerts stop then.
4. On Render, under the API's Environment, set `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` and `DEMO_ALERT_TO`, then deploy the latest commit. `WHATSAPP_TEMPLATE` and `WHATSAPP_TEMPLATE_LANGUAGE` are needed only if yours differ from `demo_request` and `en`.
5. Send a demo request on the website. If nothing arrives, look for "demo alert was not sent" in the Render logs; it gives Meta's error code.

Meta may charge for template messages. Check its current price list. To turn alerts off, clear `DEMO_ALERT_TO`.

## Sending bills to guests in one click

Optional. It uses the same `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_ID` as the demo alert. Every restaurant's bills go out from TableBloom's number, and Meta may charge TableBloom for each one, so agree who pays before turning it on. A test sending number reaches only numbers registered with it; guests need a real business number.

1. In WhatsApp Manager create a **Utility** template named `guest_bill`, language English (`en`), and wait for approval:

   ```
   Thank you for visiting {{1}}.
   Bill {{2}}
   {{3}}
   Total: {{4}}
   This bill was sent by the restaurant.
   ```
2. On Render set `WHATSAPP_BILL_TEMPLATE` to `guest_bill` and deploy. Clear it to turn this off.

A bill can be sent 5 times an hour, and an outlet can send 500 a day. The shared demo restaurant never sends in one click. "Sent" means WhatsApp accepted the message, not that the guest has received it.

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
