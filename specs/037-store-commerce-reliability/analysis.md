# Spec 037 — R0 evidence and risk analysis (2026-11-23 MYT)

## Verified against connected sources
- Source: `src/lib/store-inventory-summary.functions.ts` selects `products.is_active` and nested `product_variants(stock,reserved)` and sums **all** variants regardless of kind or published status. Root cause of displayed 5m 'Physical Stock'.
- Production DB (read-only SELECT): `product_variants` 54 rows, stock total 5,000,190; five active `digital_download`/`power_up` variants each 1m; physical catalog includes active Obsidian 30 variants at 0, 145 archived physical, 45 draft physical. Do not conflate warehouse on hand and live sellable stock.
- Source: `src/lib/admin.functions.ts::listOrders` selects `orders,order_items` only and uses status counts across every order; default `/admin/orders` includes non-merchandise entitlement-only records and exposes packing flow. May need typed line-level classification and separate counts.
- DB: `62128B1B` has `order_items=0`, `order_entitlements.kind=flex_entry,state=fulfilled`, total 6000 cents MYR, payment_mode sandbox, provider HitPay succeeded. It is competition-related, not proof of a live merchandise transaction.
- Source: `src/routes/admin.store.tsx` has persistent `Deploy live` button calling `deployStoreLive`. Server `src/lib/store-admin.functions.ts` invokes `supabase.rpc('deploy_store_live')`. Drafts currently remain private until explicit release; preserve this invariant.
- Source: `src/routes/admin.store.versions.tsx` shows historical versions and rollback, but no publish action. Removing button now would strand drafts.
- Production discounts: 1 draft / 4 published 10% code rows, all 0 used; not a checkout test. Shipping schema has region/rate_cents/free_above_cents; actual rates/quotes still need inspection.
- ILWIR connected read-only commerce MCP commands attempted (store_overview, store_operations_health, store_list_orders, channel_feed_status) each failed internally; underlying failure cause not established; no writes attempted.
- R266 deployed: custom HTTP header x-deployment-id `10dfd15e-ca36-4974-a407-6c990b347d46`. Site 200 only proves site exists, not affected store workflows.
- R0 Windows: separate stale root D:/app/ilwirsports2 master vs synced isolated source at origin/main `7c029872a`, fresh 037 isolated branch created from that SHA. Spec Kit 0.16.4, not assumed latest.

## External, source-attributed patterns (not code copied)
- Shopify [product variant inventory](https://shopify.dev/docs/api/admin-graphql/latest/input-objects/ProductVariantSetInput): physical vs electronic delivery; explicit tracked inventory.
- Shopify [discount function](https://shopify.dev/docs/api/functions/latest/discount): cart/order/shipping classes and stacking rules.
- Shopify [order object](https://shopify.dev/docs/api/admin-graphql/latest/objects/Order): financial, line-item and fulfillment separation.
- Google [Merchant API](https://developers.google.com/merchant/api/overview) supersedes Content API for Shopping; integration credentials/provider account are not verified.
- HitPay [sandbox testing](https://hitpayapp.com/sg/blog/hitpay-sandbox): test transactions stay isolated. Provider-side production webhook and signing receipts remain unverified.
- Owner [REA](https://github.com/morluto/rea): reverse engineering MCP candidate requiring license/security/permission review, not an authorization to scrape private interfaces.

## Red flags / not demonstrated
- An internal admin LIVE badge does not prove the platform is using production credentials for every rail.
- Published promo codes do not prove discount quote, checkout or refund parity.
- Screenshot 'last 258 views' can be correct over a window; staleness must be evaluated with event timestamps and new valid events before declaring it broken.
- Stock 30 per variant is a proposed business inventory input, not supported by current DB or warehouse receipt; do not mutate until confirmation.
- A visible green Publish button must not trigger an entire staged release without preview of affected items.
- CI, new commit, release request and live acceptance for **Spec 037** have not happened as of this R0 document.

## Owner 19-annotation and V4 reconciliation (2026-11-23)

Two owner source prompts received: the newer `SPEC 037 COMMERCE COMPLETION MISSION` enumerates 037-A01–A19, and the older `MASTER AGENT PROMPT` broadens product/Shopify-grade customer/admin/back-end parity. Both keep this specification authoritative. Exact original screenshot IDs were not supplied in current files, so each ledger section uses the explicit owner heading and flags screenshot linkage as unverified; no invented screenshots.

Read actual repository source routes before mapping: `admin.store*.tsx`, `admin.orders*.tsx`, `admin.payments.tsx`, `src/lib/product-import-*.ts`, `src/lib/store-analytics-revenue.ts`, `src/lib/store-order-ops.server.ts` and `src/lib/mcp/tools/`. The observed MCP namespace includes product drafts/media/variants, shipping, promos, orders/refunds, marketing and analytics, but **real remote `echo` and sales tools fail internally**; tool presence is not acceptance.

Source and provider revalidation: GitHub `main ceac735c9`, open draft PR #175 `f86b21d5`, open draft PR #176 `b709f70a`; Lovable imported `ceac735c9` but no latest new deployment claimed. Existing V4 prompt templates are on the remote PC, inspected as references (not an executed skill). Owner's instruction to keep stock/money/QA safe overrides any wish for unconditional publish.

Known explicit discrepancy to resolve first: independent PR #176 reviewer found separate parent/entitlement and direct child count reads are not one PostgreSQL snapshot. Fix requires a single atomic read-only query/transaction and concurrent modification proof; in-memory count tests alone are not acceptance.

## 2026-11-23 A17 atomic sales-report snapshot source slice (stacked on PR #176)

Independent review of #176 documented a P1 read-race: the REST parent `orders/order_entitlements` result and subsequent `order_items` HEAD counts use separate PostgreSQL MVCC statements. Equal counts do not prove order/line/entitlement consistency if concurrent writes occur. This branch proposes `public.store_merchandise_sales_snapshot_v1(p_from,p_to)`, a **single STABLE SQL SELECT**: ordered bounded orders, correlated merchandise `jsonb_agg`, and count of entitlements computed with the **same statement snapshot**. The service role alone may execute (SECURITY INVOKER and default function execute revoked from PUBLIC/anon/authenticated); staff roles still checked at the existing MCP server guard.

Local disposable PGlite tests execute the proposed SQL verbatim, check 4 mixed/sandbox/live cases, role ACL, before/after committed changes, and 5001 cap. This is **not** a two-session concurrent target PostgreSQL test, migration installation, real provider settlement, or remote MCP acceptance. PostgreSQL 17 docs `xfunc-volatility.html` confirm STABLE functions use calling statement MVCC; Supabase official functions docs recommend explicit EXECUTE revocations. Owner must approve any production migration after lock plan and authenticated sandbox acceptance.

Current source report remains **order-status value**, not provider-captured revenue. Does not repair Admin Analytics vs MCP projection parity or legacy null modes; further A17 work remains.
