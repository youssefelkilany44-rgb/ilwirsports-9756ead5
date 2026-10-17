# PIP 09 — Membership + boosts
Pairs with prds-v2/09-membership-boosts.md · Version 2.0 · 2026-10-17
Execution handoff only; this analyst task does not modify src/migrations/git, billing configuration, account roles or provider state.
Source root: D:/app/ilwirsports2/_codex_work/phase-c-0929/.

## 0. Summary
| Phase | Goal | FRs | Release | Exit criteria | Owner gate |
|---|---|---|---|---|---|
| P0 | Reconcile price/configuration and actual QA identities | MEM-FR-01/02/03/11 | 021 verification | Last evidence vs source/DB/page recorded; no NULL-plan-only blocker | MEM-G1/G2/G3 |
| P1 | Correct every perk/pledge/state surface | MEM-FR-04/05/06/13/14 | 021 | Zero unbuilt-active claims, charity absent, one h1 | Shared locale owner |
| P2 | Verify recurring readiness without policy regression | MEM-FR-02/03/07 | 021 corrected acceptance | Valid plan and ad hoc cases both pass, invalid rail refuses | MEM-G2/G5 |
| P3 | Verify paid boost state honesty | MEM-FR-09/10 | 021 regression; full provider proof next | Active/pending/delayed/error differentiated | MEM-G5 |
| P4 | Correct Phase D B/C/E and publish evidence | MEM-FR-01–06/11/14 | 021 | Actual identities, independent source/runtime results, D BLOCKED | MEM-G3/G7 |
| P5 | Full lifecycle/ranking/staff follow-up | MEM-FR-07/08/10/12/13 | next: proposed 024-membership-lifecycle-proof | Real renewal/cancel/expiry and ranking proof before promise change | MEM-G4/G5/G6/G7 |
- Proposed future numbering needs product-director approval; no full billing rewrite is admitted by a copy/state correction.

## 1. Preconditions & assumptions
- Read PRD 09 and R1 C1/C2/C15/C17; do not import stale brief RM19.90/49.90/99.90 as current truth.
- Last evidence/source prices are RM12/29/59 per month and RM120/290/590 per year; actual current runtime remains UNVERIFIED until fresh probe.
- Read membership-billing.functions.ts:688–707: optional plan ID selects plan-backed versus amount/cycle/currency ad hoc recurring payload.
- NULL plan IDs alone are not a blocker; preserve existing policy and fail closed only without a valid configured recurring rail or for a specific safety guard.
- Non-NULL plan ID does not prove valid credentials/provider readiness; matrix must test both positive and negative configuration paths.
- Existing manual DuitNow approval is a separate payment option, not newly invented recurring fallback.
- Current same-tier guard returns already_subscribed; reproduce before proposing a fix for historical F-008.
- Provider-creation lease and stable-reference recovery are existing architecture; never replace them with only UI debounce.
- QA_FREE/QA_FREE2/QA_FREE3 cover Free/ownership; QA_PLUS covers Plus; QA_ADMIN/QA_ADMIN2 cover admin only if current authorization proves it.
- Pro identity does not exist per brief; Scenario D BLOCKED until owner provides one or founder performs it himself.
- Elite-specific assertions need an actual Elite identity; an admin label does not prove active Elite membership.
- Do not read/copy credential env file into docs or commit credentials; owner-provided session is a prerequisite for live verification.
- Need explicit bounded sandbox purchase/cancel/refund permission and provider dashboard observation before mutation tests.
- Proposed test files below are future implementation artifacts, not files already created in this documentation task.

## 2. Phases
### Phase P0 — Price, rail and identity evidence
- Goal: settle documented priors without changing price policy; MEM-FR-01/02/03/11; 021.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 09-00 | Pin source price and optional-plan contract | src/lib/membership-perks.ts; src/lib/membership-billing.functions.ts; src/integrations/supabase/types.ts | Compare source with owner read-only tier catalog/page probe; record discrepancies, no automatic data update | src/test/membership-price-contract-021.test.ts; `npx vitest run src/test/membership-price-contract-021.test.ts` | search-first; testing-evidence-collector |
| 09-01 | Establish actual QA identity matrix | src/hooks/use-membership.ts; src/lib/membership.functions.ts | Map actor to resolved tier/period source and allowed tests; unknown stays unknown | src/test/membership-qa-state-contract-021.test.ts; `npx vitest run src/test/membership-qa-state-contract-021.test.ts` | security-review; testing-reality-checker |
- Data/migration notes: none; existing seed text is not proof of applied runtime prices or active tier rows.
- Exit: monthly/yearly amount/currency, source identity and runtime timestamp are recorded independently.
- Exit: D has explicit BLOCKED reason and owner; tier-specific E gaps are not silently inferred from Plus/admin.
- Rollback: none; no price, subscription or role mutation.
- Risk: asking owner to choose between stale and current prices reopens settled direction; ask only for runtime mismatch/change-policy decision if observed.

### Phase P1 — Perk truth on every surface
- Goal: built/unbuilt/pledge/state consistency; MEM-FR-04/05/06/13/14; 021.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 09-02 | Share availability-aware benefit presentation | src/lib/membership-perks.ts; src/routes/membership.tsx; src/routes/membership.overview.tsx | Eligibility and built availability both govern labels/links; retain Coming soon on all unbuilt keys | src/test/membership-perk-truth-021.test.tsx; `npx vitest run src/test/membership-perk-truth-021.test.tsx` | react-patterns; react-testing |
| 09-03 | Correct static success/playbook claims | src/routes/membership.success.tsx; src/routes/membership.playbook.tsx | Key/reconcile static unlocked/finale strings; no unbuilt Featured/missions/support advertised live | src/test/membership-arrival-truth-021.test.tsx; `npx vitest run src/test/membership-arrival-truth-021.test.tsx` | better-writing; react-testing |
| 09-04 | Remove pledge implications and cover entry surfaces | src/routes/membership.tsx; src/components/membership/MembershipEntry.tsx; src/routes/_tabs.profile.tsx; src/routes/_tabs.store.tsx | Audit visible/head/OG copy and banners; charity absent, no future pledge; keep seven-locale strings | src/test/membership-pledge-absence-021.test.tsx; `npx vitest run src/test/membership-pledge-absence-021.test.tsx` | better-writing; engineering-i18n-engineer |
| 09-05 | Preserve unknown/restricted states and one h1 | src/hooks/use-membership.ts; src/routes/membership.billing.tsx; src/routes/membership.tsx | Unknown/error cannot become Free/empty history; guest queries remain gated; one rendered h1 | src/test/membership-state-h1-021.test.tsx; `npx vitest run src/test/membership-state-h1-021.test.tsx` | accessibility; react-testing |
- Data/migration notes: no new schema needed for copy/status; do not remove five host keys from UNBUILT_PERKS to hide warning labels.
- Include pricing, overview, success, playbook, profile/Store banners and metadata in coverage; success strings are independent source risk.
- Seven locales, ar/ur logical direction, 375px/desktop, light/dark AA, manual keyboard and reduced-motion checks required.
- Cross-area PHD5-003 fix must be verified through real SSR module-init path, not only an explicitly initialized store unit test.
- Exit: zero advertised unbuilt-active claims, zero charity pledge, resolved/current state accurate and signed-out billing safe.
- Rollback: revert only new presentation changes; do not restore known misleading promises to preserve visual layout.
- Risk: static marketing head or success list bypasses shared catalogue; full text/key coverage is required.

### Phase P2 — Recurring rail readiness matrix
- Goal: honor valid ad hoc recurring billing and existing safety policy; MEM-FR-02/03/07; 021 corrected acceptance.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 09-06 | Test valid configured plan/ad hoc paths | src/lib/membership-billing.functions.ts; src/lib/hitpay-mode.ts | Preserve plan_id branch and amount/cycle/currency branch; use one readiness truth, not plan-null-only gate | src/test/membership-recurring-readiness-021.test.ts; `npx vitest run src/test/membership-recurring-readiness-021.test.ts` | security-review; testing-api-tester |
| 09-07 | Test unsafe configuration and repeated same-tier requests | src/lib/membership-billing.functions.ts; src/routes/membership.tsx | Missing/invalid rail refuses before unsafe provider creation; already_subscribed is non-destructive | src/test/membership-recurring-negative-021.test.ts; `npx vitest run src/test/membership-recurring-negative-021.test.ts` | api-design; security-review |
- Positive matrix A: valid tier/price/currency + configured recurring rail + plan ID → plan-backed payload.
- Positive matrix B: same valid rail + NULL plan ID → ad hoc amount/cycle/currency payload; never one-off payment-requests fallback.
- Negative matrix C: non-NULL plan ID + invalid/missing mode credentials → unavailable/refusal, no unsafe provider POST.
- Negative matrix D: NULL plan ID + no valid configured recurring rail → unavailable/refusal; reason is rail readiness, not bare nullness.
- Negative matrix E: unknown recorded payment_mode or unresolved actor/intent → existing safe reconcile/refusal; do not change mode from ambient environment.
- Negative matrix F: active same-tier repeated request → management/already_subscribed; no cancellation, second provider subscription or extra success mutation audit.
- Data/migration notes: none expected; if current readiness seam lacks a safe public projection, propose a minimal typed server result without exposing credentials.
- Owner policy preserved: don't auto-disable paid tiers based on plan IDs or auto-enable new rails to make test pass.
- Exit: both valid rail paths pass and invalid configuration writes no unsafe provider request; C2 corrected assertions reviewed.
- Rollback: remove newly introduced gate only if it regresses valid existing policy; do not bypass credential safety to keep CTA enabled.
- Risk: a “simple fail closed” fix silently breaks revenue; all readiness tests must include valid NULL-plan path.

### Phase P3 — Paid boost state honesty
- Goal: clear pending/active/delayed/error from authoritative grants; MEM-FR-09/10; 021 regression, full provider proof next.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 09-08 | Separate read failure from no active boost | src/components/store/BoostBanner.tsx; src/lib/store-boosts.functions.ts | Retain bounded invalidation/polling and source/expiry; don't catch all errors into confirmed null absence | src/test/membership-boost-view-states-021.test.tsx; `npx vitest run src/test/membership-boost-view-states-021.test.tsx` | react-testing; better-accessibility |
| 09-09 | Preserve payment/grant authority across receipt/profile | src/routes/checkout.success.tsx; src/routes/_tabs.profile.tsx; src/components/store/BoostBanner.tsx | Client never awards boost; paid order without grant is activating/delayed; account change clears stale actor state | src/test/membership-boost-paid-sync-021.test.tsx; `npx vitest run src/test/membership-boost-paid-sync-021.test.tsx` | security-review; react-patterns |
- Data/migration notes: do not change XP engine, award rules, stacking or grant trigger from a display-state task.
- Proposed observation target p95 ≤10s grant commit→visible state is not a fabricated baseline; 5s polling interval alone does not prove it.
- Include higher active boost, overlapping store/membership source, expired row, read error and navigation before grant arrival.
- Exit: no active claim before grant; failures never become “no boost”; source/expiry are consistent after reload.
- Rollback: preserve paid order and grants; revert only UI polling/state change if broken; no reverse XP/entitlement edits.
- Risk: shared unscoped query key leaks stale state across actors; verify actual auth cache reset/actor boundary before claiming safe behavior.

### Phase P4 — Correct B/C/E proof and owner release
- Goal: honest actual-tier acceptance and six evidence claims; MEM-FR-01–06/11/14; 021.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 09-10 | Encode corrected scenario contract | src/test/membership-price-contract-021.test.ts; src/test/membership-perk-truth-021.test.tsx; src/test/membership-recurring-readiness-021.test.ts | Assert prices per current evidence, valid optional plan path, correct actual QA mapping and no charity pledge | src/test/membership-scenarios-be-021.test.ts; `npx vitest run src/test/membership-scenarios-be-021.test.ts` | testing-evidence-collector; testing-reality-checker |
- B: QA_FREE sees actual Free/upgrade options; verify no fake paid-tier identity or unsupported benefit.
- C: QA_PLUS sees actual Plus and correct Pro/Elite options; unsupported Plus discount is not invented.
- D: Pro account absent → BLOCKED; only owner may provide real actor or personally run and return evidence.
- E: every actual tested tier shows Coming soon for unbuilt keys and no Barakah/charity promise; Elite-specific row remains BLOCKED without actual identity.
- Recheck guest /membership/billing and one h1 after owner Publish; no provider purchase required merely to render safe public comparison.
- Owner publishes exact reviewed candidate and independently verifies schema/config/provider if relevant; no Lovable agent invocation.
- Exit: source/test, published browser, current DB, provider, entitlement and receipt outcomes separately stated; skips/blockers visible.
- Rollback: owner-approved prior candidate for UI, with pending provider operations reconciled under current lease ledger.
- Risk: an admin's paid tier used as proof of member access may bypass guards; use actual actor/tier and denied-side evidence.

### Phase P5 — Future lifecycle and ranking proof
- Goal: prove real cancellation/renewal/expiry/host ranking without changing settled policies; MEM-FR-07/08/10/12/13; next proposed 024-membership-lifecycle-proof.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 09-11 | Prove provider-first lifecycle/recovery | src/lib/membership-lifecycle-runtime.functions.ts; src/lib/membership-billing.functions.ts; src/lib/membership-transitions.ts | Preserve current policy; capture read errors, cancellation uncertainty and period-end entitlement; full history separate | src/test/membership-lifecycle-runtime-proof.test.ts; `npx vitest run src/test/membership-lifecycle-runtime-proof.test.ts` | postgres-patterns; testing-api-tester |
| 09-12 | Verify audited staff/test controls | src/routes/admin.memberships.tsx; src/lib/membership-admin.functions.ts | Current authority, target/reason and durable changed audit; test reset never counted as provider sale | src/test/membership-admin-action-proof.test.ts; `npx vitest run src/test/membership-admin-action-proof.test.ts` | security-review; database-migrations |
| 09-13 | Complete ranking before removing unbuilt keys | src/lib/tier-ranker.ts (proposed; plan at specs/tier-ranker/plan.md); src/lib/discovery-rails.functions.ts; src/lib/sessions.functions.ts; src/lib/membership-perks.ts | Read source first; owner migration/trigger/backfill and actual live order proof precede Coming soon removal | src/test/membership-ranking-release-proof.test.ts; `npx vitest run src/test/membership-ranking-release-proof.test.ts` | postgres-patterns; testing-evidence-collector |
- Paths in 09-13 are ledger-named future integration seams; existence/current content must be checked before proposing edits.
- Data notes: forward-only/idempotent migration proposals only; lock_timeout ≤8s, owner application, separate catalog/RLS/trigger proof.
- Keep L195/L196/L197/L198/L199/L200/L201/L202/L203/L204 individually traceable; no blanket “ranking done”.
- Preserve locked XP rules and existing Store/competition discount separation; any change requires explicit owner policy approval.
- Exit: renewal/cancel/grace/expiry and actual host ordering have real source/DB/browser/provider evidence; only then remove correct UNBUILT keys.
- Rollback: owner forward repair; retain subscription/grant/audit history and reapply honest future labels if runtime feature is withdrawn.
- Risk: source-only ranking accidentally sells an unshipped benefit; labels remain until reachable end-to-end proof.

## 3. Dependency graph
- P0 → P1/P2; P1/P2 plus shared locale work → P4.
- PRD 07 confirmed Store payment/grant pipeline → P3 and full provider boost proof.
- PRD 10 role helper/SQL parity → P5 staff controls; no general admin authority granted to store_manager.
- MEM-G2 sandbox config and MEM-G5 approval → provider portion of P2/P5; source-only contract tests do not remove live gates.
- MEM-G3 actual Pro/Elite identity → corresponding B–E claims; missing fixture is a blocker, not a code defect.
- L198 owner migration + ranking live proof → P5 UNBUILT removal; never reverse this dependency.

## 4. Verification plan
- Unit: price data, perk availability, unknown-tier states, same-tier guard, plan/ad hoc payload selection and no-rail refusal.
- Contract: lease/recovery/idempotency against disposable real Postgres; duplicate provider events produce one entitlement/grant effect.
- Fault injection: timeout after provider creation, invalid recorded mode, failed cancellation, failed local persistence and grant read error.
- UI: membership/overview/success/billing/playbook/profile/Store surfaces, six states, seven locales, 375px and ≥1024px.
- Manual accessibility: cancellation focus, visible/error labels, 44px controls, AA themes and reduced-motion arrival experience.
- Phase D: QA_FREE, QA_PLUS, QA_FREE2 wrong-owner, QA_FREE3 actor-switch; QA_ADMIN/QA_ADMIN2 for authorized support controls only.
- Scenario D Pro stays BLOCKED; affected Elite E assertions stay BLOCKED absent verified identity; no account creation/elevation without owner consent.
- Provider lane: sandbox genuine recurring creation, owned intent return, cancellation and independent receipt; simulator/manual reset never substitutes.
- Source and last evidence prices RM12/29/59, current runtime unverified until current tier DB/page capture agrees.
- `node_modules/.bin/tsc --noEmit`; never `npm run typecheck`/`npm run build` because hooks rewrite public/version.json; never local `vite build`.
- All tests serial, one Vitest file at a time; report fail/skip/block separately.
- Future authorized code work stages explicit paths only; never src/routeTree.gen.ts or public/version.json.
- Owner applies migrations and Publishes; this analyst does neither and writes no source/migration/git files.

## 5. Owner gates & decisions needed before each phase
- MEM-G1 before P0 closure: fresh price/configuration comparison; only observed mismatch triggers policy clarification.
- MEM-G2 before provider P2: verify valid recurring rail; do not demand plan IDs merely because NULL.
- MEM-G3 before P4: actual Pro/Elite identity or explicit founder-run evidence; blocked outcomes remain honest.
- MEM-G4 before next discount work: preserve existing Store versus competition policy; resolve Plus only if actually open.
- MEM-G5 before any billing mutation: approve exact sandbox amounts/actions/accounts, dashboard and cleanup independently.
- MEM-G6 before ranking promise changes: approve migration/trigger/backfill and future release evidence; retain Coming soon until then.
- MEM-G7 before release: owner application/Publish/live-key gates separate; LIVE stays NO-GO.

## 6. Effort & sequencing
- 09-00 S and 09-01 S: establish evidence/identity before edits.
- 09-02 M, 09-03 M, 09-04 S, 09-05 M: all-surface honesty and accessible state work.
- 09-06 M and 09-07 M: readiness/anti-regression matrix, not provider architecture rewrite.
- 09-08 M and 09-09 M: shared boost states/cache/actor proof.
- 09-10 M: current published actual-tier acceptance and scenario contract.
- 09-11 L, 09-12 M, 09-13 L: explicitly future lifecycle/staff/ranking work.
- Relative sizes are complexity categories only; no time forecasts or invented ROI.
- Future lifecycle history RICE: Reach UNVERIFIED, Impact proposed 2/3, Confidence 0.7 from source gap, Effort L; score deferred pending measured reach.
- Future host ranking RICE: Reach UNVERIFIED, Impact proposed 2/3, Confidence 0.5 until owner migration/live fixture, Effort L; honesty closure takes priority.
- Future membership funnel RICE: Reach UNVERIFIED, Impact proposed 1/3, Confidence 0.6, Effort M; establish consent-aware instrumentation before uplift promises.
- Final report uses DID / EVIDENCE / NOT DONE / NEXT, retaining C1/C2/C5/C14/C15/C17 and all remaining owner/external blockers.
