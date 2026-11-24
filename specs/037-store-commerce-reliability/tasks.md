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

## New owner instruction crosswalk (2026-11-23) — A01–A19

- [x] **Ledger artifact only:** wrote and counted 19 distinct owner items `037-A01`–`037-A19` in [owner-annotations-19.md](owner-annotations-19.md), including role/route/backend/MCP, security, test, GitHub, Lovable, acceptance and blockers. `[x]` marks **only the ledger row inventory** — **not any functionality, merge or production acceptance**.
- [x] **Source capability inventory only:** [mcp-capability-matrix.md](mcp-capability-matrix.md) lists 16 merchant families and source names. Actual connected MCP still NOT_ACCEPTED due internal tool errors; do not equate source presence with functionality.
- [ ] **A17 / task 037-12 money P0:** replace PR #176 parent/child multi-query report with transaction-consistent read-only PostgreSQL snapshot; concurrent updates, error-path tests and independent review before merge. Existing source PR #176 is draft.
- [ ] **A08 / task 037-16 MCP P0:** identify connected MCP tool errors and prove remote login/role, hosted uptime with laptop off, typed draft→preview→authorized publish, and audit.
- [ ] **A13/A14 payment P0:** sandbox signed webhook and disabled-method direct-path acceptance, no live mode switch.
- [ ] **A01–A07, A09–A12, A15–A16, A18–A19:** see individual rows; none LIVE_ACCEPTED. Do not obscure owner requirements behind the older 18 task groups.

- [x] **Owner-ledger regression guard, source-tested only:** `node scripts/verify-spec037-owner-ledger.cjs` returned `SPEC 037 OWNER LEDGER: OK — 19 owner rows / 16 MCP families`; a damaged temporary register yielded nonzero FAIL (negative control), without modifying the source register. This verifies loss detection, **not** storefront implementation.

- [x] **037-A08/037-16 MCP read-only subcriterion:** actual connected `ilwir` namespace `echo`, overview, ops health, catalog search, feed status, sales report and 7-day analytics produced valid structured read outputs. **Only this subcriterion passes.** `ilwirsports` duplicate alias Echo still errors, and any remote product write/publish or PC-off uptime is untested. [ ] Full hosted CRUD/least-privilege/approval proof.
- [x] **037-A17 finance diagnostic subcriterion:** independent production SQL verified connected MCP overview `gross_cents=823200` is all-status order total (sandbox 820950 cents, abandoned 668940 cents), **not verified captured GMV**. 7-day connected analytics reported `revenue_cents=0`. [ ] Correct owner-facing labeling/canonical agreement, atomic snapshot and provider receipts. Keep A17 overall REPRODUCED, not LIVE_ACCEPTED.

## Spec 037 integration update — 24 Nov 2026 MYT (documentation-only, no false closure)
- **Do not renumber or replace the original eighteen `037-01`–`037-18` workstreams above.** Keep all eighteen historical statuses and proof requirements. The new owner screenshot IDs are an **overlay**, not replacement tasks.
- **Canonical owner acceptance ledger:** [28-stage matrix](owner-annotations-28.md), detailed [original 19](owner-annotations-19.md), detailed [new nine](owner-annotations-09-customer.md), and [16 MCP family matrix](mcp-capability-matrix.md). Only Agent 5 integration lane may update merged/deployed/live/owner boxes. `node scripts/verify-spec037-owner-ledger.cjs` and `node --test scripts/test-spec037-owner-ledger.cjs` protect all four counts (19, 9, 16, 18).
- **A20 Store header icons**, **A21 digital library**, **A22 customer Orders/support**, **A23 abandoned/savings**, **A24 wishlist**, **A25 cart drawer/synchronization**: Agent 2 PR #181 and checkout/entitlement owners; crosswalk to old workstreams 037-08/037-14/037-18; statuses all **not LIVE_ACCEPTED**.
- **A26 personalization CTA**, **A27 taxonomy filtering**, **A28 localization consistency**: Agent 3 PR #183 and Agent 2 storefront coordination; old workstreams 037-13/037-14. A27/A28 were reproduced on guest live /store: duplicate physical gear labels in English, Malay, Arabic and Indonesian on the same category bar. All nine new A20–A28 remain **not LIVE_ACCEPTED**.
- **Release blocker:** GitHub account Actions billing rejection (not TypeScript). No new CI-positive SHA; required private-repo branch protection could not be read through current integration (403). Owner/admin must establish documented [free release process](free-release-process-20261124.md) and controlled workflow stop before any further push/merge. No security gate bypass, no paid minutes. Lovable imported still `ceac735c9b2e71570bc150f8ac19d5258a59cde2` baseline.
- **Counters:** Original accepted 0/19; new 0/9; overall 0/28; MCP fully accepted 0/16. These are acceptance counts, not source-development percentages.

## Spec 037 A29–A31 owner additions — 24 November 2026
- Original 037-01–037-18 task rows are unchanged. New A29 product thumbnails/video and A30 merchant responsive action layout crosswalk to 037-07/037-14/037-16; A31 audited early-access promotional OFF/ON display crosswalks to 037-14/037-15 and admin feature flag settings.
- Authoritative acceptance is now [owner-annotations-31.md](owner-annotations-31.md); details [owner-annotations-03-media-and-promo.md](owner-annotations-03-media-and-promo.md). Historical 28-row ledger is retained unchanged, original A01–A19 and A20–A28 details are not rewritten.
- PR #181 latest source 219a142aa319d592c83bf13fb26934f3130e2558 is *not deployed*. A29–A31 start unchecked and are not live-accepted until independent review, exact merge/deploy and authenticated browser/DB proof.

- **2026-11-23 037-12/037-16 financial-report subtask (feature remains open):** separately reproduced an MCP `store_sales_report` source defect counting sandbox and Flex entitlement-only orders in merchandise revenue. Scoped branch `fix/037-mcp-live-revenue-truth-20261123` shares Admin Analytics' live-mode exclusion, requires merchandise lines, and refuses capped partial totals. RED→GREEN focused regression. Independent provider-capture reconciliation and remote MCP acceptance are OPEN; connected `echo` and `store_sales_report` returned internal errors. Do not promote 037-12/16 to LIVE_ACCEPTED.
- **REA executed** on public Shopify headless demo and ILWIR production; benchmark `rea-benchmark-20261123.md`. Mobile ILWIR product direct entry needed longer than 5 seconds to expose product details (15-second capture succeeded); address latency separately without claiming a permanent failure.

- **037-12 / 037-16 safety follow-up:** Secondary independent read-only reviewer identified server-cap, relation-classification, and invalid-data money-report risks. Source now requires exact PostgREST count, checks classification/money data, excludes mixed order totals pending allocation and exposes excluded-mixed count, normalizes historical payment modes. Focused **6/6 MCP report + 11/11 admin revenue** tests PASS; authenticated remote MCP and provider capture still NOT accepted. Existing host-remove-player confirm test is a separate known red baseline.

- **2026-11-23 reviewer follow-up:** Closed nested `order_items` client-embed truncation P1 with independent batched direct exact counts before emitting MCP daily/product totals. Added negative-control regression, focused report **7/7 PASS**; owner/provider/authenticated browser release gates remain open. Do not mark Spec037's full analytics task LIVE_ACCEPTED.

- **2026-11-23 release HOLD (snapshot boundary):** Third independent reviewer found a P1 race between the parent order report snapshot and separate `order_items` count reads. Mixed-order exclusion counter also lacks direct item-existence verification when embeds truncate. Current branch is source-tested and guard-passed but **NOT APPROVED for merge/live** without atomic read-only store sales aggregation and targeted concurrent DB fixtures. Keep 037-12/16 OPEN.

- **037-A17 / 037-12 atomic source proposal on stacked branch `fix/037-atomic-sales-snapshot-20261123`:** Replace PR #176's multi-statement report with a service_role-only STABLE read-only SQL snapshot. [x] code drafted; [x] local disposable PGlite SQL fixture tested; [x] 7 scoped MCP report tests before error injection; [ ] independent final actual-diff review; [ ] full protected gate; [ ] merged; [ ] target DB installation and true concurrent-session test; [ ] staff MCP remote and browser acceptance. **No production migration applied.** Do not mark financial reporting LIVE_ACCEPTED.

- **A17 independent review checkpoint (source only):** Separate Codex source-excerpt review found no P0 and two deployment P1 gates: service-role RLS/table grants and paid-state order↔entitlement transaction lifecycle. Read-only live SQL **confirmed service_role BYPASSRLS and three-table SELECT**; function absent from production. Entry checkout creates only `pending` orders before entitlement binding, but paid webhook/approval transition and actual concurrent target tests remain OPEN. No production SQL, customer/stock/payment writes. [ ] target two-session concurrency [ ] real remote MCP [ ] approved migration/deployed browser.
