# Current system: audit of the existing app

The files named here were removed from the working folder. See them in Git at commit `24c0b48`.

Audited 2026-12-26 from the `main` branch (commit `24c0b48`). This is a source review; the PHP API was not run against a database.

## What is live

`https://tablebloom.in` runs on **Hostinger** (response headers `platform: hostinger`, `Server: hcdn`), not Vercel or Render. Its page loads the same asset versions as `main`.

| Part | Technology | Where |
|---|---|---|
| Frontend | One-page app in plain JavaScript | `public/index.html`, `public/assets/*.js` |
| API | PHP 8.2+, one route file | `public/api/index.php` |
| Database | MySQL / MariaDB | `database/schema.sql`, `database/migrations/` |
| Photos | Local disk | `public/uploads/` |
| Subscriptions | PayU and manual UPI approval | `public/api/payu.php` |

## How it works

- **Sign-in:** PHP session cookie, CSRF header, bcrypt passwords. Roles: `super`, `admin` (onboarding agent), `owner`, `staff`. There is no screen to create `staff`.
- **Onboarding:** a super admin or agent creates the restaurant and owner login. Ordering stays paused until the first payment.
- **QR:** `/r/<slug>`, optionally `?table=N`. Older codes use `index.html#/r/<slug>`. Modes: common, per table, counter.
- **Orders:** priced on the server, protected by a client request ID, and given a daily token number.
- **Table bills:** one open bill per table; line prices are copied into each order.

## What to keep

Server-side pricing, duplicate-order protection, one open bill per table, price snapshots, tenant filters on owner queries, and PayU verification before a subscription is extended.

## Problems found

| # | Severity | Finding | Where |
|---|---|---|---|
| 1 | High at cutover | Login and order limits use `REMOTE_ADDR`. Behind Vercel many visitors can share one address, so 8 failed logins or 30 orders in 10 minutes could block everyone. | `index.php` `iphash()` |
| 2 | Medium | `public/token` returns any order's items and total for a restaurant, date and token. Tokens run 1, 2, 3, so a visitor can read a restaurant's daily orders and sales. | `order_tracking.php` |
| 3 | Medium | Changing or resetting an owner password does not end that owner's other sessions. | `owner/password`, `admin/password` |
| 4 | Medium | Owners can permanently delete served orders, which removes the lines behind closed bills. | `owner/orders/delete-old` |
| 5 | Medium | A QR code works from anywhere, at any time. Staff acceptance is the only check. | `public/order` |
| 6 | Medium | Shared subscriptions are worked out from `audit_logs` rows. Removing a log row would change billing. | `payu.php` `billingRestaurantId()` |
| 7 | Medium | Listing orders runs one extra query per order, up to 250, every time the dashboard polls. | `owner/orders`, `orderRow()` |
| 8 | Low | Money is calculated with floating-point numbers. | `priceCart()`, `billFor()` |
| 9 | Low | One restaurant's phone, email and address are written into the source. | `index.php`, `admin/restaurants/create` |
| 10 | Low | Fees disagree between documents and code (setup fee ₹500 or ₹350; extra outlet ₹200 or ₹250). | `HOSTINGER_DEPLOY.md`, `payu.php` |

Missing for a full POS: bill numbers, payment modes, discounts, split bills, CGST/SGST, kitchen tickets, stock, shifts, usable staff roles and offline billing.

**Duplicated logic:** phone clean-up is repeated in four places, and the table and order bill builders overlap.

## Tests

Three of the eight JavaScript tests pass. The other five stop because the `playwright` package is not installed; that says nothing about the app. The PHP tests were not run. No test covers the API with a real database.

## Settings

`public/api/config.local.php` holds the database login, `app_url`, `app_secret`, `install_key` and PayU keys. It is not in Git.

## Fit with Vercel and Render

PHP does not run natively on either, uploads need durable storage, and Render's managed database is PostgreSQL rather than MySQL. This is why the new platform is separate code.
