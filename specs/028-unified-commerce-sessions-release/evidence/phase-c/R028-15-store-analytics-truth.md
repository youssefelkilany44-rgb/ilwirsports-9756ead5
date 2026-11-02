# R028-15 — Store analytics and deterministic copy truth

**Evidence class: LOCAL_TESTED.** This is source and local-test evidence only. No production order, payment, refund, user, or analytics data was read; no external provider call or deployment was performed.

Primary code commit: `6237bc897c8a8069cd38453988f1909d5092bb5d`. Reviewer follow-up: `1c9a1549b32b8758810376fdd4d3c186d22f57e7`.

## Refund source and arithmetic

- `src/lib/refund/refund-order.ts` chooses the newest captured payment by `created_at` and `id` among `succeeded`/`refunded` rows. A partial refund leaves that payment `succeeded`; the refund engine totals `refund_requests.amount_cents` with `status='refunded'` to enforce the cumulative cap.
- `src/lib/refund-state-machine.ts` and `supabase/migrations/20260926102000_refund_local_settlement.sql` define `refund_requests.status='refunded'` as provider-confirmed settlement with a nonblank provider reference. `settle_order_refund` flips both payment and order to `refunded` only when cumulative confirmed refunds equal the captured payment amount.
- Analytics cohorts remain assigned by `orders.created_at`, with the existing inclusive current-start and exclusive previous-end boundaries. Active paid/packed/shipped/delivered orders retain the existing `orders.total_cents` GMV and paid-count/AOV basis. A fully refunded order contributes gross only from its captured payment amount after the confirmed refund ledger exactly reconciles to that capture.
- Net GMV is gross GMV minus the sum of provider-confirmed refund ledger amounts once. `processing` and `failed` rows are not deducted. `UNVERIFIED`, unsupported statuses, missing provider references/valid amounts, a `payments.status='refunded'` row without reconciled ledger evidence, and a refunded order without an exact captured-payment/ledger match make the result unavailable. No refund cents are inferred from `orders.status` or `orders.total_cents`.
- Free and sandbox orders are excluded. Both the admin UI server function and MCP tool use the same arithmetic and source-read failures. The UI sparkline includes restored captured gross for fully refunded orders. On any refresh error the route hides cached metric cards, shows an explicit unavailable state, and disables CSV export; the MCP tool returns an error rather than zeros. Previous-period GMV/net deltas use the same order-created-at cohorts.

### Legacy data that cannot be reconstructed

A legacy order marked `refunded` but missing a captured payment, a provider-referenced settled refund row, or an exact cumulative amount match is intentionally reported as unknown. A payment marked refunded with no confirmed ledger amount is also unknown. Such records require reconciliation with authoritative payment/refund evidence before the analytics can return figures. No record-level production inventory or counts were inspected here.

## Deterministic pillar-copy fallback

When no AI provider is configured, the read-only draft uses only the supplied title/category/specification text, labels each supplied specification for verification, adds no fabric/construction/durability/coverage claims, and continues to require owner/admin approval. Provider configuration and dependencies are unchanged.

## Proof

- RED before implementation: the mixed fixture returned GMV `21000` and refunds `1000` where verified gross should be `25000` and confirmed refunds `5000`.
- GREEN: targeted Vitest run for `028-r015-store-analytics-copy.test.ts` and `028-cfix-store-transaction-mode.test.tsx`: 2 files, 8 tests passed. The fixture covers current and prior periods, active paid/full/partial/processing/failed refunds, a captured amount that differs from order total, free/sandbox exclusion, UI/MCP parity, read errors, unverified legacy evidence, cached-data UI failure state, CSV blocking, and deterministic copy claims.
- Focused ESLint passed for the new helper and R028-15 test. ESLint over the four modified production modules was not clean because of pre-existing `any`/Prettier violations and an unrelated `prefer-const` at `src/lib/store-admin.functions.ts:1977`; no full TypeScript check or build was run.

## Reviewer follow-up

- `.in(order_id)` source reads use at most 200 UUIDs per GET. The synthetic 401-UUID test proves multi-batch pagination, exact merged row order/content, and that any failed batch returns an error with no partial rows.
- Captured payment rows remain limited to `succeeded`/`refunded` statuses. Multiple qualifying captures make the shared UI/MCP result unavailable; the calculation does not silently select one. An active paid/packed/shipped/delivered order requires a valid captured amount equal to `orders.total_cents`; absent, invalid, or mismatched capture evidence makes the result unavailable. Fully refunded gross still comes from the captured payment only after the confirmed refund ledger exactly reconciles.
- Main live-order and batched refund/payment/item reads request stable 1,000-row ranges, advance by the number of rows actually returned, and continue until an empty page. This handles a server row cap below 1,000 without truncating a non-empty short page. Readers fail closed on missing/duplicate row IDs, over-range responses, unsafe offset growth, or source errors. Order-item pages include their stable `id` in the internal projection. Order ID `.in` batches remain at most 200 UUIDs. Synthetic three-row server-cap and repeated-order-item-page tests prove complete counts or fail-closed behavior in UI and MCP; the 5,001-order fixture covers the 1,000-row cap. Free and sandbox orders remain excluded even when their captures are absent.
- Source inspection found the manual approval path reads a linked `payments` row, requires `payment.order_id`, and checks receipt reference, pending-review state, amount, and currency before changing an order to paid. The HitPay settlement path updates its existing payment row before its paid-order compare-and-set. No intentional current manual route that pays a positive live order without a payment row was found in these source paths. This is source inspection only, not a live-record audit.
- The rendered admin route uses the explicit “GMV (Gross)” label. When capture reconciliation fails, it hides the cached GMV/net/refund cards and deltas, shows an unavailable state, and disables CSV export. A rendered regression covers this missing-capture error while older cached metrics are present.
- RED before capture validation: the new positive paid-order/no-capture UI test resolved with an order-total GMV; after the helper change both UI and MCP fail with analytics unavailable. GREEN: `store-analytics-revenue.test.ts`, `028-r015-store-analytics-copy.test.ts`, and `028-cfix-store-transaction-mode.test.tsx` passed, 3 files / 16 tests. This run includes the 401-ID helper checks, 5,001-order pagination, page/read errors, active-order missing capture, free/sandbox exclusion, UI/MCP parity, and rendered stale-cache blocking.
- RED before short-page fix: simulated three-row pages returned only three of eight orders/items; four helper checks also failed to continue by returned row count or reject repeated rows. GREEN: those three files passed 3 files / 22 tests after actual-length offsets and empty-page termination; order, refund and order-item repeated pages return an error without exposing row IDs.
- These are synthetic local tests only. No full TypeScript check, production read, external call, build, push, or deployment was performed.
