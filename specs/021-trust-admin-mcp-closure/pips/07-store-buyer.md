# PIP 07 — Store buyer
Pairs with prds-v2/07-store-buyer.md · Version 2.0 · 2026-10-17
This is an implementation handoff, not permission to execute app changes, spend credits, apply migrations or run payments in this analyst task.
Source root: D:/app/ilwirsports2/_codex_work/phase-c-0929/.

## 0. Summary
| Phase | Goal | FRs | Release | Exit criteria | Owner gate |
|---|---|---|---|---|---|
| P0 | Freeze evidence and approved fixtures | BUY-FR-01–13 | 021 planning/verification | Current source, published identity, QA access and explicit approvals recorded | BUY-G1/G2/G6 |
| P1 | Close public catalogue QA exposure | BUY-FR-01/10/11 | 021 | Zero QA identities on every public projection | BUY-G1/G6 |
| P2 | Verify buyer state and locale regressions | BUY-FR-02/11/12 | 021 | Six UI states and seven locales pass or explicit blockers remain | Shared locale owner |
| P3 | Prove existing sandbox commerce contracts | BUY-FR-03–09/13 | next: proposed 022-commerce-runtime-proof | Genuine settlement, refund, inventory and delivery assertions independently evidenced | BUY-G2/G3/G4 |
| P4 | Owner publication and independent closure | All in admitted release | 021 / next separately | Exact-SHA live checks and six evidence claims recorded | BUY-G6 |
- Proposed future spec labels require product-director approval before implementation.
- No new live rail, discount policy, XP formula or refund rule is hidden inside this plan.

## 1. Preconditions & assumptions
- Read PRD 07 and its traceability table; historical DONE means a claim to reconcile, not an instruction to rebuild.
- Confirm recorded e9d1a328 against the published version endpoint through the release owner; today's runtime remains UNVERIFIED until probed.
- Confirm source paths with Read/Grep before implementation; routeTree.gen.ts is generated and must never be hand-edited.
- Inspect actual public catalogue view predicates, especially the power-up exception in src/lib/store.functions.ts:70–76.
- Request owner-approved QA product IDs and hide/archive operation; production deletion is not the default cleanup method.
- Use an owner-provided signed-in QA session; do not copy the external env file into the repository or reports.
- QA_ADMIN/QA_ADMIN2 cover staff views; QA_FREE/QA_FREE2/QA_FREE3 cover buyer/denied sides; QA_PLUS covers existing Plus behavior.
- Pro account is absent per research/_brief.md:45; Pro-specific acceptance remains BLOCKED, not inferred from admin privileges.
- Confirm provider sandbox host/mode without printing keys or salt; live cutover remains NO-GO.
- Confirm contact-address requirements and entitlement behavior from capabilities, not product-kind shorthand alone.
- Existing guest source accepts an items array while a header/R1 says single-item; probe current behavior before scoping a guest-cart feature.
- Use only verified installed skill labels from research/_prd-pip-standard.md:93–104; listed skills below are recommendations, not claims they were run.

## 2. Phases
### Phase P0 — Evidence and fixture gates
- Goal: remove uncertainty before any data-changing or paid test work; covers all BUY-FRs as preconditions; release 021 verification.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 07-00 | Build reproducible catalogue eligibility cases | src/lib/store.functions.ts; src/lib/store-public-catalogue.server.ts | Inspect projection and classify QA physical/power-up fixtures without exposing them publicly | src/test/store-buyer-eligibility-021.test.ts; `npx vitest run src/test/store-buyer-eligibility-021.test.ts` | search-first; testing-evidence-collector |
| 07-01 | Establish money-path negative controls | src/lib/commerce-order.server.ts; src/lib/commerce-quote.ts | Specify stale hash, unresolved tier and no-webhook return cases before changing code | src/test/store-buyer-money-proof.test.ts; `npx vitest run src/test/store-buyer-money-proof.test.ts` | tdd-workflow; testing-api-tester |
- Data/migration notes: none in P0; owner confirms existing schema/migration status separately.
- Evidence inventory records OL L057/L060–L063/L070/L078/L080/L085/L088/L103 and C3/C5/C7 individually.
- Exit: approved fixture manifest has actor role, object IDs, cleanup method, spend bounds and evidence destination.
- Rollback: no application state changed; discard only local proposed test inputs, never existing ledger rows.
- Risk: a fixture hidden only in Store lists may remain reachable via PDP/feed; require the full surface inventory.

### Phase P1 — Catalogue trust closure
- Goal: zero public QA exposure; covers BUY-FR-01/10/11; release 021.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 07-02 | Prefer owner-approved data correction | src/lib/store.functions.ts; src/lib/store-public-catalogue.server.ts | Reuse sanctioned visibility rules; owner hides/archive specific QA IDs; add classifier only if data fix cannot hold | src/test/store-buyer-qa-projection.test.ts; `npx vitest run src/test/store-buyer-qa-projection.test.ts` | postgres-patterns; security-review |
| 07-03 | Cover direct PDP and reviews | src/routes/_tabs.product.$slug.tsx; src/routes/_tabs.product.$slug.reviews.tsx | Verify hidden QA identity cannot leak through loader, JSON-LD, media or related product references | src/test/store-buyer-qa-pdp.test.ts; `npx vitest run src/test/store-buyer-qa-pdp.test.ts` | react-testing; seo |
| 07-04 | Cover catalogue discovery derivatives | src/routes/sitemap-products[.]xml.ts; src/routes/api.public.store-feed.google[.]xml.ts; src/routes/api.public.store-feed.meta[.]csv.ts; src/routes/api.public.store-feed.tiktok[.]csv.ts | Prove each uses equivalent eligibility; invalidate affected derived caches after approved correction | src/test/store-buyer-qa-feeds.test.ts; `npx vitest run src/test/store-buyer-qa-feeds.test.ts` | seo; testing-api-tester |
- Work item 07-04 paths were inventoried; read each file before deciding whether a code change is needed.
- Data notes: archive/hide only under BUY-G1, preserve order history and variant relations.
- If a durable classifier is necessary, create a future forward-only idempotent migration proposal under owner review, with lock_timeout ≤8s; do not apply automatically.
- Exit: ten published sweeps show zero QA identities across list, query, PDP, reviews, sitemap, feeds, structured data and suggestions.
- Exit: a real eligible fixture remains visible, proving the test did not simply empty the entire catalogue.
- Rollback: owner reverts only approved visibility data if erroneous; do not restore known QA exposure as an expedient rollback.
- Risk: power_up visibility exception bypasses a catalog_visible-only patch; include a QA power-up negative control.

### Phase P2 — States, locale and purchase-copy regression
- Goal: preserve honest screen states; covers BUY-FR-02/11/12; release 021 regression and shared locale dependency.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 07-05 | Exercise Store/PDP/cart state matrix | src/routes/_tabs.store.tsx; src/components/store/ProductDetail.tsx; src/components/store/Cart.tsx | Force loading, genuine empty, error, restricted, success and offline; only patch reproduced contained trust defects | src/test/store-buyer-view-states.test.tsx; `npx vitest run src/test/store-buyer-view-states.test.tsx` | react-testing; accessibility |
| 07-06 | Exercise checkout child routing and receipt truth | src/routes/checkout.tsx; src/routes/checkout.guest.tsx; src/routes/checkout.success.tsx | Keep Outlet, actor-bound guest state and capability-based fulfilment copy; pending never becomes paid from URL alone | src/test/store-buyer-checkout-states.test.tsx; `npx vitest run src/test/store-buyer-checkout-states.test.tsx` | react-patterns; security-review |
| 07-07 | Verify account boundaries and RTL | src/routes/orders.tsx; src/routes/library.tsx; src/lib/i18n.tsx | Consume request-scoped locale work; signed-out stays restricted; translated visible and accessible labels agree | src/test/store-buyer-locale-boundary.test.tsx; `npx vitest run src/test/store-buyer-locale-boundary.test.tsx` | engineering-i18n-engineer; testing-accessibility-auditor |
- Data/migration notes: none expected; do not widen profile grants to make a state test pass.
- Acceptance: seven locales at 375px and ≥1024px, AA themes, keyboard order, safe-area sticky bar and one primary action.
- Acceptance: no “no orders” flash while identity is unresolved; locale alternation cannot leak English SSR strings across requests.
- Exit: PHD5-005/006 and D-055 stay closed only with matching published evidence; PHD5-003 remains cross-area until full request-path proof exists.
- Rollback: revert only newly admitted view changes through normal reviewed source workflow; retain explicit error/restricted distinctions.
- Risk: local unit stores bypass the production module-init path; require real server-rendered HTML plus browser hydration.

### Phase P3 — Existing commerce runtime proof, not 021 expansion
- Goal: establish real sandbox correctness; covers BUY-FR-03–09/13; next proposed 022-commerce-runtime-proof unless a contained P0 is explicitly admitted.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 07-08 | Prove quote and actor transitions | src/lib/commerce-order.server.ts; src/lib/guest-checkout.functions.ts; src/lib/commerce-quote.ts | Reuse writer; compare nine money surfaces; reject failed tier lookup and stale hash | src/test/store-buyer-quote-actor.test.ts; `npx vitest run src/test/store-buyer-quote-actor.test.ts` | testing-api-tester; security-review |
| 07-09 | Prove reservation/settlement race | src/lib/orders.functions.ts; src/routes/api.public.hooks.sweep-pending-orders.ts; src/routes/api.public.webhooks.hitpay.ts | Read existing RPCs before edits; prove duplicate event, final-stock concurrency and paid-order sweeper protection | src/test/store-buyer-settlement-race.test.ts; `npx vitest run src/test/store-buyer-settlement-race.test.ts` | postgres-patterns; database-migrations |
| 07-10 | Prove private delivery and refund effects | src/lib/store/digital-delivery.server.ts; src/lib/store/library.functions.ts; src/routes/checkout.success.tsx | Test revocation/limit concurrency and separate settlement, entitlement, receipt and provider refund outcomes | src/test/store-buyer-delivery-refund.test.ts; `npx vitest run src/test/store-buyer-delivery-refund.test.ts` | security-review; testing-evidence-collector |
- Every path not yet opened during analysis must be read by implementer before proposing edits; table names are not a substitute for live catalog proof.
- Data notes: existing reservations live on variants/orders per OL L071, not a fabricated stock_reservations table.
- Schema changes only if current DB proof identifies a need; forward-only, idempotent, lock_timeout ≤8s, owner applies.
- Genuine provider delivery must have redacted content-type/signature-shape evidence; a simulator is labeled simulator and cannot satisfy OL L060/L158.
- Refund requires four independently recorded effects under existing policy; a printed item must not restock.
- Exit: each OL L071–L077 assertion, signed-in member pricing, guest ownership, duplicate webhook and delivery status has its own result.
- Rollback: no reverse financial edits; reconcile provider outcome with approved operational path and preserve immutable snapshots/history.
- Risk: late/ambiguous provider response triggers duplicate payment; check existing attempt before any explicit new creation.

### Phase P4 — Owner release and closure
- Goal: report admitted slice honestly; covers all released FRs; 021 and next remain separate evidence sets.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 07-11 | Assemble focused contract gate | src/test/store-buyer-eligibility-021.test.ts; src/test/store-buyer-checkout-states.test.tsx | Run files serially; pin environment, command, pass/fail/skips and current source identity | src/test/store-buyer-release-contract.test.ts; `npx vitest run src/test/store-buyer-release-contract.test.ts` | verification-loop; testing-reality-checker |
- Owner publishes exact reviewed candidate; analyst/implementer does not invoke Lovable or substitute a push for release.
- Record published identity, DB predicates, browser state, provider settlement, entitlement and receipt delivery as separate claims.
- Exit: every mapped row has VERIFIED/FIXED LOCALLY/UNVERIFIED/BLOCKED/NOT DONE plus evidence or named blocking owner.
- Rollback: owner-approved previous published candidate; financial state is reconciled, not rolled back by deleting orders.
- Risk: build stamp can be intermittent (C12); corroborate platform release identity if endpoint is unknown.

## 3. Dependency graph
- P0 → P1 → P4 for catalogue trust.
- Shared per-request locale lane → P2 → P4 for first-paint/hydration claims.
- PRD 09 authoritative entitlement → P3 member quote and boost cases.
- PRD 08 staff authority/durable audit → P3 refund/fulfilment verification.
- BUY-G2/G3 plus sandbox configuration → P3; P3 is not required to disguise unrelated next work as 021.
- PRD 10 exact totals/role inheritance → admin reconciliation evidence only, not public catalogue availability.

## 4. Verification plan
- Unit: run each named Vitest file separately, checking both positive and denied-side controls.
- Contract: use a real disposable Postgres environment for concurrency/idempotency; SKIPPED is not PASS.
- UI: 375px and desktop, all six states, seven locales, light/dark, manual keyboard/screen-reader and reduced-motion checks.
- Live Phase D: QA_FREE buyer, QA_FREE2 wrong-owner denial, QA_FREE3 guest/account-transition counterpart, QA_PLUS member pricing.
- QA_ADMIN executes approved fulfilment/refund; QA_ADMIN2 independently checks audit and exact totals.
- Pro lane stays BLOCKED until owner supplies an actual Pro account or runs that scenario himself.
- Provider lane: genuine sandbox webhook, replay, refund dashboard and redacted DB evidence; no marking paid manually.
- Notification lane: receipt inbox/device evidence independently of successful enqueue; failure must not roll back payment.
- Performance lane: proposed p75 LCP ≤2.5s/INP ≤200ms/CLS ≤0.1; gather a baseline before claiming improvement.
- TypeScript: run `node_modules/.bin/tsc --noEmit`; never `npm run typecheck` or `npm run build` because lifecycle hooks rewrite public/version.json.
- Never run `vite build` locally; tests serial, one file at a time.
- Stage explicit reviewed paths only in a future authorized coding task; never stage src/routeTree.gen.ts or public/version.json.
- This writing task performs no src, migration or git edits and runs no app build/test mutation.

## 5. Owner gates & decisions needed before each phase
- BUY-G1 before P1: approve exact QA IDs and hide/archive scope; no blanket product-delete permission.
- BUY-G2 before P3: approve fixture actors, sandbox amounts, provider actions, refund and cleanup independently.
- BUY-G3 before P3: verify endpoint/salt and dashboard availability; report only match/configured state, never values.
- BUY-G4 before discount assertions: preserve Store/league separation and resolve Plus policy if genuinely inconsistent.
- BUY-G5 before guest-cart expansion: prove current items[] behavior and approve future scope; do not infer absence from an old header.
- BUY-G6 before P4: owner applies any approved migration and Publishes; live keys remain separate later authorization.
- C3/C5/C7/C12/C14/C15 and repeats R5/R6/R7/R11/R13 stay explicit in acceptance notes.

## 6. Effort & sequencing
- 07-00 S: projection/fixture inventory; 07-01 M: money negative controls.
- 07-02 M: cross-projection eligibility/data correction; 07-03 S: PDP/reviews; 07-04 M: derivative feed/cache coverage.
- 07-05 M: six-state UI matrix; 07-06 M: checkout/receipt; 07-07 M: auth and locale boundary verification.
- 07-08 M: quote/actor proof; 07-09 L: transactional race proof; 07-10 L: delivery/refund concurrency; 07-11 S: focused closure gate.
- S/M/L are relative complexity, not time predictions or fabricated implementation estimates.
- Future multi-item guest-cart RICE: Reach UNVERIFIED; Impact proposed 2/3; Confidence 0.4 due conflicting source description; Effort L; score deferred until Reach is measured.
- Future receipt-recovery UX RICE: Reach UNVERIFIED; Impact proposed 3/3; Confidence 0.7 from repeated delivery gaps; Effort M; prioritize after real delivery baseline.
- Future performance remediation RICE: Reach UNVERIFIED; Impact proposed 2/3; Confidence 0.6 from PHD5-004 historical outlier; Effort M/L pending profile.
- Final handoff uses DID / EVIDENCE / NOT DONE / NEXT and names every unresolved approval; no claim that document creation closes runtime obligations.
