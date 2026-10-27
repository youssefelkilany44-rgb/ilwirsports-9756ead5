# SB-F repair checkpoint — CODE_READY FOR REVIEW; NOT INTEGRATED

## 2026-10-27 parity continuation (supersedes historical reports below)

- SOURCE: shared case-sensitive regex uses explicit ASCII word membership and letter case, and the ECMAScript trim whitespace set, instead of PostgreSQL locale-sensitive `\\y`/`imatch`. Any `[qa]` anywhere remains QA as in the former recap implementation; this intentionally broadens the old Home/cleanup anchored behaviour. Flags remain handled by row helper. Home uses PostgREST `match`; no migration.
- TESTED_LOCAL: `NODE_PATH=D:/app/ilwirsports2/_codex_work/workspace-move-recovery/phase-c-release/node_modules node src/test/session-qa-pglite.cjs` exit 0: 43 independently expected JS/PostgreSQL classifications including all trim codepoints, Unicode adjacent to boundaries, negatives, and 1 deliberately broken-SQL-rule negative control. The new test failed before the fix (SQL classification); uses Node 24 TS stripping and locally installed PGlite, no live DB. This covers vectors, not all possible PostgreSQL collations or PostgREST transport.
- TESTED_LOCAL: `npx --no-install vitest run --project unit --minWorkers=1 --maxWorkers=1 src/test/session-qa-rule.test.ts src/test/home-proof-tiles-real-counts.test.ts src/test/home-post-session-recap.test.tsx src/test/home-feed-waterfall.test.ts src/test/session-core-contract.test.ts src/test/022-rv-recap-sitemap.test.ts src/test/022-rv-auto-recap.test.ts src/test/022-mcp-qa-cleanup.test.ts src/test/022-c-qa-cleanup-and-signing.test.ts src/test/guardrail-no-node-builtins-in-client-reachable.test.ts src/test/guardrail-label-data-wiring.test.ts` exit 0: 11 files / 102 tests; guardrail warns of 68 known pre-existing offenders. New mock-based second-page test exercises 1001 eligible rows and negative controls excluding joined/no check-in; test data only. Previous core PGlite contract 39 assertions exit 0, git diff --check exit 0.
- LINT: `eslint --fix` scoped files exits 1 on existing `no-explicit-any` and warnings; clean HEAD vs current with prettier disabled (stdin line-ending artifact): home-feed 13→13 errors, home.functions 52→48 errors / 7→7 warnings, home-proof 14→9, waterfall 0→0, new QA module/test 0. Diagnostics on added home.functions lines are relocated pre-existing any expressions (including countMvpPlayers signature and reformatted feed code); new pagination any occurrences were removed. Baseline and current raw eslint still have formatting/baseline debt; do not claim lint clean.
- UNVERIFIED — live PostgreSQL/PostgREST/RLS and encoded regex transport, other database collations, concurrent writes during offset pagination, 375px UI, tsc/build/E2E and deployment. Recap requires `attended_at` as well as attended status (stricter than literal SB-13); coordinator must decide policy. MVP paging is not snapshot-isolated and exact SQL distinct count is not implemented. No tsc, build, E2E, live SQL, install, migration, commit, push, or Lovable action.
- NEXT: coordinator review exact retained diff, rerun tests, decide attendance policy, prove PostgREST and target collation after authorization, and own typecheck/integration. Files include `src/lib/session-qa.ts`, `src/test/session-qa-pglite.cjs`, the lane Home/recap/admin files and tests, `HANDOFF.md`, and this status.

# Previous checkpoint (historical)

## 2026-10-27 latest continuation (supersedes historical reports below)

- SOURCE: repaired fixture `.limit`; it now applies limits to parent rows and no longer pretends embedded order sorts parents. `getLatestPostSessionRecap` pages viewer QR-attended participant rows in parent-ID order and sorts qualifying joined session objects by end time; joined-only rows are excluded, cancelled excluded, and ended non-completed sessions may qualify. Host/reviewed attendee no longer gets a write-review CTA. RT-07 source pin scans entire `getHomeFeed` body for the exact participant `select("session_id")` follow-up; an in-memory injected duplicate causes its same assertion to throw. This is a narrow source-shape control, not all conceivable equivalent query shapes.
- TESTED_LOCAL: exact `npx --no-install vitest run --project unit --minWorkers=1 --maxWorkers=1 src/test/session-qa-rule.test.ts src/test/home-proof-tiles-real-counts.test.ts src/test/home-post-session-recap.test.tsx src/test/home-feed-waterfall.test.ts src/test/session-core-contract.test.ts src/test/022-rv-recap-sitemap.test.ts src/test/022-rv-auto-recap.test.ts src/test/022-mcp-qa-cleanup.test.ts src/test/022-c-qa-cleanup-and-signing.test.ts` exit 0, 9 files / 83 tests. CTA tests were red before fix: 2 failed / 2 passed. Recap latest-order fixture red before fix: 1 failed / 12 passed. RT-07 negative control is in-memory, no source mutation or byte-restore claim. Session-core PGlite verifier exit 0 / 39 assertions. `git diff --check` exit 0.
- BLOCKED / NOT READY: real local PGlite SQL comparison proved JS and PostgreSQL regex differ: `éprobe`, `probeé`, `猫qa-test`, and NBSP + `[QA] x` classify JS=true / PG=false. Therefore Home exact-count QA filter can count QA titles; the mock's JS substitution is NOT database parity. Script `C:/Users/joo/AppData/Local/hermes/cache/scratch/sbf-parity.cjs` uses a copy of the two expressions; rerun with NODE_PATH=phase-c-release/node_modules. No live SQL run. Resolve shared rule for Unicode, locales and whitespace and add true database differential test before integration.
- Lint baseline measured via `git show HEAD:<file> | npx --no-install eslint --stdin --stdin-filename <file> --format json`: home.functions 67 errors/7 warnings base vs 53/7 current; home-proof test 22/0 base vs 33/0 current; home-feed 14/0 base vs 19/0 current; waterfall 3/0 base vs 2/0 current. Counts alone do not establish individual diagnostic provenance; new debt remains. New card and QA module 0/0. Last current lint exit 1 on six files.
- UNVERIFIED: paging under concurrent writes (both recap and MVP); database/RLS, PostgREST embedded filtering, 375px UI and deployed behavior. Recap selection now requires non-null attended_at in addition to attended status, stricter than literal backlog; verify intended policy. Extra attendance paging may increase latency. Host query starts when awaited, not in parallel with attendance. No tsc, build, E2E, live SQL, install, commit, push or Lovable action.
- NEXT: fix SQL/JS rule parity using real PostgreSQL test vectors (including Unicode), address added lint and add pagination/error/selection/eligibility negative controls, then rerun focused/guard suites. Coordinator must review before integration.


Prior status below is historical, not final-source evidence. Restored explicit QA flags and repaired interrupted undefined time variables, incomplete callback, candidate types and recap return type. Installed postgrest-js explicitly supports `imatch`; SQL/JS Unicode and locale parity NOT proven (JS substitution is not a PostgreSQL test). Embedded-session foreign order with root limit does not select latest parent; joined candidates contradict the backlog's attended-only wording, and status=completed may exclude other ended sessions. Review CTA currently ignores alreadyReviewed/host role. MVP offset pagination is non-snapshot and can miscount under concurrent writes. The narrowed RT-07 source pin does not catch duplicate follow-up outside its slice.

Focused run `npx --no-install vitest run --project unit --minWorkers=1 --maxWorkers=1 src/test/session-qa-rule.test.ts src/test/home-proof-tiles-real-counts.test.ts src/test/home-post-session-recap.test.tsx src/test/home-feed-waterfall.test.ts src/test/session-core-contract.test.ts`: exit 1, 38 passed, 4 failed, all fixture `.limit is not a function`. First run with only maxWorkers failed before tests (min/max conflict). Session-core verifier with NODE_PATH phase-c-release/node_modules: exit 0, 39 assertions. ESLint on six relevant files: exit 1, 81 errors/7 warnings including retained additions; no baseline comparison in this repair. No negative control performed in this repair. No tsc/build/live SQL/commit/push. UNVERIFIED — route UX, RLS/runtime, PostgreSQL parity and concurrency.

Next: repair query semantics and mock without weakening RT-07, add behavior/negative controls, remove added lint errors, rerun focused suite; coordinator must not integrate current tree.

# SB-F status — Home recap, counts and shared QA rule

Worktree: `D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-sb-f-1027` (base `529e04f18`).

# SB-F status — final (superseded interim checkpoints)

Full report below replaces the interim task checkpoints. Worktree: `D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-sb-f-1027` (base `529e04f18`, not committed). Env: no `node_modules` in this worktree; vitest 2.1.9 run via `npx --no-install`; no install, symlink or copy.

## SB-24 — one QA rule
- Files: NEW `src/lib/session-qa.ts`; EDIT `src/lib/recap-auto.server.ts`, `src/lib/session-article/automation.server.ts`, `src/lib/mcp/tools/admin-qa-data-cleanup.ts`.
- Red-first: `src/test/session-qa-rule.test.ts` written before the module existed.
- Green: `Tests 12 passed (12)`.
- Negative control: `isQaSessionTitle` body → `return false;` → `Tests 6 failed | 6 passed (12)`; restored, `cmp` identical.
- Regression green: `022-rv-recap-sitemap` (3), `022-rv-auto-recap` (8), `022-mcp-qa-cleanup` (6), `022-c-qa-cleanup-and-signing` (22).

## SB-25 — Home counts above 1000 rows
- Files: EDIT `src/lib/home.functions.ts` (`countHostedSessions` head+exact count with `imatch` QA filter; `distinctPlayerIds` head count then paged `range()`); EDIT `src/test/home-proof-tiles-real-counts.test.ts` (fixture emulates 1000-row cap, `range`, `imatch`, `order`, `limit`; 1500-row hosted and MVP tests).
- Red-first: 1500-row test added against the old 1000-cap `readEveryRow`.
- Green: `Tests 13 passed (13)`.
- Negative control: old truncated `countHostedSessions` → `Tests 2 failed | 11 passed (13)`; restored from backup, `cmp` identical.
- Risk: MVP count is a distinct union over two tables computed in JS after paged reads, not an exact SQL count. An RPC needs owner approval.
- UNVERIFIED — PostgREST `imatch` and `\y` semantics not run against a live DB.

## SB-13 — Post-session recap card on Home
- Files: NEW `src/components/sessions/PostSessionRecapCard.tsx`, `src/lib/i18n/domains/sessions-recap-card.ts` (7 locales, registered in `src/lib/i18n-domain-resources.ts`), `src/test/home-post-session-recap.test.tsx`; EDIT `src/lib/home-feed.ts`, `src/lib/home.functions.ts` (`getLatestPostSessionRecap`: viewer hosted or attended, completed, 14-day window, QA excluded, latest by `end_at`; last entry of the `Promise.allSettled` batch so tuple indexes stay put), `src/routes/_tabs.index.tsx` (one mount; renders nothing when null).
- Red-first: component test failed on module resolution before the component existed.
- Green: `Tests 2 passed (2)`. Viewer-scope query covered in `home-proof-tiles-real-counts.test.ts`.
- Negative control: `if (!session) return null;` removed → `Tests 1 failed | 1 passed (2)`; restored, `cmp` identical.
- Anchors (no router in unit env) to `/session/<slug>/review` or `/sessions/<id>/review`, and `/sessions/<id>/recap`. Both routes exist.
- UNVERIFIED — rendered DOM at 375px and fold position not measured in a browser.

## Out-of-allow-list change (flag to coordinator)
- `src/test/home-feed-waterfall.test.ts` (RT-07): the "exactly one `session_participants` request" pin counted the new recap read. Narrowed to the `participantCountsQ` block only; still rejects a duplicate follow-up.

## Checks
- Focused: `Test Files 16 passed | 1 skipped (17)`, `Tests 142 passed | 10 skipped (152)`. Skipped file is pre-existing.
- CONTRACT: `NODE_PATH=…/phase-c-release/node_modules node scripts/verify-session-core-contract.cjs` → `PASS … 39 assertions`. Not live DB proof.
- `session-core-contract.test.ts` and `guardrail-*` green (in focused set). i18n domain structure (10) and coverage (4) green.
- `git diff --check` clean.
- ESLint: `--fix` on new files only. Touched existing files keep pre-existing lint debt (HEAD: `home.functions.ts` 74, `home-proof-tiles-real-counts.test.ts` 22, `home-feed.ts` 14). My additions raise `no-explicit-any` counts. UNVERIFIED — not cleared, out of lane.
- Did NOT run tsc, vite build or E2E (coordinator rule).

## Not done / blocked
- Live PostgREST `imatch` / `\y`: BLOCKED on disposable DB. UNVERIFIED.
- 375px browser DOM of the Home card: NOT DONE.
- Exact SQL MVP distinct count: NOT DONE; needs owner-approved RPC.
- `is_qa` / `qa` flags: no such columns in `types.ts` or migrations. UNVERIFIED that any table carries them.
- No route added; no migration written.

## Next
- Coordinator: `tsc -p tsconfig.json`; review `home.functions.ts` (+188/−61) and the RT-07 narrowing; decide on the MVP RPC.
