# ILWIR SPORTS — Spec 037 Agent 2/5 isolated UI lane
Updated 2026-11-23 MYT. Branch: `feat/037-agent2-commerce-ux` from `ceac735c9`.
**Status: implementation in isolated source, partial; NOT live, NOT owner-accepted.**
Agent 5 owns Spec037 shared ledger and integration; do not merge this note as proof of full acceptance.

## Spec Kit V4 chain and decision record
- **Specify**: Owner requirements from Spec037/PR #177, exact A01/A02/A03/A07/A16/A18/A19 and display of A15; public storefront and post-purchase are also Agent2's scope but remain unimplemented here.
- **Clarify**: Preserved the authoritative server order business domain and product-kind source. No client-owned payment/revenue, fulfilment, refund, checkout or entitlement calculations; risky parcel actions fail closed if order kind is missing or mixed. Saved filters are *page-local* (50 server results/page); no global filtering claim. Public QA fixtures never auto-publish. Agent5 must coordinate unresolved typed contracts with Agent1/3/4.
- **Plan**: Revise navigation, catalog version and publication-state presentation, products listing, orders list saved views, type-safe order-detail presentation; preserve existing TanStack/React and release rules; no direct main, database mutation, or Lovable publish.
- **Tasks**: Source and local regression list below. All unchecked gates remain explicit, even when source code exists.
- **Analyze**: Inspected `src/routes/admin.store.tsx`, `admin.store.products.tsx`, `admin.orders.tsx`, `admin.orders.$id.tsx`, `admin.store.versions.tsx`, `src/lib/store/order-business-domain.ts`, `src/lib/product-capabilities.ts`; compared Shopify public docs for index/filters/Polaris patterns and PR176's pre-existing REA benchmark (NOT an Agent2 screenshot run). Full new 19-annotation register read at PR177.
- **Implement**: Grouped nav with accessible mobile disclosure; server-backed compact publication banner; catalog version counts and permissioned rollback preview with exact-version-label confirmation; products title/SKU/status filters and preview path; orders persisted per-device saved view filters, authoritative category/payment, no invented revenue; physical-only quick/parcel controls on the orders index and detail, safe category-specific summaries.
- **Converge**: New tests and focused existing suites plus TypeScript; final regression and human review pending. Mobile screenshots, authenticated customer/admin interactions, deployment, payments/entitlements and customer acceptance are separate hard gates, not inferred from unit tests.

## Per-owner annotation acceptance: check only evidence
Legend: implementation can be *partial* while checkbox remains unticked; review and release are Agent5 approval gates.

| ID | Implemented | Function tested | Mobile & a11y tested | Reviewed | PR ready | Deployment verified | Live customer/admin accepted | Exact scope/gap |
|---|---|---|---|---|---|---|---|---|
| A01 | [x] | [x] | [ ] | [ ] | [ ] | [ ] | [ ] | Eight workspace nav plus mobile details, breadcrumbs, links and aria-current; real authenticated cross-role/browser still needed. |
| A02 | [x] | [x] | [ ] | [ ] | [ ] | [ ] | [ ] | Removes misleading persistent 'Catalog in sync'; differentiates published, private merchant draft and QA. Scheduled backend status preserved. |
| A03 | [x] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | Version history status and server-previewed typed confirmation, safe snapshot gating. Actual rollback **not executed**; no live QA. |
| A07 | [ ] | [x] | [ ] | [ ] | [ ] | [ ] | [ ] | Product search/SKU/status, thumbnail, preview, empty states and touch targets; desktop resource table, global saved filters, variant stock detail, deeper editor and public QA acceptance remain. |
| A16 | [ ] | [x] | [ ] | [ ] | [ ] | [ ] | [ ] | Per-device saved page-local category/payment/action filters. Provider, date, customer, fulfilment and backend-global saved views await Agent1 API; never present partial filtered counts as global. |
| A18 | [ ] | [x] | [ ] | [ ] | [ ] | [ ] | [ ] | Orders nav, page filter, explicit sandbox/pending amounts not live revenue, restrict quick parcel actions to all-physical server projection; full command center authoritative action APIs pending. |
| A19 | [ ] | [x] | [ ] | [ ] | [ ] | [ ] | [ ] | Category panels, entitlement states and physical-only packing/stepper with read-only nonphysical panel. Real membership tier/renewal/digital license/XP expiry/physical returns need typed backend fields, browser and server checks. |
| A15 display | [ ] | [x] | [ ] | [ ] | [ ] | [ ] | [ ] | Flex League UI depends on Agent1 server domain, Agent4 MCP alignment; no parcel UI for confirmed competition. Server source of truth not resolved here. |

This lane's `Implemented` x means *the scoped slice described above*, not the entire annotation owner's full scope. **All seven owner annotations remain not fully live accepted.** Public storefront and post-purchase: **NOT DONE** in this source patch. Authenticated role, tablet/mobile, 320/375/493/desktop captures and reduced-motion: **NOT DONE**; no screenshots fabricated. No money, product, catalog, payments or production data written.

## Exact code and evidence
- `src/components/admin/StoreMerchantNav.tsx` — responsive eight-workspace nav, keyboard accessible link states.
- `src/routes/admin.store.tsx` — nav integration and compact live catalog-status copy; existing safe release control preserved.
- `src/routes/admin.store.versions.tsx` — publication counts and safe, staff-authorized rollback preview.
- `src/routes/admin.store.products.tsx` + `src/lib/store/merchant-product-index.ts` — search/status/thumbnail/preview and action touch targets.
- `src/routes/admin.orders.tsx` + `src/lib/store/merchant-order-views.ts` — saved preference filters, accurate page-local explanation, server-truth category; parcel quick actions fail closed.
- `src/routes/admin.orders.$id.tsx` + `src/lib/store/merchant-order-presentation.ts` — category panels and physical-only fulfilment UI.
- Four tests: `src/test/037-agent2-merchant-navigation.test.tsx`, `src/test/037-agent2-product-index.test.ts`, `src/test/037-agent2-order-views.test.ts`, `src/test/037-agent2-order-presentation.test.ts`.
- Updated one existing `037-catalog-release-ux.test.ts` assertion from the old misleading banner to new honest count copy.
- New-focused suites are included in the final 110/110 passing results across 12 suites, 2026-11-23 20:46 MYT.
- TypeScript `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` with `NODE_OPTIONS=--max-old-space-size=8192`: first, second and final after additional source changes all exit 0; latest 2026-11-23 20:47 MYT.
- Existing regressions initial run: 85/86 pass with one stale text expectation. Next run 103/103 pass (10 suites, 2026-11-23 20:10 MYT). Follow-up pass was 109/110, its sole failure a stale `View store` location assertion; after correction the final focused regression run passed 110/110 across 12 suites (2026-11-23 20:46 MYT).

## Critical cross-agent blocker: #62128B1B
Read-only production MCP response for `62128b1b-fbcf-4083-9519-fd67af6777f2` reported sandbox RM60 paid, items=[], entitlements=[], and `allowed_next_statuses` including `packed`. This conflicts with repository's verified prior league entitlement fulfillment and competition parcel guard. **Agent1** to reconcile canonical order read model and backend action policy, **Agent4** to fix MCP projection, **Agent5** to retain as an unaccepted A15/A18/A19 blocker. Posted to PR177 comment #7099919766; no production mutation.

## Typed interface requests for coordinator Agent 5
1. **Agent 1**: read-only per-order `business_domain`, line `product_kind`/`fulfillment_type`/`requires_shipping`, `payment_mode`, actual provider-captured amount/receipt vs sandbox and pending, category-specific `allowed_actions` returned from server, entitlement `kind/state/expires_at` and access-grant records. Order query needs safe server-side searchable pagination and saved-view filtering (category, status, mode, provider, date, fulfilment, customer, action), with audit-friendly totals/counts. Existing list API accepts only status/offset/limit.
2. **Agent 3**: product list item typed `product_kind`, `status`, `is_qa_fixture`, `publication_visibility`, `schedule`, `image`, `stock/variant SKU`, `display price from quote authority`; enclosing index consumes this without duplicating editor/import.
3. **Agent 4**: order MCP `store_get_order` entitlement and allowed-next-state parity with Agent1 and direct SQL. Do not expose a `packed` transition for a Flex League sandbox entitlement.
4. **Agent 5**: assess branch PR and merge only after cross-lane conflicts resolved; update central Spec037 acceptance ledger with exact proofs; perform production deployment/real browser acceptance separately.

## Safety and release
- No direct main push, force push, migration, payment changes, product creation, catalogue rollback, store publication, or Lovable AI activity.
- Do NOT conflate branch push, GitHub PR, Lovable sync, HTTP200, and live functional acceptance.
- Zero QA credentials or private financial records committed. No local production `vite build` (AGENTS owner law).
- Review tests, agent notes and diff before branch PR; then assign integration to Agent5.

## Skills and tooling evidence (truthful)
| Capability | How used | Evidence |
|---|---|---|
| Spec Kit V4 | Read source prompts and in-repo `AGENTS.md`, Spec037 and spec-* skill SKILL files; applied stages manually in this lane, no claim of slash-command CLI invocation | This exact decision record |
| Shopify resource patterns | Read official index-table and saved-view documentation, compared current route to public pattern | Search, saved views and accessible contextual actions |
| REA | Executed read-only public browser baselines via `rea capture-browser-scenario`: `/store` 320,375,493,768,1280 and Obsidian PDP 375; no local branch browser acceptance implied | `.agent2-evidence/rea-live-summary.json` (local-only, not committed), five captured screenshot SHA256s |
| Git + Desktop Commander Remote | Isolated Windows worktree, source modifications, Vitest and TypeScript execution | File diff / test process exit codes |
| Connected ILWIR MCP | Read-only live order and product inventory probes | Flex League contradictory projection; no mutations |

## 23 Nov supplemental implementation (follow-up after base commit 1333f03a1)

### Merchant
- **A01 / Today**: replaced dozens of decorative overview cards with three actionable merchant workflows. Verified all 25 destinations in `STORE_NAV_GROUPS` correspond to existing TanStack route modules. At narrow widths a collapsed keyboard-native workspace menu replaces eight wrapped tabs; secondary tool menu is also collapsed. Persistent View store link remains reachable.
- **A02 / A03**: in-sync status no longer persists above every merchant screen. Scheduled due releases and draft/error warnings remain actionable. Removed the duplicate rollback quick action from `StagingBar`, centralizing rollback in Version history with authoritative server preview, exact-label confirmation, and Radix focus-trapped dialogs. Create Catalog Version uses the same accessible dialog infrastructure.
- **A07**: desktop resource table at ≥1024px now complements mobile product cards. It lists image, actual returned status, type, variants/first SKU, on-hand quantity only when supplied (explicitly not sellable reserved-adjusted stock), listed price formatted only with a verified currency, and server-backed Preview/Edit/Duplicate/Archive/Restore/content-diff actions. Imports are collapsed, not removed. Await Agent3 typed stock and active/scheduled/QA contracts before considering complete.
- **A16 / A18 / A19**: source code remained on authenticated backend read models, with no money or mutation-service changes. Backend-global saved view filters remain blocked on Agent1 typed query API and server-authorized action projections.

### Customer storefront / post-purchase
- `src/components/store/Storefront.tsx` plus `storefront-discovery.ts`: server-supplied published items now searchable across physical/digital/XP; stable listed-price sorting and alphabetical sorting without changing pricing, product sources or checkout; results count and clearer empty/search; mobile single-column result at 320px; hero and countdown suppressed during filtered discovery. Existing separate Power-Up rail retained when no search/refinement.
- `src/routes/orders.tsx` plus `customer-order-views.ts`: owner-only order history gains page-local status filters and readable counts over authenticated `getMyOrders` output, plus helpful store/library actions for genuinely empty histories. No new entitlement, payout, shipment or payment decisions were introduced. Historical unknown statuses remain visible under All.
- Existing cart drawer, checkout, order status track, digital library and receipt/notifications were inspected but their business services were not altered. Full end-to-end purchase/claim/delivery flows remain **NOT ACCEPTED**.

### Real evidence / remaining gates
- Read-only deployed public REA baseline completed at /store widths 320, 375, 493, 768, 1280 and /product/ilwir-obsidian-energy at 375. Generated screenshot hashes per run, retained only locally in `.agent2-evidence`, **not evidence of the new branch deployment**.
- Local isolated Vite dev server is available at localhost:4175, *not built/published*. Local Playwright QA uses role storage states only in memory (never committed). Initial unauthenticated visits at 493 and 1280 returned HTTP 200 with no outer document horizontal overflow; several cold nav attempts timed out. Role-authenticated admin routes returned HTTP 200, but expected React admin components had not appeared after 2.2 seconds. Therefore **mobile functional, accessibility and authenticated live acceptance remain unchecked**; do not declare them passed.
- One Obsidian PDP dev browser capture logged a page error; exact causal details unverified. Do not claim direct-entry loading repaired or accepted on these probes.
- `src/test/037-agent2-storefront-discovery.test.ts`, `037-agent2-customer-order-views.test.ts`, extra product price validations added. Final combined Vitest, TypeScript and diff review evidence goes in PR body; only check gates upon observed exit code.
- Final 12-suite Vitest run: **110 passed / 0 failed**, exit 0. No production build run. The test renderer emits a pre-existing `<html>` nested-in-`<div>` React-email warning, outside these edits.
- Local isolated Playwright sweep completed 27 guest/admin/store-manager/buyer probes; expected authenticated admin components were missing after short hydration waits, hence UI acceptance not validated. Several cold dev-server navigations timed out, an Obsidian local route logged one page error, and HTTP 200 is not approval. These are explicit blockers for browser acceptance.
- The latest source also preserves AGENTS no-local-production-build rule. No publication, rollback, payment, stock or database mutation was triggered in QA.
- **Merge prerequisite**: Agent1/Agent4 resolve sandbox Flex League MCP packed contradiction. Agent3 supply product summary authority; Agent5 integrate, rerun browser QA on merged deployed SHA, check 320/375/493/tablet/desktop and complete live customer/admin acceptance.

**No false 7/7 completion**: implementation is partial for A07/A16/A18/A19 and customer storefront; all 19-annotation Spec037 owner acceptance stays under Agent5 ledger.

## R2 continuation: scoped implementation, 23 Nov MYT (review-only)

**Branch:** `feat/037-agent2-commerce-ux`, PR #181. Source only; keep DRAFT. This report supplements, not overwrites, the initial evidence above.

### R0, implementation and convergence delta

- Re-read `AGENTS.md`, `HANDOFF.md`, the Spec037 spec/clarification/plan/tasks/analysis/evidence, owner register in PR #177 and the V4 template/skill docs. The V4 stages were assessed manually; no slash-command CLI or independent review was falsely claimed.
- **A01:** Keep the admin sidebar primary for cross-app navigation and collapse its duplicate Store section to Today / Orders / Promo Codes / Shipping on merchant screens. Merchant workspace selector is contextual, keyboard-native and responsive; now retrieves server store roles and omits inaccessible workspace links until allowed. Added real Promo Codes destination and removed invalid `/admin/sponsors?tab=play` pseudo-path. Existing global admin command palette/pins need further role QA.
- **A02:** Server `getStagingState` now reads exact scheduled-product rows as well as drafts and public counts, separates private QA conventions, and refuses a partial result instead of guessing. Version history shows public / merchant draft / merchant scheduled / private QA counts, including QA scheduled.
- **A03 — P0 HOLD:** Verified legacy `rollback_store_version` SQL deletes and recreates `product_variants` from an historical snapshot, which can reintroduce stale inventory. Existing preview proves only counts. Disabled rollback confirmation in React unless server returns explicit atomic inventory, QA, and guard receipts (none supplied yet). **This is a UI fail-closed mitigation only**: the old database RPC remains actionable outside React, and must be repaired/revoked by Agent1/3/5 with transactional tests before deployment. No rollback executed.
- **A07:** Products index now displays all actual variant SKUs/sizes/colors, filters by type and QA/inactive/scheduled/public state, sorts by returned listed prices, and shows on-hand/reserved/unreserved snapshot only if every physical variant has complete valid integer stock/reservation fields. Reuses the store's legacy QA provenance classifier. Payment-rail bulk action excludes non-live/QA rows in React, displays eligible count, reports per-row server refusal, and uses accessible Radix confirmation; **backend independently enforcing QA bulk safety still needs Agent3 review**. Fixed draft/archived product restore-vs-archive mix-up. No product writes performed.
- **A15/A16/A18/A19:** Existing physical-only UI guards remain. Backend-wide facet/date/provider/customer filtering, reliable captured financial totals, category/entitlement action permissions, and Flex #62128B1B MCP parity cannot be accepted from Agent1/4's unmerged draft contracts; no invented query or action.
- Public customer views from previous commit remain unchanged; no fresh paid/free/guest checkout acceptance.

### Verification outcomes

- Local 7-suite targeted Vitest after navigation/product changes: **40 passed / 0 failed** (merchant nav, product index, admin route coverage, order views/presentation, storefront discovery, customer order history).
- TypeScript parser check on the 7 scoped changed TS/TSX files: **0 syntax diagnostics**. This is **not** a typecheck.
- Full-repo `tsc --noEmit` with 8GB Node: **failed due to Node zone allocation OOM**, so there is no new passing typecheck receipt.
- Branch-local signed-in Playwright probes for `/admin/store`, Products, Collections at 1280px: navigation timed out at 18s before DOMContentLoaded. Sweep halted to preserve resources; **0/25 authenticated destinations accepted** and mobile widths 320, 375, 493, 768, 1280 remain pending. Earlier REA published-site baseline does not test this branch.
- Independent peer review, protected CI, merge, Lovable source/deployment SHA, signed-in production 25-route/mobile acceptance, browser back/refresh/paid checkout, and nonproduction destructive rollback fixture remain unchecked.
- No production build, SQL migration, live charge/refund, stock write, publish or rollback.

### Per-annotation seven-gate ledger for Agent5

| Annotation | Source complete | API interaction complete | Keyboard/mobile QA | Security/role checks | Independent review | Merged/deployed | Authenticated live |
|---|---|---|---|---|---|---|---|
| 037-A01 | Partial | Partial | [ ] | [ ] | [ ] | [ ] | [ ] |
| 037-A02 | Partial | Partial | [ ] | [ ] | [ ] | [ ] | [ ] |
| 037-A03 | [ ] unsafe backend | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |
| 037-A07 | Partial | Partial | [ ] | [ ] | [ ] | [ ] | [ ] |
| 037-A15 presentation | Partial | Partial | [ ] | [ ] | [ ] | [ ] | [ ] |
| 037-A16 | [ ] server-wide facets | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |
| 037-A18 | Partial | Partial | [ ] | [ ] | [ ] | [ ] | [ ] |
| 037-A19 | Partial | Partial | [ ] | [ ] | [ ] | [ ] | [ ] |

**Coordinator dependencies:** PR #184 Agent1 order/finance draft, PR #183 Agent3 product/import draft, PR #182 Agent4 MCP draft and Agent5 #180 review/deploy. Agent5 must not mark any of these IDs closed from local UI evidence. When remote desktop memory is stable, rerun full TypeScript and all role browser paths on the reviewed integrated SHA, then update the owner ledger with actual receipts.

## R3 — Spec037 Agent2 customer experience, 24 Nov 2026 MYT

This extends R0/R2 in the same isolated branch and PR #181. Source evidence only; not production acceptance. Agent3 notified in PR #183 comment #7108833180 before touching shared Storefront header. A20 changes are confined to a new shortcut component and a minimal header-only import/placement; Agent3 retains product taxonomy/filter/card logic. No unapproved Lovable, main push, SQL DDL, order charge, refund, catalog rollback, stock write, QA fixture publication or checkout mutation.

### Implementation map

- **A20 / `Storefront.tsx` + new `StoreHeaderShortcuts.tsx`:** four 48px+ visible named Orders/Library/Wishlist/Cart shortcuts, native links, focus styles, hover-independent captions, real cart query count, server-owned wishlist query and badge only after a verified list, no preview mode badge from signed-in account. Guests still reach the existing signed-in route gate; Cart button opens the same drawer. No independent cart data store.
- **A21 / `library.tsx`, `library.functions.ts`, `library-presentation.ts`:** responsive artwork/version/ownership-aware product cards. `download_limit - downloads_used` displayed as full descriptive copy, not “5 left”. Unknown/NULL/unavailable limits fail closed; they are **not unlimited** because current transactional SQL download RPC rejects NULL/zero. Current-asset presence and product-read errors refuse fake success. Existing 60-second one-use signed ticket, ownership, issue-time atomic allowance consumption and private download URL unchanged. Revoked/expired state presentation supports future authoritative fields, but active-only server query means revoked entries are not yet listed; Agent1 owns extended backend contract. Test-only products remain visible only through the owner's legitimate active entitlement—not promoted to the public catalog.
- **A22/A23 / `orders.tsx`, `customer-order-presentation.ts`, `orders.functions.ts`, `OrderStatusTrack`, `OrderTimeline`:** customer status explanations distinguish merely created/pending/review/abandoned/paid-marked/sandbox/free/failed/cancelled/refunded. Backend `payment_mode` included in caller-owned order projection, no local capture arithmetic. Realized member-savings banner only for server-labelled live settled orders with actual positive member discount; existing pricing calculator still owns amount. Virtual list preserved, summary header improved, timeline collapsed behind focusable native details, timeline failure supports retry. Digital/XP steps stop at Paid rather than invent file delivered or XP granted; zero-merchandise competition rows have no parcel journey/tracking. Removed the always-empty “View passport & QR” panel; real entitlements are opened from authorized Library, not fabricated in order list. No “Resume checkout” without a verified server-backed resumable path.
- **A24 / `_authenticated/wishlist.tsx`:** premium responsive error/empty/populated/removed-product states, live public-product boundary from `listWishlist`, original publication price with validated currency, actual variant availability or explicit unknown, image/title and variant-selection PDP link. Avoided unsafe direct add-to-cart without variant/customization. Server `toggleWishlist` authoritative, mutation result observed before toast; unsupported discounts are not invented.
- **A25 / `CartDrawer.tsx` and `Cart.tsx`:** single drawer heading and default Radix close, embedded mode removes repeated Back/Your bag while standalone cart remains unchanged, 100dvh capped scroll region, safe-area padding and reduced-motion class. Cart still reads existing canonical auth/preview queries; no separate quote/promotion/money logic.

### Test and release evidence

- 24 Nov targeted **11-suite run: 109/109 PASS**, after correcting a stale test expecting “Parcel items” while actual current English translation reads “Parcel”. New tests for A20/A25 header/drawer, A21 status/allowance, A22 payment/savings. Existing secure download-route/ticket, signed link, wishlist failure/retry, order states/tracking, digital/XP guards all green.
- Earlier **six-suite new-feature run 25/25 PASS**, nine-suite customer run 94/94 PASS; these suites overlap, do not sum them as unique.
- Full `tsc --noEmit -p tsconfig.json` with `NODE_OPTIONS=--max-old-space-size=8192` returned **exit 0 in 310s** before the final order/timeline cosmetic updates; rerun after final source changes is required for a final typing receipt.
- No local production build, no backend or paid checkout action. Local development browser probes and final complete CI/cross-lane review **not yet accepted**. The old source-based 25-route admin checks are not authenticated browser acceptance.
- Existing A03 P0 remains: legacy `rollback_store_version` SQL still replaces historical product variant inventory; React control locked but direct RPC unsafe until Agent1/3/5 supply database-atomic protection and disposable tests.
- A16 backend-global filtering, typed provider/date/customer facet counts, and A15/A18/A19 server-authoritative order/MCP permission parity remain Agent1/4 dependencies (PR #184 and PR #182); Agent3 typed product summary/category contract PR #183; Agent5 coordinator PR #180. All remain draft/unmerged at this checkpoint.

### Seven independent acceptance gates (local Agent2 evidence, not canonical)

`[x]` means demonstrated; `[~]` means partial/source slice only; `[ ]` means not verified. **No annotation is LIVE_ACCEPTED.**

| Owner ID | Source | API interaction | Keyboard/mobile | Security/roles | Independent review | Merged/deployed | Authenticated live |
|---|---|---|---|---|---|---|---|
| A01 | [~] nav | [~] roles | [ ] | [ ] | [ ] | [ ] | [ ] |
| A02 | [~] counts | [~] server | [ ] | [ ] | [ ] | [ ] | [ ] |
| A03 | [~] locked unsafe rollback | [ ] backend unsafe | [ ] | [ ] | [ ] | [ ] | [ ] |
| A07 | [~] variants/index | [~] stock contract | [ ] | [ ] | [ ] | [ ] | [ ] |
| A15 presentation | [~] display | [~] classification | [ ] | [ ] | [ ] | [ ] | [ ] |
| A16 | [~] local filters | [ ] backend-wide facets | [ ] | [ ] | [ ] | [ ] | [ ] |
| A18 | [~] admin orders | [~] action contract | [ ] | [ ] | [ ] | [ ] | [ ] |
| A19 | [~] domain panels | [~] secure entitlement | [ ] | [ ] | [ ] | [ ] | [ ] |
| A20 | [x] header component | [~] existing counts | [ ] | [ ] | [ ] | [ ] | [ ] |
| A21 | [x] library UI | [~] active-only access | [ ] | [ ] | [ ] | [ ] | [ ] |
| A22 | [~] order status | [~] payment mode | [ ] | [ ] | [ ] | [ ] | [ ] |
| A23 | [~] history/savings | [~] live-eligible discount | [ ] | [ ] | [ ] | [ ] | [ ] |
| A24 | [x] wishlist UI | [~] public product | [ ] | [ ] | [ ] | [ ] | [ ] |
| A25 | [x] cart presentation | [~] shared cart | [ ] | [ ] | [ ] | [ ] | [ ] |

**R3 correction after locating Agent 5's 28-row owner register:** The nine new annotations are A20–A28. Agent 2 owns A20–A25 (six). Agent 3 owns A26–A28 (product personalization, taxonomy and localization). The authoritative register is `specs/037-store-commerce-reliability/owner-annotations-09-customer.md` in Agent 5's isolated integration worktree; no unsupported Agent2 acceptance is assigned to the other three.

**Release gates:** final typecheck after latest edits; reviewer; branch hook; protected CI; resolve Agent1/3/4 contract conflicts; Agent5 exact SHA/approved Lovable deployment; signed-in purchaser/admin/store-manager role matrix at 320, 375, 493, 768, 1280 with keyboard, touch and screenshots; secure ticket issuance/download/refund/checkout sandbox fixture; owner ledger. Never mark a live gate from dev-server rendering.

### R3 browser attempt — NOT ACCEPTED

Isolated Vite development server reached ready at `http://127.0.0.1:4175` after 42.6s. A read-only Chrome/Playwright sweep then attempted guest `/store` and `/product/ilwir-obsidian-energy`. Both `page.goto(..., waitUntil: "domcontentloaded")` calls timed out after 27s, before meaningful UI or safe screenshots could be captured. The process was stopped; authenticated QA buyer and the 320/375/493/768/1280 functional matrix were **not performed**. No account mutations or purchase attempts. Never interpret those timeouts as a successful rendering or infer the cause without separate server/network profiling. Repeat with approved QA account after Agent5's reviewed deployment, using Ego Lite or the authorized browser harness.

### R4 — Agent 2 source freeze, safety review and release hold (24 Nov 2026 MYT)

**Scope:** A01/A02/A03/A07/A15/A16/A18/A19 React UI maintained; A20–A25 React customer sources changed. Agent3 owns A26–A28 per Agent5's canonical nine-new-annotation register. Never close A20–A25 from this isolated lane; integration lead owns the canonical 28-row acceptance ledger.

**A03 P0 safe-write correction (latest local patch):** `src/routes/admin.store.versions.tsx` now defines `ROLLBACK_EXECUTION_APPROVED = false`, applies that gate to `isSafeSnapshot`, keeps the confirmation disabled, adds an event-handler guard against execution, and shows only a read-only server version/diff preview with locked messaging. A future preview returning `inventory_safe=true` cannot by itself enable the dangerous legacy rollback. The underlying SQL RPC remains unsafe for direct callers and must be changed and verified by Agent1/5; this is a UI guard, **not database protection**. Added regression test `037-agent2-rollback-release-lock.test.ts`.

**Focused quality receipts:** 12 directly relevant Vitest suites **112/112 PASS** after A03 code changes (legacy email test emits an HTML nesting warning but its assertions pass); `node scripts/review-diff.cjs` after changes reports **0 blocking / 0 nonblocking findings** across 43 files vs origin/main; `git diff --check` passes. Earlier full TypeScript with 8 GB heap passed; final post-A03 TypeScript run recorded separately on completion. The direct style lint returned 893 issues (851 Prettier, 38 existing/new explicit-any, 4 Fast Refresh warnings); do not call that lint a pass. Prettier normalized the newly authored customer components and small touched route surfaces; a narrow ESLint run with the three named rules deliberately disabled returned 0, which is **not a full lint clearance**. This repo has existing static any/fast-refresh debt in touched older components.

**Standards review axis:** Reviewed source against `AGENTS.md`, `.claude/skills/frontend-a11y/SKILL.md` and `.claude/skills/accessibility/SKILL.md`. Real native links/buttons, visible text/accessible names, focus-visible classes, Radix dialog focus trap and safe-area cart scroll are present; pixel targets, actual screen reader and keyboard traversal are still unverified. Found and closed the A03 unsafe enablement-by-preview risk at the React control level. Tooling code review reports zero findings, but independent human/subagent reviewer signoff is not claimed.

**Spec review axis:** A20/A21/A22/A23/A24/A25 source slices exist and focused tests pass, but no authenticated production acceptance, real QA ticket download, cross-device wishlist synchronization, in-app add-to-cart quote/checkout acceptance, five-viewpoint screenshots or Agent5 actual merged/deployed-SHA proof exists. A16 server-wide facets and A18/A19 backend financial/provider permission parity require Agent1. A21 status display supports future revoked/expired/unlimited fields but the current active-only endpoint does **not** expose revoked access or an unlimited entitlement contract; unknown limits remain locked. A23 real-savings presentation still requires Agent1's authoritative capture/partial-refund accounting; no receipt is inferred from `paid` alone. A03 rollback RPC itself is **not safe** until database changes.

**GitHub release hold:** Agent5's `specs/037-store-commerce-reliability/free-release-process-20261124.md` explicitly states “hold new feature-branch pushes while GitHub Actions is billing-blocked.” Direct GitHub checks at PR #181 prior remote head `02550b7e64fa858294715e7a8478f0cc95d52b0a` found **24/24 workflow runs failed**; Agent5 PR #180 head `3833bc8925f9ff344f385dcc46da0088f64d4265` found **22/22 failed**, including a job with no started steps. Agent5 cites a GitHub billing/spending-limit failure message; a push would re-trigger broken workflows. Therefore **do not push**, merge or publish until the release controller/owner clears that documented hold; do not use `[skip ci]`, disable protections, force-push main or generate fake green checks. Stage and commit on the isolated local branch only, and report the exact local SHA separately. PR #181 remains at its older remote head until the hold clears.

**Skills usage table — verified loaded vs not run:**

| Skill | Invocation/evidence | Actual contribution |
|---|---|---|
| spec-implement | Read local `.claude/skills/spec-implement/SKILL.md` in R0; manual V4 chain documented earlier | Guided limited source-and-tests implementation, not proof of command invocation |
| spec-converge | Read local `.claude/skills/spec-converge/SKILL.md` | Compared remaining source gaps against owner requirements; did not run official append-only tasks command |
| code-review | Read local `.claude/skills/code-review/SKILL.md` | Manual standards/spec two-axis review; parallel sub-agents not run, so no independent signoff |
| frontend-a11y + accessibility | Read both `SKILL.md` files in R4 | Native semantic controls, accessible names, error states and focus review |
| browser-qa | Read `SKILL.md`; read-only Playwright R3 dev sweep attempted | Two navigations timed out; **no live/browser QA acceptance** |
| UI/UX Pro Max / Ego Lite after release | Not invoked by this lane | Cannot claim proof; Agent5 handles deployment and live release identity |

**Risk verdict:** Source candidate reviewable; production release **DO NOT SHIP** until CI policy, backend finance/catalog/rollback and real authenticated browser gates are resolved.

### R4 final local check receipts (post safety lock and source formatting)

- `NODE_OPTIONS=--max-old-space-size=8192 node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json`: **exit 0**, 175.04s on final source.
- Focused Vitest after latest changes: **19 suites / 145 tests passed**, exit 0. Includes all 12 R3 customer/A03 suites plus the prior Agent2 merchant navigation, product, orders, catalog and storefront tests.
- `node scripts/review-diff.cjs`: **0 blocking / 0 nonblocking** across 43 changed files relative to origin/main. `git diff --check` and `git diff --cached --check`: no whitespace findings at R4 check.
- Standalone strict lint **not green** due 851 Prettier, 38 explicit-any and 4 Fast Refresh findings prior to targeted formatting, many in older touched routes; a later nonformat lint pass with those exact three rules deliberately suppressed exited 0. Do not confuse suppression with full lint clearance.
- Read-only browser QA **still blocked** (two local navigation timeouts). No deployed identity or screenshot acceptance.
- PR #181 remote tip **02550b7e64fa858294715e7a8478f0cc95d52b0a** confirmed unchanged from owner's last known head. Feature-branch push remains held under Agent5's 24 Nov free-release runbook until GitHub Actions billing/required checks are addressed, not just to avoid failing checks.

## R5 — 24 Nov 2026 MYT: Server-wide A16 + merchant Settings & shipping fixes (Agent2)

**Recovered and preserved source:** worktree `D:/app/ilwirsports2/_codex_work/037-agent2-commerce-ux`, branch `feat/037-agent2-commerce-ux`, initial HEAD `8397d64b8dc589b737cc5e1c8a93f07d37b252d2`. This session does not reset, amend or discard the R3/R4 commit. Remote PR181 remains `02550b7e64fa858294715e7a8478f0cc95d52b0a` under Agent5's billing-related Actions hold; no push or deploy authorized.

### A16 server-wide Orders filtering — concrete new source

- New authenticated POST server endpoint `src/lib/store/merchant-orders-query.functions.ts::listMerchantOrdersFiltered` uses `requireSupabaseAuth`, server-verified `admin/store_manager` permission, Zod validated status/category/payment_mode/action/search/date/offset/limit. POST keeps order search terms out of the URL.
- Default/no secondary facet uses exact PostgREST count, stable `created_at + id` sorting and server pagination (existing 021 contract). Faceted data uses a full bounded *server-side* candidate scan including embedded order item/entitlement identity, applies ALL active facets **before** pagination, returns exact scoped status counts, and rehydrates only the chosen rows with private staff data. It throws instead of returning fabricated results if the 25,000-row limit is reached, a matching row disappears during hydration, or source query fails. A 25k-row bound is a protective limit, NOT an unlimited/performance-tested indexed global query.
- The server-wide filter scans are not one PostgreSQL snapshot transaction: concurrent writes after a candidate scan can change status/identity. A missing detail row is detected, but other concurrent updates are not guaranteed snapshot-consistent; Agent1 should replace this with an indexed/transactional SQL/RPC contract before financial-critical export/automation.
- Pure `src/lib/store/merchant-order-page.ts` returns exact totals and deterministic paginated IDs, with cross-page search, status counts and fail-closed tests.
- `src/routes/admin.orders.tsx` now consumes the server contract in React Query; category, payment mode, required review, MYT date range, status, and debounced text all contribute to the server request and pagination reset. Saved merchant views include the date range, persist **on this device only** (no backend preference table or cross-device promise). The previous `Current 50 rows` text was removed. Displayed listed totals are grouped by currency and explicitly NOT captured revenue.
- Cross-domain parcel review now demands verified physical merchandise identity and status, rather than including all store products. `merchantOrderPresentationKind` reads a persisted quote line matched by variant ID when the `order_items` table has no `product_kind`; absent/conflicting quote evidence remains unclassified. No product name guess or financial side effect.
- Provider-specific exact facets, index-backed global urgency sorting, agent-confirmed cross-device saved views, complete-set user profile name search, and a true one-transaction snapshot remain open.

### A01/A18/A19 shipping and Settings improvements

- New `src/components/admin/StoreSettingsOperations.tsx` lists real destinations for region shipping rates, products and inventory, offers, version preview, payment health, notifications, campaigns and store health. Roles are verified by server `getStaffRole`; admin-only links are hidden for store manager. It never asserts readiness or a production HitPay credential; no verified standalone tax editor is fabricated. Existing WhatsApp, PaymentCommandCenter, trusted delivery/returns text, badges and feed controls remain.
- Orders shipping dialog migrated from a manually labelled `<div role=dialog>` to Radix Dialog with keyboard focus containment, Escape, explicit input labels, 44px controls, responsive scroll and disabled pending state. Shipping form is closed **only in mutation.onSuccess after backend confirms**, not immediately after starting the request. Failed requests preserve the form for recovery. Generic refund actions remain server-controlled.
- Direct `orderIsFree` classification extracted into `src/lib/store/order-free.ts` to keep the React route's Fast Refresh exports component-only, updating its existing test import. Real free orders never counted as paid live financial revenue.

### Agent3 coordination (no file overlap)

Agent3 PR183 head at the point observed: `41b190b60f6e1b6a92c4d0892525c329b26f9cd4`. Its owned edits include `src/components/store/Storefront.tsx`, `src/lib/store-category.ts`, `src/lib/i18n/domains/store.ts`, `ProductDetail.tsx`, Product summaries and gift/checkout contracts. Agent2 did **not** overwrite, cherry-pick or merge Agent3 shared files. The exact integration interface from Agent3's `agent3-product-merchandising-continuation-20261124.md`: `getStorefrontFilterOptions`, `matchesStorefrontFilter`, `STOREFRONT_FILTER_GROUPS`, stable `StorefrontFilterId`, and seven distinct en/ms/ar/id/tr/ur/fr labels; `listMerchantProductSummaries` supplies kind/category/availability and media readiness. Agent5 must make one reviewed integration commit and verify existing A20 header shortcuts remain, rather than letting either agent overwrite the other's changes.

### Settings and role QA gaps (do not mark live)

Read-only source audit found concrete routes for Shipping `/admin/shipping`, payment health `/admin/payments-health`, notifications `/admin/notifications`, campaign center `/admin/notifications/campaigns`, Store health `/admin/store/health`, products, offers and version previews. No demonstrated standalone authoritative tax editor or complete provider publication receipt. There are no authenticated admin read/write acceptance receipts. Guest/Free/Plus/Pro/Elite, preorder, digital/XP/mixed, checkout quote, refunds, tracking, subscriptions, error recovery, RTL and 320/375/493/768/1280 screenreader/touch/keyboard tests remain pending live integration and approved QA accounts. Admin route/source reachability does NOT prove backend permission or mutation success.

### Test and lint evidence (update with latest command results at release checkpoint)

- A16 pure server selection tests `037-agent2-server-order-filter.test.ts`: 8/8 PASS on 125 simulated orders, 3 pages, search beyond first 50, status+facets and incomplete-scan refusal.
- Following quote-identity, saved-view and Store operations changes: 6 focused suites/34 tests PASS (source fixtures, not real production database or provider).
- Focused strict ESLint after removing explicit any and Fast Refresh problem: 7 new/touched A16/Settings files, **0 errors/0 warnings**; no wholesale formatting of unrelated files. This does not clear pre-existing lint in the 8397d64b R3 surfaces.
- Existing R3 acceptance: 19 suites/145 tests, TypeScript 8GB 0 exit before these changes. Final compiler, post-shipping full regression and review receipts must be recorded separately.
- `git diff --check` source changes passed at the initial checkpoint. Production build prohibited by AGENTS.md absent explicit owner build action. Browser source preview previously timed out on two guest routes; no live/role acceptance.

### Release law and blockers

Agent5's `specs/037-store-commerce-reliability/free-release-process-20261124.md` explicitly says **hold new feature branch pushes while GitHub Actions is billing-blocked**. Remote PR181 still has 24/24 failed workflows; never bypass required protected checks or publish through Lovable. The local branch is a source candidate only. A03 server-side rollback still unsafe despite explicit React release lock. Agent1 financial/settlement/refund/capture and order provider facet contract, Agent3 catalog/gift migrations and taxonomy, Agent4 hosted MCP permission, Agent5 integration/protected CI/production identity and authenticated browser acceptance are separate gates. No annotations `LIVE_ACCEPTED` from source-only unit tests.

### Actual skill usage

| Skill | Source read | Contribution |
|---|---|---|
| Spec Kit implement | `.claude/skills/spec-implement/SKILL.md` and AGENTS/HANDOFF | Existing R0/R5 recovery and scoped task implementation; official standalone `/spec-implement` command not invoked |
| React patterns | `.claude/skills/react-patterns/SKILL.md` | Single TanStack Query server-state source, stable input state, server/client separation |
| UI/UX Pro Max | `C:/Users/joo/.claude/skills/wb-plugin-ui-ux-pro-max-skill/SKILL.md` + actual bundle `.../skills/ui-ux-pro-max/SKILL.md` | Accessible 44px controls, avoid hover-only, error feedback; design-system generator not invoked |
| Accessibility/front-end | prior loaded `.claude/skills/accessibility` and `frontend-a11y` | Radix focus trap, labels, status and error recovery |
| Code review | `.claude/skills/code-review/SKILL.md` | Manual standards-vs-spec diff examination + repository `review-diff.cjs`; no claimed independent subagent signoff |
| Browser/Ego Lite | prior loaded browser-qa | No deployed browser acceptance; local source Vite navigation timed out previously |

**Seven gates:** A01/A02/A03/A07/A15/A16/A18/A19, A20–A25 source work remains not accepted; only the integration lead can mark canonical seven-gate receipts after full live role proof. A26–A28 are Agent3-owned.

### R5 release-candidate checkpoint (final local change set)

- Standalone strict ESLint for `src/lib/store/merchant-order-page.ts`, `merchant-orders-query.functions.ts`, `merchant-order-views.ts`, `merchant-order-presentation.ts`, `src/routes/admin.orders.tsx`, `src/routes/admin.store.settings.tsx` and `src/components/admin/StoreSettingsOperations.tsx` returned **0 errors / 0 warnings**. Prior R3 customer/versions files were not all brought to zero by this scoped continuation; do not mark entire PR lint green.
- 20-suite focused pre-correction regression yielded 156/158 pass: two **stale source-string assertions** in `src/test/015-free-claim-admin.test.ts` expected obsolete analytics aggregation and inline `!orderIsFree(o)`. Those assertions were updated to check the existing `calculateStoreAnalyticsRevenue` boundary, the current `currentOrders`/live-revenue split and typed `if(orderIsFree(o)) continue` logic, without editing Agent1 finance code. Subsequent five-suite focused rerun **29/29 PASS** including all seven free-claim assertions and A16 tests. A clean post-correction *all-20-suite* run is still needed for one unambiguous 158/158 receipt.
- V4 reviewer `node scripts/review-diff.cjs`: **zero blocking / zero nonblocking** on **46 files relative to origin/main**. `git diff --check`: clean.
- Compiler prior iteration reported 2 React Realtime callback typing failures after explicit-any elimination (`newOrderId: string|undefined` captured in delayed closure). That was corrected by narrowing `newOrderId` to a local, stable string before callback; final 8 GB TypeScript rerun was invoked and remains **pending until an actual exit receipt**. Do not infer PASS.
- UI/UX Pro Max installed script was actually invoked with `--design-system` (UTF8 retry succeeded). It suggested generic app-store/light-liquid-glass, user review ratings, blue/orange scheme; **rejected unsupported ratings and a high-glow design conflicting with existing ILWIR brand**. Used its concrete touch/focus/reduced-motion principles instead.
- No production or provider checkout/refund/shipping status mutated. No local build, no new GitHub branch push, no main merge, no Lovable deployment. GitHub Actions billing hold remains.

### R5 final verified receipts, 24 Nov 2026 MYT

- `NODE_OPTIONS=--max-old-space-size=8192 node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json`: **exit code 0**, runtime 127.37 seconds AFTER all A16, Settings, shipping dialog, types and free-order test changes.
- Focused **20 Vitest suites, 158/158 PASS**, exit code 0, runtime 10.27 seconds. Existing email receipt test emits a nested HTML/React Email warning but no failed assertions. Those suites are not the complete production/role/provider acceptance.
- A16 and Store Settings new/touched focused ESLint 7 files: 0 errors, 0 warnings; untouched R3 source previously had other lint debt, do not call entire PR fully lint clean.
- `node scripts/review-diff.cjs` across 46 files relative to `origin/main`: 0 blocking / 0 nonblocking. `git diff --check`: clean; no local build (per AGENTS.md).
- UI/UX Pro Max `search.py --design-system -p "ILWIR SPORTS"` ran successfully after UTF8 retry. Rejected unsupported ratings, ungrounded store-app CTA and proposed conflicting light/glow palette; preserved ILWIR design conventions.
- **Remaining failed journeys:** server-wide faceted orders has zero production database integration receipts, 25k bound, nontransactional scan; no operator authenticated/permissions test; no five-width screenshots or keyboard/AT audit; no real shipping update or refund receipt; no checkout/discount/provider capture/refund/save/sync proof; no actual digital download ticket consumed under approved QA account; no A26–A28 integrated/live language acceptance; no proven A03 transactional inventory safe rollback; no tax editor proven. Agent1/3/4/5 responsibilities still open.
- **Release restriction:** remote PR181 at `02550b7e64fa858294715e7a8478f0cc95d52b0a`, local source continuation after `8397d64b8dc589b737cc5e1c8a93f07d37b252d2`, feature branch push explicitly held by Agent5 under GitHub Actions billing incident. No status/branch/protection bypass, main merge, Lovable release or production mutation.

### R6 A29/A30 media resilience and order-guard regression continuation — 24 November 2026 MYT

- **Preserved chain:** `a913f0e529145f20ce9f17a4a262da56494cb5cd` → `219a142aa319d592c83bf13fb26934f3130e2558` → **new local-only commit `3b4ad21d8`** on `feat/037-agent2-commerce-ux`. The first two are on draft PR181; the R6 commit is NOT pushed under Agent5's still-active Actions billing hold. No main merge/Lovable/deployment/production mutation.
- **A29 repair:** `AdminProductMediaViewer` provides user-initiated on-demand video `preload="none"`, playback-error fallback to still poster, and still-error accessible empty state; `AdminProductThumbnail` handles broken thumbnails and recovers when source changes. `safeProductMediaUrl` rejects backslash-prefixed/protocol-relative paths, malformed URL/credentials and unsafe schemes. Existing Supabase media persistence/upload rights remain unchanged.
- **A30 repair:** Mobile product cards place accessible Edit (only `canEdit`), read-only Preview and Media in a separate `role=group`, and SEO/review/campaign/archive/duplicate/delete in secondary grouping; touch target and `text-start`/logical `end` position updates. Do not claim completed accessibility acceptance from source alone.
- **Order classification:** The historical `037-competition-order-ui.test.ts` asserted obsolete JSX patterns. Review confirmed current physical-only stepper gate and conditional `OrderActions` as well as physical-only list quick actions. The two assertions were replaced with stronger literal guards (`presentationKind === "physical"`) without weakening the competition-entitlement/server-side checks. No finance/entitlement SQL or mutation changed.
- **Source QA:** 23 Spec037 Vitest suites **115/115 PASS** after these changes; additional 2-suite A29 focused **12/12 PASS**. Full 8GB TypeScript `--noEmit -p tsconfig.json` **exit0** (213.77s). Five-file scoped ESLint after Prettier **exit0** (route still has pre-existing lint debt; entire PR not lint-clean). `git diff --cached --check` clean. Diff reviewer **69 files, 0 blocking/0 nonblocking**. Protected `node scripts/pre-push-main-guard.cjs` **PRE-PUSH GUARD: OK**, exit0 (307.67s), including second TSC and guard tests; local build skipped by AGENTS owner memory rule.
- **Chrome baseline only (not PR acceptance):** Read-only public production `/store` and `/product/ilwir-obsidian-energy` at 320/375/493/768/1280 px, HTTP200, measured no document-wide overflow; 10 screenshots and summary under untracked `.agent2-evidence/r6-live-guest/` preserved. Keyboard's first Tab reached a visible focused anchor; synthetic RTL and 200%-root CSS scaling did not overflow at 375. One store page error and seven failed requests across pages; PDP heading was not ready in short check; unauthenticated `/admin/store/products` showed only Admin console shell. These results do not verify real locale/zoom, admin permissions, successful PDP hydration, or checkout.
- **Branch browser blocked:** Local `vite dev --host 127.0.0.1 --port 4175` never listened; crashed after 39.53s with Node `FATAL ERROR: Zone Allocation failed - process out of memory`. No retry or resource-consuming local build; no new-Code Chrome acceptance, no live A29 video/error injection, no 5-width authenticated admin/mobile touch/RTL/focus acceptance.
- **Still open:** A16 bounded 25,000-candidate nontransactional all-order scan needs indexed transactional Agent1 query/provider state and cross-page live role QA. A03 legacy SQL rollback remains unsafe despite source/UI lock. Agent3 Storefront taxonomy and seven-language i18n untouched; Agent5 must integrate without overwriting Storefront A20 shortcuts. Provider settlement/refund, real inventory/offer/shipping business writes, payment rails, full guest/member checkout, physical/digital/XP download, catalogue publication and media upload acceptance all remain with respective owners; no `LIVE_ACCEPTED` designation.
- **Agent5 release instruction:** Retain commits and evidence. Await restored GitHub Actions provisioning / security approval, then recheck `origin/main` and protected checks; normal non-force feature-branch push of local `3b4ad21d8` only after explicit Agent5 clearance, followed by reviewed merge of Agent1/3/4 source, Lovable exact-SHA deployment, authenticated 5-width Chrome acceptance and separate owner approval for migration/payment/stock writes.
