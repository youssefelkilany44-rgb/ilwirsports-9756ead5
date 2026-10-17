# PIP 05 — Flex League
Pairs with prds-v2/05-flex-league.md · Version 2.0 · 2026-10-17
Root: `D:/app/ilwirsports2/_codex_work/phase-c-0929/`.
Seven-section PIP paired with the twenty-section PRD. Assignments are prospective, not claims of tool/skill invocation or test execution.
Current task is documentation/source inspection only: no app/git edits, production writes, fixture creation, payment, scan, result mutation or cron invocation.

## 0. Summary (phases at a glance table: phase | goal | FRs | release | exit criteria | owner gate)
| Phase | Goal | FRs | Release | Exit criteria | Owner gate |
|---|---|---|---|---|---|
| P0 | Reconcile actual surfaces and stale claims | FLX-FR-01..14 | 021 verification | Current code/test lineage distinguished from dated report | No new production authority |
| P1 | Verify result/scan/entry invariants in disposable tests | FLX-FR-01/02/04..07/09/11..13 | 021 verification | Real behavior versus static checks explicitly labeled | Disposable engine only |
| P2 | Read-only deployed role/viewport/state inspection | FLX-FR-01/05/09..11/13 | 021 verification | Safe read proof or named write/auth blocker | Owner Publish/exported state |
| P3 | Physical/provider/notification acceptance | FLX-FR-01..07/10 | Separate authorized QA lane | Real devices + DB + provider + delivery evidence | Explicit writes/devices/provider approval |
| P4 | Fix reproduced gaps / resolve owner policy | FLX-FR-01..14 | Proposed 024-flex-result-and-operations-proof | Separate approved scope, tests and owner choice | Full future scope approval |
No Flex implementation is authorized within this 021 assignment; Sessions radius recovery remains the only allowed implementation in this remit.
A failed proof is not a silent scope expansion or permission to auto-change sporting rules.

## 1. Preconditions & assumptions (what must already be true; probes to confirm each)
Read paired PRD §§3/8/10/18 and `research/_prd-pip-standard.md:9-118` before authoring execution tasks.
Recorded live e9d1a328 is a baseline reference, not a fresh measurement; bind all later evidence to identifiable deployed source.
Inspect actual /compete, /leagues/:id Flex branch, /flexmatch/:leagueId/:matchId, /match/:id/verify and scan-audit routes.
Do not mistake old header comments for missing code: FlexJoinSheet imports current HitPay checkout and ProposeMatchTab contains real doubles selection.
Read current `src/test/honours-idempotency.test.ts:5-28`: it now points to actual SQL proof; OL L039's 12-line description is historical, not current absence.
Read `src/test/integration/flex-auto-confirm.integration.test.ts:5-29`: its assertions are source-text checks, not actual cron integration.
Read `src/test/flex-write-authority-postgres.test.ts:6-31,56-66`: disposable engine can SKIP and has older token assumptions; do not report skipped/range-limited proof as current rotating-code PASS.
Use `node_modules/.bin/tsc --noEmit` after any later authorized code task; never `npm run typecheck`, `npm run build` or local `vite build`.
Run tests serially, one file per command; no concurrent heavy runner or writer.
Never stage `src/routeTree.gen.ts` or `public/version.json`; later authorized integration stages explicit changed paths only.
No migration application, production rollback SQL or temporary production write, even if wrapped in ROLLBACK, is authorized by this task.
Migrations in a future approved lane are forward-only/idempotent, lock_timeout <=8s and owner-applied; Publish is owner-only.
QA_ADMIN/QA_ADMIN2/QA_PLUS/QA_FREE/QA_FREE2/QA_FREE3 may be used only through approved externally stored session state; Pro = BLOCKED.
Physical phones, valid nonproduction fixture, real provider webhook and actual device notification are separate prerequisites; none is assumed present.

## 2. Phases (ordered; each phase)
### Phase P0 — Reconcile current source and frozen evidence
Goal: retain F-009/F-011/device/Honours obligations while correcting stale source descriptions.
FRs covered: FLX-FR-01..14; release: 021 verification only.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| F0.1 | Inventory actual UI and state model | `src/routes/compete.tsx`; `src/routes/leagues.$leagueId.tsx`; `src/components/leagues/flex/FlexLeagueShell.tsx`; `src/lib/flex-journey.ts` | Read only; map real tabs versus pure model states, note unproven reachability | Existing `src/test/laneb-flex-journey.test.ts`; `npx vitest run src/test/laneb-flex-journey.test.ts` | Skill search-first; expert design-ux-architect; plugin none |
| F0.2 | Reconcile L039/L054 and master status | `src/test/honours-idempotency.test.ts`; `supabase/verify/honours-idempotency.sql`; `specs/020-release-journey-closure/open-ledger.json`; `evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md` | Read only; distinguish current structural proof from required runtime and owner definition, no ledger mutation | Existing `src/test/honours-idempotency.test.ts`; `npx vitest run src/test/honours-idempotency.test.ts` | Skill verification-loop; expert testing-evidence-collector; plugin none |
| F0.3 | Map result authorities | `src/lib/flex-leagues.functions.ts`; `src/lib/staff-surfaces.functions.ts`; `src/routes/api/public/hooks/flex-auto-confirm.ts` | Enumerate player confirm, staff/organizer helper, scheduled runner and separate row writes; do not infer atomic transaction from shared helper | Existing `src/test/flex-settled-results.test.ts`; `npx vitest run src/test/flex-settled-results.test.ts` | Skill security-review; expert engineering-backend-architect; plugin none |
Data/migration: none; inspect SQL as source only, do not execute proof against production.
Exit: exact code/test/owner/REQ/OL mapping includes embedded L008/L172, not just R1's two directly bucketed Flex rows.
Rollback: no product change; revise unsupported documentation claims only within owned files.
Risk: historical SOURCE_GAP 0 cannot certify present behavior or suppress new defects.

### Phase P1 — Verify existing boundaries in disposable environments
Goal: exercise source/handler/real-engine layers separately with denied controls; implementation remains prohibited in 021.
FRs covered: FLX-FR-01/02/04..07/09/11..13; release: 021 verification only.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| F1.1 | Verify entry and fee authority | `src/lib/flex-leagues.functions.ts`; `src/components/leagues/flex/FlexJoinSheet.tsx`; `src/lib/competition-pricing.ts` | Server-resolved tier/total, free/paid/pending and fail-closed membership lookup; no new fee/promo rule | Existing `src/test/flex-entry-member-discount-server.test.ts`; `npx vitest run src/test/flex-entry-member-discount-server.test.ts` | Skills api-design, security-review; expert testing-api-tester; plugin none |
| F1.2 | Verify rotating-code source guard | `src/lib/flex-leagues.functions.ts`; `src/routes/match.$matchId.verify.tsx` | Code/RPC/refusal mapping, old-token notice and no direct client scanned_at update; static layer explicitly limited | Existing `src/test/flex-scan-attendance-race.test.ts`; `npx vitest run src/test/flex-scan-attendance-race.test.ts` | Skills security-review, postgres-patterns; expert security-appsec-engineer; plugin none |
| F1.3 | Verify real database authority | `supabase/migrations/20260925120000_flex_write_authority_hardening.sql`; `src/lib/flex-leagues.functions.ts` | Existing disposable engine matrix for participant/partner/organizer/admin/super_admin/outsider; identify newer rotating-code coverage gaps | Existing `src/test/flex-write-authority-postgres.test.ts`; `npx vitest run src/test/flex-write-authority-postgres.test.ts` | Skills postgres-patterns, verification-loop; expert wb-expert-database-schema-design-sql-query-tuning-expert; plugin local Docker/Postgres, not production |
| F1.4 | Verify score and settled-state validation | `src/lib/flex-set-score.ts`; `src/lib/flex-leagues.functions.ts`; `src/routes/flexmatch.$leagueId.$matchId.tsx` | Invalid winner/sets, duplicate/confirmed/disputed paths and actor-side rules; no test bypass | Existing `src/test/flex-match-result-guard.test.ts`; `npx vitest run src/test/flex-match-result-guard.test.ts` | Skills react-testing, tdd-workflow; expert testing-api-tester; plugin none |
| F1.5 | Inspect auto-confirm coverage honestly | `src/lib/flex-leagues.functions.ts`; `src/routes/api/public/hooks/flex-auto-confirm.ts` | Verify existing >48h selection/source guard; actual runner/concurrency proof must be separately authored after approval | Existing `src/test/integration/flex-auto-confirm.integration.test.ts`; `npx vitest run src/test/integration/flex-auto-confirm.integration.test.ts` | Skills verification-loop, security-review; expert testing-reality-checker; plugin none |
| F1.6 | Verify doubles/affiliation continuity | `src/components/leagues/flex/ProposeMatchTab.tsx`; `src/lib/flex-leagues.functions.ts`; `src/routes/flexmatch.$leagueId.$matchId.tsx` | Four unique players, side attribution, season membership and Independent/approved club identity | Existing `src/test/phase-c-flex-doubles.test.tsx`; `npx vitest run src/test/phase-c-flex-doubles.test.tsx` | Skills react-testing, react-patterns; expert engineering-senior-developer; plugin none |
| F1.7 | Verify staff finalizer parity | `src/lib/staff-surfaces.functions.ts`; `src/lib/flex-leagues.functions.ts`; `src/routes/admin.flex-disputes.$matchId.tsx` | Inspect reason/confirmation/audit and organizer/staff shared result path without claiming all side effects atomic | Existing `src/test/flex-settled-results.test.ts`; `npx vitest run src/test/flex-settled-results.test.ts` | Skill security-review; expert wb-expert-code-review-expert; plugin none |
Data/migration: disposable schema-faithful fixture only; no production SQL even for rolled-back double-award proof.
Exit: preserve PASS/FAIL/SKIPPED/BLOCKED distinctions and layer coverage; source-string suites do not close concurrency or device gate.
Exit: record exact missing current behavior as returned finding, not an unapproved repair task.
Rollback: disposable fixtures cleanup by test owner only; no production result/award reversal.
Risk: engine fixture with old static token cannot by itself certify current six-character single-consume ceremony.

### Phase P2 — Safe deployed role, locale and screen inspection
Goal: establish what can be observed without mutation and what remains blocked.
FRs covered: FLX-FR-01/05/09..11/13; release: 021 verification only.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| F2.1 | Inspect public/current-stage UI | `src/routes/compete.tsx`; `src/routes/leagues.index.tsx`; `src/components/leagues/flex/FlexLeagueShell.tsx` | 375x812 and 1280x900, dark/light, all locale strings and correct Flex/Team distinction; no join/withdraw | Existing `src/test/laneb-flex-journey.test.ts`; `npx vitest run src/test/laneb-flex-journey.test.ts` plus actual browser evidence | Skills browser-qa, accessibility; expert testing-accessibility-auditor; plugin Chrome DevTools |
| F2.2 | Inspect safe match/audit reads | `src/routes/flexmatch.$leagueId.$matchId.tsx`; `src/routes/match.$matchId.scan-audit.tsx`; `src/routes/admin.flex-disputes.index.tsx`; `src/routes/admin.flex-disputes.$matchId.tsx` | Audit mount effects/network before navigation; participant own audit, outsider denial and staff reduced/private boundaries; no verify/settle/recovery | Existing `src/test/015-flex-ops.test.tsx`; `npx vitest run src/test/015-flex-ops.test.tsx` plus authorized read evidence | Skills webapp-testing, security-review; expert testing-evidence-collector; plugin Chrome DevTools |
| F2.3 | Inspect shared MCP read parity | `src/lib/mcp/tools/find-competitions.ts`; `src/lib/mcp/tools/admin-season-close-readiness.ts`; `src/lib/mcp/tools/competition-staff-action.ts` | Read/find/readiness only; never call confirmed mutation or production preview without checking its effects | Existing `src/test/flex-settled-results.test.ts`; `npx vitest run src/test/flex-settled-results.test.ts` is source support, not MCP live proof | Skills mcp-server-patterns, agent-mcp-builder; expert wb-expert-code-review-expert; plugin ILWIR SPORTS connector, read-only and separately authorized |
Do not navigate /match/:id/verify if effects can submit an attached code or audit/geo record; verification POST is a write even when no money moves.
No claims of delivered notification, paid entry, attended match, confirmed result or official bracket from a read-only page load.
Data/migration: none; no fixture insertion, membership grant, role switch, cron call, test-player deletion or production analytics write.
Exit: named safe route/role/locale/state evidence bound to release; unsafe route/write-dependent cases explicitly BLOCKED.
Rollback: none; no remote state changed.
Risk: stored auth state or missing Pro tier blocks cases; do not use admin privileges as fake player entitlement proof.

### Phase P3 — Separately approved physical/provider acceptance
Goal: close actual owner/device/provider proof only in approved nonproduction/sandbox fixture lane.
FRs covered: FLX-FR-01..07/10; release: separate QA authorization, not this documentation task.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| F3.1 | Run actual opposing-device ceremony | `src/routes/flexmatch.$leagueId.$matchId.tsx`; `src/routes/match.$matchId.verify.tsx`; `src/lib/flex-leagues.functions.ts` | Approved two phones/actors, current code, replay/self-scan/expiry and needs-review; capture DB/UI agreement without tokens in artifacts | Proposed `src/test/024-flex-device-contract.test.ts`; `npx vitest run src/test/024-flex-device-contract.test.ts` supplements, never substitutes physical proof | Skills e2e-testing, browser-qa; expert testing-reality-checker; plugin physical browsers/Chrome DevTools |
| F3.2 | Prove settlement/replay and notification | `src/lib/flex-leagues.functions.ts`; `supabase/verify/honours-idempotency.sql`; `src/lib/notify.server.ts` | Approved fixture report/confirm then stable-key replay; independent result/rating/history/award/inbox/device observations | New `src/test/024-flex-settlement-runtime.test.ts`; `npx vitest run src/test/024-flex-settlement-runtime.test.ts` | Skills postgres-patterns, testing-evidence-collector; expert testing-api-tester; plugin approved nonproduction SQL tooling |
| F3.3 | Prove genuine sandbox entry provider flow | `src/lib/flex-leagues.functions.ts`; `src/components/leagues/flex/FlexJoinSheet.tsx`; `src/lib/flex-order-state.functions.ts` | One approved pending->paid entry and duplicate webhook; refund only if separately approved, no real-money/LIVE action | Existing `src/test/flex-entry-member-discount-server.test.ts`; `npx vitest run src/test/flex-entry-member-discount-server.test.ts` plus provider evidence | Skills security-review, verification-loop; expert testing-evidence-collector; plugin sandbox provider, owner-approved |
Data/migration: no production SQL double-award proof under this task; use safe disposable/nonproduction equivalent until owner explicitly approves another lane.
Exit: REQ-FLX-04 actual physical evidence; F-009/F-011 exact deployed/provider/device proof with no unverified side effect promoted to PASS.
Rollback: fixture cleanup is a preapproved operation; preserve real sporting history, never fabricate cancellation/refund success.
Risk: actual notification/send/refund are external mutations and each needs its own authorization, even in a sandbox provider running from production app.

### Phase P4 — Separate bounded Flex follow-up
Goal: implement only owner-approved reproduced gaps and chosen sporting policy.
FRs covered: FLX-FR-01..14 as explicitly accepted; release: proposed 024-flex-result-and-operations-proof, not allocated or approved.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| F4.1 | Repair failed-read/stage UX | `src/routes/flexmatch.$leagueId.$matchId.tsx`; `src/components/leagues/flex/FlexLeagueShell.tsx`; `src/lib/i18n.tsx` | Capture fan-out errors, finite settle, resolved entry state and next actor; seven-locale copy only after reproduced gap | New `src/test/024-flex-read-state-contract.test.tsx`; `npx vitest run src/test/024-flex-read-state-contract.test.tsx` | Skills react-patterns, better-ui, accessibility; experts engineering-frontend-developer, engineering-i18n-engineer; plugin none |
| F4.2 | Cover current scan/settlement races | `src/lib/flex-leagues.functions.ts`; `src/routes/api/public/hooks/flex-auto-confirm.ts` | Add actual-handler/engine race proof; any transaction/RPC correction requires approved exact design, no threshold change | New `src/test/024-flex-settlement-runtime.test.ts`; `npx vitest run src/test/024-flex-settlement-runtime.test.ts` | Skills postgres-patterns, database-migrations, security-review; expert engineering-backend-architect; plugin local disposable Postgres |
| F4.3 | Apply selected Honours definition | `src/lib/flex-leagues.functions.ts`; `src/components/leagues/flex/FlexLeagueShell.tsx`; `src/components/flex/FlexProfileSection.tsx` | L054 owner chooses a/b/c; enumerate reads/displays/reward separation before any sum/filter change | New `src/test/024-flex-honours-policy.test.ts`; `npx vitest run src/test/024-flex-honours-policy.test.ts` | Skills api-design, verification-loop; expert wb-expert-code-review-expert; plugin none |
| F4.4 | Preserve explicit policy/QA cleanup decisions | `src/lib/flex-leagues.functions.ts`; `src/components/leagues/flex/FlexPlayoffs.tsx`; `src/routes/admin.flex-disputes.$matchId.tsx` | Only named failed/approved no-show/forfeit/playoff/cleanup items; exact identity/history impact and reason/audit | New `src/test/024-flex-policy-boundaries.test.ts`; `npx vitest run src/test/024-flex-policy-boundaries.test.ts` | Skill security-review; expert engineering-senior-developer; plugin none |
Data/migration: forward-only/idempotent, lock_timeout <=8s, owner applies; do not invent migration path before exact approved change exists.
Exit: owner policy decisions and every retained deferral are explicit; actual code/test/live proofs separate.
Rollback: owner-controlled scoped release; compensation preserves result/award/audit history, no destructive historical rewrite.
Risk: a “verify existing 48h” phase can accidentally adopt competitor 48h challenge/walkover or QR-only auto-confirm; prohibit that substitution.

## 3. Dependency graph (which phases/areas block which; mermaid allowed)
P0 -> P1 -> safe P2; owner Publish/exported state -> complete P2 reads.
P1 plus owner devices/fixture/provider/send approval -> P3; no automatic transition from read-only P2 to write-enabled P3.
P1/P2/P3 failed findings -> separate spec/owner choices -> P4.
Auth/i18n -> multilingual/actor correctness; Clubs -> approved affiliation; Sessions -> linked venue/attendance.
Payments -> entry provider settlement; Notifications -> actual device delivery; shared competition admin -> official recovery governance.
L054 blocks changes to Honours meaning, not source inspection of current dedupe; missing physical phones blocks physical PASS, not all unit verification.

## 4. Verification plan (unit → contract → live Phase D lane; QA accounts; Pro = BLOCKED)
Unit/model: existing legal stage transitions and valid scores; model coverage alone does not prove reachable actions.
Handler: entry, proposal, report, confirm/dispute, staff finalizer and cron failure/replay with real module functions where possible.
Contract/static: rotating-code RPC wiring, trigger/index preconditions, old-route control; clearly label source inspection.
Engine: current schema-faithful deny matrix and concurrency; Docker absence means SKIPPED; avoid claiming old-token fixture covers every new step.
Live P2: only safe audited reads, 375x812/1280x900, en/ar/ur first HTML and hydration plus seven-locale strings, light/dark and keyboard.
QA_FREE/QA_FREE2 as opposing players; QA_FREE3 as outsider/alternate partner only in approved fixture; QA_PLUS entitlement parity.
QA_ADMIN/QA_ADMIN2 staff queue/read comparison, not substitutes for normal participant behavior; Pro = BLOCKED.
Physical P3: two real phones, actual acceptance/replay/refusal and attendance readback; screenshot of a rendered QR is not a scan.
Provider P3: genuine sandbox delivery/replay and explicit entry record; simulator and payment CTA do not prove actual provider callback.
Notification P3: queue/inbox/device are separate outcomes; no send under current prohibition.
Document NOT DONE for all unrun gates; no app tests or physical/live writes were executed during PIP authoring.

## 5. Owner gates & decisions needed before each phase
P0/P1 local inspection/disposable verification only; production migration/source-gap status not inferred.
P2 requires identifiable Publish and external safe auth state; audit mount effects before declaring a route read-only.
P3 requires named fixture IDs/environment, both device operators, each write/send/payment/refund approval and permitted evidence retention.
P4 requires exact accepted items plus L054 Honours decision, any anti-grind/no-show/forfeit/deadline/playoff policy and audit requirements.
No fee/discount harmonization: `src/lib/competition-pricing.ts:25-31` explicitly differentiates competition Pro10/Elite25 from Store Pro5/Elite10.
No public QA-player purge without exact-ID, affiliation/result/history impact and owner confirmation (FLX-FR-14).
L008/L172 and C4/C5/C14/C18 remain open until their actual evidence/choice arrives; stale SOURCE_GAP 0 is not closure.

## 6. Effort & sequencing (S/M/L per work item; RICE for v2 items)
Relative sizes, not duration: F0.1 S, F0.2 M, F0.3 M, F1.1 M, F1.2 S, F1.3 L, F1.4 M, F1.5 S, F1.6 M, F1.7 M, F2.1 M, F2.2 M, F2.3 M.
Future: F3.1 M, F3.2 L, F3.3 L; F4.1 M, F4.2 L, F4.3 L, F4.4 M/L after chosen scope.
RICE = reach × impact × confidence / effort; actual reach is UNVERIFIED, so numeric priority score is deliberately not invented.
Settlement/read-state: reach unknown, impact critical, confidence medium until reproduction, effort M/L; sequence before polish.
Physical scan proof: reach all eligible participants unknown, impact high, confidence low until device run, effort M; owner mandate remains explicit.
Honours definition: reach affected player history unknown, impact high, confidence low without owner a/b/c, effort L; block policy edits.
Score usability/reliability explanation: reach unknown, impact medium, confidence medium from F-013 history, effort M; validate current need first.
Current NOT DONE: all implementation, executed tests, fresh deployed QA, physical scan, provider delivery, notifications, migration apply, Publish and policy decisions; assignments above are not invocation claims.
