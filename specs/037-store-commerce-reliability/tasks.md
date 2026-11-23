# Spec 037 — Authoritative task ledger

Ledger controller: one writer in `fix/037-store-commerce-integrity`. Each task has a proof standard; NEVER mark LIVE_ACCEPTED based on a screenshot, GitHub commit, or mocked test alone. Spec 035 and 036 remain separate linked programs.
Run checkpoint: 2026-11-23 MYT. R0 recovered `origin/main=7c029872a3f8`, Lovable synchronized and production R266 `10dfd15e-...`; active isolated worktree D:/app/ilwirsports2/_codex_work/spec037-store-commerce-integrity.

States: UNSTARTED / REPRODUCED / IMPLEMENTED_LOCAL / FOCUSED_TESTED / REVIEWED / CI_VERIFIED / MERGED / DEPLOY_REQUESTED / DEPLOY_VERIFIED / LIVE_ACCEPTED / BLOCKED / DEFERRED. A check in this file is **not** a claim of production acceptance.

| Task | Priority | Status | Owning path(s) and next proof | Owner annotation |
|---|---|---|---|---|
| 037-01 Physical stock classification | P0 | DEPLOY_VERIFIED | `src/lib/store-inventory-summary.functions.ts`, focused test; show only true physical variants, distinguish live sellable from archived/draft | Physical Stock 5,000,190; zero alerts |
| 037-02 Competition order classification | P0 | DEPLOY_VERIFIED | `src/lib/admin.functions.ts`, `src/routes/admin.orders*`, entitlement checks; order #62128B1B must not have packing/production CTA | Flex League sandbox order in Store |
| 037-03 HitPay gateway and webhook mode parity | P0 | UNSTARTED | `src/components/admin/payments/SecretCards.tsx`, `DomainMatrix.tsx`, payment server paths; sandbox-only signed fixtures | Live/sandbox vault & domain matrix |
| 037-04 Promo code redeem/quote parity | P0 | UNSTARTED | `src/routes/admin.promo-codes.tsx`, quote/discount core; 10% code quote-and-receipt tests | Promo codes |
| 037-05 Shipping quote and rates | P0 | UNSTARTED | `src/lib/*shipping*`, checkout; MY 0 per Spec035, foreign configured, digital no ship | Shipping rates |
| 037-06 Safe catalog publishing UX | P1 | DEPLOY_VERIFIED | `src/routes/admin.store.tsx`, `admin.store.versions.tsx`; remove persistent Deploy live button after relocating release action, preserve drafts/rollback | Deploy live + staging changes ready |
| 037-07 Admin store navigation/a11y | P1 | UNSTARTED | Store tab structure, 320px/375px/desktop and keyboard E2E | Today/Products/Collections/Bundles/Power-Ups/Import |
| 037-08 Checkout-to-success journey matrix | P0 | UNSTARTED | guest/member digital/physical/free/paid/league, duplicate/webhook/retry and dedicated success pages | Full customer journey |
| 037-09 Product bundles and optional gifts | P1 | UNSTARTED | `product_bundles`, quote/fulfillment; select gift, inventory cap, shipping compatibility | Complete the Kit / free gifts |
| 037-10 Import one-link/PagePilot/Firecrawl/APIFY | P1 | UNSTARTED | import draft extractor, SSRF/idempotency/media rights/preview; REA security vet before any install | One-link product import + Fetch |
| 037-11 Live conversion funnel truthful metrics | P1 | FOCUSED_TESTED | event timestamps/real SQL, no invented real-time streams; replay/late events | 258 views static funnel |
| 037-12 Analytics dashboards + live customer map | P1 | FOCUSED_TESTED | `admin.store.analytics.tsx`; source count freshness, privacy, segmentation, geo accuracy | Shopify Live View screenshots |
| 037-13 Merchant feeds & marketplaces | P1 | UNSTARTED | Google Merchant API + TikTok/Shopee export; correct availability/price changes with receipts | Google Merchant, XLSX, stock/feed |
| 037-14 Product page and storefront UX | P1 | UNSTARTED | price parity, five pillars, mobile readability, fast actions, accessible variants | Product page, Shopify-inspired UI |
| 037-15 Store Brain marketing & attribution | P2 | UNSTARTED | draft experiments require approval; event attribution, privacy, campaign state | Marketing brain |
| 037-16 Store MCP capability and connectivity | P1 | REPRODUCED | connected ILWIR store read methods internally failed; audit description/access and repair via role-safe MCP | All MCP actions, tools, new tools |
| 037-17 Obsidian 30×30 stock request | P0 / OWNER DATA APPROVAL | BLOCKED | Production 30 SKUs at 0, require inventory reconciliation and explicit preview/confirm through MCP, not SQL | 30 each variant |
| 037-18 Orders quick actions + financial categories | P1 | UNSTARTED | commerce vs membership vs flex/team vs tournament tab and action mapping, permission guards | Orders filters/status/quick actions |

## R0 captured proof
- 037-01 DB `SUM(product_variants.stock) = 5,000,190`, five nonphysical variants each `1,000,000`; full source summation of all product kinds in `summarizeInventory`.
- 037-02 `orders.id` starts `62128B1B`, paid 6000 cents MYR sandbox, no `order_items`, one fulfilled `flex_entry` entitlement with competition league and season, provider `hitpay` succeeded as sandbox record.
- 037-16 Connected ILWIR store MCP overview/health/orders/feed read calls returned internal errors; database SELECT via Lovable succeeded. Do not invent missing role or permanently failed state from this one observation.
- Audit baseline: 6 active published products, 2 draft; physical `ilwir-obsidian-energy` 30 variants at stock 0. 5 published/draft promo codes examined, **no redemption verified**.

## Phase gates
- R0 audit: source/DB/live identity, tool/schema and spec inventory — COMPLETE.
- 0/A: requirements mapped above; architecture decisions in [plan.md](plan.md), sign-off missing for stock quantity and payment changes.
- B: implement smallest non-destructive UI/read-only defect slice; focused red/green tests.
- C: 037-01 and 037-06 merged and live-identity verified. 037-02 source commit `2614454ba` passed protected push, exact Lovable header `6d0fba27-dfc8-4201-b112-15e3e88e80ce` live, two production database triggers installed; 40/40 focused/PGlite tests and independent security review passed. Authenticated order-detail acceptance still open. 037-12 low-stock fix commit `a5d145e5e` pushed with guard, Lovable deployment `8aadb701-8731-4900-9104-8a1ada761685` requested, production identity pending. 037-11 event-label correction local-only (24/24 targeted/UI tests).
- D: production deployment ID and Chrome role/mobile/desktop acceptance. No live payment transactions.
- R: reopen failed task only.
- E: monitor immutable receipts after real acceptance.

## Current checkpoint — 2026-11-23 09:12 MYT
18 tracked rows: **0 LIVE_ACCEPTED; 3 DEPLOY_VERIFIED (037-01, 037-02, 037-06); 1 DEPLOY_REQUESTED (037-12 low-stock subtask only); 1 FOCUSED_TESTED (037-11 event-label subtask); 1 BLOCKED (037-17 physical inventory write); 1 REPRODUCED (037-16 MCP tool failures); 11 UNSTARTED**. 037-02's authenticated Flex League order/detail acceptance remains open despite source and database guards being live. 037-11 lacks reliable visitor/session identifiers, so conversion rates remain explicitly event-based; no genuine unique-visitor claim. 037-12's revenue-domain split, customer map and authenticated QA remain open. Other provider/browser acceptance and real approved inventory receipt remain separate gates. R0 COMPLETE is an audit milestone, not a feature-completion claim.

- **2026-11-23 037-12/037-16 financial-report subtask (feature remains open):** separately reproduced an MCP `store_sales_report` source defect counting sandbox and Flex entitlement-only orders in merchandise revenue. Scoped branch `fix/037-mcp-live-revenue-truth-20261123` shares Admin Analytics' live-mode exclusion, requires merchandise lines, and refuses capped partial totals. RED→GREEN focused regression. Independent provider-capture reconciliation and remote MCP acceptance are OPEN; connected `echo` and `store_sales_report` returned internal errors. Do not promote 037-12/16 to LIVE_ACCEPTED.
- **REA executed** on public Shopify headless demo and ILWIR production; benchmark `rea-benchmark-20261123.md`. Mobile ILWIR product direct entry needed longer than 5 seconds to expose product details (15-second capture succeeded); address latency separately without claiming a permanent failure.

- **037-12 / 037-16 safety follow-up:** Secondary independent read-only reviewer identified server-cap, relation-classification, and invalid-data money-report risks. Source now requires exact PostgREST count, checks classification/money data, excludes mixed order totals pending allocation and exposes excluded-mixed count, normalizes historical payment modes. Focused **6/6 MCP report + 11/11 admin revenue** tests PASS; authenticated remote MCP and provider capture still NOT accepted. Existing host-remove-player confirm test is a separate known red baseline.

- **2026-11-23 reviewer follow-up:** Closed nested `order_items` client-embed truncation P1 with independent batched direct exact counts before emitting MCP daily/product totals. Added negative-control regression, focused report **7/7 PASS**; owner/provider/authenticated browser release gates remain open. Do not mark Spec037's full analytics task LIVE_ACCEPTED.

- **2026-11-23 release HOLD (snapshot boundary):** Third independent reviewer found a P1 race between the parent order report snapshot and separate `order_items` count reads. Mixed-order exclusion counter also lacks direct item-existence verification when embeds truncate. Current branch is source-tested and guard-passed but **NOT APPROVED for merge/live** without atomic read-only store sales aggregation and targeted concurrent DB fixtures. Keep 037-12/16 OPEN.

- **037-A17 / 037-12 atomic source proposal on stacked branch `fix/037-atomic-sales-snapshot-20261123`:** Replace PR #176's multi-statement report with a service_role-only STABLE read-only SQL snapshot. [x] code drafted; [x] local disposable PGlite SQL fixture tested; [x] 7 scoped MCP report tests before error injection; [ ] independent final actual-diff review; [ ] full protected gate; [ ] merged; [ ] target DB installation and true concurrent-session test; [ ] staff MCP remote and browser acceptance. **No production migration applied.** Do not mark financial reporting LIVE_ACCEPTED.

- **A17 independent review checkpoint (source only):** Separate Codex source-excerpt review found no P0 and two deployment P1 gates: service-role RLS/table grants and paid-state order↔entitlement transaction lifecycle. Read-only live SQL **confirmed service_role BYPASSRLS and three-table SELECT**; function absent from production. Entry checkout creates only `pending` orders before entitlement binding, but paid webhook/approval transition and actual concurrent target tests remain OPEN. No production SQL, customer/stock/payment writes. [ ] target two-session concurrency [ ] real remote MCP [ ] approved migration/deployed browser.
