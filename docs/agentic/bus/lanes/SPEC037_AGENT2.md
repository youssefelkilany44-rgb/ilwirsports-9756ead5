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
