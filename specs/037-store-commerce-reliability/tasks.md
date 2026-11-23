# Spec 037 — Authoritative task ledger

Ledger controller: one writer in `fix/037-store-commerce-integrity`. Each task has a proof standard; NEVER mark LIVE_ACCEPTED based on a screenshot, GitHub commit, or mocked test alone. Spec 035 and 036 remain separate linked programs.
Run checkpoint: 2026-11-23 MYT. R0 recovered `origin/main=7c029872a3f8`, Lovable synchronized and production R266 `10dfd15e-...`; active isolated worktree D:/app/ilwirsports2/_codex_work/spec037-store-commerce-integrity.

States: UNSTARTED / REPRODUCED / IMPLEMENTED_LOCAL / FOCUSED_TESTED / REVIEWED / CI_VERIFIED / MERGED / DEPLOY_REQUESTED / DEPLOY_VERIFIED / LIVE_ACCEPTED / BLOCKED / DEFERRED. A check in this file is **not** a claim of production acceptance.

| Task | Priority | Status | Owning path(s) and next proof | Owner annotation |
|---|---|---|---|---|
| 037-01 Physical stock classification | P0 | DEPLOY_VERIFIED | `src/lib/store-inventory-summary.functions.ts`, focused test; show only true physical variants, distinguish live sellable from archived/draft | Physical Stock 5,000,190; zero alerts |
| 037-02 Competition order classification | P0 | DEPLOY_REQUESTED | `src/lib/admin.functions.ts`, `src/routes/admin.orders*`, entitlement checks; order #62128B1B must not have packing/production CTA | Flex League sandbox order in Store |
| 037-03 HitPay gateway and webhook mode parity | P0 | UNSTARTED | `src/components/admin/payments/SecretCards.tsx`, `DomainMatrix.tsx`, payment server paths; sandbox-only signed fixtures | Live/sandbox vault & domain matrix |
| 037-04 Promo code redeem/quote parity | P0 | UNSTARTED | `src/routes/admin.promo-codes.tsx`, quote/discount core; 10% code quote-and-receipt tests | Promo codes |
| 037-05 Shipping quote and rates | P0 | UNSTARTED | `src/lib/*shipping*`, checkout; MY 0 per Spec035, foreign configured, digital no ship | Shipping rates |
| 037-06 Safe catalog publishing UX | P1 | DEPLOY_VERIFIED | `src/routes/admin.store.tsx`, `admin.store.versions.tsx`; remove persistent Deploy live button after relocating release action, preserve drafts/rollback | Deploy live + staging changes ready |
| 037-07 Admin store navigation/a11y | P1 | UNSTARTED | Store tab structure, 320px/375px/desktop and keyboard E2E | Today/Products/Collections/Bundles/Power-Ups/Import |
| 037-08 Checkout-to-success journey matrix | P0 | UNSTARTED | guest/member digital/physical/free/paid/league, duplicate/webhook/retry and dedicated success pages | Full customer journey |
| 037-09 Product bundles and optional gifts | P1 | UNSTARTED | `product_bundles`, quote/fulfillment; select gift, inventory cap, shipping compatibility | Complete the Kit / free gifts |
| 037-10 Import one-link/PagePilot/Firecrawl/APIFY | P1 | UNSTARTED | import draft extractor, SSRF/idempotency/media rights/preview; REA security vet before any install | One-link product import + Fetch |
| 037-11 Live conversion funnel truthful metrics | P1 | UNSTARTED | event timestamps/real SQL, no invented real-time streams; replay/late events | 258 views static funnel |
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
- C: 037-01 fully merged with protected guard and live deployment identity; 037-06 merged `53d830ac5` after protected guard, Lovable deployed header `eec4a56d-f3c4-41b8-ba56-7be9b90f39cf` confirmed live on 2026-11-23; 037-02 is local-only with 39/39 focused tests including 7 disposable PostgreSQL trigger tests, with second independent review/TypeScript/production migration gate pending.
- D: production deployment ID and Chrome role/mobile/desktop acceptance. No live payment transactions.
- R: reopen failed task only.
- E: monitor immutable receipts after real acceptance.

## Counts at creation
18 tracked rows: **0 LIVE_ACCEPTED; 2 DEPLOY_VERIFIED (037-01 and 037-06 exact production headers), 1 DEPLOY_REQUESTED (037-02), 1 FOCUSED_TESTED (037-12 low-stock subtask only), 1 BLOCKED (037-17 inventory write), 1 REPRODUCED (037-16 MCP failure), 12 UNSTARTED**. 037-12's revenue classification, customer map, and live authenticated QA remain open. 037-02 is locally implemented and focused/PostgreSQL tested but may not be released until high-severity independent review findings are resolved. Authenticated admin/browser proof and external provider receipts are separate gates. 037-02 requires full TypeScript, independent security review, merge and live QA. R0 COMPLETE is a separate phase event, not an implemented feature.
