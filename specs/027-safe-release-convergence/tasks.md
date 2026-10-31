---
description: "Execution tasks for safe release convergence"
---

# Tasks: Safe Release Convergence

**Input**: Design documents from `specs/027-safe-release-convergence/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md`

**Tests**: Included because every user story has explicit independent tests, acceptance scenarios, and measurable outcomes. Write new regression tests first and observe the expected failure before changing implementation.

**Organization**: Tasks are grouped by user story. The current worktree has one active writer, so parallel opportunities below require separate isolated worktrees; execution here is sequential.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Different files and no dependency on an incomplete task.
- **[Story]**: User story ownership for Phase 3–8 tasks.
- Every task names its implementation, test, or evidence path.

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Establish a reliable local runner and an honest source baseline without changing application behaviour.

- [X] T001 [P] Create `.tmp/vitest.unit.config.ts` as a unit-only workspace with only the `unit` project settings from `vitest.workspace.ts` (`happy-dom`, `src/test/**/*.test.ts(x)`, `src/test/setup.ts`, 30-second timeout, `TZ=Asia/Kuala_Lumpur`) and verify `node ./node_modules/vitest/vitest.mjs --workspace .tmp/vitest.unit.config.ts` uses the pinned runner without Storybook.
- [X] T002 [P] Record the isolated worktree, branch, exact HEAD SHA, clean/dirty scope, and evidence-class rules in `specs/027-safe-release-convergence/evidence/source-baseline.md`; do not use the parent worktree as evidence.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Verify what already exists and establish external blockers before editing. Recording an external prerequisite as BLOCKED completes the investigation task; it does not fabricate live evidence or prevent safe local work.

- [X] T003 [P] Build the six-blocker and existing-capability source matrix in `specs/027-safe-release-convergence/evidence/source-verification.md` by inspecting `src/routes/sessions.new.tsx`, `src/lib/venue-directions.ts`, `src/components/host/HostSurfaceGuideSlot.tsx`, `src/components/sessions/PrivateReceiptImage.tsx`, `src/components/lineup/HostSeatPicker.tsx`, `src/components/sessions/YourTeamCallout.tsx`, `src/components/admin/HitpaySettingsPanel.tsx`, `src/routes/admin.notifications.campaigns.tsx`, and `src/lib/session-article/lookup.server.ts`; classify each item source-ready, partial, missing, or requiring runtime proof.
- [X] T004 [P] Document authorized read-only live schema/realtime prerequisites and actual seller-template, second-account, sandbox-webhook, and device prerequisites in `specs/027-safe-release-convergence/evidence/live-prerequisites.md`; use only an authorized ILWIR MCP/database path when available, otherwise record BLOCKED without REST/scraping/public-site substitution.
- [X] T005 Run the existing focused lineup, marketplace, recap, HitPay, campaign, and FCM suites listed in `specs/027-safe-release-convergence/quickstart.md` with `.tmp/vitest.unit.config.ts`, then record exact commands, counts, pre-existing failures, and negative controls in `specs/027-safe-release-convergence/evidence/test-baseline.md`.

**Checkpoint**: Existing fixes are preserved, the pinned unit runner works, and local versus external evidence boundaries are explicit.

---

## Phase 3: User Story 1 - Host creates a session without getting stranded (Priority: P1) — MVP

**Goal**: A delayed or lost create response never causes temporary-ID navigation or an automatic duplicate submission.

**Independent Test**: Exercise immediate, delayed, definite-failure, lost-response, double-submit, and secondary-setup-failure cases; each ends at the one persisted session or a safe non-duplicating recovery state.

### Tests for User Story 1

- [X] T006 [P] [US1] Add red-first immediate/delayed/lost-response/definite-failure/double-submit/UUID negative controls in `src/test/027-session-create-recovery.test.tsx`, asserting exact create-call counts, draft retention, continued-wait success, existing-sessions recovery, and no automatic retry.

### Implementation for User Story 1

- [X] T007 [US1] Add only the optional delayed-recovery presentation API needed to `src/components/ui/ilwir/CompletionScene.tsx`, preserving its existing pending auto-close/success-cue suppression and reduced-motion behaviour.
- [X] T008 [US1] Model the original request as submitting, delayed/unknown, succeeded, or definitely failed in `src/routes/sessions.new.tsx`; preserve the draft, keep the original promise eligible, offer “Keep waiting” and “Check my sessions”, navigate only on the returned valid UUID, and never retry while the outcome is unknown.
- [X] T009 [US1] Run `src/test/027-session-create-recovery.test.tsx` and the local creation scenarios from `specs/027-safe-release-convergence/quickstart.md`, including secondary lineup/host-seat failure after create, then record results and remaining deployed evidence in `specs/027-safe-release-convergence/evidence/us1-session-creation.md`.

**Checkpoint**: US1 is locally testable independently; no temporary-address navigation or automatic second create exists.

---

## Phase 4: User Story 2 - Host and players see one live roster and team sheet (Priority: P1)

**Goal**: Host-controlled per-team bench capacity and authorized realtime joins/leaves/lineup changes use the existing atomic lineup and query authorities.

**Independent Test**: Two populated viewers observe roster/lineup changes without refresh, reconnection reconciles missed events, and concurrent bench operations never drop players or exceed capacity.

### Tests for User Story 2

- [X] T010 [P] [US2] Add red-first bench contract tests in `src/test/027-lineup-bench.test.tsx` for optional `bench_per_team` integer bounds `0..99`, omitted-value derived defaults, independent session join capacity, create/edit payload preservation, unsafe reduction refusal, and Football/Futsal-only controls.
- [X] T011 [P] [US2] Add red-first participant insert/update/delete, lineup spot/settings, `SUBSCRIBED`, visibility-return, teardown, denied-viewer, and failed-read-versus-empty tests in `src/test/027-session-realtime.test.tsx`, asserting invalidation of `["session", sessionId]` and `["session-lineup", sessionId]` without private payload reuse.

### Implementation for User Story 2

- [X] T012 [US2] Extend the strict input and owning write mapping in `src/lib/lineup/lineup.functions.ts` and `src/lib/lineup/lineup.server.ts` with optional `bench_per_team`, persist it as `position_limits.SUB`, preserve `defaultLimits(...).subCap` when omitted, and keep `host_set_lineup_settings` as the only RPC write path.
- [X] T013 [P] [US2] Add all seven-locale bench label/help/error keys in `src/lib/i18n/domains/sessions-lineup.ts`, stating “Bench players per team” and that bench capacity does not increase total session join capacity; keep domain files LF.
- [X] T014 [US2] Add the shared bench draft/control and payload preservation to `src/components/lineup/TeamsLineupStep.tsx`, including current saved/derived limits, safe edit behaviour, and no implicit session-capacity change.
- [X] T015 [US2] Wire the shared bench payload through creation and post-creation editing in `src/routes/sessions.new.tsx` and `src/components/lineup/TeamsLineupStep.tsx`, preserving secondary-setup soft failure and existing host-seat ordering.
- [X] T016 [US2] Implement participant all-event and lineup spot/settings invalidation plus `SUBSCRIBED`/visibility reconciliation in `src/hooks/use-session-detail-realtime.ts`; add invalidation-only anonymous public lineup support in `src/hooks/use-public-lineup-realtime.ts` and `src/components/lineup/SessionLineupBlock.tsx` only where realtime authorization permits it, without widening RLS or using private payloads.
- [X] T017 [US2] Preserve distinct failed, restricted, empty, and loaded lineup states in `src/lib/lineup/lineup.functions.ts` and `src/components/lineup/SessionLineupBlock.tsx` wherever current result mapping collapses a failed read into `null`, while keeping member and public projections separate.
- [X] T018 [US2] Extend `src/test/023-session-lineup.pglite.test.ts`, `src/test/023-wizard-lineup.test.tsx`, and `src/test/026-lineup-join-and-pick.test.tsx` for atomic concurrent reduction/claim, include-host seating, one-source team-sheet/share consistency, and no silent player removal; make only demonstrated fixes in the owning lineup files.
- [X] T019 [US2] Run the US2 unit/PGlite suites and populated two-viewer local acceptance, then record normal-connectivity updates, missed-event recovery, denial results, and any live realtime publication/RLS blocker in `specs/027-safe-release-convergence/evidence/us2-lineup-realtime.md`.

**Checkpoint**: Bench and realtime behaviour are locally proven; live publication and deployed two-account delivery remain separately labelled.

---

## Phase 5: User Story 3 - Customers and operators retain payment and notification truth (Priority: P1)

**Goal**: Existing sandbox payment, entitlement, campaign, and FCM behaviour passes negative controls without enabling live charging or real-user dispatch.

**Independent Test**: Invalid/mismatched/replayed payment events and unauthorized actions leave protected state unchanged; campaign preferences and limited-device fallbacks remain truthful.

### Tests for User Story 3

- [X] T020 [P] [US3] Add missing HitPay negative controls to `src/test/027-payment-integrity.test.ts` for wrong environment/signature/order/amount/currency, replay/crash recovery, unauthorized actions, additive-only paid boosts, and unchanged orders/entitlements/membership/attendance/rewards after refusal.
- [X] T021 [P] [US3] Add missing campaign and notification negative controls to `src/test/027-notification-integrity.test.ts` for audience scope, opt-out/suppression, minimal mode, quiet hours, preview/dispatch agreement, audit, unsupported actions, and plain deep-link fallback without lock-screen or guaranteed-delivery claims.

### Implementation for User Story 3

- [X] T022 [P] [US3] Inventory actual payment/campaign/FCM paths and runtime prerequisites in `specs/027-safe-release-convergence/evidence/payment-notification-matrix.md` using `src/lib/hitpay-runtime.server.ts`, `src/routes/api.public.webhooks.hitpay.ts`, `src/lib/hitpay-idempotency.server.ts`, `src/lib/campaigns.functions.ts`, `src/lib/fcm.server.ts`, and `public/firebase-messaging-sw.js`; identify source-proven gaps separately from unverified runtime behaviour.
- [X] T023 [US3] Verify and, only where T020/T022 proves a defect, repair sandbox/live environment binding, signature/order/amount/currency checks, and secret handling in `src/lib/hitpay-runtime.server.ts`, `src/lib/hitpay-settings.server.ts`, `src/routes/api.public.webhooks.hitpay.ts`, `src/components/admin/HitpaySettingsPanel.tsx`, and `src/components/payments/HitPayEmbed.tsx`, keeping sandbox active.
- [X] T024 [US3] Verify and, only where tests prove a defect, repair idempotent fulfillment/replay/refund and entitlement behaviour in `src/lib/hitpay-idempotency.server.ts`, `src/lib/hitpay-replay.functions.ts`, `src/lib/refund/adapters/hitpay-online.ts`, and `src/routes/api.public.webhooks.hitpay.ts`, asserting protected-state effects rather than error strings alone.
- [X] T025 [US3] Verify and, only where tests prove a defect, repair campaign audience/preference/quiet-hour/preview/audit behaviour in `src/lib/campaign-delivery-policy.ts`, `src/lib/campaigns.functions.ts`, `src/routes/admin.notifications.campaigns.tsx`, and `src/routes/api.public.hooks.dispatch-scheduled-campaigns.ts`; do not add a new campaign capability or send to real users.
- [X] T026 [US3] Verify and, only where tests prove a defect, repair capability detection and plain fallback in `src/lib/fcm.ts`, `src/lib/fcm.server.ts`, `src/lib/fcm.functions.ts`, and `public/firebase-messaging-sw.js`, then run authorized sandbox/device checks when prerequisites exist and record all unexercised provider/device claims in `specs/027-safe-release-convergence/evidence/us3-payment-notifications.md`.

**Checkpoint**: Source negative controls prove fail-closed behaviour; sandbox payment and actual notification delivery remain independent evidence classes.

---

## Phase 6: User Story 4 - Staff export only complete marketplace rows (Priority: P2)

**Goal**: Selected or all-active physical exports contain only source-backed complete rows, with actionable exclusions and provisional template status until real workbooks are verified.

**Independent Test**: Mixed selected/unselected catalogs produce exact scope, zero digital or fabricated rows, specific rejection reasons, and reopenable workbooks.

### Tests for User Story 4

- [X] T027 [P] [US4] Add red-first mixed-catalog, selection/all-active scope, strict completeness, schema-fallback, staff-denial, and workbook-reopen tests in `src/test/027-marketplace-export.test.ts`, including real zero stock versus missing stock, non-MYR, missing SKU/price/image/parcel, digital/inactive/draft/archived products, variants, and no invented fallback cells.

### Implementation for User Story 4

- [X] T028 [US4] Replace generated SKU, missing-price/stock zero defaults, and blank-image acceptance in `src/lib/store/parcel-export.ts` with source-backed validation and structured multi-reason rejections while preserving one row per real variant or one no-variant product row.
- [X] T029 [US4] Add strict optional `product_ids` selection and server-side selected/all-active scope to `src/lib/store/parcel-export.functions.ts`, filtering active/published/not-archived physical products, returning scope/counts/template status, and distinguishing parcel-schema absence from other query failures.
- [X] T030 [US4] Pass the current selection and render selected-count versus all-active-physical scope, row/rejection results, and provisional-template copy in `src/routes/admin.store.products.tsx`; keep the existing staff-only download path and explicit zero-row outcome.
- [X] T031 [US4] Update existing workbook expectations and negative controls in `src/test/store-parcel-export.test.ts`, then compare actual current TikTok Shop Malaysia and Shopee templates when supplied and record exact external verification or BLOCKED status in `specs/027-safe-release-convergence/evidence/marketplace-templates.md`.
- [X] T032 [US4] Run the US4 and existing parcel suites, inspect generated XLSX contents, and record exact scope/rejection counts and remaining seller-centre evidence in `specs/027-safe-release-convergence/evidence/us4-marketplace-export.md`.

**Checkpoint**: Export content is honest and locally reopenable; seller-centre readiness is not claimed without actual templates.

---

## Phase 7: User Story 5 - Authorized assistants perform only guarded actions (Priority: P2)

**Goal**: Player/host/staff MCP actions use existing authority and exact preview/confirmation contracts, including the new bench setting and consistent links.

**Independent Test**: Missing/stale/reused/wrong-actor/wrong-action/changed-state confirmations fail before writes, and valid bench preview/confirm matches browser state.

### Tests for User Story 5

- [X] T033 [P] [US5] Extend `src/test/023-mcp-lineup.test.ts` and add `src/test/027-mcp-confirmation-matrix.test.ts` with red-first bench preview/fingerprint/apply, omitted-default, invalid bound, denied player, missing/stale/reused/wrong-actor/wrong-tool/wrong-target/changed-state/expired token, and unchanged-protected-state cases.
- [X] T034 [P] [US5] Add premium-slug/UUID-fallback and public-story/private-draft/absent consistency tests in `src/test/027-mcp-links.test.ts` for `src/lib/mcp/session-review-links.ts`, `src/lib/mcp/tools/get-session-review-link.ts`, `src/lib/mcp/tools/host-request-reviews.ts`, and `src/lib/mcp/tools/get-session-article.ts`.

### Implementation for User Story 5

- [X] T035 [US5] Extend `src/lib/mcp/tools/host-set-lineup.ts` with optional `bench_per_team` integer `0..99`, preview impact, confirmation fingerprint coverage, and application through `saveLineupSettings`; do not create a bench-only tool or direct table write.
- [X] T036 [US5] Audit registered tools in `src/lib/mcp/index.ts` and shared guards/tokens in `src/lib/mcp/tools/_admin.ts`, `src/lib/mcp/tools/_staff.ts`, and `src/lib/mcp/tools/_confirm-token.ts`, repair only T033-proven authority/confirmation gaps in their owning tool files, and record the actual player/host/staff action matrix in `specs/027-safe-release-convergence/evidence/mcp-role-matrix.md`.
- [X] T037 [US5] Make only T035-proven link fixes in `src/lib/mcp/session-review-links.ts`, `src/lib/session-article/lookup.server.ts`, and the MCP consumers named in `src/test/027-mcp-links.test.ts`, preserving no public URL for private drafts.
- [ ] T038 [US5] Run all US5 MCP suites and valid browser-versus-assistant bench confirmation, then record exact denied-side effects and unverified live registration in `specs/027-safe-release-convergence/evidence/us5-assistant-actions.md`.
  - Local half done: 7 suites / 142 tests pass, denied side effects recorded. Open half: the rendered browser-versus-assistant confirmation needs a deployed build and a live MCP registration.

**Checkpoint**: MCP uses the same owning write paths and confirmation authority; live MCP registration remains separate proof.

---

## Phase 8: User Story 6 - Players find honest session stories and worship guidance (Priority: P3)

**Goal**: Recap reaches the automatic public story or a truthful fallback, and existing session/worship/map/profile behaviour works at phone size without invented data.

**Independent Test**: Story/review fixtures agree across surfaces, private drafts never leak, and populated/empty/failed/restricted/success states work at 375px with reduced motion.

### Tests for User Story 6

- [X] T039 [P] [US6] Add red-first public indexed/noindex, pending, private-draft, absent, failed-lookup, old-button-absence, and no-private-URL recap tests in `src/test/027-recap-story.test.tsx`.
- [X] T040 [P] [US6] Add or extend focused tests in `src/test/027-session-polish.test.tsx` for canonical external directions, Matchday, Qibla, prayer/mosque unavailable states, WhatsApp/share links, player-profile actions, and 375px/reduced-motion behaviour without inventing a MOVE implementation or worship/location fact.

### Implementation for User Story 6

- [X] T041 [US6] Add a failure-aware automatic-story read while preserving safe existing summary consumers in `src/lib/session-article/lookup.server.ts`, then include its summary/outcome in the existing public recap payload in `src/lib/session-reviews.functions.ts` without weakening public-session restrictions.
- [X] T042 [US6] Replace the admin-only manual draft action and busy/toast path in `src/routes/sessions_.$sessionId.recap.tsx` with the automatic public story link or distinct pending/private/absent/failed fallback, and remove now-unused imports.
- [X] T043 [US6] Audit and repair only T040-proven defects in `src/lib/venue-directions.ts`, `src/components/sessions/MatchdayInfo.tsx`, `src/components/deen/QiblaFullScreen.tsx`, `src/lib/prayer-times.functions.ts`, `src/lib/nearest-mosque.functions.ts`, `src/components/sessions/PlayerShareSheet.tsx`, and `src/routes/_tabs.profile.tsx`; document MOVE/recap-story ownership or any missing reachable capability in `specs/027-safe-release-convergence/evidence/session-polish-matrix.md` rather than fabricating a new surface.
- [X] T044 [US6] Verify slug/UUID review destinations and story titles/fallbacks across `src/routes/sessions_.$sessionId.recap.tsx`, `src/components/sessions/PlayerShareSheet.tsx`, `src/lib/mcp/session-review-links.ts`, and relevant metadata consumers, making only demonstrated consistency fixes and recording results in `specs/027-safe-release-convergence/evidence/us6-links.md`.
- [ ] T045 [US6] Run US6 focused tests and rendered populated/empty/failed/restricted/success journeys at `375x812x3` with reduced motion, measuring DOM overflow and recording screenshots/results plus remaining external worship/device/deployed blockers in `specs/027-safe-release-convergence/evidence/us6-rendered-acceptance.md`. **Local half done 2026-10-30**: dev server + headless Chrome at `375x812x3`, reduced motion verified true, 8 routes rendered, 0 product overflow on the populated session detail, restricted and failure states measured. **Open half**: the populated recap cannot render because `.env` has no `SUPABASE_SERVICE_ROLE_KEY` (external blocker 11) — the route boundary replaces the page; no populated screenshot and no deployed tap-through. See `evidence/us6-rendered-acceptance.md`.

**Checkpoint**: Recap/story and existing session polish are locally evidenced; unavailable external data and deployed behaviour remain honestly labelled.

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: Run integrated gates and close the release evidence without converting blockers into checked work.

- [X] T046 Run all spec 027 and neighbouring regression suites, TypeScript, relevant lint, and production build using the commands in `specs/027-safe-release-convergence/quickstart.md`, then record exact commands/counts/failures in `specs/027-safe-release-convergence/evidence/local-gates.md`; do not claim a working deployed screen from green source gates.
- [X] T047 Execute the integrated populated two-account/session/store journeys and 375px reduced-motion pass from `specs/027-safe-release-convergence/quickstart.md`, then consolidate unrun sandbox/template/live/deployed checks in `specs/027-safe-release-convergence/evidence/external-blockers.md` with one owner/action prerequisite per blocker.
- [X] T048 Reconcile actual task/evidence status in `docs/agentic/bus/TASK_LEDGER.md` and prepend the spec 027 source/local/live/deployed checkpoint, exact open work, and known runner traps to `HANDOFF.md` without marking blocked rows done.
- [X] T049 Run `/spec-converge` against the implemented diff and acceptance evidence, write `specs/027-safe-release-convergence/final-report.md` with measured task counts, DID/EVIDENCE/FAILED/BLOCKED/NOT DONE/NEXT/SKILLS TABLE/self-score, and state that Phase D remains blocked until production `/version.json` equals the pushed SHA.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies.
- **Foundational (Phase 2)**: Depends on Setup; blocks all story implementation.
- **US1 (Phase 3)**: Depends on Phase 2; no other story dependency.
- **US2 (Phase 4)**: Depends on Phase 2; US5 bench work also depends on US2’s shared server contract.
- **US3 (Phase 5)**: Depends on Phase 2; independent of US1/US2 implementation but required for the safe first release.
- **US4 (Phase 6)**: Depends on Phase 2; independent of other stories.
- **US5 (Phase 7)**: Depends on Phase 2 and T012 for the shared bench write contract; T035 applies that contract through MCP.
- **US6 (Phase 8)**: Depends on Phase 2; link verification may use US5 helper evidence but recap implementation is independent.
- **Polish (Phase 9)**: Depends on all desired story checkpoints.

### Recommended Safe-Release Order

1. US1 session creation (MVP code increment).
2. US2 live lineup/bench and US3 payment/notification integrity (all P1 stories are required before calling the safe first release complete).
3. US4 marketplace and US5 assistant actions (P2).
4. US6 recap/session polish (P3).
5. Integrated gates, blocked register, converge, and owner release handoff.

### Parallel Opportunities

Parallel execution requires isolated worktrees and non-overlapping ownership. Do not run concurrent writers in `w-ms-1028`.

- **US1**: T006 can be authored alongside US2/US3 test tasks; T007→T008→T009 remains serial because the completion scene and route interact.
- **US2**: T010 and T011 can run in parallel; T013 can parallel T012 after the contract is understood, while UI/realtime integration remains sequential.
- **US3**: T020, T021, and T022 can run in parallel; payment, campaign, and FCM repairs then separate by owning files.
- **US4**: T027 can parallel other story test phases; builder→server scope→route UI remains sequential.
- **US5**: T033 and T034 can run in parallel; T035 depends on US2 T012, and role/link repairs follow their tests.
- **US6**: T039 and T040 can run in parallel; story payload precedes recap UI, and rendered acceptance follows implementation.

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Setup and Foundational evidence.
2. Deliver and independently test US1 delayed-safe session creation.
3. Stop at the US1 checkpoint for review; do not call this the complete safe first release.

### Safe First Release

Complete US1, US2, and US3 with their negative controls before lower-priority marketplace, assistant, and presentation work. Live/deployment completion still requires the external evidence and owner gates named in `quickstart.md`.

### Incremental Delivery

Each story has its own tests and checkpoint. Preserve prior green suites at every increment, make only evidence-backed fixes, and record blocked prerequisites rather than expanding scope or ticking unproven tasks.

---

## Phase 10: Convergence (appended 2026-10-30)

Assessed against `spec.md` (FR-001..FR-025), `plan.md` and the present code. The tasks below are
the work that remains unbuilt or unproven. They are appended, never a rewrite of the rows above.

- [ ] C-T01 [FR-024] Render the populated recap, session and worship journeys at `375x812x3` with reduced motion on a deployed build whose `/version.json` equals the pushed SHA; measure DOM overflow and record screenshots. Blocked by external blockers 1 and 5; T045 stays open until then.
- [ ] C-T02 [FR-017, FR-018] Run the live browser-versus-assistant bench confirmation against a registered MCP server: preview, confirm, refusal of a stale token, and an unchanged `sessions.capacity`. Blocked by external blockers 1, 4 and 5; T038 stays open until then.
- [ ] C-T03 [FR-016] Compare the TikTok Shop Malaysia and Shopee exports with the current seller-centre workbooks, fix any column mismatch, and only then change `templateStatus` away from `provisional`. Blocked by external blocker 2.
- [ ] C-T04 [FR-025] Probe the target schema read-only, then apply any pending migration only after explicit owner approval; record the applied version and the rollback path. Blocked by external blocker 1.
- [ ] C-T05 [FR-025] Verify production `/version.json` equals the pushed SHA before Phase D starts; a push is not a deploy. Blocked by external blocker 5.
- [X] C-T06 Repair the five pre-existing MCP suite failures recorded in `evidence/local-gates.md` (stale helper count, two stale `host-create-session` source assertions, one stale `requireSessionHost` count, one incomplete `_admin` mock). They are not spec 027 regressions, but they keep the repo-wide gate red. **Done 2026-10-30**: 26/26 in the three files; the full `mcp` batch is 98/99 files and 883/884 tests, with `022-sm-session-mcp-matrix` passing 16/16 alone (known flake). See `evidence/local-gates.md`.
