# PIP 06 — Team League & Tournaments
Pairs with prds-v2/06-team-league-tournaments.md · Version 2.0 · 2026-10-17
Root: `D:/app/ilwirsports2/_codex_work/phase-c-0929/`.
Seven-section PIP paired with a twenty-section PRD; every skill/expert/plugin assignment is prospective, not a claim of invocation or execution.
Current authorization is documentation/source inspection only: no app/git changes, live fixture/payment/result/action, migration, Publish or other production write.

## 0. Summary (phases at a glance table: phase | goal | FRs | release | exit criteria | owner gate)
| Phase | Goal | FRs | Release | Exit criteria | Owner gate |
|---|---|---|---|---|---|
| P0 | Reconcile actual source, master and frozen lineage | TLG-FR-01..16 | 021 verification | Existing versus future surfaces and SR1-SR5 recorded | No production authority implied |
| P1 | Verify roster/entry/result/bracket/authority contracts | TLG-FR-01..14 | 021 verification | Positive, denied, failure and race coverage honestly classified | Disposable environment only |
| P2 | Verify safe deployed screen/role/readiness reads | TLG-FR-05/08/10/11/13/14 | 021 verification | Identified release and safe role/viewport/locale evidence | Owner Publish/exported state |
| P3 | Prove two-account/provider/write-dependent CUJs | TLG-FR-02..12/15 | Separate approved QA lane | Actual payment/registration/result/notification proof | Named environment/fixture/write approval |
| P4 | Implement only approved governance/identity repairs | TLG-FR-01..16 as chosen | Proposed 025-team-tournament-governance-and-proof | Separate scope/spec and exact acceptance | Explicit owner policy/scope |
No Team/Tournament implementation is authorized by current Phase 021 assignment; only Sessions radius recovery may be implemented in this remit.
SR1-SR5 are retained source-linked findings for verification/future gating, not permission to repair shared code silently.

## 1. Preconditions & assumptions (what must already be true; probes to confirm each)
Read paired PRD §§3/8/10/18, the supplied standard, ORL I1/I2/B2/K1, REQ-TLG-01..05 and frozen keys before allocating work.
Recorded live baseline e9d1a328 is not fresh acceptance; every later live claim needs identifiable deployed release and source alignment.
Inventory actual /leagues, TeamHQ, league console/registration, tournament landing/detail/registration/manage/match and staff/admin screens.
OL L013/L014 /teams routes are a future ask: file Glob `teams*.tsx` and route/directory naming variants returned no current routes; existing TeamHQ is a positive partial control, not directory completion.
Inspect current roster helper (`src/lib/roster-rules.ts:25-29`) before claiming Futsal6v6 matches REQ-TLG-01; preserve exact mismatch for owner-approved format design.
Inspect SR1 end_date/ends_at and SR2 league_matches/league_fixtures against actual safe catalog readback; do not execute cron or claim types alone prove live absence.
Inspect SR3 readiness predicates and SR4 caller-scoped team read across app/MCP/manual close; no global RLS widening.
Inspect SR5 authenticated-only readiness wrapper before declaring service-role data appropriate for any signed-in member.
L049 source RLS migrations exist; determine current policy/grants/staff/service behavior, do not create duplicate migration because an old checkbox is open.
Use `node_modules/.bin/tsc --noEmit` after later authorized code work, never `npm run typecheck`, `npm run build` or local `vite build`.
Tests run serially, one file at a time; label static/model/handler/engine/runtime layers accurately.
Never stage `src/routeTree.gen.ts` or `public/version.json`; later authorized integration uses explicit paths only.
Migrations forward-only/idempotent with lock_timeout <=8s, owner applies; Publish is owner-only; do not message/invoke Lovable agent.
No production writes even in a rolled-back transaction; schema/callback/score/device tests use disposable/nonproduction fixtures until explicitly approved otherwise.
QA_ADMIN, QA_ADMIN2, QA_PLUS, QA_FREE, QA_FREE2, QA_FREE3 use externally stored owner-exported auth state; no passwords read/committed; Pro = BLOCKED.
The current source differentiates competition versus Store discounts; no automatic harmonization, service fee, no-show/forfeit or playoff policy selection.

## 2. Phases (ordered; each phase)
### Phase P0 — Reconcile source, obligations and policy fences
Goal: establish actual code paths and explicit remaining requirements instead of rebuild-by-checkbox.
FRs covered: TLG-FR-01..16; release: 021 verification only.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| T0.1 | Inventory routes and reachable children | `src/routes/leagues.$leagueId.tsx`; `src/routes/leagues_.$leagueId.team.$teamId.tsx`; `src/routes/tournaments.$tournamentId.tsx`; `src/routes/admin.competitions.new.tsx` | Read actual Outlet, TeamHQ tabs, tournament routes and creation mode; no route additions | Existing `src/test/w3-competition-wizard-routing.test.ts`; `npx vitest run src/test/w3-competition-wizard-routing.test.ts` | Skill search-first; expert design-ux-architect; plugin none |
| T0.2 | Reconcile historical automatic-playoff claim | `src/lib/leagues.functions.ts`; `src/lib/leagues/season-close.ts`; `src/routes/api/public/hooks/season-close-scheduler.ts`; `specs/020-release-journey-closure/open-ledger.json` | Read REQ-TLG-04/L006/L049/SR1-SR5; existing manual/scheduled source != approved/current automation | Existing `src/test/competition-entry-rail-and-playoffs.test.ts`; `npx vitest run src/test/competition-entry-rail-and-playoffs.test.ts` | Skill verification-loop; expert testing-evidence-collector; plugin none |
| T0.3 | Reconcile fees/format/identity | `src/lib/competition-pricing.ts`; `src/lib/roster-rules.ts`; `src/lib/public-league-teams.ts`; `evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md` | Explicit product-specific discount, Futsal5/6 source discrepancy, season-bound identity and public projection; no rule choice | Existing `src/test/competition-pricing.test.ts`; `npx vitest run src/test/competition-pricing.test.ts` | Skills api-design, security-review; expert engineering-backend-architect; plugin none |
Data/migration: none; safe catalog query design is a read-only deliverable in later approved verification, not schema application.
Exit: all frozen keys from PRD §18 mapped to verification, blocker or explicit future item; old source-gap classification cannot close them.
Rollback: no product state changed; unsupported analysis corrected only in owned deliverable files.
Risk: source comments themselves can be stale; actual selected fields/called functions override historical prose.

### Phase P1 — Verify existing entry, roster, signed result and bracket contracts
Goal: distinguish local proof from deployed/database/provider proof and preserve all denied controls.
FRs covered: TLG-FR-01..14; release: 021 verification only, no app repair authorization.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| T1.1 | Verify actual roster registration | `src/lib/leagues.functions.ts`; `src/lib/roster-rules.ts`; `src/routes/leagues.$leagueId.register.$seasonId.tsx`; `src/routes/clubs_.$clubId.teams.new.tsx` | Omitted player_ids, forged roster_size, duplicate players, actual captain inclusion and full/closed season; no format-policy rewrite | Existing `src/test/server-roster-enforcement.test.ts`; `npx vitest run src/test/server-roster-enforcement.test.ts` | Skills api-design, react-testing; expert testing-api-tester; plugin none |
| T1.2 | Verify paid priority/approval/resume | `src/lib/leagues.functions.ts`; `src/lib/tournament-registrations.functions.ts`; `src/components/competition/PendingEntryResume.tsx` | Elite priority not fee waiver, pending resume not duplicate, manual rail remains closed, server amount authoritative | Existing `src/test/team-paid-approval-gate.test.ts`; `npx vitest run src/test/team-paid-approval-gate.test.ts` | Skills security-review, verification-loop; expert engineering-backend-architect; plugin none |
| T1.3 | Verify projection and captain/squad role | `src/lib/public-league-teams.ts`; `src/lib/league-roster.functions.ts`; `src/routes/leagues_.$leagueId.team.$teamId.tsx` | Noncaptain public read, authorized roster/private denial, rostered transfer and existing lock boundary; conditional update race requires readback | Existing `src/test/league-roster.test.ts`; `npx vitest run src/test/league-roster.test.ts` | Skills postgres-patterns, security-review; expert security-appsec-engineer; plugin none |
| T1.4 | Verify two-sided signed sheets | `src/lib/league-sheet-confirm.functions.ts`; `src/lib/league-sheet.ts`; `src/lib/leagues.functions.ts`; `src/components/leagues/ScoreSheet.tsx` | One signature != both; dispute blocks normal confirmation; organizer edits reset draft; ordinary player cannot sign as captain | Existing `src/test/league-sheet-confirm.test.ts`; `npx vitest run src/test/league-sheet-confirm.test.ts` | Skills react-testing, postgres-patterns; expert testing-api-tester; plugin none |
| T1.5 | Verify standings/seeding comparator | `src/lib/leagues/standings-order.ts`; `src/routes/leagues.$leagueId.tsx`; `src/lib/leagues.functions.ts` | Same official inputs/order version, actual played status H2H and stable final discriminator | Existing `src/test/standings-h2h-real-status.test.ts`; `npx vitest run src/test/standings-h2h-real-status.test.ts` | Skills postgres-patterns, verification-loop; expert wb-expert-code-review-expert; plugin none |
| T1.6 | Inspect readiness/close evidence limits | `src/lib/season-close-readiness.functions.ts`; `src/lib/leagues/season-close.ts`; `src/lib/mcp/tools/admin-season-close-readiness.ts` | Compare unpaid/disputed/unsigned/unplayed/end date and authorization across SR1-SR5; static guards not concurrency proof | Existing `src/test/season-close-readiness.test.ts`; `npx vitest run src/test/season-close-readiness.test.ts` | Skills api-design, security-review; expert engineering-backend-architect; plugin none |
| T1.7 | Verify bracket refusal/progression | `src/lib/tournaments.functions.ts`; `src/lib/tournament-bracket.ts`; `src/components/tournaments/Bracket.tsx` | Existing bracket refuses regeneration, stable seed/byes/no phantom winner and replay behavior | Existing `src/test/tournament-bracket-idempotency.test.ts`; `npx vitest run src/test/tournament-bracket-idempotency.test.ts` | Skills react-testing, tdd-workflow; expert testing-reality-checker; plugin none |
| T1.8 | Verify score/dispute/staff/MCP denial | `src/lib/tournaments.functions.ts`; `src/lib/league-postponement.functions.ts`; `src/lib/mcp/tools/competition-staff-action.ts`; `src/routes/admin.leagues.$leagueId.tsx` | Wrong role/changed preview/no reason refused, confirmed appropriate operation audited, disputed sheet not silently settled | Existing `src/test/015-competition-staff.test.ts`; `npx vitest run src/test/015-competition-staff.test.ts` | Skills security-review, mcp-server-patterns; expert wb-expert-code-review-expert; plugin none |
| T1.9 | Verify queue-policy source and engine split | `supabase/migrations/20260904020100_season_close_jobs_rls.sql`; `supabase/migrations/20260905020100_season_close_jobs_rls_guard.sql`; `src/lib/leagues/season-close.ts` | Source RLS exists; distinguish anon/member denial, staff policy and scheduler service access; no duplicate migration | Existing `src/test/season-close-scheduler.test.ts`; `npx vitest run src/test/season-close-scheduler.test.ts` | Skills postgres-patterns, security-review; expert wb-expert-database-schema-design-sql-query-tuning-expert; plugin local disposable Postgres if required |
Re-open exact tests before execution: many current files use readFileSync/source pins or mocked handlers; folder/name “integration” is not sufficient engine proof.
`season-close-idempotency.test.ts:4-33` inspects guard strings; actual concurrent close needs distinct engine/handler proof.
`tournament-bracket-idempotency.test.ts:4-33` is a source guard; a count precheck does not prove concurrent inserts cannot duplicate.
Data/migration: no production inserts/updates/DDL; disposable schema-faithful fixtures only, preserve source SQL and report skipped engine checks honestly.
Exit: each invariant has positive/denied/failure coverage with evidence layer, not a single blanket DONE.
Exit: current source mismatches and failing tests become retained future tasks, never covert 021 implementation.
Rollback: none beyond approved local disposable fixture cleanup; no result/history deletion or weakening constraints.
Risk: alternate schema/status assumptions in old mocks can manufacture green tests while live path fails.

### Phase P2 — Safe live screen and read-only role matrix
Goal: verify what users can actually reach without mutating competition/provider/analytics state.
FRs covered: TLG-FR-05/08/10/11/13/14; release: 021 verification only.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| T2.1 | Inspect public league/tournament journeys | `src/routes/leagues.index.tsx`; `src/routes/leagues.$leagueId.tsx`; `src/routes/tournaments.index.tsx`; `src/routes/tournament.$id.tsx`; `src/routes/$locale.tournament.$id.tsx` | Audit mount/network side effects then inspect actual terms, format, invalid path, private and failure states; no enter/generate | Existing `src/test/015-states-competition.test.tsx`; `npx vitest run src/test/015-states-competition.test.tsx` plus actual browser evidence | Skills browser-qa, accessibility; expert testing-accessibility-auditor; plugin Chrome DevTools |
| T2.2 | Inspect captain/member/outsider readable surfaces | `src/routes/leagues_.$leagueId.team.$teamId.tsx`; `src/routes/leagues.$leagueId.register.$seasonId.tsx`; `src/routes/tournaments.$tournamentId_.register.tsx`; `src/routes/tournaments.$tournamentId.matches.$matchId.tsx` | Safe reads only, current actor and status; no auto-resume checkout, sign/vote/transfer/squad/score | Existing `src/test/league-roster.test.ts`; `npx vitest run src/test/league-roster.test.ts` is support, not deployed proof | Skills webapp-testing, security-review; expert testing-evidence-collector; plugin Chrome DevTools |
| T2.3 | Inspect staff/organizer and MCP readiness | `src/routes/admin.competitions.tsx`; `src/routes/admin.leagues.$leagueId.tsx`; `src/routes/leagues.$leagueId.console.tsx`; `src/lib/mcp/tools/admin-season-close-readiness.ts` | Compare QA_ADMIN/QA_ADMIN2/member denied read and exact SR3 blocker sets; no auto-confirm/seed/archive/notify/close | Existing `src/test/season-close-readiness-surface.test.ts`; `npx vitest run src/test/season-close-readiness-surface.test.ts` plus safe read proof | Skills mcp-server-patterns, security-review; expert testing-api-tester; plugins Chrome DevTools, ILWIR SPORTS connector read-only if authorized |
| T2.4 | Inspect standalone staff Arena correctly | `src/routes/staff.arena.tsx`; `src/lib/arena-engine.tsx`; `src/lib/require-staff-client.ts` | Current source local timer/score is not official fixture result; audit startup side effects, no production sporting mutation | Proposed `src/test/025-staff-arena-official-boundary.test.tsx`; `npx vitest run src/test/025-staff-arena-official-boundary.test.tsx` only after future test-authoring approval | Skills accessibility, webapp-testing; expert testing-reality-checker; plugin Chrome DevTools |
Use 375x812 and 1280x900, dark/light, en/ar/ur first HTML + hydration and all seven locale strings/long labels; raw dir alone is not C14 closure.
No live POST to scheduler/close/readiness override or mutation tool; “preview” itself must be audited before assuming no effects.
No synthetic production fixtures or test accounts to make empty lists disappear; record actual dependency blocked.
Data/migration: read-only schema/grant checks only if separately authorized; no migration apply, role change or prod write hidden in navigation.
Exit: route/state/actor/view/locale/release-bound evidence for safe cases; unsafe/write-dependent cases remain BLOCKED.
Rollback: none; do not auto-clean existing QA leagues/tournaments discovered during reads.
Risk: sign-in cookies, counters, analytics/read receipts or automatic retries can write even during browsing; audit first and defer unsafe route.

### Phase P3 — Separate authorized CUJ-3 / CUJ-4 and lifecycle proof
Goal: actual two-account/payment/result/notification proof in named nonproduction/sandbox lane.
FRs covered: TLG-FR-02..12/15; release: separate QA authorization, not this documentation task.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| T3.1 | Prove two-account organize/draft restriction | `src/routes/admin.competitions.new.tsx`; `src/lib/leagues.functions.ts`; `src/lib/tournaments.functions.ts`; `src/routes/leagues.$leagueId.register.$seasonId.tsx` | L139 approved organizer creates intended fixture; second account sees/enters only published approved event; draft refusal | New `src/test/025-competition-two-account-contract.test.ts`; `npx vitest run src/test/025-competition-two-account-contract.test.ts` complements actual QA | Skills e2e-testing, browser-qa; expert testing-evidence-collector; plugin approved browser/connector environment |
| T3.2 | Prove paid entry + real sandbox callback | `src/lib/leagues.functions.ts`; `src/lib/tournament-registrations.functions.ts`; `src/components/competition/PendingEntryResume.tsx` | L138 pending->paid->registration->notification with genuine signed callback and duplicate/unsigned controls; no LIVE money | Existing `src/test/team-paid-approval-gate.test.ts`; `npx vitest run src/test/team-paid-approval-gate.test.ts` plus actual provider evidence | Skills api-design, security-review; expert testing-api-tester; plugin owner-approved sandbox provider |
| T3.3 | Prove captain/result/closure replay on actual engine | `src/lib/league-roster.functions.ts`; `src/lib/league-sheet-confirm.functions.ts`; `src/lib/leagues.functions.ts`; `src/lib/leagues/season-close.ts`; `src/lib/tournaments.functions.ts` | Transfer race, signed result, same qualifiers/one final, partial-failure recovery and no duplicate fan-out using exact current schema | New `src/test/025-season-close-runtime-concurrency.test.ts`; `npx vitest run src/test/025-season-close-runtime-concurrency.test.ts` | Skills postgres-patterns, tdd-workflow; expert wb-expert-database-schema-design-sql-query-tuning-expert; plugin disposable/nonproduction Postgres |
Data/migration: only named approved nonproduction/sandbox fixtures; per-action owner approval before payment, sending, publication, closing or cleanup.
Exit: L138/L139 exact steps and denial evidence, no simulated callback called genuine and no notification insertion called device delivery.
Exit: REQ-TLG-04 still requires explicit accepted automatic/manual trigger; executing one manual button is not automatic progression proof.
Rollback: predefined fixture teardown/archival with exact IDs and dependencies; never erase real match/qualification history.
Risk: sandbox payment requested from production app is still a production write and is prohibited until a separate explicit authorization allows it.

### Phase P4 — Separate governance, parity and identity follow-up
Goal: fix only reproduced/approved gaps and retain remaining owner requests without silent discard.
FRs covered: TLG-FR-01..16 as explicitly approved; release: proposed 025-team-tournament-governance-and-proof, not allocated/approved.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| T4.1 | Converge approved readiness/schema/authorization | `src/lib/season-close-readiness.functions.ts`; `src/lib/leagues/season-close.ts`; `src/routes/api/public/hooks/season-close-scheduler.ts`; `src/lib/mcp/tools/admin-season-close-readiness.ts`; `src/lib/leagues.functions.ts` | SR1-SR5 exact catalog-backed fixes; selected fields/authority/blockers and public-team projection shared where justified; no new trigger/policy by default | New `src/test/025-season-close-authority-parity.test.ts`; `npx vitest run src/test/025-season-close-authority-parity.test.ts` | Skills api-design, security-review, postgres-patterns; expert engineering-backend-architect; plugin none |
| T4.2 | Establish actual close/bracket race invariants | `src/lib/leagues.functions.ts`; `src/lib/leagues/season-close.ts`; `src/lib/tournaments.functions.ts`; `src/lib/mcp/tools/admin-close-season.ts` | One chosen contract with DB-backed stable identity/idempotency and partial-failure semantics; explicit owner-approved manual/scheduled/MCP triggers | New `src/test/025-season-close-runtime-concurrency.test.ts`; `npx vitest run src/test/025-season-close-runtime-concurrency.test.ts` | Skills database-migrations, postgres-patterns; expert wb-expert-database-schema-design-sql-query-tuning-expert; plugin local disposable Postgres |
| T4.3 | Repair proved UX/state/copy failures | `src/routes/leagues.$leagueId.tsx`; `src/routes/leagues.$leagueId.console.tsx`; `src/routes/leagues_.$leagueId.team.$teamId.tsx`; `src/routes/tournaments.$tournamentId.tsx`; `src/routes/tournaments.$tournamentId_.manage.tsx`; `src/lib/i18n.tsx` | Propagate per-query errors, finite settle, truthful saved/open/live copy, 375px/RTL/focus; no fee/forfeit default change | New `src/test/025-competition-read-states.test.tsx`; `npx vitest run src/test/025-competition-read-states.test.tsx` | Skills react-patterns, better-ui, accessibility; experts engineering-frontend-developer, engineering-i18n-engineer; plugin none |
| T4.4 | Resolve format and identity/directory request | `src/lib/roster-rules.ts`; `src/lib/leagues.functions.ts`; `src/routes/clubs_.$clubId.teams.new.tsx`; proposed `src/routes/teams.index.tsx`; proposed `src/routes/teams.$teamId.tsx` | Owner selects Futsal5/6 and cross-season identity; L013..021 public routes added only if approved, current TeamHQ not duplicated blindly | New `src/test/025-team-identity-continuity.test.ts`; `npx vitest run src/test/025-team-identity-continuity.test.ts` | Skills react-patterns, api-design, accessibility; experts design-ux-architect, engineering-backend-architect; plugin none |
| T4.5 | Execute exact-ID owner operations only if approved | `src/lib/admin-leagues.functions.ts`; `src/routes/admin.leagues.index.tsx`; `OWNER_REQUEST_LEDGER.md` | B2/I2/L049 exact survivor/FK/catalog plan; do not edit owner ledger in this task or auto-seed/archive/delete competitions | New `src/test/025-competition-cleanup-reference-guard.test.ts`; `npx vitest run src/test/025-competition-cleanup-reference-guard.test.ts` | Skill security-review; expert testing-evidence-collector; plugin none |
Proposed test/route paths are new future deliverables, not files claimed present; no application file is created in document authoring.
Data/migration: exact catalog-backed forward-only/idempotent design, lock_timeout <=8s, owner applies; no redundant RLS migration until existing applied state known.
Exit: official trigger/rules, role/permission and every retained deferral approved; positive/denied/race/current-runtime acceptance separately recorded.
Rollback: owner-controlled scoped release/compensation, preserve team identity/results/audits, no destructive down migration or bracket reset.
Risk: consolidating functions can accidentally import a new fee/forfeit/playoff policy or break public-team privacy; design chosen behavior before abstraction.

## 3. Dependency graph (which phases/areas block which; mermaid allowed)
P0 -> P1 -> audited-safe P2; owner Publish/exported state -> remaining P2 reads.
P1 plus named QA/provider/fixture authorization -> P3; no implicit promotion from read-only to mutation-enabled testing.
P0/P1/P2/P3 findings plus owner policy -> separate specify/clarify/plan/tasks/analyze -> P4.
Clubs -> explicit approved affiliation/real owner; Sessions -> linked fixture venue/attendance; Flex -> shared hub/admin/payment coordination.
Auth/i18n -> current actor/SSR/RTL; Admin -> admin/super_admin authority and scoped staff; Notifications -> actual fan-out/device delivery.
Schema/catalog truth and owner trigger selection -> SR1-SR5 correction; automatic playoffs cannot be implemented merely to close historical REQ checkbox.

## 4. Verification plan (unit → contract → live Phase D lane; QA accounts; Pro = BLOCKED)
Unit/model: roster bounds, lock boundary, sheet progress, standings comparator, bracket seeds/byes and money-display rules; no current test results claimed here.
Handler: actual registration, transfer, score/dispute, app readiness, MCP guard and scheduled invocation with query-shape-aware errors.
Contract/static: existing source/migration pins remain useful for regressions, not live grants, concurrency or provider proof.
Engine: current schema/real roles plus concurrent entry/close/bracket/captain transfer and partial-failure injection; SKIPPED if prerequisite missing.
P2 guest: actual public league/tournament detail/invalid paths; no submit/generate/automatic read-effect mutation.
P2 QA_FREE/QA_FREE2: captain/rostered/outsider read contexts using approved fixture; QA_FREE3 alternate identity/cache isolation; QA_PLUS entitlement parity.
QA_ADMIN/QA_ADMIN2: operational read comparison and scoped roles; shared super_admin proof provided by Admin owner, never grant new roles here.
Pro = BLOCKED unless founder supplies legitimate own-session proof; do not simulate by staff privileges or fabricated account.
Responsive: 375x812 and 1280x900, light/dark, keyboard/200% zoom, all seven locale strings, ar/ur raw HTML plus hydrated first paint.
P3 paid/organize/result/close writes need separate authorization and exact IDs; real provider delivery, inbox and device notification each have independent outcome.
No local production build; after authorized future changes run `node_modules/.bin/tsc --noEmit` and serial focused tests.
Every result records source revision, published identity, actor, route/state, environment, viewport/locale, expected/actual, write approval and evidence layer.

## 5. Owner gates & decisions needed before each phase
P0/P1: local inspection/disposable verification; no approval to edit code implied by this plan.
P2: owner-published identifiable build and safe exported session; navigation effects reviewed first; no production writes even for audit/analytics.
P3: organizer/participant fixture IDs, roster, environment and per-operation publication/payment/send/result/close approval; preapprove teardown without deleting real history.
P4: explicit 025 scope, SR1-SR5 canonical schema/authority/readiness and trigger, format5/6/11, cross-season identity/public directory and any separate policy.
L003 service fee, no-show/forfeit/deposit/tie-break/playoff changes remain owner choices; current conduct copy/defaultTopN is not authorization.
L049 catalog/RLS/apply, B2 junk cleanup and Publish are separately owner-gated; no old 204 disposition proves they are closed or defect-free.
C15 product-specific discount source is retained unchanged; C14 non-English SSR remains cross-area verification blocker; C18 taxonomy never closes obligations.

## 6. Effort & sequencing (S/M/L per work item; RICE for v2 items)
Relative complexity, no time estimate: T0.1 M, T0.2 M, T0.3 S; T1.1 M, T1.2 M, T1.3 M, T1.4 M, T1.5 S, T1.6 L, T1.7 M, T1.8 M, T1.9 M.
T2.1 M, T2.2 M, T2.3 M, T2.4 S; future T3.1 L, T3.2 L, T3.3 L; T4.1 L, T4.2 L, T4.3 M, T4.4 L, T4.5 L due data impact.
RICE = reach × impact × confidence / effort; actual team/user reach is UNVERIFIED, so no invented numerical score.
SR1-SR5 authority/readiness: reach unknown, impact critical, confidence medium from source mismatch, effort L; sequence exact reproduction/catalog before correction.
Close/bracket idempotency: reach qualified teams unknown, impact critical, confidence low until engine race, effort L; prioritize sporting-data integrity.
State/copy/375px: reach unknown, impact high, confidence medium from source/historical reports, effort M; no broad redesign until reproduced.
Futsal6/public team identity: reach unknown, impact high owner requirement, confidence low until chosen model, effort L; keep explicit future requirement rather than building guessed product.
Cleanup: reach unknown, impact potentially critical, confidence low without IDs/FKs, effort L; owner-only, no speed-driven deletion.
Current NOT DONE: all app implementation, executed tests, fresh deployed/device/provider QA, role/catalog mutations, fixtures, cleanup, migration application, Publish and policy selection; this is a written implementation plan, not a completed release.
