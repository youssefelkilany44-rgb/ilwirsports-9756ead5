# Tasks: authentication and session reliability

**Input:** `spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/journeys.md` and `quickstart.md`.

**Contract for every implementation task:** claim its lane in the existing bus, load `spec-implement` and the named domain skill, inspect the callers and existing authority, reproduce with the named focused test, make the smallest change, run positive and negative controls, and report the actual diff and evidence. Do not add dependencies, expose secrets, weaken tests or bypass RLS. Workers use separate worktrees and one heavy test/compiler runs at a time. Coordinator integrates, updates records, applies reviewed SQL and releases. Checked boxes require the evidence specified for the task; source tests alone cannot close a deployed case.

**Paths** are relative to the repository root. A `[P]` task may run alongside other lanes only when its dependencies and ownership are satisfied. A request for a shared file goes to its listed owner. All new test filenames below are intended focused regressions, not claims that they already exist.

## Phase 1: Foundation and reconciliation

- [x] T001 [COORD] Reconcile current Git heads, `HANDOFF.md`, `specs/028-unified-commerce-sessions-release/evidence/phase-c/repair-state.md`, tasks and other workers before claiming any lane. Preserve uncommitted work and record exact SHA, owners and blockers. **Test:** compare `git status`, worktree list and bus; no assumption from historical handoffs. **Skill:** `spec-implement`. **Evidence:** integration based on 961cde4b3 with local guard 2f6493083; map, capacity and chat assigned separate worktrees; refresh refs again before release.
- [x] T002 [COORD] Review this spec's `plan.md`, `tasks.md` and `checklists/reliability.md` independently; resolve critical analysis findings before starting its new implementation lanes. Existing approved Spec 028 work continues. **Test:** requirement-to-task coverage and owned-path conflict review. **Skill:** `code-review`. **Evidence:** independent MAP-worker review approved after three revisions; checklist 14/14; all 12 FRs map to tasks. This is planning evidence only.

## Phase 2: US1 — Authentication and invitation continuation (P0)

**Independent acceptance:** approved accounts complete or receive actionable recovery for each supported provider, and authorized invitation continuation never discloses credentials.

- [x] T010 [US1] [AUTH] Inspect `src/routes/login.tsx` and analytics callers, then remove invitation or callback credentials from emitted properties without reducing needed aggregate diagnostics. **Test:** `src/test/029-auth-invite-privacy.test.tsx` covers nested query, fragment and synthetic path tokens; no raw destinations in logs. **Skill:** `diagnosing-bugs`. [FR-003]
- [x] T011 [US1] [AUTH] Reproduce and repair the actual indefinite/error paths in `src/routes/login.tsx`; handle rejected promises and cancellation with safe recovery and only navigate after authoritative success. After 20 seconds on the active app page, an unresolved request must expose still-working/check or recovery controls without blindly repeating uncertain signup; ignore superseded late completions and clear timers on unmount. Preserve the provider broker and anti-enumeration behavior. **Test:** `src/test/029-auth-login-recovery.test.tsx` covers success, rejection, cancellation, unresolved promise at 20 seconds, late completion and repeated submit. **Skill:** `diagnosing-bugs`. [FR-001]
- [x] T012 [US1] [AUTH] Trace `src/routes/auth.callback.tsx`, `src/routes/login.tsx` and `src/lib/redirect-allowlist.ts` across signup, email confirmation and onboarding. Preserve a safe intended destination through existing trusted mechanisms; expired/wrong-user invitations fail closed. Do not persist raw credentials in unsafe storage or invent a provider configuration. **Test:** `src/test/029-auth-invite-continuation.test.tsx` covers public/private, malformed, expired and unauthorized destinations. **Skill:** `diagnosing-bugs`. Depends on T010–T011. [FR-002, FR-003]
- [x] T013 [US1] [PREVIEW] Integrate existing Spec 028 commit `2f6493083` for `src/integrations/supabase/previewAuthStorage.ts` after checking current main; do not implement a second guard. **Test:** `src/test/preview-auth-storage-race.test.ts` and `src/test/phase-c-hotfix-1004.test.tsx`, including A–B–A and newer-session preservation. **Skill:** `code-review`. [FR-004]
- [ ] T014 [US1] [RELEASE] Record real email confirmation and available Google/Apple provider results on approved QA identities in `specs/028-unified-commerce-sessions-release/evidence/phase-c/TEST_MATRIX.md`. **Test:** cancelled, failed and successful redirects on the exact deployed SHA; provider/device absence is BLOCKED, never a local pass. **Skill:** `e2e-testing`. [FR-001, FR-002, FR-012]

## Phase 3: US2 — Session access, capacity and recovery (P0)

**Independent acceptance:** host, player and permitted guest can open the session, see their role-specific controls, and recover from failures without exposing restricted content.

- [x] T020 [P] [US2] [SESSION] Reproduce the generic session error before editing `src/routes/sessions.$sessionId.tsx`; reuse `SessionSectionBoundary` and distinguish restricted, missing and unavailable responses. Preserve authorized controls and do not widen RLS. **Test:** `src/test/029-session-error-recovery.test.tsx` covers rejected reads, retry and unrelated section failure. **Skill:** `diagnosing-bugs`. [FR-005]
- [x] T021 [US2] [SESSION] Audit `src/lib/session-access-gate.ts` and session detail callers against real role boundaries; fix only a reproduced invitation/access defect. **Test:** `src/test/029-session-invite-roles.test.tsx` covers signed-out, intended recipient, unrelated user, expired invite and host. **Skill:** `code-review`. Depends on T020 and T012 where shared auth state is involved. [FR-002, FR-005]
- [x] T022 [US2] [SESSION] The SESSION owner alone mounts the existing Spec 028 MAP worker's `src/components/sessions/SessionPrayerWindowPills.tsx` near kickoff in `src/routes/sessions.$sessionId.tsx` for permitted host/player views; MAP supplies component/props and does not edit the route. Retain privacy and existing role-specific cards. **Test:** `src/test/029-session-prayer-mount.test.tsx` covers visibility, missing coordinates and time changes. **Skill:** `accessibility`. [FR-011]
- [x] T023 [US2] [CAPACITY] Review and integrate the existing Spec 028 capacity worker's `src/components/lineup/TeamsLineupStep.tsx`, `src/components/sessions/ManageSessionSheet.tsx`, `src/routes/sessions.new.tsx`, `src/lib/lineup/` and MCP creation changes; do not duplicate that work. **Test:** existing `src/test/028-lineup-capacity-atomic.pglite.test.ts` plus two independent PostgreSQL connections for join/reduction and preserved QR attendance. **Skill:** `database-migrations`. [FR-008, FR-011]
- [x] T024 [US2] [MAP] Review and integrate the existing 028 worker changes in `src/components/sessions/DropPinPanel.tsx`, `SessionVenueField.tsx`, `VenueMapPicker.tsx`, `WeatherCompanion.tsx`, `SessionPrayerWindowPills.tsx` and their related venue/prayer components and `src/lib/weather.ts`; do not recreate them. **Test:** worker's focused 028 location, AQI and prayer tests, including explicit location permission/denial, provider failure, valid timezone, free basic AQI and stale-context controls; 320/375px browser proof stays Phase D. **Skill:** `accessibility`. [FR-011]

## Phase 4: US3 — Truthful session chat delivery (P1)

**Independent acceptance:** approved retry scenarios persist one message per intentional send and show an honest status when delivery remains uncertain.

- [x] T030 [P] [US3] [CHAT] Review and integrate the already assigned Spec 028 T070 repair in `src/routes/sessions_.$sessionId.chat.tsx` and its focused test. Use the same authorized message ID for retries; a duplicate key is success only after an authorized exact-message read. Preserve existing realtime subscription and RLS. **Test:** focused worker test covers rejected insert, lost response, two identical intentional messages, delayed response, retry and denied read. **Skill:** `diagnosing-bugs`. [FR-006, FR-010, FR-011]
- [x] T031 [US3] [CHAT] Exercise supported attachment/message error and role paths in `src/routes/sessions_.$sessionId.chat.tsx` and `src/components/chat/ChatBubble.tsx`; repair only confirmed gaps after T030. **Test:** `src/test/029-chat-roles-recovery.test.tsx` covers unauthorized sender and reconnect without a false success. **Skill:** `code-review`. [FR-006, FR-010]
- [x] T032 [US3] [SECURITY] Review the live `session_chat_messages` INSERT and UPDATE policies and their callers; the current authenticated host/admin INSERT exceptions do not bind `user_id` to the caller, and UPDATE grants include `session_id`. Prepare a forward-only correction only after reserving a migration timestamp and tracing legitimate host/admin/system-message writes; preserve service-role behavior, chat-open gates and existing reads. **Test:** `src/test/029-chat-authority.pglite.test.ts` plus isolated real-PostgreSQL role tests must deny host/admin author spoofing and unauthorized relocation while allowing legitimate own-user host, admin and participant writes. Record live policy readback separately after reviewed rollout. **Skill:** `database-migrations`. [FR-005, FR-006, FR-008]

## Phase 5: US4 — Mobile keyboard and shared controls (P1)

**Independent acceptance:** measured 320/375 px browser and supported native cases keep required controls visible, with any unexplained keyboard gap at most 8 CSS pixels; unmeasurable cases stay blocked.

- [x] T040 [P] [US4] [MOBILE] Reproduce inset ownership in `src/hooks/use-keyboard-inset.ts`, `src/components/layout/StickyActionBar.tsx` and `src/lib/native-bridge.ts`; avoid competing browser/native writes or blanket removal of safe-area handling. **Test:** `src/test/029-keyboard-insets.test.tsx` covers focus changes, viewport resize, native events and cleanup. **Skill:** `accessibility`. [FR-007]
- [x] T041 [US4] [MOBILE] Coordinate any composer/detail route edits with CHAT/SESSION owners and measure shared controls in creation and chat. **Test:** `src/test/029-mobile-keyboard-layout.test.tsx` plus Phase D Android Chrome, iOS Safari and supported native measurements; record OS accessory areas separately. **Skill:** `accessibility`. Depends on T040. [FR-007, FR-012]

## Phase 6: US5 — Store and assistant parity (P1)

**Independent acceptance:** existing approved operations work for their permitted role, fail for denied roles, and unsupported capabilities remain visible gaps.

- [x] T050 [P] [US5] [MCP] Compare `src/lib/mcp/index.ts` and `src/lib/mcp/tools/admin-set-product-payment-rails.ts` with the connected tool catalogue and approved Spec 028 requirements; establish why source registration and catalogue exposure differ without making live writes. **Test:** `src/test/029-mcp-rails-discovery.test.ts` proves the actual registration path. **Skill:** `code-review`. [FR-008]
- [x] T051 [US5] [MCP] Fix an actual registry/exposure or permission defect found by T050, if any; preserve confirmation, audit, global/domain/product rail restrictions and staff authorization. **Test:** `src/test/029-mcp-store-parity.test.ts` covers allowed staff, denied users and unavailable rails. No invented new capability. **Skill:** `spec-implement`. [FR-008, FR-009]
- [x] T052 [US5] [MCP] Review existing product draft, edit, price, variant, media and preview/confirmed-publication tools in `src/lib/mcp/tools/` against approved Spec 028 tasks. **Test:** extend `src/test/029-mcp-store-parity.test.ts` for authorized and denied operations using isolated fixtures; never publish a real product as a test. **Skill:** `code-review`. [FR-008, FR-009]
- [x] T053 [US5] [MCP] Compare session discovery, create/edit/cancel, join/leave, roster/lineup and eligible share/review/payment actions in `src/lib/mcp/tools/` against app server authorities. **Test:** `src/test/029-mcp-session-parity.test.ts` includes unrelated users and role denials. Request missing new features for owner approval. **Skill:** `code-review`. [FR-008]
- [x] T054 [US5] [MCP] Reconcile existing checkout and rail controls in `src/test/028-repair-rails.test.ts`, `src/test/028-repair-whatsapp.test.tsx` and `src/test/028-payments-health-vault.test.ts` against the current store and admin paths; repair only a reproduced regression with the owning lane. **Test:** fail-closed global/domain/product restrictions, sandbox/live separation, free checkout and no payment confirmation from a chat, receipt or OCR. Real provider proof remains Phase D. **Skill:** `code-review`. [FR-009, FR-011]

## Phase 7: Integration, database and release

- [x] T060 [COORD] Reconcile shared diffs and realtime recovery in `src/hooks/`, session routes and existing Spec 028 tests; run affected focused regressions, both session-core checks and relevant lint serially. Reconnect/missed events must not expose private records. **Skill:** `code-review`. [FR-010, FR-011]
- [x] T061 [COORD] Independently review the final combined diff, negative controls, tracked/untracked files and `HANDOFF.md`; preserve bot commits and the A–B–A guard. **Test:** `git diff --check`, changed-path and credential scans; no secrets in evidence. **Skill:** `code-review`. [FR-003, FR-004, FR-012]
- [x] T062 [COORD] Reconcile `supabase/migrations/20261104090000_session_lineup_capacity_atomic.sql` and the capacity worker's forward correction with live definitions, roles, version collisions, source hashes and tracking. **Test:** rollback rehearsal, exact source/tracking transaction, lock preflight, 8-second timeout, independent readback and two separate PostgreSQL connections before any authorized production apply. Never replay all historical SQL. **Skill:** `database-migrations`. [FR-011, FR-012]
- [x] T063 [COORD] On the final committed tree, run `node scripts/pre-push-main-guard.cjs`, require `PRE-PUSH GUARD: OK`, push normally, and verify GitHub main and the Lovable editor report the same SHA. Yusuf explicitly authorized the coordinator to Publish this reviewed release after these checks; do not apply that authorization to a different later release. Independently establish the deployed SHA. **Test:** guard, hook and SHA readbacks; no hook bypass or local production build. **Skill:** `verification-quality`. [FR-012]
- [x] T064 [COORD] Run the existing 26-case matrix in `specs/028-unified-commerce-sessions-release/evidence/phase-c/TEST_MATRIX.md` on the exact deployed SHA: sessions first, then store/admin, HitPay sandbox, WhatsApp, DuitNow, Gmail and MCP roles. **Test:** record real browser/provider/database evidence, mobile/two-client failures and blocked checks; send only failures through C → A → B → C → D. **Skill:** `e2e-testing`. [FR-001–FR-012]
- [x] T065 [COORD] Update `HANDOFF.md`, `specs/029-auth-session-reliability/PHASE_STATE.md`, the existing repair ledger and asynchronous bus with each verified outcome, outstanding proof and next owner. **Test:** every closed checkbox has evidence; no source/local result is described as deployed. **Skill:** `spec-converge`. [FR-011, FR-012]

## Dependencies and parallelism

T001–T002 precede new 029 lanes. AUTH, SESSION, existing CHAT, MOBILE, MAP/CAPACITY and MCP are independent only within the owned paths in `plan.md`. T022 waits for the MAP worker's T024 component handoff; T023, T024 and T030 review existing 028 work; T041 coordinates route edits with their owners. T060–T063 require all selected release blockers resolved or safely isolated. T064 requires a confirmed published SHA. T065 stays current throughout, not only at completion.

## Evidence ledger — 2026-11-05 Phase B

Proof classes are explicit. LOCAL_TESTED is not deployed proof.

| Task | Proof | Evidence |
|---|---|---|
| T010–T012 | LOCAL_TESTED | invite-privacy 5/5, login-recovery 6/6, invite-continuation 12/12, external-open 8/8 |
| T013 | LOCAL_TESTED | preview-auth-storage-race 5/5; A–B–A guard intact in guard output |
| T020 | LOCAL_TESTED | 029-session-error-recovery 6/6 incl. settle-deadline negative control |
| T021 | LOCAL_TESTED | 029-session-invite-roles 6/6 (signed-out, recipient, unrelated, expired, host) |
| T022 | LOCAL_TESTED | 029-session-prayer-mount 5/5; role-guarded mount, missing coords, time change |
| T023 | LOCAL_TESTED + LIVE_DB_PROVEN | PGlite 17/17; real-PG17 two-connection 2/2; 20261104090000 + 20261104110000 applied live |
| T024 | LOCAL_TESTED | map suites 13/13 |
| T030–T031 | LOCAL_TESTED | delivery 5/5, roles 3/3 |
| T032 | LOCAL_TESTED + LIVE_DB_PROVEN | PGlite 10/10, real-PG role 9/9, both negative controls fail 5; 20261105120000 applied live, trigger enabled, ACL postgres-only |
| T040 | LOCAL_TESTED | 029-keyboard-insets 6/6; 6/6 fail against the old hook |
| T041 | LOCAL_TESTED (contract) | 029-mobile-keyboard-layout 4/4; real 320/375 browser pixels remain Phase D |
| T050–T054 | LOCAL_TESTED | rails 4/4, store parity 6/6, session parity 7/7, 028 store suites 31/31 |
| T060 | LOCAL_TESTED | combined focused run 255 passed / 9 skipped; session-core contract 39 assertions PASS |
| T061 | LOCAL_TESTED | git diff --check clean; credential scan clean; preview guard intact |
| T062 | LIVE_DB_PROVEN | 0900, 1100, 05120000 applied in order at lock_timeout 8s; tracking rows present; independent pg_proc/pg_trigger/ACL readback |
| T063 | LOCAL_TESTED + DEPLOYED (SHA-bound) | `PRE-PUSH GUARD: OK`; pushed `961cde4b3..96e271861` ff; GitHub main = Lovable `latest_commit_sha` = `96e271861`; Publish `deployment_id eb374d4a-f163-452b-8b70-e31530de0cc6`. Caveat: Lovable regenerates `public/version.json` in its sandbox, so the deployed *build stamp* is `unknown` by design — SHA binding uses GitHub + editor + deployment_id. |
| T064 | LOCAL_TESTED (12/26) | Live QA with owner-supplied QA accounts in isolated Chrome contexts: 12 cases executed, all PASS, 14 BLOCKED (OAuth consent, inbox, card entry which agents must never perform, WhatsApp/DuitNow/Gmail/MCP/two-client/mobile metrics). Both admin boundaries fail closed. Record: `specs/028-unified-commerce-sessions-release/evidence/phase-c/TEST_MATRIX_RUN_2026-11-05.md`. |
| T065 | LOCAL_TESTED | HANDOFF.md, PHASE_STATE.md, repair ledger, task ledger and AGENT_BUS.md updated; every closed box names its proof class; no local result described as deployed. |

### Open with exact reasons

- **T014** — still OPEN: real email-confirmation and Google/Apple provider results need the QA inbox and interactive provider consent. BLOCKED, not passed.
- **T064 residual** — 14 of 26 matrix cases remain BLOCKED on owner-gated capabilities; they are never marked passed.
