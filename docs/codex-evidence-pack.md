# ShopLedger — Lifecycle & Engineering Evidence Pack

- **Project:** ShopLedger — GST Billing, Khata Ledger & Medico-Inspired Operations Workspace
- **Repository:** https://github.com/iamgaurav1k99/ShopLedger
- **Branches:**
  - `main`: Full workspace (docs, architecture diagram, `AGENTS.md`, test suite, Ticket 1–3 fixes, and Medico-inspired billing UI)
  - `workshop/tickets-only`: Strictly scoped Ticket 1–3 fixes + `AGENTS.md` + `docs/architecture.svg` + `test/`

---

## 1. Lifecycle Coverage Across Stages

| Stage | Deliverable / Artifact | Verification / Outcome |
|---|---|---|
| **1. Understand & Map** | Codebase read-only audit of `server.js`, `config.js`, `routes/*`, `lib/*`, `data/db.json` | Traced checkout (`POST /api/orders`), invoice rendering (`GET /orders/:id/invoice`), Khata credit (`POST /api/customers/:id/settle`), and cancellation (`POST /api/orders/:id/cancel`). |
| **2. Standing Rules** | [`AGENTS.md`](../AGENTS.md) | 42-line agent instruction sheet covering stack, module map, commands (`npm start`, `node --test`), in-memory test isolation rule, and allowed ticket scopes. |
| **3. System Architecture** | [`docs/architecture.svg`](architecture.svg) | 1200×800 hand-written SVG mapping browser UI, Express routers, domain modules, `config.js`, `data/db.json`, the 7-step order flow, and ticket module highlights. |
| **4. Characterization Tests** | Commit `277cb67` (`test/invoice.test.js`, `test/orders-ledger.test.js`, `test/inventory.test.js`) | 16 characterization tests (`node:test` + `node:assert/strict`) pinned existing buggy behavior in memory before touching production code. |
| **5. Bug Reproduction (Temp Copy)** | Isolated temp server (`PORT=3199`, `data/db.json` untouched) | Reproduced 7/8 GST invoice mismatches (`Δ 612.01`), lexicographical `DD/MM/YYYY` sort/filter errors, Meera `"500"` string concatenation (`1200500` / `-1198067.99`), last-unit `DRY-001` rejection, and `#1007` non-restoring cancellation. |
| **6. Scoped Fixes (Tickets 1–3)** | Commits `5cbfa2e`, `007b7ce`, `75f7931` | Minimal fixes in `lib/invoice.js`, `lib/dates.js`, `lib/orders.js`, `lib/ledger.js`, `routes/customers.js`, and `lib/inventory.js`. |
| **7. UI Craft & Differentiation** | Commit `72e8fa3` (`public/index.html`, `public/css/style.css`, `public/js/app.js`, `README.md`) | Medico-inspired `#142d38` / `#167d8d` workspace shell, Operations Overview queues, Khata Account Statement 3-tab modal, GSTR-1 HSN summary, order inspection modal, and CSV exports. |
| **8. Automated & Live Verification** | `node --test` + temp-copy `PORT=3198` API/UI run | 16/16 unit + in-memory HTTP integration tests passing; `8/8` GST invoices balanced (`Δ 0`); `data/db.json` SHA-256 unchanged. |

---

## 2. Ticket-by-Ticket Root Cause, Fix & Evidence

### Ticket 1 — Invoice & GST Mismatch (`lib/invoice.js`)
- **Root Cause:** `computeInvoiceFigures` ignored item `hsn` slabs (falling back to 18% `defaultRate`), taxed gross amounts before discount, ignored coupon `maxDiscount` caps, and deducted percentage coupons post-tax.
- **Fix:** Delegated invoice calculation to `pricing.computeTotals(items, coupons.normalizeCode(order.coupon))` and updated `render` to show `Taxable Value` and `CGST + SGST`.
- **Verified Result:** `GET /api/reports/gst-reconciliation` moved from `7/8` mismatched (`Δ ₹612.01`) to **`8/8` matched (`0` mismatches, `Δ ₹0.00`)**; `GET /orders/1002/invoice` renders cleanly with no reconciliation mismatch banner.

### Ticket 2 — Order History & Khata Settlements (`lib/dates.js`, `lib/orders.js`, `lib/ledger.js`, `routes/customers.js`)
- **Root Cause:** `dates.normalizeDateKey` converted `YYYY-MM-DD` to `DD/MM/YYYY`, breaking lexicographical sorting and date-range filters; `ledger.recordSettlement` concatenated string payloads (`"500"`) onto `c.totalSettled`.
- **Fix:** Normalized `DD/MM/YYYY` and `YYYY-MM-DD` to sortable `YYYY-MM-DD`, updated `getFiscalYear` and `orders.list` chronological sorting (with `id` tie-breaker), and added strict `parsePositiveAmount` validation rejecting booleans, empty strings, `NaN`, `Infinity`, and `<= 0`.
- **Verified Result:** Orders sort `#1008 → #1001` newest first; `from=2022-01-01&to=2022-02-28` returns `#1006..#1002`; settling `"500"` for Meera Joshi updates `totalSettled` to `1700` and `balance` to `732.01`.

### Ticket 3 — Stock Boundary & Order Cancellation (`lib/inventory.js`, `lib/orders.js`)
- **Root Cause:** `inventory.check` used `>=` instead of `>`, blocking the last sellable unit; `inventory.release` looked up `items[i].productId` (orders store `id`) and decremented `p.reserved` instead of restoring `p.stock`.
- **Fix:** Aggregated requested quantities per product ID in `inventory.check` (`totalsById[p.id] > sellable`) and updated `inventory.release` to resolve `id` (with `productId` fallback) and add cancelled quantities back to `p.stock`.
- **Verified Result:** Buying the last sellable unit of `DRY-001` (`qty: 1`) and `SPC-001` (`stock: 4, reserved: 3, qty: 1`) succeeds; cancelling `#1007` restores `DRY-001` and `OIL-001` stock once and rejects repeat cancellations.

---

## 3. Data Integrity & Verification Snapshot

- **`data/db.json` SHA-256 (unchanged baseline):**
  `5EB8A81A552CA87E4D0A1A5C78AE0312AF93E45CB70F490470A761460C141B09`
- **Test suite (`node --test`):** 16 / 16 passing (`test/invoice.test.js`, `test/orders-ledger.test.js`, `test/inventory.test.js`, `test/integration.test.js`)
- **Git commit history (`git log --oneline`):**
  - `b6ad6bc` `chore: import ShopLedger v0.8.4 baseline`
  - `3739897` `docs: add AGENTS.md and architecture diagram`
  - `277cb67` `test: add characterization tests for tickets 1-3`
  - `5cbfa2e` `fix(invoice): align GST slabs and capped coupons with pricing engine`
  - `007b7ce` `fix(orders,ledger): chronological date sort/filter and numeric khata settlement`
  - `75f7931` `fix(inventory,orders): allow last sellable unit and restore stock on cancel`
  - `72e8fa3` `feat(ui): build Medico-inspired billing workspace, Khata statement modal, HSN summary, and CSV export`
