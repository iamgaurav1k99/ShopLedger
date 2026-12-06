# AGENTS.md

## Stack
- Runtime: Node.js (>= 22, tested on v26.14.0), Express `^4.17.1`, `body-parser` `^1.19.0`.
- Frontend: Vanilla HTML/CSS/JS served statically from `public/`.
- Storage: Local JSON file `data/db.json` read/written synchronously via `lib/store.js`.
- Tests: Built-in `node:test` and `node:assert/strict` (no third-party test packages).

## Module Map
- `server.js`: Express entrypoint, mounts `/api` routers and `GET /orders/:id/invoice`.
- `config.js`: Shop metadata, `adminKey`, HSN GST slabs (`tax.hsnSlabs`), inventory & coupon rules.
- `routes/products.js`: `GET /api/products` and `GET /api/coupons`.
- `routes/orders.js`: `GET /api/orders`, `GET /api/orders/:id`, `POST /api/orders`, `POST /api/orders/:id/cancel`.
- `routes/customers.js`: `GET /api/customers` and `POST /api/customers/:id/settle`.
- `routes/reports.js`: `GET /api/reports/dashboard`, `GET /api/reports/gst-reconciliation`, `POST /api/pricing/preview`, `GET /api/admin/export`.
- `lib/coupons.js`: Coupon normalization, active lookup, validation, and discount math.
- `lib/dates.js`: `DD/MM/YYYY` formatting, date key normalization, and Indian fiscal year lookup.
- `lib/inventory.js`: Product lookup, `getSellableStock`, `check`, `reserve`, `release`, `summarize`.
- `lib/invoice.js`: Accountant invoice calculation (`computeInvoiceFigures`) and HTML view (`render`).
- `lib/ledger.js`: Customer listing, Khata credit debit/reversal, and `recordSettlement`.
- `lib/orders.js`: `add`, `get`, `cancel`, and `list` (search, status, date-range filtering, sorting).
- `lib/pricing.js`: Subtotal, coupon apportionment, per-line HSN GST slab calculation (`computeTotals`).
- `lib/reports.js`: Dashboard KPI aggregation and ledger-vs-invoice GST reconciliation.
- `lib/store.js`: Synchronous JSON read/write for `data/db.json` and audit log capping (100 entries).
- `lib/tax.js`: GST rate resolution (`gstRate` -> `hsnSlabs` -> `defaultRate`) and CGST/SGST split.

## Commands
- Install dependencies: `npm install` (avoid committing `package-lock.json`).
- Start server: `npm start` (runs `node server.js` on `PORT` or `3000`).
- Run tests: `node --test`

## Rules
1. Write characterization tests (`node:test`, `node:assert`) before changing behaviour.
2. Change only the module(s) a ticket allows; keep fixes minimal and focused.
3. Tests must use in-memory data only — never read or write `data/db.json`.
4. Add no npm dependencies; keep `data/db.json` and `package-lock.json` unchanged.
5. Reproduce bugs in a temporary copy outside this folder before verifying the fix.

## Tickets & Allowed Scopes
- Ticket 1 (Invoice & GST mismatch): `lib/invoice.js` (and `lib/tax.js` only if truly needed).
- Ticket 2 (Order history & Khata): `lib/orders.js` (`list` only), `lib/dates.js`, `lib/ledger.js`, `routes/customers.js`.
- Ticket 3 (Stock & cancellation): `lib/inventory.js`, `lib/orders.js` (`cancel` only).
