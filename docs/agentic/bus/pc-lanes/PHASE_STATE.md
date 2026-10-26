# PC lane phase state — canonical coordinator record

Updated: 2026-10-27 MYT. Coordinator: Hermes, asai/claude-opus-5.5.
Current work: RV1, RV2, SB-A, SB-B, SB-C, SB-D and SB-E integrated. RV3 and SB-F first worker pass returned but is NOT accepted: RV3 left a cancelled-session negative-control mutation; SB-F query semantics and test/lint changes need repair. Replacement workers resume both dirty worktrees; SB-G starts after integrated SB-E. Remaining session lanes precede league lanes. Do not restart spec 022 Phase B or redo spec 023 T01–T26. Preserve all existing worktrees.
Release checkpoint: origin/main and origin/cloud/023 verified at 29c8f3b0e342f1c78176f9489e50962fe2f112ca after PRE-PUSH GUARD: OK and fast-forward push. Later coordinator docs may advance cloud/023 only. Lovable build/sync, owner Publish and deployed behaviour are UNVERIFIED.
Coordinator worktree: D:/app/ilwirsports2/_codex_work/workspace-move-recovery/pc-coordinate-1027.
Worker models (owner instruction 2026-10-27, overrides all earlier model text): PRIMARY asai/claude-haiku-5.5 (effort max) and asai/deepseek-v4.1-flash-1017 (effort max). asai/gpt-6-luna is LAST-RESORT backup only, never a default worker. Coordinator: asai/claude-opus-5.5 (Hermes), review/gate only. Three worker slots concurrently.

## Coordination contract

- All workers read this exact coordinator copy before each task. It is file-based asynchronous coordination.
- Every worker uses its own isolated worktree and the complete prompt at docs/agentic/bus/pc-lanes/<LANE>.md.
- Workers update their own docs/agentic/bus/pc-lanes/status/<LANE>.md after every task, with completed items, files, exact tests, blockers and next action; message the coordinator at each task checkpoint.
- Only the coordinator changes this table, reviews diffs, reruns tests/typecheck, commits explicit paths and integrates changes.
- Workers never commit, push, apply SQL, install dependencies, build, contact Lovable or read secrets. Preserve other work. Do not spawn descendants.
- A worker report is unverified until independently reviewed. Done means reviewed source and required checks; deployment is a separate gate.
- Do not run multiple tsc processes. Worker Vitest runs use one worker only. Coordinator owns typecheck and route regeneration.
- Standing decisions: keep footer links; host display name allowed; review-attendance claims are separate from QR validation; no review-attendance streak credit; HitPay sandbox.

## Lane queue

| Lane | Priority | Agent | Status | Depends on | Next |
|---|---|---|---|---|---|
| RV1 | P1 | haiku-5.5 | INTEGRATED ee16b012a | existing claims migration | Coordinator-verified: 25/25 focused, core contract 39 asserts + 9/9, tsc 0. Fix: realtime channel not re-created on locale change (pinned). Pre-existing reds left: leaderboards-period-override 3; Invalid-Chai suites 022-rv-review-ui 11, 023-review-card 6, 023-review-card-member 8 (jest-dom not registered in unit project — shared setup.ts, coordinator task). 022-rv-nudges 2 = RV2 |
| RV2 | P1 | deepseek-1017 | INTEGRATED 244498c3e | RV1 ✓ | 022-rv-nudges 13/13, 023-review-mcp-outputs 9/9, claim-guard pin. OPEN: cron ilwir-session-review-reminders (after Publish, timeout_milliseconds 60000) |
| RV3 | P1 | sa-0-16bf2ec4 haiku-5.5 max | repair running; NOT integrated | RV2 ✓ | w-rv3-1027: first pass reported 64/64 before mutation. Cancelled guard still returns host-share; backup retained. Restore/hash/rerun + authoritative progress count/shared-window review required |
| RV4 | P1 | unassigned | queued | RV3 integration | Verified-email guest claim |
| SB-A | P1 | deepseek-1017 | INTEGRATED e91397775 | none | Coordinator-verified 14/14 (SB-06 7, SB-17 4, SB-30 1, SB-32 2), tsc 0. SB-16 identity-coverage + SB-18 native-readiness docs (gaps G1-G4 owner-gated). SB-19 E2E matrix never run = UNVERIFIED; source gaps (malformed UUID notFound vs redirect; private → NOT_FOUND) open |
| SB-B | P1 | haiku-5.5 | INTEGRATED f4e759634 | none | Coordinator-verified 36/36, tsc 0. SB-04, SB-12, SB-22/T082, SB-05 scroll anchor. UNVERIFIED: real-browser scroll restore at 375px. SessionMapView kept (test mocks reference it) |
| SB-C | P1 | haiku-5.5 | INTEGRATED 3c0652cf8 | none | Live grant bug fixed (no index for upsert target). UNVERIFIED 375px; grant notification T115 not done |
| SB-D | P1 | haiku-5.5 | INTEGRATED 3c0652cf8 | none | Host Move UI. UNVERIFIED 375px |
| SB-E | P1 | haiku-5.5 | INTEGRATED 97d3afef7 | none | Atomic RPC promotion. SB-15 concurrency skipped (owner Q7 disposable PG). T-60 prompt excluded (owner Q8) |
| SB-F | P1 | sa-1-d6ff5f50 haiku-5.5 max | repair/review running; NOT integrated | none | w-sb-f-1027: worker 142 passed/10 skipped, not coordinator-verified. Review PostgREST imatch operator, SQL/JS QA parity, recap eligibility, own lint additions and RT-07 pin change |
| SB-G | P1 | sa-2-aaa372fb haiku-5.5 max | running | SB-E integrated ✓ | w-sb-g-1027 @473acee66; host chip/include_host atomic seats/actions; migration file only, no live SQL |
| SB-H | P1 | unassigned | queued | RV3 integration | Review paging |
| LG-1 | P2 | unassigned | queued | sessions priority; serialize league files | Wiring |
| LG-2 | P2 | unassigned | ready after session slots | none | FR-029/030 create gates |
| LG-3 | P2 | unassigned | queued | serialize league files | Staff write RPCs |
| LG-4 | P2 | unassigned | queued | serialize league files | Anonymous projections |
| LG-5 | P2 | unassigned | queued | all other LG lanes | Privilege baseline and old reds |

## Evidence and blockers

- Initial audit: no active internal child workers before dispatch; other chats cannot be assumed inactive. Isolated worktrees prevent overlapping source edits.
- Remote docs report 647 passing tests, 9 intentional RV2 failures and 15 older league failures. These are historical results, not rerun evidence from this session.
- LIVE_DB_PROVEN: a read-only query this session confirmed tracking rows for migrations 140000/140100/140150/140200/140300/160000; do not reapply. Runtime effects remain separately verified.
- Available tools discovered: Lovable query_database and ILWIR SPORTS connector. No Lovable-agent messaging authorized.
- No local production build. Publish/live verification, native-speaker review and owner-gated store/marketing work remain open.
- Handoff snapshot at coordinator HEAD `a0d2737f5`: all three child workers are interrupted, none active. Their worktrees are dirty at base `cc03b3972`; no implementation commits exist and no worker changes are integrated. Root coordinator worktree is clean before this ledger update. Do not reset or remove the worker worktrees.
- The prior turn was interrupted: the original RV1/SB-A/SB-B agents are no longer active. Their isolated worktrees remain; retained SB-A/SB-B edits were inspected and assigned to replacement workers. SB-A status records SB-06 complete; coordinator reran `src/test/sessions-filter-persistence.test.ts`: 7/7 pass. Prior coordinator tsc process/session disappeared at interruption, so no baseline tsc result is claimed; only one typecheck will run after integration.
- `spec-implement` SKILL.md and its implementation/TDD references were read. Its prerequisite script selected `specs/020-release-journey-closure`, which is outside this active lane scope; the canonical RV/SB/LG lane prompts for specs 023/024 remain the scope. No spec/task docs were rewritten and no extensions file exists.

## History

- 2026-10-27: fetched both remote branches at cc03b3972, preserved release/022, created dedicated coordinator and isolated RV1/SB-A/SB-B worktrees. No implementation changes yet.
- 2026-10-27 checkpoint: RV1/SB-A/SB-B running; session-core verifier PASS 39 assertions. Skill-tool capability is not exposed; workers must record actual SKILL.md reads rather than invent Skill-tool invocations.
- 2026-10-27 interruption recovery: confirmed no child agents remained active; resumed RV1/SB-A/SB-B with GPT-6 Luna max in their existing isolated worktrees. Confirmed SB-A reported SB-06 as 7/7; independent rerun pending. SB-B retained recurrence/i18n partials; worker asked to validate/fix syntax before continuing. RV1 worktree clean; worker restarted from full prompt.
- 2026-10-27 coordinator verification: SB-A `sessions-filter-persistence.test.ts` passed 7/7 in its isolated worktree. This confirms SB-06's focused test only; remaining SB-A tasks are still open.
- 2026-10-27 worker checkpoint (unverified): SB-B reports SB-04 recurrence/i18n syntax fixed; focused recurrence suite 8/8 and daily-to-weekly negative control 1/8, byte-identical restore recorded in lane status. Coordinator rerun/source review pending; SB-12 is next.
- 2026-10-27 worker checkpoint (unverified): SB-B reports SB-12 chip-state tests 2/2; injective negative control made both fail, restored source hash matches SB-04. Coordinator rerun/review pending; SB-22 next.
- 2026-10-27 SB-B SB-22 checkpoint: production-import sweep found only `_tabs.sessions.tsx` importing `SessionMapView` (its use is dead); worker will preserve the component while fixing route/map pins and verify actual imports. Implementation and tests pending.
- 2026-10-27 SB-A SB-19 investigation: source review reports two mismatches with addendum §12.4 (malformed UUID currently notFound rather than redirect; `PRIVATE_OR_INVITE_REQUIRED` is not emitted by `classifySessionDetail`). No production change allowed in SB-A; worker instructed to record these as gaps and keep E2E unrun/UNVERIFIED.
- 2026-10-27 SB-A SB-19 checkpoint: worker reports a static matrix for all 12 addendum cases at six widths, including role fixtures, retry/back-navigation, and server-failure hook. E2E remains unrun; root static review pending; source mismatches stay documented.
- 2026-10-27 worker checkpoint (unverified): SB-A reports SB-17 `/play` head pins plus crawlability evidence complete, focused test 4/4. Coordinator rerun/source review pending; SB-30 is next. E2E not run by instruction.
- 2026-10-27 worker checkpoint (unverified): SB-A reports the real `llms.txt` GET handler filter/slug test passed 1/1, with a test-double negative control showing thin slug leakage when filtering is disabled; restore hash recorded in lane status. Root rerun/review pending; SB-32 next.
- 2026-10-27 worker checkpoint (unverified): SB-A reports SB-32 FormatView render test passed 2/2 for Football/Futsal, 2/3/4 team counts, mobile viewport DOM and save payloads; no-op-save negative control failed both and source restore hash is recorded. Root rerun/review pending; SB-19 static E2E spec is next and must not be run.
- 2026-10-27 worker checkpoint (unverified): RV1 reports B2 tests red 3/4 for missing member copy and ur/fr locale coverage. Clean-base checks report `022-rv-nudges` 11/13 (2 expected player-list failures) and `leaderboards-period-override` 0/3 (missing locale-store provider); root must confirm classification before final report. B2 production fix has not started.
- 2026-10-27 worker checkpoint (unverified): RV1 reports B2 member-specific copy implemented, four app locale entries plus preserved zh/ta, focused test 4/4 and negative control 1/4 with byte-identical restore hash in status. Root review pending; B3 next.
- 2026-10-27 worker checkpoint (unverified): RV1 reports B3 translated `review_attendance` reason label and attendance filter; focused suite 2/2, red-first 2/2, negative control 1/2 with byte-identical restore. Root review pending; B4 next.
- 2026-10-27 worker checkpoint (unverified): RV1 reports B4 retained the no-streak reason set, added the default-no policy comment and source guard, 2/2 pass, negative control 1/2 with byte-identical restore. Root review pending; B5 next.
- 2026-10-27 worker checkpoint (unverified): RV1 reports B5 translated the realtime `review_attendance` label via `useI18n`; focused label test 4/4 with fallback negative control 2/4 and byte-identical watcher restore. Root review pending; B6 enum sync next.
- 2026-10-27 worker checkpoint (unverified): RV1 reports B6 added `review_attendance` only to both generated `xp_reason` declarations and a focused enum-sync test; test 1/1 red before, 1/1 green after, negative control 1/1 with byte-identical type-file restore. Full RV1 regression/core-contract reruns are in progress; root review pending.
- 2026-10-27 RV1 regression checkpoint (worker-reported): 30/42 files passed (432/478 tests); 12 files failed (46 tests). `session-core-contract` 9/9 and review-claim PGlite suites passed; `022-rv-nudges` remains 11/13 with the same two baseline player-list mismatches. Many UI failures are `Invalid Chai property` matcher setup, including the touched review-kind test; MCP output failures are outside RV1. Worker will fix only its changed test and provide exact remaining results.
- 2026-10-27 Wave 0 integrated: RV2 244498c3e, SB-C+SB-D 3c0652cf8, SB-E 97d3afef7. Coordinator combined run 268 passed/1 skipped (w-verify-1027), contract 39, tsc 0 (pc-coordinate). Verification worktree w-verify-1027 has no local node_modules copy → jest-dom works there; pc-coordinate-1027/node_modules is a real copy of phase-c-release (Permission denied on removal) → use it only for tsc.
- 2026-10-27 ROOT CAUSE 'Invalid Chai property' reds: pc-coordinate-1027/node_modules was a symlink to phase-c-release/node_modules while the parent dir has its own node_modules with vitest 2.1.9 → two vitest/chai copies, jest-dom extended the wrong chai. Removed the symlink: coordinator tree now resolves parent node_modules; 022-rv-review-ui/023-review-card/023-review-card-member/023-lineup-pitch all green (no setup.ts change needed). pglite verifier: run with NODE_PATH=<phase-c-release>/node_modules. Worker worktrees resolve the parent node_modules correctly.
- 2026-10-27 Plan: MASTER_PLAN_1027.md (deepseek planner) = dispatch source; waves 1 RV3/SB-E/SB-F, 2 RV4/SB-G/SB-H, 3 LG-1/LG-2/S013, 4 LG-3/LG-4/S003+S015, 5 LG-5. Live check: 130300 marketing_email_consent tracked (all 14 of 10-26 tracked). Owner asked to clarify Q-league/Q-attendance-board/Q-store/Q-push (timed out 10 min). Standing owner instruction 2026-10-27 'push all to lovable and apply migrations needed' = push main after PRE-PUSH GUARD OK + md5 method. Unanswered items run on recommended defaults where reversible; S004 money + live HitPay stay HELD.
- 2026-10-27 Hermes integration: RV1 ee16b012a, SB-B f4e759634, SB-A e91397775 committed after coordinator rerun + tsc 0 (3 runs) + review-diff 0 findings. All 3 workers then died of Windows fork/resource errors while tsc (7 GB) ran concurrently → RULE: coordinator tsc runs only with zero active workers; max 2 workers while vitest runs.
- 2026-10-27 Hermes coordinator takeover: worktrees inspected (RV1 13 paths, SB-A 9, SB-B partial SB-22), no live tsc/vitest. Dispatched RV1 sa-0-0f43e952 + SB-B sa-1-96cdeb40 on asai/claude-haiku-5.5 max; SB-A sa-0-c6ef93b4 on asai/deepseek-v4.1-flash-1017 max. Luna not used.
- 2026-10-27 switch snapshot: user interruption stopped RV1/SB-A/SB-B. RV1 implementation and regression worktree retained; lane's last status file does not include the later 30/42 failure report, so this central record governs until the worker resumes. SB-A has an uncheckpointed `identity-coverage.md` in addition to SB-06/17/30/32 reports; `native-readiness.md` is absent. SB-B has partial untested SB-22 edits in `_tabs.sessions.tsx` and `022-ux-a11y.test.tsx`; its status file still ends after SB-12. Resume by inspecting diffs and continue the same worktrees; do not duplicate tasks.
