# PIP 04 — Clubs
Pairs with prds-v2/04-clubs.md · Version 2.0 · 2026-10-17
Root: `D:/app/ilwirsports2/_codex_work/phase-c-0929/`.
This is the prescribed seven-section PIP paired with a twenty-section PRD; assignments are prospective, not invocation or completion claims.
Current authorization: documents and source inspection only. No Clubs app, git, schema, feature flag or production-data changes.

## 0. Summary (phases at a glance table: phase | goal | FRs | release | exit criteria | owner gate)
| Phase | Goal | FRs | Release | Exit criteria | Owner gate |
|---|---|---|---|---|---|
| P0 | Reconcile classification and obligation evidence | CLB-FR-01..13 | 021 verification | Source/master/ORL/OL matrix complete | No production access required |
| P1 | Verify authority, privacy and honest states locally | CLB-FR-01..07/09/10/12 | 021 verification | Existing behavioral/contract evidence or explicit failure | Disposable environment only |
| P2 | Verify safe deployed read surfaces | CLB-FR-01/03..07/09/10 | 021 verification | Release-bound 375/desktop/locale/role evidence | Owner Publish/exported state; no writes |
| P3 | Plan and implement reproduced trust/UX gaps | CLB-FR-01..10/12/13 | Proposed 023-clubs-trust-and-operations | Separate approved spec and acceptance | Explicit scope approval |
| P4 | Owner executes exact-ID operations | CLB-FR-08/09/11 | Future owner lane | Applied/catalog/readback and cleanup evidence distinct | Per-action approval |
No Clubs implementation is silently admitted to Phase 021 because a source or live probe fails.
Current allowed implementation in this four-area remit remains Sessions radius recovery only.

## 1. Preconditions & assumptions (what must already be true; probes to confirm each)
Read paired PRD §§3/8/18, `research/_prd-pip-standard.md:9-110`, ORL B1–B7 and REQ-CLB-01..03.
Reconcile C9 (64/113/status) and C10 (duplicate B6) without choosing a count or deleting either obligation.
Read actual directory query at `src/lib/clubs.functions.ts:550-622`; guest HTTP 200 does not prove authenticated listClubs succeeded.
Read owner authority at `src/lib/club-authority.ts:50-81`; ownership loss on failed enrichment must not become false Join.
Read `src/lib/club-sections.ts:23-91` and chat-specific `src/lib/club-chat.functions.ts:40-76`; schema failure has domain-specific semantics.
Probe feature flag value read-only before quoting historical OFF as current; no flag toggle is authorized.
Re-open tests before claiming behavior exists; source-shape checks and mocked section shells do not prove live membership or roster RLS.
No absent-feature claim is allowed without two naming variants; existing alternate names already disprove several historical missing-source allegations (`HANDOFF.md:98`).
Use `node_modules/.bin/tsc --noEmit`, never lifecycle `npm run typecheck`, `npm run build` or `vite build`.
Run each test command serially, one file at a time; no parallel integration test/controller writers.
Never stage `src/routeTree.gen.ts` or `public/version.json`; later authorized integration stages explicit paths only.
Migrations are forward-only/idempotent, owner applied with lock_timeout <=8s; no production schema action in this task.
Owner Publishes; never message/invoke Lovable agent or treat push as deployment.
Use only externally stored owner-exported QA state; do not read or commit passwords, private receipts or contacts.
Pro = BLOCKED; QA account roster is QA_ADMIN, QA_ADMIN2, QA_PLUS, QA_FREE, QA_FREE2, QA_FREE3 (`research/_brief.md:44-45`).

## 2. Phases (ordered; each phase)
### Phase P0 — Freeze source lineage and current scope
Goal: prevent old DONE/absence/count assumptions from directing implementation.
FRs covered: CLB-FR-01..13; release: 021 verification only.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| C0.1 | Inspect classification/IA | `src/routes/_tabs.clubs.tsx`; `src/lib/clubs.functions.ts`; `src/lib/club-directory.ts` | Read Mine/Explore/Hubs, auth/cap/fallback and data labeling; no app edit | Existing `src/test/club-directory.test.ts`; `npx vitest run src/test/club-directory.test.ts` | Skill search-first; expert design-ux-architect; plugin none |
| C0.2 | Reconcile owner and frozen asks | `OWNER_REQUEST_LEDGER.md`; `evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md`; `specs/020-release-journey-closure/open-ledger.json` | Keep B6 original/discovery separate, exact source key and status age; do not edit ledgers | Proposed `src/test/023-club-classification-parity.test.ts`; `npx vitest run src/test/023-club-classification-parity.test.ts` only after P3 approval | Skill verification-loop; expert testing-evidence-collector; plugin none |
| C0.3 | Check current source risks | `src/routes/clubs_.$clubId.room.tsx`; `src/lib/clubs.functions.ts` | Reproduce room finite-settle and preview failed-read behavior in disposable harness; record whether risk is actual defect | Existing `src/test/club-room-honest-state.test.tsx`; `npx vitest run src/test/club-room-honest-state.test.tsx` | Skill react-testing; expert testing-reality-checker; plugin none |
Data/migration: no table write, schema apply, delete or classification flip.
Exit: current facts distinguished from R1 evidence summaries and all relevant PRD §18 lineage retained.
Rollback: no product state changed; correct only unsupported analysis within owned documents.
Risk: zero verified-gap-cards does not prove no application defects; preserve new returned findings.

### Phase P1 — Verify existing authority and state contracts
Goal: test existing contract/behavior before proposing new code; no implementation authorization inferred.
FRs covered: CLB-FR-01..07/09/10/12; release: 021 verification only.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| C1.1 | Verify owner-record authority | `src/lib/club-authority.ts`; `src/lib/clubs.functions.ts`; `src/routes/clubs.$clubId.tsx` | Owner absent join row, directory seeded owner, member/visitor and failed reads; no new role hierarchy | Existing `src/test/club-authority.test.ts`; `npx vitest run src/test/club-authority.test.ts` | Skill security-review; expert security-appsec-engineer; plugin none |
| C1.2 | Verify isolated section states | `src/lib/club-sections.ts`; `src/components/clubs/detail/SectionStateView.tsx`; `src/routes/clubs.$clubId.tsx` | Denied roster != true empty; failure of one panel does not erase other successful panels | Existing `src/test/club-section-shell-states.test.tsx`; `npx vitest run src/test/club-section-shell-states.test.tsx` | Skills react-testing, verification-loop; expert testing-reality-checker; plugin none |
| C1.3 | Verify free/default and fee rail boundary | `src/lib/club-fees.functions.ts`; `src/components/clubs/ClubFeeJoinSheet.tsx`; `src/components/clubs/detail/ClubAboutMembershipSection.tsx` | Directory cannot sell seeded plans; pending fee cannot activate from client; no fees chosen | Existing `src/test/club-fee-payment-rail.test.ts`; `npx vitest run src/test/club-fee-payment-rail.test.ts` | Skills security-review, api-design; expert engineering-backend-architect; plugin none |
| C1.4 | Verify chat schema/auth behavior | `src/lib/club-chat.functions.ts`; `src/routes/clubs_.$clubId.chat.tsx`; `src/routes/clubs_.$clubId.room.tsx` | Select/provision failure != disabled; member/outsider read and muted send denied in disposable state | Existing `src/test/club-chat-schema-failure.test.ts`; `npx vitest run src/test/club-chat-schema-failure.test.ts` | Skills react-testing, security-review; expert testing-api-tester; plugin none |
| C1.5 | Verify keyboard/creation reachability | `src/routes/_tabs.clubs.tsx`; `src/routes/clubs.$clubId.tsx`; `src/components/clubs/ClubActionTiersView.tsx` | Empty owner sections retain creation; visible names and focus paths reachable | Existing `src/test/club-keyboard-reachability.test.tsx`; `npx vitest run src/test/club-keyboard-reachability.test.tsx` | Skills accessibility, better-layout; expert testing-accessibility-auditor; plugin none |
| C1.6 | Verify honours provenance | `src/components/clubs/detail/ClubHistorySection.tsx`; `src/lib/clubs.functions.ts` | Read real confirmed records and labeled stories; source tests are not proof of runtime award idempotency | Existing `src/test/club-honours-read.test.ts`; `npx vitest run src/test/club-honours-read.test.ts` | Skills postgres-patterns, security-review; expert wb-expert-code-review-expert; plugin none |
Existing test names are inspection/reuse surfaces, not claims all suites were executed or passed in document authoring.
`club-section-shell-states.test.tsx:5-10,26-28` uses an assembled shell, not the complete live router; record coverage limit.
Data/migration: local disposable fixtures only; skipped live/Postgres checks remain SKIPPED/BLOCKED.
Exit: each positive assertion has a denied/failure control and a source/ref/test evidence record.
Exit: failing checks create a source-linked P3 candidate, not a stealth 021 edit.
Rollback: none; never weaken a test or widen RLS to make a query return records.
Risk: auto-provision in ostensibly read functions means local mocks can hide production mutation risk.

### Phase P2 — Read-only deployed screen and role matrix
Goal: check reachable UI on identified release without opening a path that performs writes.
FRs covered: CLB-FR-01/03..07/09/10; release: 021 verification only.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| C2.1 | Inspect public and locale landing | `src/routes/club.$clubId.tsx`; `src/routes/$locale.club.$slug.tsx`; `src/components/seo/PublicClubPage.tsx`; `src/routes/sitemap-clubs[.]xml.ts` | Observe real public/invalid/thin cases, directory disclosure, canonical/noindex and no false not-found on failure | Existing `src/test/club-canonical.test.ts`; `npx vitest run src/test/club-canonical.test.ts` plus read-only browser observation | Skills seo, browser-qa; expert testing-evidence-collector; plugin Chrome DevTools |
| C2.2 | Inspect authorized directory/detail | `src/routes/_tabs.clubs.tsx`; `src/routes/clubs.$clubId.tsx`; `src/routes/clubs_.$clubId.manage.tsx` | 375x812 and 1280x900, light/dark, en/ar/ur; audit analytics/view effects before navigation, no join/save/transfer | Existing `src/test/club-routes-back-affordance.test.tsx`; `npx vitest run src/test/club-routes-back-affordance.test.tsx` | Skills webapp-testing, accessibility; expert testing-accessibility-auditor; plugin Chrome DevTools |
| C2.3 | Inspect diagnostic read authorization | `src/routes/admin.clubs.tsx`; `src/routes/_authenticated/admin.debug-clubs.tsx`; `src/lib/debug-clubs.functions.ts` | QA_ADMIN/QA_ADMIN2 read versus QA_FREE denied; no raw contact fields or classification write | Existing `src/test/admin-club-listing-kind.test.ts`; `npx vitest run src/test/admin-club-listing-kind.test.ts` | Skill security-review; expert security-appsec-engineer; plugin ILWIR SPORTS connector read-only, if specifically authorized |
Do not enter production chat merely to inspect it: channel auto-provision is a production write even if HTTP method is GET/POST read wrapper.
Do not claim sending, paid approval, CUJ-5 join or real upload succeeded from this read-only lane.
Data/migration: none; no owner role/flag mutation to manufacture a passing account.
Exit: each safe route has identity/role/viewport/locale/state evidence; unsafe/read-effect routes stay BLOCKED with exact reason.
Rollback: none; leave third-party/provider state untouched.
Risk: PHD5-003 non-English hydration may block UI acceptance; route-level correct dir alone is insufficient.

### Phase P3 — Gated trust, navigation and media follow-up
Goal: repair only reproduced gaps and finish retained owner asks after separate spec approval.
FRs covered: CLB-FR-01..10/12/13; release: proposed 023-clubs-trust-and-operations, not currently approved.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| C3.1 | Repair classification/failure proof | `src/lib/clubs.functions.ts`; `src/routes/clubs.$clubId.tsx`; `src/routes/_tabs.clubs.tsx`; `src/routes/clubs_.$clubId.room.tsx` | Exact reproduced preview/room/legacy-kind problem only; retain kind semantics and error states | New `src/test/023-club-classification-parity.test.ts`; `npx vitest run src/test/023-club-classification-parity.test.ts` | Skills react-patterns, api-design; expert engineering-senior-developer; plugin none |
| C3.2 | Complete B4 IA/accessibility changes | `src/routes/_tabs.clubs.tsx`; `src/routes/clubs.$clubId.tsx`; `src/components/clubs/ClubActionTiersView.tsx`; `src/lib/i18n.tsx` | Owner-approved design for context retention, one CTA, seven locales and contrast; no fee changes | New `src/test/023-club-navigation-state.test.tsx`; `npx vitest run src/test/023-club-navigation-state.test.tsx` | Skills better-ui, apple-design, accessibility; experts design-ui-designer, engineering-i18n-engineer; plugin none |
| C3.3 | Add deliberate crop/retention behavior | `src/components/clubs/club-wizard-steps.tsx`; `src/routes/clubs.new.tsx`; `src/lib/club-wizard.schema.ts` | L041/L042/L043: preview framing, exact upload success and owner-approved draft retention; inspect actual storage uploader before extending it | New `src/test/023-club-media-lifecycle.test.tsx`; `npx vitest run src/test/023-club-media-lifecycle.test.tsx` | Skills react-testing, security-review; experts design-ux-architect, security-appsec-engineer; plugin none |
| C3.4 | Specify official verification/honours boundary | `src/lib/club-authority.ts`; `src/components/clubs/detail/ClubHeader.tsx`; `src/components/clubs/detail/ClubHistorySection.tsx`; `src/routes/admin.clubs.tsx` | L023..029: explicit staff grant/revoke, audit and verified record provenance; featured stays unrelated | New `src/test/023-club-verification-provenance.test.ts`; `npx vitest run src/test/023-club-verification-provenance.test.ts` | Skills security-review, postgres-patterns; expert wb-expert-code-review-expert; plugin none |
| C3.5 | Close remaining comparative evidence | `specs/021-trust-admin-mcp-closure/prds-v2/04-clubs.md`; `specs/021-trust-admin-mcp-closure/pips/04-clubs.md` | ORL B5: add verified Sportall evidence only after research authorization; current R2 no-claim remains | New P3 test `src/test/023-club-navigation-state.test.tsx`; `npx vitest run src/test/023-club-navigation-state.test.tsx` checks chosen behavior, not competitor facts | Skill search-first; expert design-ux-researcher; plugin none |
No future source file is asserted absent; naming, current implementation and test coverage must be re-inspected before additions.
Data/migration: propose only if exact failed behavior needs schema; forward-only/idempotent with lock_timeout <=8s, owner applied, no down migration.
Exit: owner accepts each changed screen and denied role path; no new paid default or auto-feature threshold.
Rollback: owner-controlled release of scoped UI change; preserve memberships, history, official awards and stored media.
Risk: a “head-to-toe redesign” can sprawl; task boundaries and evidence remain per behavior/screen.

### Phase P4 — Owner-only schema, cleanup and availability operations
Goal: execute previously retained owner decisions only in a separately approved operational lane.
FRs covered: CLB-FR-08/09/11; release: future owner lane.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| C4.1 | Reconcile listing/chat schema readback | `supabase/migrations/20260828140000_clubs_listing_kind.sql`; `supabase/migrations/20260904120000_club_chat_schema.sql`; `src/lib/club-chat.functions.ts` | Owner checks catalog and applies only confirmed unapplied forward migration; local names are ledger lineage, not current DB proof | Existing `src/test/club-chat-rls-defence-in-depth.test.ts`; `npx vitest run src/test/club-chat-rls-defence-in-depth.test.ts` | Skills database-migrations, postgres-patterns; expert wb-expert-database-schema-design-sql-query-tuning-expert; plugin owner SQL tooling, not invoked |
| C4.2 | Approve exact-ID legacy cleanup | `src/lib/clubs.functions.ts`; `src/routes/admin.clubs.tsx`; `OWNER_REQUEST_LEDGER.md` | No code change presumed; owner reviews IDs/FKs/retained pages and archival/cleanup impact before each operation | New `src/test/023-club-cleanup-reference-guard.test.ts`; `npx vitest run src/test/023-club-cleanup-reference-guard.test.ts` | Skill security-review; expert engineering-backend-architect; plugin none |
Migration requirements: forward-only, idempotent, lock_timeout <=8s, owner checks locks and applies; never TRUNCATE live-read tables.
Cleanup is not authorized by this PIP; count-based deletion and unapproved message/media purge are prohibited.
Exit: separate evidence for catalog, owner action, released build, browser readback and any required notification; no source-only LIVE claim.
Rollback: prefer archival/restoration strategy approved before action; irreversible deletion requires explicit owner acceptance, not a scripted shortcut.
Risk: ORL B3 “keep pages” conflicts with indiscriminate B1 cleanup; exact survivor list resolves it, not guessed totals.

## 3. Dependency graph (which phases/areas block which; mermaid allowed)
P0 -> P1 -> safe-public P2; owner Publish/exported state -> remaining safe P2.
P1/P2 returned findings -> owner scope/decisions -> separate Spec Kit chain -> P3.
P3 schema need + P4 owner application -> P3 final deployed verification.
Auth/i18n -> locale/role proof; Sessions -> next activity; Team/Flex -> verified history and explicit affiliation.
Notifications -> delivery/unread proof; Membership -> creator-limit truth, not free-membership paywall.
No Club redesign or cleanup dependency may silently expand Sessions' 021 radius implementation.

## 4. Verification plan (unit → contract → live Phase D lane; QA accounts; Pro = BLOCKED)
Unit: owner/community/directory/indeterminate, section restricted/failed/unshipped/empty and finite room state.
Component: real canonical building blocks, keyboard traversal, long locale strings, one primary action and preserved tab/anchor.
Contract: ordinary user cannot fee-activate, self-verify, write official honours or moderate outsiders; service role is not a shortcut around checks.
Database: disposable role fixtures with forced denials; actual catalog/policy proof is distinct from a string-matching migration guard.
Live guest: public/locale landings, invalid/thin club and honest metadata after checking side effects.
QA_FREE/QA_FREE2: member versus outsider permitted reads; QA_FREE3: actor switch/cache isolation; QA_PLUS: creator-limit display parity only.
QA_ADMIN/QA_ADMIN2: global diagnostic read and separate staff verification evidence; club admin is not global admin.
Pro = BLOCKED; do not fabricate a tier or reuse staff privileges as entitlement proof.
375x812 and 1280x900, light/dark, en/ms/id/ar/ur/tr/fr; at least raw HTML plus hydrated ar/ur probes for C14.
No live join/message/upload/approval/transfer/delete/flag action; write-dependent CUJ-5 and physical/device checks stay BLOCKED pending separate approval.
Record actual scripts/results, skipped files, role, release identity, route, state, expected/actual and test limitations; automated axe alone is not full accessibility proof.

## 5. Owner gates & decisions needed before each phase
P0/P1: local source/disposable verification only; no assumption historical statuses authorize production access.
P2: safe exported auth state and identifiable owner-published release; if view/read effects write, defer that route.
P3: B4 design acceptance, B5 research scope, verified-club evidence workflow and media retention policy; exact scope before implementation.
P4: exact IDs/FKs/survivors, chat/listing migration application, availability flag and Publish each require separate approval.
Do not auto-change club fees, no-show sanctions, verification criteria, minimum activity threshold or member contact defaults.
C9/C10/C14/C18 remain explicit; SOURCE_GAP 0 is not closure evidence.

## 6. Effort & sequencing (S/M/L per work item; RICE for v2 items)
Relative sizing, not time: C0.1 S, C0.2 M, C0.3 M, C1.1 S, C1.2 M, C1.3 M, C1.4 M, C1.5 M, C1.6 M, C2.1 M, C2.2 M, C2.3 S.
Future sizes: C3.1 M, C3.2 L, C3.3 M, C3.4 L, C3.5 S, C4.1 M, C4.2 L because data impact needs review.
RICE = reach × impact × confidence / effort; current reach data is UNVERIFIED, so numeric priority scores would be fabricated.
Classification/authority repairs: reach unknown, impact high, confidence medium until reproduction, effort M; sequence before cosmetic expansion.
B4 navigation/contrast: reach unknown, impact high per repeated R4/R6, confidence medium, effort L; owner design gate before build.
Crop/retention: reach uploaders unknown, impact medium, confidence medium from L041, effort M; no unapproved storage purge.
Verification workflow: reach unknown, impact high trust, confidence low until owner criteria, effort L; block badge claim meanwhile.
Sportall research: reach not measured, impact medium requirement completeness, confidence low in current evidence, effort S; report actual evidence or unverified.
Current NOT DONE: app implementation, local test execution, fresh live QA, schema application, cleanup, flag enablement and Publish; this PIP is not a completed operation.
