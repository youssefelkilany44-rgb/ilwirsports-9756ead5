# Spec037 Agent1 → Agents 2, 3, 4, 5 — backend integration contracts
Date: 2026-11-23 MYT. Branch: `fix/037-agent1-money-foundation-20261123` (draft/source-only). **No production installation, no live provider acceptance, no production write.**

## Agent 2 — authoritative order classification / workflow states (A15)
1. Merchandise means at least one legitimate `public.order_items` line; entitlement means `public.order_entitlements` row. **Neither** is inferred from an order total, checkout title, payment mode, or uploaded receipt. A free digital licence is merchandise but **is not a parcel**.
2. `order_items > 0` and `order_entitlements = 0` may be merchandise. Additional per-line `resolveProductCapabilities` + `commerceLineRequiresShipping` / `lineDelivery` determine whether it physically ships. A digital download/account unlock must never create packing or dispatch. Preorders use authoritative stock/preorder policy, not ad hoc stock=30.
3. `order_items = 0` and `order_entitlements > 0` is **competition entitlement-only**. It never enters physical packing, carrier labels, stock reservation, or shipped/delivered status merely to make the page look fulfilled. The historical Flex League `#62128B1B` must be verified with read-only order+item+entitlement evidence before an admin operation.
4. `order_items > 0` and `order_entitlements > 0` is **mixed**; never attribute the entire captured order total to merchandise. Quarantine ambiguous captured mixed orders for allocation/reconciliation rather than silently excluding their value.
5. `pending/pending_review/abandoned/failed/cancelled` cannot trigger paid-only fulfilment or net-sales recognition. A captured payment on a nonpayable state is a **reconciliation anomaly**, not zero. `paid -> packed -> shipped -> delivered` only after required physical-line and payment checks, with legal transitions enforced server-side.
6. Manual DuitNow/WhatsApp receipt upload is **review evidence**, not bank-verified settlement. Keep it `pending_review`; do not grant membership, boost or competition benefits or dispatch physical goods from OCR alone.
7. **No source-level changes in Agent2 admin routes from this branch**. Agent2 owns UI/order state acceptance and operator error messaging.

## Agent 3 — canonical pricing and bundle contract (A17 cart portion)
1. Use `resolveCommerceQuote(client, request, verifiedUserId)` and `calculateCommerceQuote`; the finalizer must check quote hash / variant price / eligibility against server-side catalogue. Do not calculate money from client UI labels.
2. Required quote order: authoritative variant+kind+capabilities; quantity and stock/preorder policy; membership tier/first-purchase claim; product/bundle discounts; member/welcome/promo; region and shipping; taxes; final grand total. All amounts in integer cents. `quote_hash` pins the exact snapshot.
3. Physical `delivery_method=shipping` lines may need postage; `download/account_unlock/event_access/none` lines do not. `shipping_country` lookup error or missing required configured rate must **fail closed**, not show an invented RM0. A genuine configured RM0 is different from a missing rate.
4. Bundle/free gifts must be listed as actual line items with correct quantity, taxable/discount basis and stock treatment; do not apply a first-purchase discount twice. Existing PR #175 preview parity source/test changes are included in Agent1 branch.
5. The canonical report stores discounted **order totals including shipping** separately from raw `order_items.quantity × unit_price_cents`. Product raw line value is not allocated captured revenue, and should be labeled `line_value_cents`.
6. No stock edits performed: Obsidian 30-variant stock stays as recorded (previously zero), pending owner inventory reconciliation/approval.

## Agent 4 — read-only MCP server service contracts (A17)
- `storeSalesReport(ctx, {from?,to?,group_by:'day'|'product'})` is admin/staff-guarded; calls one bounded `public.store_merchandise_sales_snapshot_v1(p_from,p_to)` with **service role** (never user JWT).
- On success: `statement_at`, `period_basis='order_created_at_half_open_cohort_current_ledger_snapshot'` (inclusive `from`, exclusive `to`; explicit offset-qualified timestamps only), `money_basis='captured_payment_ledger_confirmed_refunds_not_bank_payout'`, `truncated:false`.
- Currency totals: `{currency,orders,captured_gross_cents,confirmed_refunds_cents,revenue_cents}`; `revenue_cents = gross - confirmed refunds`. This is **local ledger reconciliation, NOT HitPay API/payout evidence**.
- By-day groups: `{key:MYT_day,currency,orders,units,revenue_cents}`. This is *order-created cohort as of statement*, NOT capture-date cash flow. Cancellations/late refunds can revise the historical cohort.
- By-product groups: `{key:variant_id,product_title,currency,orders,units,line_value_cents}`, **NO `revenue_cents` field on product groups** until captured revenue allocation is implemented. Never relabel pre-discount line value as earned revenue.
- Coverage metadata: `excluded_mixed_orders`, `excluded_entitlement_orders`, `excluded_unclassified_orders`, `excluded_unpaid_orders`; captured mixed, unknown-mode captured and nonpayable-state captured force a **failure**, not a zero. Unambiguous entitlement-only captured orders excluded from merchandise and belong in separate competition finance.
- Fail codes: `read_failed`, `report_incomplete`, `report_classification_unavailable`, `report_capture_unverified`, `invalid_input`; never display partial numbers on failures. A 5001-parent cap, per-order >100 child, >10000 total child, malformed response, missing capture, ambiguous refund or duplicate provider transaction reference is not a complete report.
- **PR #179 Agent4 MCP UI/adapter labels need updating to this response contract**. PR #175/#176/#178 unsafe intermediate drafts MUST NOT be independently merged ahead of complete source + reviewed DB migration.
- Limit provider references/PII: raw RPC contains provider references for staff-only reconciliation, MCP summaries must not expose secret keys, customer street/phone/email or raw payload.

## Agent 5 — release and coordination conditions
- This Agent1 branch is a combined **draft candidate** based on PR #178 (which includes #176) + selectively integrated PR #175 source/tests. It does **not** include PR #179's MCP adapter.
- Stage `CREATE OR REPLACE FUNCTION` on disposable **real PostgreSQL** and test concurrent transaction settlement/refund/cancel and locks (two actual database connections). PGlite local tests alone are inadequate.
- Validate role grants/RLS, migration rollback, performance (5k rows/10k child rows), exact schema, duplicate provider_ref constraints, real signed HitPay **sandbox** payment lifecycle, and read-only comparison against Admin Analytics on the *same date/status basis*.
- Owner approval separately required for live money charges, refunds, mode switches, historical inventory adjustments, and any production DDL deployment. Livestream payment modes are settings, not settlement evidence.
- Coordinator updates shared 19-annotation ledger and marks `LIVE_ACCEPTED` only with GitHub merged SHA, Lovable imported/production artifact SHA, source-to-production checks and permitted live browser/provider receipts.
- No change to sports-session money flows.

## R3 refinement — money fail-closed contract for Agent2/Agent4
The atomic SQL includes `refund_cross_order_conflict:boolean` from a full-ledger **payment_id-to-order_id mismatch** detection within the SAME snapshot; `false` is required, missing/true means `report_incomplete`. Confirmed refunds on entitlement-only or mixed orders require a real capture binding before exclusion. Never display partial sales if source data violate payment→refund→order ownership, and never infer zero from unsupported data. Product grouping still uses current catalog product_id and pre-discount `line_value_cents`; historical catalog reassignment and true per-product captured revenue remain separate reconciliation requirements. PR #184 is source-only DRAFT.

### R4 amendment — RLS integrity of staff financial reports
- The single-statement `SECURITY INVOKER` RPC must run under a service role with full `orders`, `order_items`, `order_entitlements`, `payments`, `refund_requests`, `product_variants` visibility. `SET row_security = off` is intentional **fail-closed** protection, not an escalation: an RLS-limited role errors instead of silently clipping refund receipts. MCP adapters must not mask RPC failures or display partial totals.
- The proposed RPC is still absent from production. Only the Coordinator may authorize/install the forward-only SQL after target PostgreSQL concurrency, role/security and rollback acceptance.

## R5 addendum — native PostgreSQL acceptance to Coordinator Agent5
- Real PostgreSQL 17.6 isolated disposable **7/7 PASS** on exact SQL function, one-statement concurrent settlement/refund/cancel/line+entitlement reads, explicit service-role function GRANT (anon/auth denied), RLS-hidden refund failure, 5,001 row fail-closed cap. No production migration installed. Agent5 may close the **disposable native concurrency test subcriterion only**, not A17 LIVE_ACCEPTED.
- The test uses a local ephemeral PG distribution installed outside the repo and emits no raw provider keys. Agent5 must still verify target Supabase PostgreSQL object privileges/migration lock plan, recorded payment/refund settlement with signed sandbox HitPay callback, canonical Admin Analytics / Orders / MCP basis, owner-approved DDL, and post-deploy staff/guest browser role acceptance. Do not merge intermediate drafts #175/#176/#178 separately; coordinate PR#184 with Agent4's #179 adapter.
