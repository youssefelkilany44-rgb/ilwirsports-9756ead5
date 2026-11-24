# Spec 037 — Permanent owner annotation register (037-A01–037-A19)

**Owner source:** “SPEC 037 COMMERCE COMPLETION MISSION,” 23 Nov 2026, sections 3–16, paired with “MASTER AGENT PROMPT — Spec 037.” Each ID retains one owner annotation; no merges or silent closure. Original screen annotation identities, if separate from these headings, have **not** been retrieved, so the heading is the grounded link until its actual image/URL is matched.

**Source checkpoint:** repo `main=ceac735c9b2e71570bc150f8ac19d5258a59cde2`; Lovable imported same source, **not** a release identity; PR #175 `f86b21d5` draft, #176 `b709f70a` draft. Historical tasks 037-01–037-18 remain in `tasks.md`; these AIDs are an overlay, **not** renamed task IDs. Existing 037-01, 037-02 and 037-06 had deploy-level partial evidence, **not** whole-annotation acceptance.

**State machine:** `UNSTARTED → REPRODUCED → IMPLEMENTED_LOCAL → FOCUSED_TESTED → REVIEWED → MERGED → DEPLOY_REQUESTED → DEPLOY_VERIFIED → LIVE_ACCEPTED`. `BLOCKED`, `FAILED`, `DEFERRED` are overlays. A baseline state is at most verified subcriterion; **zero of 19 are LIVE_ACCEPTED** here. Only itemized acceptance is checked. Every owner row includes the screenshot/heading, route and UI, backend/table and MCP, role, current vs desired, priority/dependencies/security, implementation, tests, review/commit/PR, Lovable/live proof and remaining blocker.

**Evidence contract:** `IMPLEMENTED_LOCAL` requires exact diff; `FOCUSED_TESTED` requires passing commands and negative tests; `REVIEWED` requires independent actual-diff assessment for money/auth; `MERGED` requires main SHA; `DEPLOY_VERIFIED` needs exact Lovable release identity; `LIVE_ACCEPTED` requires production role-based browser/data/provider evidence as appropriate. “Not supplied” is not “passed.” QA and money writes are explicitly owner-gated.

## 037-A01 — Store admin navigation and information architecture
- **Screenshot annotation / requirement:** owner mission §3 `037-A01` — Store admin navigation and information architecture. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/store; src/routes/admin.store.tsx; Shop Today/Products/Collections/Bundles/Power-Ups/Import/Orders.
- **Backend / tables / MCP:** store-admin functions; store catalogs; MCP listing methods. Cross-check named actions against live connector before claiming availability.
- **Role:** staff/store_manager. **Current observation:** Existing horizontal tab/pill structure is cramped on mobile; accessible mobile menu not accepted.
- **Desired acceptance:** Responsive grouped primary/secondary nav, breadcrumbs, resource search, keyboard focus, contextual actions.
- **Priority / dependencies / security:** P1; A07/A16/A18; risk: orphan routes/denied roles.
- **Implementation:** Inventory current tabs; build grouped nav with direct route coverage, 320/375/493/1280; preserve permission gates.
- **Tests / expected outcome:** Screen and keyboard navigation in guest/staff, overflow, deep links, focus; read-only route checks.
- **Review / GitHub:** No review or new implementation proven specifically for this owner row; `main ceac735c9`; PRs #175/#176 remain draft and separate unless explicitly linked after review.
- **Lovable / production acceptance:** none for the complete owner requirement. Any legacy subtask deploy evidence does not close this row.
- **Status:** `UNSTARTED`; **remaining blocker:** No signed-in responsive admin evidence.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A02 — Catalog In Sync banner
- **Screenshot annotation / requirement:** owner mission §3 `037-A02` — Catalog In Sync banner. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/store; src/components/admin/PublicCatalogueHealthCard.tsx; src/lib/store-staging-state.ts.
- **Backend / tables / MCP:** getStagingState, deploy_store_live and public catalog projection; products/store_versions; MCP admin-store-overview. Cross-check named actions against live connector before claiming availability.
- **Role:** merchant admin. **Current observation:** Existing banner exposes technical baseline/QA draft counts; underlying counts seen but presentation not accepted.
- **Desired acceptance:** Compact actionable catalog health and details in Versions; no QA leakage.
- **Priority / dependencies / security:** P1; A03/A07; risk: exposing QA or falsely saying all synced.
- **Implementation:** Trace exact count sources, separate published/draft/private QA, refactor banner only after diagnostic states defined.
- **Tests / expected outcome:** Role and mobile snapshots; private QA search/queries remain zero; count parity with DB.
- **Review / GitHub:** No review or new implementation proven specifically for this owner row; `main ceac735c9`; PRs #175/#176 remain draft and separate unless explicitly linked after review.
- **Lovable / production acceptance:** none for the complete owner requirement. Any legacy subtask deploy evidence does not close this row.
- **Status:** `REPRODUCED`; **remaining blocker:** Authenticated admin snapshot and count parity outstanding.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A03 — Create Catalog Version
- **Screenshot annotation / requirement:** owner mission §3 `037-A03` — Create Catalog Version. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/store/versions; src/routes/admin.store.versions.tsx.
- **Backend / tables / MCP:** create/rollback/preview store versions; store_versions, deploy_store_live; MCP release tools to audit. Cross-check named actions against live connector before claiming availability.
- **Role:** merchant admin. **Current observation:** A version action exists, but snapshot semantics and safe restore with current stock/QA need acceptance.
- **Desired acceptance:** Auditable catalog history, safe preview/confirm rollback, contextual release action.
- **Priority / dependencies / security:** P1; A02; risk: unsafe historical rollback exposes QA/overwrites stock.
- **Implementation:** Inspect database function and policy; design stock/QA-filtered rollback and UI role guards.
- **Tests / expected outcome:** Pre-image snapshot / restore dry-run, protected QA and inventory parity, permissions, history.
- **Review / GitHub:** No review or new implementation proven specifically for this owner row; `main ceac735c9`; PRs #175/#176 remain draft and separate unless explicitly linked after review.
- **Lovable / production acceptance:** none for the complete owner requirement. Any legacy subtask deploy evidence does not close this row.
- **Status:** `REPRODUCED`; **remaining blocker:** Rollback SQL guard and authenticated restore acceptance open.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A04 — One-Link Product Import
- **Screenshot annotation / requirement:** owner mission §3 `037-A04` — One-Link Product Import. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/store/import; src/routes/admin.store.import.tsx; src/lib/product-import.functions.ts.
- **Backend / tables / MCP:** product-import-reader/normalize; products, import jobs; MCP import-product-url-as-draft, store-get-import-status. Cross-check named actions against live connector before claiming availability.
- **Role:** merchant admin. **Current observation:** URL import path exists; Firecrawl credential/structured-extraction parity and source permissions not established.
- **Desired acceptance:** Paste→extract progress→fact validation→confidence→media rights→draft editor→readiness.
- **Priority / dependencies / security:** P1; A05/A10; risk: SSRF, copyrighted images, fabricated specs.
- **Implementation:** Audit importer and allowlist, typed provenance, failure recovery, draft-only writes.
- **Tests / expected outcome:** Valid/invalid/redirect private host/oversize/duplicate/timeout, draft publicity=off, missing facts.
- **Review / GitHub:** No review or new implementation proven specifically for this owner row; `main ceac735c9`; PRs #175/#176 remain draft and separate unless explicitly linked after review.
- **Lovable / production acceptance:** none for the complete owner requirement. Any legacy subtask deploy evidence does not close this row.
- **Status:** `UNSTARTED`; **remaining blocker:** Supplier permissions/Firecrawl readiness not verified; no live import.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A05 — Fetch and structured AI JSON input
- **Screenshot annotation / requirement:** owner mission §3 `037-A05` — Fetch and structured AI JSON input. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/store/products; src/routes/admin.store.products/-import-sources-panel.tsx.
- **Backend / tables / MCP:** src/lib/product-import-agent-json.ts, product-import-normalize.ts; products/variants; MCP store-create-product-from-json. Cross-check named actions against live connector before claiming availability.
- **Role:** merchant admin / authorized agent. **Current observation:** Fetch and agent JSON paths exist but typed contract and error/duplicate behavior unaccepted.
- **Desired acceptance:** URL or structured JSON→validated staged draft; actionable per-field errors.
- **Priority / dependencies / security:** P1; A04/A10; risk: injection/invalid SKUs/identity mixup.
- **Implementation:** Validate schema, source metadata, duplicate detection, no bypass through agent JSON.
- **Tests / expected outcome:** Malformed input/partial JSON/no source/duplicate SKU/expired auth and media-rights checks.
- **Review / GitHub:** No review or new implementation proven specifically for this owner row; `main ceac735c9`; PRs #175/#176 remain draft and separate unless explicitly linked after review.
- **Lovable / production acceptance:** none for the complete owner requirement. Any legacy subtask deploy evidence does not close this row.
- **Status:** `UNSTARTED`; **remaining blocker:** No negative-control tests covering both entry points.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A06 — TikTok and Shopee XLSX exports
- **Screenshot annotation / requirement:** owner mission §3 `037-A06` — TikTok and Shopee XLSX exports. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/store/products and /admin/store/import; product export handlers TBD.
- **Backend / tables / MCP:** Catalog projection, product_variants, inventory; MCP channel feed/preview, export missing?. Cross-check named actions against live connector before claiming availability.
- **Role:** merchant and channel operator. **Current observation:** Export buttons reported; no verified generated files or marketplace receipts.
- **Desired acceptance:** Valid merchant-region templates with per-row preflight, variant/price/inventory/image mappings and history.
- **Priority / dependencies / security:** P1; A07/A04; risk: inaccurate listings and exported PII.
- **Implementation:** Trace export handlers, use authorized test catalog, validate XLSX with current official templates.
- **Tests / expected outcome:** Real test XLSX parse headers, variants, totals, image URL, no private QA, marketplace receipt separate.
- **Review / GitHub:** No review or new implementation proven specifically for this owner row; `main ceac735c9`; PRs #175/#176 remain draft and separate unless explicitly linked after review.
- **Lovable / production acceptance:** none for the complete owner requirement. Any legacy subtask deploy evidence does not close this row.
- **Status:** `UNSTARTED`; **remaining blocker:** Current official region template and generated files unverified.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A07 — Product listing and QA item protection
- **Screenshot annotation / requirement:** owner mission §3 `037-A07` — Product listing and QA item protection. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/store/products; src/routes/admin.store.products.tsx.
- **Backend / tables / MCP:** product authority, products/variants/public projection; MCP admin-list-products, store-publish-product-with-confirmation. Cross-check named actions against live connector before claiming availability.
- **Role:** merchant admin. **Current observation:** Card-heavy listing with many actions; product QA visibility guard exists in source/DB but not whole UI accepted.
- **Desired acceptance:** Compact sortable resource index desktop; responsive cards mobile; private QA distinct.
- **Priority / dependencies / security:** P1; A02/A08; risk: accidental QA publication/destructive bulk change.
- **Implementation:** Audit actions; group overflow; saved filters/status/stock visibility; enforce role gates.
- **Tests / expected outcome:** 320/375/493/1280, keyboard/ARIA, QA exclusion, bulk compatible actions, negative publish.
- **Review / GitHub:** No review or new implementation proven specifically for this owner row; `main ceac735c9`; PRs #175/#176 remain draft and separate unless explicitly linked after review.
- **Lovable / production acceptance:** none for the complete owner requirement. Any legacy subtask deploy evidence does not close this row.
- **Status:** `REPRODUCED`; **remaining blocker:** Not verified with authenticated admin across viewports.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A08 — New Product and full remote MCP product management
- **Screenshot annotation / requirement:** owner mission §3 `037-A08` — New Product and full remote MCP product management. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/store/products; product dialog/editor files.
- **Backend / tables / MCP:** src/lib/store/product-authority.server.ts; products/product_variants/product_images/digital assets; MCP store-create-product-draft, store-update-product-draft, store-set-variants. Cross-check named actions against live connector before claiming availability.
- **Role:** merchant admin and owner-authorized remote agent. **Current observation:** Draft create/edit/publish MCP tools exist by name; the `ilwir` connection now succeeds for read-only catalog/analytics, while duplicate `ilwirsports` connection errors. Remote create/edit/publish and complete product types remain unaccepted.
- **Desired acceptance:** Typed draft→variants/media/SEO/licensing→validate→preview→publish/schedule, both admin and MCP.
- **Priority / dependencies / security:** P0; A07/A13/A14; risk: service-role bypass, stale quote, unauthorized publish.
- **Implementation:** Inventory product kinds, shared validators and MCP permission/preview/confirm receipts.
- **Tests / expected outcome:** Authenticated MCP connect/create PRIVATE QA draft, update, validate, preview, confirm authorized publish, inspect live & audit.
- **Review / GitHub:** No review or new implementation proven specifically for this owner row; `main ceac735c9`; PRs #175/#176 remain draft and separate unless explicitly linked after review.
- **Lovable / production acceptance:** none for the complete owner requirement. Any legacy subtask deploy evidence does not close this row.
- **Status:** `BLOCKED`; **remaining blocker:** Read-only `ilwir` tools are working, duplicate alias still errors; no complete authorized write/publish acceptance.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A09 — Bundles and optional free gifts
- **Screenshot annotation / requirement:** owner mission §3 `037-A09` — Bundles and optional free gifts. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/store/bundles and /admin/store/offers; src/routes/admin.store.bundles.tsx, -gwp-section.tsx.
- **Backend / tables / MCP:** product_bundles, bundle/gift pricing, inventory reservations; MCP bundle tools to inventory. Cross-check named actions against live connector before claiming availability.
- **Role:** merchant admin/customer. **Current observation:** Percent bundle editor exists; free gift inventory/state machine not proven.
- **Desired acceptance:** Deterministic fixed/build-your-own/qualifying gift with quantity/cap/date and immutable quote.
- **Priority / dependencies / security:** P1; A08/A17; risk: double discount, oversell, gift billed as charge.
- **Implementation:** Model bundle/gift eligibility and reservation idempotency, stage/publish policy.
- **Tests / expected outcome:** Tax/discount/stock expiry, cart edits, limits, refunds, concurrent reservations, immutable receipt.
- **Review / GitHub:** No review or new implementation proven specifically for this owner row; `main ceac735c9`; PRs #175/#176 remain draft and separate unless explicitly linked after review.
- **Lovable / production acceptance:** none for the complete owner requirement. Any legacy subtask deploy evidence does not close this row.
- **Status:** `UNSTARTED`; **remaining blocker:** Real GWP lifecycle and stock authorization missing.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A10 — Duplicate product import pages
- **Screenshot annotation / requirement:** owner mission §3 `037-A10` — Duplicate product import pages. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/store/import vs /admin/store/products import panel.
- **Backend / tables / MCP:** One canonical product-import functions and draft authority; MCP import-product-url-as-draft. Cross-check named actions against live connector before claiming availability.
- **Role:** merchant admin. **Current observation:** Two visible entry points overlap; canonical contract and history not verified.
- **Desired acceptance:** One importer service, products quick action, dedicated jobs/history workspace.
- **Priority / dependencies / security:** P1; A04/A05; risk: inconsistent draft state and broken deep links.
- **Implementation:** Compare both routes/actions; redirect duplicate surface only after preserving functionality.
- **Tests / expected outcome:** Same URL/JSON through both entries yields equivalent draft and audit; deep links preserved.
- **Review / GitHub:** No review or new implementation proven specifically for this owner row; `main ceac735c9`; PRs #175/#176 remain draft and separate unless explicitly linked after review.
- **Lovable / production acceptance:** none for the complete owner requirement. Any legacy subtask deploy evidence does not close this row.
- **Status:** `REPRODUCED`; **remaining blocker:** Behavioral equivalence not tested.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A11 — Store Live View, map, and marketing signals
- **Screenshot annotation / requirement:** owner mission §3 `037-A11` — Store Live View, map, and marketing signals. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/store/analytics; src/components/admin/StoreLiveView.tsx, useLiveGlobeEvents.ts.
- **Backend / tables / MCP:** getStoreAnalytics, event ledger; store live events; MCP admin-get-store-analytics. Cross-check named actions against live connector before claiming availability.
- **Role:** merchant, consented shopper. **Current observation:** Live dashboard shows 20s refresh and tab/cart/checkout signals; visitor identity, map precision and provider conversion not verified.
- **Desired acceptance:** Explicit tabs vs visits vs unique visitors; consent-aware geo, event freshness, true server payment success and channel dedupe.
- **Priority / dependencies / security:** P1; A17/A12; risk: falsely identifying people, tracking without consent.
- **Implementation:** Define event contract and stable ID, map level, consent controls, dedupe, funnel source timestamps.
- **Tests / expected outcome:** Two tabs same user, reconnect, stale events, opt-out, cross-device conversion and live provider receipts.
- **Review / GitHub:** No implementation proven for the complete owner requirement; `main ceac735c9`; PR #175 remains draft for cart and PR #176 remains draft for sales reports (see A17).
- **Lovable / production acceptance:** none for the whole owner requirement; historical subtask receipts are scoped, not annotation completion.
- **Status:** `REPRODUCED`; **remaining blocker:** No permissioned pixel/CAPI receipts or cohort truth.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A12 — Store Brain
- **Screenshot annotation / requirement:** owner mission §3 `037-A12` — Store Brain. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/store/brain; src/routes/admin.store.brain.tsx, src/lib/store-brain.functions.ts.
- **Backend / tables / MCP:** Live catalog/order/conversion inputs; store reports/experiments; MCP store-manage-marketing, admin-get-store-analytics. Cross-check named actions against live connector before claiming availability.
- **Role:** merchant/owner. **Current observation:** Existing recommendations and exports exist; causal claims, experiments and approvals not fully accepted.
- **Desired acceptance:** Evidence-led decision support: metric, time window, hypothesis, experiment, cost, owner approval, rollback/outcome.
- **Priority / dependencies / security:** P2; A11/A17; risk: fabricated uplift/unauthorized campaigns.
- **Implementation:** Constrain to verified data/uncertainty, draft experiment lifecycle and owner preview.
- **Tests / expected outcome:** Small sample zero-state, draft vs approved, opt-out, attribution and no silent campaign activation.
- **Review / GitHub:** No implementation proven for the complete owner requirement; `main ceac735c9`; PR #175 remains draft for cart and PR #176 remains draft for sales reports (see A17).
- **Lovable / production acceptance:** none for the whole owner requirement; historical subtask receipts are scoped, not annotation completion.
- **Status:** `UNSTARTED`; **remaining blocker:** Insufficient verified data/permissions for automatic sends.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A13 — HitPay Vault, sandbox/live verification
- **Screenshot annotation / requirement:** owner mission §3 `037-A13` — HitPay Vault, sandbox/live verification. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/payments; src/components/admin/payments/PaymentCommandCenter.tsx, SecretCards.tsx.
- **Backend / tables / MCP:** src/lib/hitpay-settings.functions.ts, hitpay-settings.server.ts, webhook route; hitpay_settings/payments; MCP admin-payments-health/action. Cross-check named actions against live connector before claiming availability.
- **Role:** owner/staff with finance grants. **Current observation:** Read-only prod settings mode=live and switches enabled, but no captured orders marked live in aggregate; config is not settlement proof.
- **Desired acceptance:** Separate vault existence, gateway connectivity, signed webhook, sandbox proof and actual live capture states.
- **Priority / dependencies / security:** P0; A14/A17; risk: real money charge/key confusion.
- **Implementation:** Audit per-mode provider URLs and callback, log redacted health; sandbox-only signed replay tests.
- **Tests / expected outcome:** Authorized sandbox create→callback→dedupe, failed/delayed/timeout/cancel, mode isolation, no live charge.
- **Review / GitHub:** No implementation proven for the complete owner requirement; `main ceac735c9`; PR #175 remains draft for cart and PR #176 remains draft for sales reports (see A17).
- **Lovable / production acceptance:** none for the whole owner requirement; historical subtask receipts are scoped, not annotation completion.
- **Status:** `REPRODUCED`; **remaining blocker:** Provider sandbox credentials/receipt and external webhook acceptance unverified.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A14 — Domain Flexibility Matrix and payment rails
- **Screenshot annotation / requirement:** owner mission §3 `037-A14` — Domain Flexibility Matrix and payment rails. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/payments; src/components/admin/payments/DomainMatrix.tsx.
- **Backend / tables / MCP:** hitpay-settings.types.ts PAYMENT_DOMAINS store/memberships/boosts/flex_league/team_league; payment routing; MCP admin-set-product-payment-rails. Cross-check named actions against live connector before claiming availability.
- **Role:** merchant owner, checkout shopper. **Current observation:** Source domain rules exist; checkout-hide/direct endpoint enforcement and fast propagation untested.
- **Desired acceptance:** Only authorized rails per domain; disabled choices invisible and server-rejected; manually reviewed receipt never bank-settled.
- **Priority / dependencies / security:** P0; A13/A08; risk: unauthorized rail switch, recurring one-time mismatch.
- **Implementation:** Cross-check UI flags with backend; typed role-gated preview/confirm changes, idempotent config.
- **Tests / expected outcome:** Disabled method direct API rejection, sandbox/live isolation, membership/XP HitPay-only, post-change invalidation.
- **Review / GitHub:** No implementation proven for the complete owner requirement; `main ceac735c9`; PR #175 remains draft for cart and PR #176 remains draft for sales reports (see A17).
- **Lovable / production acceptance:** none for the whole owner requirement; historical subtask receipts are scoped, not annotation completion.
- **Status:** `UNSTARTED`; **remaining blocker:** Hosted auth/provider acceptance and owner approvals absent.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A15 — Flex League transaction visible as physical Store order
- **Screenshot annotation / requirement:** owner mission §3 `037-A15` — Flex League transaction visible as physical Store order. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/orders and /admin/orders/$id; src/routes/admin.orders.tsx, admin.orders.$id.tsx.
- **Backend / tables / MCP:** orders, order_items, order_entitlements; src/lib/store-order-ops.server.ts; MCP store-get-order, store-update-order-status. Cross-check named actions against live connector before claiming availability.
- **Role:** store staff / league finance. **Current observation:** Historical sandbox Flex entitlement-only order #62128B1B; server parcel guard exists, but an entitlement-only sandbox shipped-status anomaly also observed.
- **Desired acceptance:** Entitlement/finance projection only; no packing/manufacturing/dispatch/physical stock action.
- **Priority / dependencies / security:** P0; A16/A19/A17; risk: mis-shipment or fabricated activation.
- **Implementation:** Preserve ledger; classify each order/line, reject parcel transitions, repair UI projection without rewriting history.
- **Tests / expected outcome:** Stored historical false shipped, mixed, digital, physical, null classification, staff/guest access.
- **Review / GitHub:** No implementation proven for the complete owner requirement; `main ceac735c9`; PR #175 remains draft for cart and PR #176 remains draft for sales reports (see A17).
- **Lovable / production acceptance:** none for the whole owner requirement; historical subtask receipts are scoped, not annotation completion.
- **Status:** `REPRODUCED`; **remaining blocker:** Authenticated order-detail screenshots and audit provenance still pending; no unapproved status rewrite.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A16 — Order filtering and saved views
- **Screenshot annotation / requirement:** owner mission §3 `037-A16` — Order filtering and saved views. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/orders; src/routes/admin.orders.tsx.
- **Backend / tables / MCP:** listOrders, order classification/refund functions; orders/payments/order_items/order_entitlements/refund_requests; MCP store-list-orders. Cross-check named actions against live connector before claiming availability.
- **Role:** merchant/finance staff. **Current observation:** Current status emphasis lacks consistently separate commerce category and sandbox environment controls.
- **Desired acceptance:** Typed filters for category, payment mode/status, fulfillment/entitlement, date, provider, refund, customer, action.
- **Priority / dependencies / security:** P1; A15/A17; risk: filtered finance totals leak test or PII.
- **Implementation:** Create server-filter contract with stable pagination and saved views; compatible bulk actions only.
- **Tests / expected outcome:** Page/filter count parity, 10 filters combined, restricted PII and mixed records.
- **Review / GitHub:** No implementation proven for the complete owner requirement; `main ceac735c9`; PR #175 remains draft for cart and PR #176 remains draft for sales reports (see A17).
- **Lovable / production acceptance:** none for the whole owner requirement; historical subtask receipts are scoped, not annotation completion.
- **Status:** `UNSTARTED`; **remaining blocker:** Canonical query and category projections need acceptance.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A17 — Financial order totals and revenue accuracy
- **Screenshot annotation / requirement:** owner mission §3 `037-A17` — Financial order totals and revenue accuracy. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/orders and /admin/store/analytics; src/lib/store-admin.functions.ts and store-order-ops.server.ts.
- **Backend / tables / MCP:** orders/payments/refund_requests/order_items/order_entitlements; MCP store-sales-report, admin-get-store-analytics. Cross-check named actions against live connector before claiming availability.
- **Role:** merchant owner/finance. **Current observation:** Source MCP report includes sandbox/mixed until draft #176; admin analytics excludes sandbox; zero verified live captured order payments in read-only query.
- **Desired acceptance:** One atomic PostgreSQL as-of financial snapshot: captured live merch, pending, refunds, sandbox, free, entitlement, unclassified; admin and MCP parity.
- **Priority / dependencies / security:** P0; A13/A15/A16; risk: money over/understatement, race, double-count refunds.
- **Implementation:** Resolve #176 parent/child multi-query race using atomic read-only aggregate with immutable capture evidence and transaction tests.
- **Tests / expected outcome:** Concurrent insert/update/child change, limit/error, sandbox/live, refunds, repeatable snapshot, admin/MCP equality.
- **Review / GitHub:** No implementation proven for the complete owner requirement; `main ceac735c9`; PR #175 remains draft for cart and PR #176 remains draft for sales reports (see A17).
- **Lovable / production acceptance:** none for the whole owner requirement; historical subtask receipts are scoped, not annotation completion.
- **Status:** `REPRODUCED`; **remaining blocker:** PR #176 draft b709f70a; third reviewer found P1 race; no merge/real provider acceptance.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A18 — Orders page redesign
- **Screenshot annotation / requirement:** owner mission §3 `037-A18` — Orders page redesign. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/orders; src/routes/admin.orders.tsx.
- **Backend / tables / MCP:** listOrders and category-specific actions; order history, notifications; MCP store-list-orders, store-update-order-status. Cross-check named actions against live connector before claiming availability.
- **Role:** merchant staff. **Current observation:** Current order controls and summary counts mix financial and operational contexts; compact role-safe mobile UX unaccepted.
- **Desired acceptance:** Actionable tabs, compact index, robust search, exception states and category-specific actions.
- **Priority / dependencies / security:** P1; A16/A17/A19; risk: inappropriate bulk fulfillment/incorrect totals.
- **Implementation:** Build resource index after category/finance truth, read-only actions first, save views.
- **Tests / expected outcome:** 320/375/493/1280, keyboard, long IDs, empty/error/denied states, qualified bulk.
- **Review / GitHub:** No implementation proven for the complete owner requirement; `main ceac735c9`; PR #175 remains draft for cart and PR #176 remains draft for sales reports (see A17).
- **Lovable / production acceptance:** none for the whole owner requirement; historical subtask receipts are scoped, not annotation completion.
- **Status:** `UNSTARTED`; **remaining blocker:** Must first close order classification and money projection.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## 037-A19 — Order detail page by commerce category
- **Screenshot annotation / requirement:** owner mission §3 `037-A19` — Order detail page by commerce category. Exact image citation not provided; do not invent it.
- **URL, React UI:** /admin/orders/$id; src/routes/admin.orders.$id.tsx; preview route.
- **Backend / tables / MCP:** order types, fulfillment and entitlement engines; order_items/order_entitlements/payment/refund/audit; MCP store-get-order, store-refund-order. Cross-check named actions against live connector before claiming availability.
- **Role:** store staff/customer support. **Current observation:** Example league entitlement displayed Packing Slip/Manufacturing/Stock Hold; server guards partly deployed but authenticated UI not accepted.
- **Desired acceptance:** Physical: parcel; digital: access/license; XP: consumption; membership: renewal; league: registration finance; shared audited timeline.
- **Priority / dependencies / security:** P0; A15/A13/A17; risk: parcel action on entitlement, payment/PII exposure.
- **Implementation:** Define line-level projection, render context-specific CTAs and status timeline; fail closed unknown classification.
- **Tests / expected outcome:** Physical/digital/free/XP/membership/Flex/mixed, history false shipped, role denied, no stock mutation.
- **Review / GitHub:** No implementation proven for the complete owner requirement; `main ceac735c9`; PR #175 remains draft for cart and PR #176 remains draft for sales reports (see A17).
- **Lovable / production acceptance:** none for the whole owner requirement; historical subtask receipts are scoped, not annotation completion.
- **Status:** `REPRODUCED`; **remaining blocker:** No authenticated production QA for all order kinds; payment ledger confirmation not established.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] live accepted.

## Crosswalk to existing Spec 037 task IDs (preserve all original obligations)

| Owner annotations | Existing task IDs | Dependency or gate |
|---|---|---|
| A01–A03 | 037-06, 037-07, 037-13 | Admin IA, catalog staging and version safety |
| A04–A06 | 037-10, 037-13 | Import/JSON/export; allowlisting, marketplace receipts |
| A07–A08 | 037-14, 037-16 | Product index and full authorized MCP |
| A09–A10 | 037-09, 037-10 | Gift pricing, inventory and duplicate-import flow |
| A11–A12 | 037-11, 037-12, 037-15 | Analytics/conversion and Store Brain |
| A13–A14 | 037-03, 037-04, 037-05 | Payment vault/matrix plus cart/quote/shipping authority |
| A15–A17 | 037-02, 037-08, 037-12, 037-16, 037-18 | Entitlement classification and canonical revenue |
| A18–A19 | 037-02, 037-08, 037-18 | Category-aware order index/detail, actions and post-purchase |

Non-annotation requirements retained separately: checkout journey matrix (037-08), real stock (037-01), Obsidian owner stock request (037-17, BLOCKED pending reconciliation), full remote MCP (037-16), consent-safe marketing, refunds and provider proof. The second owner master prompt also asks broad commerce parity and does not reduce or replace the nineteen numbered annotations.

## Latest audited checkpoints — do not treat as final acceptance

- **PR #175:** Draft cart preview fail-closed shipping, bundle and first-purchase logic, 67/67 focused source tests on PR branch, authenticated checkout still unverified.
- **PR #176:** Draft MCP sales report sandbox/entitlement correction, 7/7 report + 11/11 analytics focused tests and protected guard passed on PR branch. The third independent reviewer found a **P1 snapshot consistency race** between order/entitlement read and later line counts. Merge/deploy explicitly blocked pending single-snapshot PostgreSQL proof. Live MCP read tools previously returned internal errors.
- **Live catalog:** zero public QA-prefixed products in the last read-only query, but no current all-19 deployed role test; Obsidian 30 variants stock=0, no approved inventory receipt.
- **Payment:** last read-only settings showed live mode and enabled rails; zero captured succeeded/refunded rows linked to live-mode orders in the prior query; no tested live charge or refund.
- **REA benchmark:** real `rea capture-browser-scenario` evidence `rea-benchmark-20261123.md`; mobile Obsidian direct entry showed loading for 5 seconds, rendered after 15 seconds; not a permanent broken PDP.

**No row above is silently checked complete.** Next: complete MCP capability matrix; solve A17 snapshot root cause on a dedicated safe branch or in PR #176 only after atomic design review; independently run the source, protected guard, authorized remote MCP and production role/browser acceptance before raising status.
