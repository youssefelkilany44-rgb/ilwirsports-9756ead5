# OmniCommerce Agent 02 ? commerce handoff (2026-11-24)

Branch: feat/omnicommerce-02-commerce. Baseline: 34a9ffd7c40288ed359d3195bb11bd9a9414060c. Isolated worktree D:/app/ilwir-omnicommerce-02.
Scope: user-supplied Agent 02 assignment; the distinct OmniCommerce master specification and new Agent 1 common registration contract were not located in inspected project files, repository tree or accessible library. This is a partial audit, not a substitute for the master. Existing Spec 036 and 037 records remain authoritative for their original scope.

## Capability matrix (14 assignment deliverables, not master domain numbering)
| Deliverable | Status | Evidence and remaining work |
|---|---|---|
| Product lifecycle | Partial | product-authority.server.ts, product-lifecycle.ts, admin duplicateProduct, MCP create/edit/publish/archive/restore/bulk; scheduled publish handlers and publish_at exist. Full export and UI/MCP parity not certified. |
| Product types | Partial | product-capabilities.ts supports physical, digital_download, power_up, external_link; free/one_time/subscription capability atoms and preorder exist. General recurring merchandise subscription and bundles end-to-end unverified; do not reuse membership rail indiscriminately. |
| Variants, SKUs, packages, personalization | Partial | product_variants, package foreign key, unique SKU, package-size-color partial unique index, customer_input_schema and order line snapshots. Existing kit price and package tools. Full matrix/printing QA open. |
| Collections, categories, tags, upsells | Partial | Collection/bundle admin routes and existing catalog management. Related product and upsell contracts need full audit. |
| Inventory | Partial | stock/reserved, reserve_commerce_quote_stock, finalizer and paid decrement/restore. Multi-location transfers and general movement ledger not located in inspected schema/source. Native concurrency open. |
| Pricing | Partial | resolveCommerceQuote, calculateCommerceQuote, integer cents, currency, quote hash, compare-at, member pricing. Regional prices/scheduled price changes not proven. Kit replay hardening in this branch. |
| Discounts and XP | Partial | quote/promo/member/XP services and existing promo MCP. Stacking verified only at local test boundary; general gift card/store credit not located. |
| Carts/checkout | Partial | cart.functions.ts, guest-checkout.functions.ts, ucp/guest-cart.functions.ts, finalizer. End-to-end QA open. |
| Payments | Partial / provider blocked | commerce-payment.server.ts, order rail guard, store_payment_attempts PK (order_id,mode), unique mode/provider_ref. HitPay sandbox provider receipts not obtained. Never switch live. |
| Orders/returns | Partial | commerce-order.server.ts, order-status-flow, store-order-ops.server.ts, refund/refund-order.ts. General merchant draft orders and exchange workflow not located/proven. |
| Shipping/tax/pickup | Partial | shipping_rates unique region, merchant shipping policy MCP. Region policy replay hardened. Current quote explicitly uses tax_cents:0 (commerce-quote.server.ts); no separate tax calculation policy or pickup acceptance proven. |
| Digital | Partial | store/library.functions.ts, digital-download-proxy.server.ts, MCP digital-asset-stream, grant_product_entitlements_for_order. Live isolated upload/download and denial QA open. |
| Customers | Partial | list-my-orders, get-my-orders-and-boosts, customer-mcp.server.ts. Customer segmentation and full privacy/consent lifecycle unproven. |
| Reports | Partial | store-sales-report, admin.store.analytics, Spec037 authoritative sales snapshot contract. Reconciliation across live financial records, sandbox exclusion and staff permission QA open. |

No evidence of missing capabilities was inferred solely from a filename search. Not-located items require master mapping and deeper inspection before DDL. Spec036 O01/O02/O12 price parity remains open at cart/checkout/provider level; marketplace seller templates/import O07/O08/O11 require authorized provider acceptance. O14 and O16 reports and health need evidence.

## Implemented slice
- Harden historical replay of kit-price and shipping confirmation requests: same actor/entity/key AND identical target payload required for already_applied. Different/malformed historical payload fails closed with idempotency_conflict. Shared pure receipt matcher; existing domain functions and handlers reused.
- SQL migration adds payload and prior snapshot binding to existing two service-role RPCs. No new schema tables or production data mutation.
- Restore baseline previewAuthStorage revision fence exactly from 03ff8f83e (lost at b6d37a027); keep as separate baseline recovery commit. This protects existing auth, not a commerce feature.
- Repair payment test fixture to exercise actual rail guard, add disabled-rail and inconsistent-line negative controls. No payment service behavior changed by fixture repair.
- Source manifest: src/lib/store/merchant-audit-replay.ts; src/lib/mcp/tools/store-manage-kit-prices.ts; src/lib/mcp/tools/store-manage-shipping-policy.ts; supabase/migrations/20261124180000_omnicommerce_merchant_replay_payload.sql; src/test/035-merchant-commerce-rpc.pglite.test.ts; src/test/035-merchant-mcp-handlers.test.ts; src/test/commerce-payment.test.ts. Auth recovery: src/integrations/supabase/previewAuthStorage.ts.

## DB / Agent 5 instructions
Actual live catalog read only: 41 matching commerce-related tables with RLS enabled (not proof of correct policies). Both merchant confirmation functions are SECURITY DEFINER with anon/authenticated execute false, service_role true. store_audit_log idempotency_key unique when nonnull; before/after jsonb; store_events unique(event,event_id); inventory reserved nonnegative; variants SKU unique; shipping_rates region unique. No production SQL writes.

Migration is forward-only after 20261108170000_mcp_merchant_price_shipping_transaction.sql and previously approved predecessors, in coordinator-assigned order; check timestamp collisions and actual target definitions before merge. Compare pg_get_functiondef and proacl for both functions and confirm no custom role grants. No backfill required; legacy malformed receipts refuse replay, do not repair immutable financial/audit history. Check historical receipt shape using read-only aggregate counts, e.g. SELECT action, count(*) FROM public.store_audit_log WHERE idempotency_key IS NOT NULL GROUP BY action; inspect only sanitized metadata for malformed prices/updated_rate objects. Verify role grants, stale snapshot refusal, exact replay no-op and mismatched payload refusal on isolated native PG. Test independent sessions competing for same key and last stock. Existing PGlite tests are not native concurrent PG. Apply only under Agent 5 release authorization, transactional short lock timeout; on failure rollback transaction. For post-commit recovery use reviewed forward-only migration preserving payload binding; do not restore vulnerable replay or rewrite audit ledger.

## Coordination
Agent 1: existing authorization and registration retained; need new common interface to finalize additional handlers. Agent 3: use existing product/variant/package IDs, customer_input_schema, authoritative quote/hash/currency and validated media references. No visual processing changes. Agent 4: store_events is best-effort analytics, not a transactional outbox; store_paid_delivery_jobs provides leased retry jobs for specific receipt/email kinds, not a general event bus. Proposed (NOT implemented/agreed) v1 envelope: event_id, event_type, schema_version=1, aggregate_id, aggregate_version, occurred_at, payload. Types product.published, product.updated, order.paid, inventory.changed. Record event atomically with authoritative mutation; durable leased retry, stable idempotency key, consumer dedupe, no secrets/PII, no client payment assertion. Coordinate with Agent 4 before choosing shared outbox schema. Do not create parallel event service. Agent 5 owns all prod DDL, deployment and final receipt.

## Evidence / QA
16/16 local merchant MCP and PGlite tests; 10/10 restored auth guard tests. Initial broader regression: 179/185, six existing payment fixture failures due to absent DB rail lookup. After repair, payment and order rail fixture suites 23/23. Consolidated test result and typecheck must be verified separately. Connected MCP read-only overview returned internal error; no remote tool acceptance claimed.
QA matrix outstanding for deployed/isolated end-to-end: physical/digital/free/preorder; multiple variants; guest/member; XP redemption/stacking; MY/foreign shipping; concurrent last stock; expired quote; invalid promotion; timeout retry; actual sandbox payment; duplicate webhook; partial refund; digital entitlement and unauthorized download; frontend/MCP/backend parity. Local unit/fixture tests cover portions only. No production merchant price, stock, order, refund or payment mutation.
Release gates: branch push only after required checks; no main merge, no force, no bypass. Agent 5 to verify branch SHA and integrate. Full program NO-GO pending master, contracts, remaining implementation, and acceptance.

Consolidated local regression: 17 files, 165/165 tests passed. One existing webhook test logged a mocked store_events upsert warning; durable event delivery remains unverified.


## Round 2 implementation and convergence (2026-11-24)

Master: recovered exact owner specification in master-spec-owner-20261124.md; 20 domains. Agent 02 owns 1-4 and 8-14. Agent 01 module contract: PR #187, commit d2d92e0eef7d7eccb185895c8ef13412bb3ff11f, src/lib/mcp/domains/contracts.ts. The new agent2CommerceModule exports actual handlers; Agent 01/05 must compose it into shared registry. Existing source branch baseline b9c675f5c2ab42ebddb4e33cdf79d301b89459e9; merged origin/main 1673142b8190c57f034118159982c4671a6fd764 without rewriting history.

Implemented:
- Merchant confirmation key locks before audit read in both existing pricing/shipping RPCs, historical payload binding preserved; kit package ownership and price bounds aligned. MCP handlers re-read exact receipts when a concurrent commit occurs between audit and snapshot reads.
- Inventory adjustment service + signed preview + transactional receipt + bounded manual history. Existing stock/reserved authority; no new balances. Admin product variant metadata editor no longer overwrites stock on unrelated changes, and the legacy adjustVariantStock name delegates to same service. Existing bulk variant RPC now locks variant rows before comparing snapshot and refuses a held-stock floor violation or dropping a held SKU. Manual history is not a complete order/reservation/transfer ledger.
- Explicit tax policy v1 preserves existing no-separate-charge behavior; current and personalized quote versions use same policy; shared staff-only guest tax preview validates real current quote. No unapproved rates, no order/payment, no notification side effects from skipped offers. Existing policy is not a legal tax determination.
- New MCP source handlers: store_adjust_inventory, store_get_inventory_history, store_preview_tax. Registration through agent2CommerceModule pending shared registry integration and deployed discovery. Do not call source existence live MCP acceptance.

### Native QA and release gates
Native script: scripts/test-omnicommerce-merchant-native-pg.sh (local disposable PostgreSQL 18.6 as postgres, fresh isolated DB, no remote credentials). Negative control reproduced old same-key race. 8 merchant + 10 inventory checks passed including observed two-backend lock waits, exact retry, changed payload, rollback retry, stale snapshot, concurrent last stock, existing paid trigger replay, hold invalidating adjustment preview, held floor, digital kind refusal, role grants. Source extracts actual reservation/paid trigger from 20260906112000. This is not a full native refund/provider/deployed checkout run. Focused Vitest: 28 merchant and restore checks, 5 signed adjustment checks, 2 tax policy checks, 95 quote/refund/webhook checks passed (130 distinct tests). Existing mocked store_events warning persists; not delivery proof. Full tsc and independent review gates must be recorded separately; no production build, no production DDL, no live payments.

### Agent 05 migration packet (forward only, no backfill)
Apply only after independent review and target snapshot in coordinator-assigned order:
1. 20261124180000_omnicommerce_merchant_replay_payload.sql (previous source packet, dependency 20261108170000).
2. 20261124181000_omnicommerce_merchant_replay_lock.sql (replaces mcp_confirm_merch_kit_prices and mcp_confirm_shipping_rate; dependency 180000; same ACL and existing audit unique key).
3. 20261124182000_omnicommerce_inventory_adjustment_v1.sql (new snapshot/confirm RPCs; depends on products, product_variants stock/reserved, has_role, store_audit_log idempotency key and existing merchant lock namespace; no table or policy changes).
4. 20261124183000_omnicommerce_variant_reservation_fence.sql (replaces confirm_store_variant_set; dependency 20261017095000 and existing reserved column).
Preflight: inspect actual function signatures/definitions/ACLs, check timestamp collisions, check required columns and indexes, compare against exact prior approved sources. SQL examples:
SELECT proname,pg_get_function_identity_arguments(oid),prosecdef,proacl FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('mcp_confirm_merch_kit_prices','mcp_confirm_shipping_rate','store_inventory_adjustment_snapshot_v1','store_confirm_inventory_adjustment_v1','confirm_store_variant_set');
SELECT count(*) FROM public.product_variants WHERE stock<0 OR reserved<0 OR reserved>stock;
SELECT count(*) FROM public.store_audit_log WHERE idempotency_key IS NOT NULL;
SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='store_audit_log';
No backfill or historical adjustment. If anomalous data found, investigate separately; never clamp historical stock blindly. Verify service_role-only EXECUTE, anon/authenticated denied, staff role rechecked, exact receipt replay, stale floor and no partial mutations. Use disposable PG two connections before target release. Use reviewed forward repair, never restore vulnerable replay or overwrite historical financial/audit state. Transaction abort is rollback before commit. Coordinate order with Agent 01/03/04. No production application authorized by this source lane.

### Remaining convergence by master domain
| Domain | Round 2 delta | Open acceptance/implementation |
|---|---|---|
| 1 Products/catalog | Existing lifecycle preserved | All master CRUD/revision/bulk/export/status parity, types and legal role E2E |
| 2 Variants/customization | Metadata stock isolation, bulk hold fence | Barcode/checksum and options, size chart, full personalization/package matrix |
| 3 Collections/relationships | Existing routes preserved | Collection rules, related/upsell full lifecycle and MCP parity |
| 4 Inventory/procurement | Signed adjustment/history, native last-unit/hold protection | Location model, transfers, complete immutable movement ledger incl. checkout, suppliers, purchase orders, forecasting, alert management |
| 8 Pricing/markets | Native kit replay, current tax policy v1 | Market/currency, scheduling, history/restore, price parity across channels, tax approval for any new rates |
| 9 Promotions/loyalty | Quote regression | Full combinations, gift cards/store credit if supported, usage concurrency |
| 10 Cart/checkout/payments | Native last unit and paid trigger replay; quote regressions | Real guest/member/cart/XP/expiry, provider sandbox receipts and recovery, native full finalizer |
| 11 Orders/fulfillment/returns | Refund fixture regressions | Native two-connection refund ledger and provider proof, draft orders/partial fulfill/returns/exchanges |
| 12 Shipping/tax/logistics | Shipping replay, real tax quote preview | Zones/profile/pickup/delivery/carrier capability, tax report and approved tax rules |
| 13 Digital/subscriptions | Existing entitlement authorities preserved | Upload/replace/expiry/download and guest claim E2E, subscriptions where supported |
| 14 Customer/CRM | Existing accounts preserved | Segment/consent/export, customer scoped operations and RLS/role QA |
Cross-agent event outbox remains open: existing store_events is not transactional delivery; audit receipt is atomic but is not a full versioned event system. Do not claim event delivery. Agent 03 owns media; Agent 04 event consumers/SEO; Agent 01 composition. No production release or whole-program acceptance claimed.

Research used for design: https://shopify.dev/docs/apps/build/apis/graphql-admin/implementing-idempotency and inventoryAdjustQuantities docs (durable idempotency + reason/reference receipts); https://github.com/google/elephant-goldfish-model (fresh-context review). Spec Kit installed speckit-analyze/implement/converge skill instructions inspected, 037 prerequisite checker invoked with SPECIFY_FEATURE_NO_PERSIST=1. Master-specific coverage/convergence is recorded here rather than editing another agent's existing spec checklist. Open requirements are not marked complete.

Variant reservation fence: 10/10 existing+new PGlite checks passed (140 distinct focused Vitest checks in Round 2). Native concurrency of that specific bulk RPC is still pending. Local diff review 0 blocking/0 non-blocking findings. The separate Goldfish-style reviewer was launched read-only; independent verdict not yet available.
