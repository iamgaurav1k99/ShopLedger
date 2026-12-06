# ShopLedger — Kirana & Wholesale Billing, Khata & GST Workspace

ShopLedger is an Express + Node.js POS billing, Khata credit ledger, inventory control, and GST invoicing system for Corner Shop Kirana & Wholesale (Pune).

## Architecture & Documentation
- Agent instructions: [`AGENTS.md`](AGENTS.md)
- System & order-flow diagram: [`docs/architecture.svg`](docs/architecture.svg)
- Strictly scoped workshop ticket fixes are also preserved on branch `workshop/tickets-only`.

## What Was Fixed (Tickets 1–3)
1. **Ticket 1 — Invoice & GST Alignment (`lib/invoice.js`)**: Reuses `lib/pricing.js` and `lib/coupons.js` so printable GST tax invoices apply per-line HSN GST slabs (5%, 12%, 18%) on post-discount taxable value and honor pre-tax coupon caps (`maxDiscount`), achieving 8/8 invoice-to-ledger reconciliation.
2. **Ticket 2 — Order History & Khata Settlements (`lib/dates.js`, `lib/orders.js`, `lib/ledger.js`, `routes/customers.js`)**: Normalizes `DD/MM/YYYY` and `YYYY-MM-DD` to sortable ISO `YYYY-MM-DD` keys for chronological sorting and date-range filters; validates and parses numeric settlement amounts so string payloads cannot concatenate onto customer balances.
3. **Ticket 3 — Sellable Stock Boundary & Cancellation Restore (`lib/inventory.js`, `lib/orders.js`)**: Allows purchasing the exact last sellable unit (`qty <= sellable`) with cumulative line-item checks, and updates `inventory.release` to read `items[i].id` and restore cancelled quantities back to physical `stock`.

## Unique Workspace Upgrade (Medico-Inspired UI)
- **Operations Overview (`#overview`)**: Dark-teal sidebar shell, KPI cards, live operational work queues (Pending Dispatch, Khata Dues, Low/Depleted Stock), Payment Channel & HSN GST slab breakdown charts, and audit log feed.
- **POS & New Bill (`#new`)**: Sellable stock guardrails, Khata credit headroom hint, promo eligibility feedback, and live CGST + SGST preview.
- **Billing & Orders (`#orders`)**: Chronological register, modal order & HSN breakdown inspector, custom-reason cancellation modal, and RFC-4180 CSV export.
- **Customer Khata (`#khata`)**: Credit utilization meters and tabbed **Khata Account Statement** dialog (Overview, Billed Orders, Settlement Receipts).
- **Inventory & GST Audit (`#audit`)**: Ledger vs. Invoice reconciliation table, **GSTR-1 Ready HSN Summary**, CSV export, and warehouse reservation matrix.

## Commands
```bash
npm install
npm start       # http://localhost:3000
node --test     # Runs in-memory unit & integration tests (never mutates data/db.json)
```
