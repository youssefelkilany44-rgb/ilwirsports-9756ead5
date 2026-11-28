# R119 — Owner annotations and release acceptance (29 November 2026 MYT)
Baseline: main b619e44df49f9a4e3c43892b9bbc2536ab83a1c5 (R117). Lovable reported Ready and this imported SHA, not proof of new deployment. R118 OAuth branch b985ffea9 is separate; do not overwrite. Source: owner annotations and screenshots, plus R115 previous ledger.

## Preserve previous seven (R115 ledger, linked)
- R115-01 premium checkout recovery, exact original request and duplicate-charge protection.
- R115-02 remove unrelated shopping distractions; 2% conversion target is not achieved revenue.
- R115-03 responsive secure-checkout loading, authoritative quote.
- R115-04 exact actionable admin count, mode separation and realtime.
- R115-05 separate merchant communication from self-support, no real QA sends.
- R115-06 mobile order list, all buyer types, free orders, tracking.
- R115-07 product-aware quick actions, shared server transitions and customer/admin sync.
Source: [R115 evidence](r115-seven-owner-annotations-20261128.md). R116 payment authority and R117 count parity remain prerequisites, not automatically retested.

## Seven new annotations
| ID | Requirement | Acceptance / initial state |
|---|---|---|
| R119-01 | Digital locker Read and Download, Kindle-inspired PDF/text viewer and safe supported previews; MCP and free/paid receipt | Ownership and revocation enforced on server; do not repurpose one-use quota-consuming download tickets for reading; MIME allowlist, byte bounds, no active content; preserve guest claim; mobile browser/device verification; OPEN |
| R119-02 | Bag drawer overlap and premium responsive storefront | Summary in flow rather than obscuring line quantity/price; 320/375/768/desktop, long names, multi-line, empty/error/loading, no horizontal overflow; server quote unchanged; OPEN |
| R119-03 | Rewards tier, XP, progress, 15% reward, eligibility and UX | Server threshold and ledger match, no double claim or discount stacking drift; test all tiers and refunds/revocations; OPEN |
| R119-04 | Gateway-neutral revenue and live/test separation | RM2,094.80 screenshot is listed page order totals including pending/test, NOT verified sandbox captured revenue. User reports RM0 live, requires authoritative verification. Separate gross captured/refunded/net by currency and mode; no assumptions for unknown provider/mode; OPEN |
| R119-05 | Mark Packed and quick actions | Staff-only physical readiness transition, not customer click. Idempotency, status and inventory authority, test/live isolation, tracking and customer order sync; OPEN |
| R119-06 | Explain Manufacturing Workbook | XLSX for printing/personalization, physical tracked production only, not routine packing; show eligibility and distinguish from packing slip; OPEN |
| R119-07 | Order-detail page top-to-bottom, realtime and all product kinds | Scoped authoritative invalidation, reconnect and focus recovery; no refresh requirement; meaningful payment, fulfillment, email, notes and timelines; digital/physical/mixed/free/XP/membership/competition, cancel/refund; OPEN |

## Guardrails and release gates
- Owner authorizes merge/deploy once verified; no live test charges, customer contact, shipment or destructive fixture cleanup. Shared SQL and checkout authority preserved.
- Design: preserve ILWIR emerald/gold/onyx design tokens, mobile-first flow, 44px controls, accessible labels, restrained motion. No generic new design system.
- Separate sandbox/live credentials, events and ledger facts. Same business rules; actual provider production settlement cannot be inferred from sandbox.
- Use existing safe realtime channel, server refetch on subscription/reconnect, RLS. Official references: https://supabase.com/docs/guides/realtime/subscribing-to-database-changes and https://supabase.com/kb/troubleshooting/realtime-postgres-changes-troubleshooting ; Kindle reading controls https://digprjsurvey.amazon.com/csad/help/node/T5Y94BzSCGwm0vd75W .
- Full build, relevant regression and browser matrix, protected CI, merge, deployment SHA/runtime fingerprint and rollback evidence required. No readiness claim based on source inspection.

## Implementation checkpoint
- R119-02: remove sticky quote overlay in both embedded bag and cart page. Server quote and quantity mutation contracts unchanged. RED 2/12 expected layout assertions failed; GREEN 12/12. Full viewport/keyboard testing still open.
- R119-06: manufacturing export includes only tracked physical items; reject explicit unknown-kind fallback, retain separate packing slip. Worksheet has order/item IDs, product, package/size, quantity, personalization, printed name and number, printing and restock. Only show button if rows exist. RED 2/26 expected eligibility assertions failed; GREEN 26/26.
- R119-05/07: clearer fulfillment wording without changing transition authority. Detail read actor/revision-scoped and transport fenced. Realtime events on exact order UPDATE and associated payments INSERT/UPDATE invalidate server queries; reconnect/focus revalidation; 20s active-page fallback for other detail changes. No new RLS grants, migrations or payment/state writes. Three hook tests cover exact scope, rejoin, denied scope, cleanup, stale callback. Browser two-client delivery remains open.
- Selected regression run: 76/76, 7/7 files: r109-cart-quantity, packing-slip-and-carriers, r119-admin-order-detail-realtime, admin-order-status-update, 037-competition-order-ui, admin-orders-contact, order-status-chain-audit-notify. Exit 0. Not a full test suite.
- No new reader, reward or financial ledger capability is asserted. Reader must not expose storage paths or bypass download authority; the browser cannot guarantee a local file was saved. Existing upload policy supports specific allowlisted formats, not arbitrary active content.
- No live charges, real emails, dispatch actions, mode changes, database migrations, or production data deletions.
- Compiler/build, protected merge/publish, serving fingerprint, actual mobile and all-persona acceptance remain release gates; record new evidence when completed.
