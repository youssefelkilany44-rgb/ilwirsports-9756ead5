# PIP 03 — Sessions
Pairs with prds-v2/03-sessions.md · Version 2.0 · 2026-10-17
Root: `D:/app/ilwirsports2/_codex_work/phase-c-0929/`. Planning only: no app changes, tests executed, credentials read or production writes in this authoring task.
This PIP follows the seven-section PIP template; the paired PRD follows the twenty-section 0–19 template.
Assignments below are future responsibilities, not claims that any skill, expert or plugin was invoked.

## 0. Summary (phases at a glance table: phase | goal | FRs | release | exit criteria | owner gate)
| Phase | Goal | FRs | Release | Exit criteria | Owner gate |
|---|---|---|---|---|---|
| P0 | Reconcile current source and approved slice | SES-FR-01..13 | 021 verification | Source/test/ledger matrix and scope fence agreed | No write approval implied |
| P1 | Implement radius recovery only | SES-FR-01..04/13 | 021 implementation | Widen + Show all + truthful completeness pass | Exact count design if new RPC required |
| P2 | Verify unchanged session contracts | SES-FR-05..08/11..13 | 021 verification | Positive/denied controls and explicit blockers | Local disposable DB only |
| P3 | Bind read-only live proof to release | SES-FR-01..08/11..13 | 021 verification | 375/desktop/RTL evidence, no write claims | Owner Publish and exported auth state |
| P4 | Retain deeper host operations | SES-FR-09/10/12 and failures | Proposed 022-sessions-host-ops | Separate approved spec, task lineage and policy | Explicit future approval |
The only implementation in this remit is radius recovery unless a current, explicit approval names another item.
P0/P2/P3 verification failures are not self-authorizing implementation tickets.

## 1. Preconditions & assumptions (what must already be true; probes to confirm each)
Read `research/_prd-pip-standard.md:9-118`, `spec.md:39,181` and the paired PRD before allocating an implementer.
Recorded live baseline e9d1a328 comes from `spec.md:6`; fresh runtime identity is UNVERIFIED until measured.
Read `src/routes/_tabs.sessions.tsx:390-425,1316-1491` and `src/lib/sessions.functions.ts:1219-1437`; do not assume the historical line numbers survive later changes.
Probe both naming variants for recovery before adding code; current checks found no widening/recovery symbol, not no session functionality.
Check `src/components/sessions/SessionsFilterSheet.tsx:28-51`: current listed radii stop at 100km, server validator at `sessions.functions.ts:1205-1208` permits 500km.
A maximum number is not “all”; design an explicit remove-distance mode rather than equating 500km with unbounded.
Confirm no count is derived from `.limit(30)` page size; prove matching inventory past page one and equal-start-time behavior.
Preserve publishable caller-context reads and public column projection at `sessions.functions.ts:1271-1284`.
Confirm test runner supports installed Vitest; run tests serially, one file per command, never a whole parallel batch.
Use `node_modules/.bin/tsc --noEmit`; never `npm run typecheck`, `npm run build` or `vite build`, whose lifecycle can rewrite version artifacts.
Do not stage or change `src/routeTree.gen.ts` or `public/version.json`; stage explicit paths only in a later authorized integration task.
No commits, git mutation, app edits or evidence-file creation is authorized by this documentation request.
Do not read QA password/env contents; a future owner-exported storageState must stay outside the repository.
Pro scenario remains BLOCKED: named QA accounts are QA_ADMIN, QA_ADMIN2, QA_PLUS, QA_FREE, QA_FREE2, QA_FREE3 (`research/_brief.md:44-45`).

## 2. Phases (ordered; each phase)
### Phase P0 — Freeze scope and evidence obligations
Goal: prove the current surfaces and retain the owner/master/frozen lineage before coding.
FRs covered: SES-FR-01..13; release: 021 verification only.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| S0.1 | Re-read radius route and envelope | `src/routes/_tabs.sessions.tsx`; `src/lib/sessions.functions.ts`; `src/components/sessions/SessionsFilterSheet.tsx` | Read only; enumerate loading/error/auth/filtered/radius/global empty states and existing page-local filtering | Proposed `src/test/021-sessions-radius-contract.test.ts`; `npx vitest run src/test/021-sessions-radius-contract.test.ts` in P1 | Skill search-first; expert engineering-senior-developer; plugin none |
| S0.2 | Reconcile historical obligations | `specs/020-release-journey-closure/open-ledger.json`; `OWNER_REQUEST_LEDGER.md`; `evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md` | Read only; retain every mapped key in PRD §18, no frozen ledger edits | Existing `src/test/session-core-contract.test.ts`; `npx vitest run src/test/session-core-contract.test.ts` in P2 | Skill verification-loop; expert testing-evidence-collector; plugin none |
Data/migration: none; a historical migration name is not current catalog proof.
Exit: radius work has a bounded surface list and no join/payment/attendance policy diff.
Rollback: no application change exists to roll back; withdraw an unsupported conclusion in the eight owned documents only.
Risk: R1 “SOURCE_GAP 0” is stale classification; it must never suppress a current defect.

### Phase P1 — Implement explicit radius recovery
Goal: remove the discovery dead end without changing admission, participant privacy or fee policy.
FRs covered: SES-FR-01..04/13; release: 021 implementation.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| S1.1 | Extend read-mode and completeness contract | `src/lib/sessions.functions.ts` | Add validated distance-free mode and same-actor same-filter recovery summary; count only known-distance outside rows, with explicit completeness | New `src/test/021-sessions-radius-contract.test.ts`; `npx vitest run src/test/021-sessions-radius-contract.test.ts` | Skills api-design, security-review; expert engineering-backend-architect; plugin none |
| S1.2 | Wire user-controlled recovery | `src/routes/_tabs.sessions.tsx`; `src/components/sessions/SessionsFilterSheet.tsx` | Pass active radius and handlers into results; Widen chooses next listed radius; Show all removes distance only; preserve other filters and actor-keyed cache | New `src/test/021-sessions-radius-recovery.test.tsx`; `npx vitest run src/test/021-sessions-radius-recovery.test.tsx` | Skills react-patterns, react-testing; expert engineering-frontend-developer; plugin none |
| S1.3 | Localize and expose state changes | `src/lib/i18n.tsx`; `src/routes/_tabs.sessions.tsx` | Add seven-locale recovery/status keys only; polite status, focus retention, 44px actions, no shared locale-store repair | New `src/test/021-sessions-radius-accessibility.test.tsx`; `npx vitest run src/test/021-sessions-radius-accessibility.test.tsx` | Skills accessibility, better-writing; experts engineering-i18n-engineer, testing-accessibility-auditor; plugin none |
| S1.4 | Exercise late-page and request races | `src/lib/sessions.functions.ts`; `src/routes/_tabs.sessions.tsx` | Test delayed previous-filter response, same-time rows, unknown coordinates, first-page all distant and error envelope | New `src/test/021-sessions-radius-pagination.test.ts`; `npx vitest run src/test/021-sessions-radius-pagination.test.ts` | Skills tdd-workflow, postgres-patterns; expert testing-api-tester; plugin none |
The new test paths are proposed deliverables, not files asserted to exist or tests claimed to pass.
No global inventory count may elevate to service_role and leak inaccessible club/private sessions.
If existing schema cannot provide a complete efficient count, stop for an exact RPC/migration design; do not ship a fabricated exact total.
Data/migration: default none; any approved future migration is forward-only/idempotent with lock_timeout <=8s, applied only by owner.
Exit: recoverable zero, true global zero, unknown count, auth lapse, error and offline all have distinct outcomes.
Exit: Show all finds matching distant inventory in controlled fixtures and never clears gender/sport/date without explicit choice.
Exit: no modifications outside the exact radius surfaces are accepted merely because a nearby code smell exists.
Rollback: later owner-controlled release reverts only the radius change; preserve join/QR migrations and existing data, no destructive down migration.
Risk: a separate count can race list results; use same filter/version scope and say freshness/unknown rather than promising atomic global truth.

### Phase P2 — Verify existing lifecycle, host and QR contracts
Goal: provide current source and disposable-runtime evidence without broadening implementation.
FRs covered: SES-FR-05..08/11..13; release: 021 verification only.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| S2.1 | Protect canonical joins and grants | `src/lib/sessions.functions.ts`; `src/lib/session-manage.functions.ts`; `src/lib/mcp/tools/join-session-with-confirmation.ts` | Verify locked/ended/kicked/refused paths; do not add direct inserts | Existing `src/test/session-core-contract.test.ts`; `npx vitest run src/test/session-core-contract.test.ts`; then `node scripts/verify-session-core-contract.cjs` | Skill security-review; expert security-appsec-engineer; plugin none |
| S2.2 | Verify waitlist wiring and count | `src/lib/sessions.functions.ts`; `src/components/sessions/SessionDetailParts.tsx` | Verify atomic promotion and host-once representation; runtime races need disposable DB proof | Existing `src/test/session-waitlist-wire.test.ts`; `npx vitest run src/test/session-waitlist-wire.test.ts` | Skills postgres-patterns, verification-loop; expert engineering-database-optimizer; plugin none |
| S2.3 | Verify detail error taxonomy | `src/lib/session-detail-state.ts`; `src/routes/sessions.$sessionId.tsx` | Test finite settle deadline, auth unknown versus anonymous and stale/offline data | Existing `src/test/session-detail-state.test.ts`; `npx vitest run src/test/session-detail-state.test.ts` | Skill react-testing; expert testing-reality-checker; plugin none |
| S2.4 | Verify host/MCP creation parity | `src/routes/sessions.new.tsx`; `src/lib/mcp/tools/host-create-session.ts`; `src/routes/sessions_.$sessionId.host.tsx` | Compare shared create core, host inclusion and stable share identity; no production create | Proposed `src/test/022-session-host-parity.test.ts`; `npx vitest run src/test/022-session-host-parity.test.ts` only after future test-authoring approval | Skills agent-mcp-builder, mcp-server-patterns; expert wb-expert-code-review-expert; plugin ILWIR SPORTS connector, read-only in approved QA lane |
Existing `session-core-contract.test.ts:5-8` identifies itself as source/wire/SQL drift protection, not live proof.
Existing `session-waitlist-wire.test.ts:5-14` is a static guard; its pass does not prove concurrent production promotion.
Data/migration: do not apply migration `20260930103000_session_core_privacy_waitlist.sql`; read-only catalog verification is a separate owner-authorized evidence lane.
Exit: each invariant has positive and denied evidence or an explicit BLOCKED/UNVERIFIED status.
Rollback: none for read-only verification; failed tests stay failed, never weaken expectations to get green.
Risk: skipped disposable Postgres integration is SKIPPED, never PASS.

### Phase P3 — Verify deployed UX without writes
Goal: prove read states on an identifiable published release, not close full signed-in write journeys.
FRs covered: SES-FR-01..08/11..13; release: 021 verification only.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| S3.1 | Inspect responsive state matrix | `src/routes/_tabs.sessions.tsx`; `src/routes/sessions.$sessionId.tsx`; `src/routes/session.$slug.tsx`; `src/routes/$locale.session.$slug.tsx` | Read-only browser navigation at 375x812 and 1280x900; inspect dark/light and ar/ur first HTML + hydration | Proposed local-only `src/test/021-sessions-radius-accessibility.test.tsx`; `npx vitest run src/test/021-sessions-radius-accessibility.test.tsx` plus manual browser evidence | Skills browser-qa, accessibility; expert testing-accessibility-auditor; plugin Chrome DevTools |
| S3.2 | Inspect host/private reachability | `src/routes/sessions_.$sessionId.host.tsx`; `src/routes/sessions_.$sessionId.payments.tsx`; `src/routes/sessions_.$sessionId.scan.tsx`; `src/routes/sessions_.$sessionId.recap.tsx` | Owner-exported QA state only; inspect permitted reads, denied actor and all-state UI; no send/approve/check-in action | Existing `src/test/session-detail-state.test.ts`; `npx vitest run src/test/session-detail-state.test.ts` does not replace live evidence | Skills webapp-testing, testing-evidence-collector; expert testing-reality-checker; plugin Chrome DevTools |
Data/migration: none; no production RSVP, message, payment approval, QR check-in, share-analytics mutation or test fixture creation.
Audit the route before “read-only” navigation: getSessionDetail contains an authenticated session-view insertion (`src/lib/sessions.functions.ts:1579`); block/defer that path if it would write production.
Exit: publication identity recorded; HTTP 200 plus no overflow is insufficient without content/state assertions.
Exit: zero runtime claims based solely on screenshots/tests; write-dependent cases remain BLOCKED under this task's prohibition.
Rollback: none; any future fixture cleanup requires its own owner-approved plan, not ad hoc DELETE.
Risk: signed-in browsing can trigger analytics/read receipts; route/network audit precedes navigation.

### Phase P4 — Separate gated host-operations follow-up
Goal: retain all deferred asks with original source lineage; release: proposed 022-sessions-host-ops, NOT approved.
FRs covered: SES-FR-09/10/12 and concrete failures returned by P2/P3.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| S4.1 | Resolve recurrence honesty | `src/lib/sessions.functions.ts`; `src/routes/sessions.new.tsx`; `src/components/cards/PremiumSessionCard.tsx` | L036: owner selects occurrence generation or descriptive badge before any behavior change | New `src/test/022-session-recurrence-policy.test.ts`; `npx vitest run src/test/022-session-recurrence-policy.test.ts` | Skills react-patterns, api-design; expert engineering-backend-architect; plugin none |
| S4.2 | Specify T-60 backfill | `src/lib/sessions.functions.ts`; `src/routes/sessions_.$sessionId.host.tsx` | L120/L121: retain atomic queue, define offer expiry/confirmation and message-only escalation | New `src/test/022-session-t60-backfill.test.ts`; `npx vitest run src/test/022-session-t60-backfill.test.ts` | Skills postgres-patterns, react-testing; expert engineering-senior-developer; plugin none |
| S4.3 | Repair only reproduced host/delegate/recap gap | `src/routes/sessions_.$sessionId.settings.tsx`; `src/routes/sessions_.$sessionId.host.tsx`; `src/routes/sessions_.$sessionId.recap.tsx` | L022/L114..119/L137: source-linked failed step becomes a separately analyzed task, not assumed absence | New `src/test/022-session-host-parity.test.ts`; `npx vitest run src/test/022-session-host-parity.test.ts` | Skills better-ui, security-review; experts design-ux-architect, wb-expert-code-review-expert; plugin none |
Data/migration: no schema proposal until choice/reproduction; all approved migrations forward-only/idempotent, lock_timeout <=8s, owner applies.
Exit: approved future spec explicitly names every accepted scope item and every retained deferral.
Rollback: preserve sporting/payment history; disable an unproven new operation through an approved release, never rewrite attendance.
Risk: competitor refund/no-show/forfeit mechanics are examples, not owner authorization.

## 3. Dependency graph (which phases/areas block which; mermaid allowed)
P0 -> P1 -> P2 -> owner-controlled Publish -> P3.
Auth/Profile locale and actor restoration -> P3 non-English/signed-in acceptance.
Owner fixture and exported QA state -> authorized write journey in a later lane, not P3's read-only closure.
Clubs authority -> linked session identity; notification delivery -> T-60 acceptance; payment provider -> sandbox money proof.
P2/P3 findings -> owner prioritization -> separate 022 specify/clarify/plan/tasks/analyze -> P4 implementation.
Do not block public radius recovery on an unrelated unapproved no-show policy.

## 4. Verification plan (unit → contract → live Phase D lane; QA accounts; Pro = BLOCKED)
Unit: recovery modes, unknown coordinate/count, retained filters, stale response and state priority in the new P1 files.
Contract: canonical join/privacy/waitlist/source guards, serially one file; execute real handler/disposable DB tests where available, no source-string-only concurrency claim.
TypeScript: `node_modules/.bin/tsc --noEmit` after authorized code changes; no production build locally.
Live guest: /sessions recovery, shares and false-path controls after auditing for writes; no login required for public recovery.
QA_FREE and QA_FREE2: denied host access and viewer-scope reads using owner-exported state; no live join in this task.
QA_ADMIN/QA_ADMIN2: operational read comparison only after shared admin lane establishes authority; no role grants or catalog changes.
QA_PLUS: entitlement/read-state parity; QA_FREE3: alternate actor/cache isolation; Pro = BLOCKED, never simulate Pro by granting a tier.
Full QR physical proof, actual notifications, RSVP reload and payment decision readback require explicit future mutation approval; report BLOCKED here.
Acceptance evidence must name source revision, deployed identity, viewport, locale, actor role, request scope, expected/actual result and write prohibition.

## 5. Owner gates & decisions needed before each phase
P0: no new approval required for local source inspection; preserve user-limited output paths.
P1: approve any exact-count RPC/migration design if needed; UI recovery approval does not authorize broad join/pagination/security refactors.
P2: approve disposable DB use if environment initialization could affect shared systems; no production migration application.
P3: owner Publishes and supplies a safe signed-in mechanism; prohibit automatic view/analytics writes or leave those routes BLOCKED.
P4: owner selects recurrence, T-60 timing and commercial policy; never auto-adopt fees, debt, no-show sanctions, calling or refunds.
OL L171/L172 remain owner migration/attendance gates; L094/L137 retain fixture-backed CUJ obligations; no frozen ledger write here.

## 6. Effort & sequencing (S/M/L per work item; RICE for v2 items)
Sizing is relative complexity, not a duration estimate: S0.1 S; S0.2 M; S1.1 M; S1.2 M; S1.3 S; S1.4 M; S2.1 M; S2.2 M; S2.3 S; S2.4 M; S3.1 M; S3.2 M.
Future sizing: S4.1 M if descriptive/L if generator; S4.2 L; S4.3 M after reproduction, not a fixed implementation promise.
RICE formula for 022: reach × impact × confidence / effort; reach data is UNVERIFIED so no numeric business score is fabricated.
Recurrence: reach unknown, impact medium, confidence low until owner choice, effort M/L; sequence after radius and source proof.
T-60 backfill: reach waitlisted participants unknown, impact high, confidence medium in atomic base but low in desired timing, effort L; blocked on policy/notifications.
Host/delegate/recap repairs: reach unknown, impact high if denied rightful owner or broken attendance, confidence determined by reproduction, effort M; prioritize security/data integrity first.
Completion reporting must keep DID/EVIDENCE/FAILED/BLOCKED/NOT DONE/NEXT and assignments separate from actual skill-use evidence.
Current NOT DONE: every implementation/test/live phase in this PIP; this deliverable is an executable plan, not a release or production-action claim.
