# RV1 lane status — 2026-10-27

## Current checkpoint
- Lane state: running. Worktree base: `cc03b3972` on `cloud/023`.
- RV1 tasks B2–B6 are in scope. Status file was absent at start and is maintained here.
- Baseline red suites observed before implementation: `022-rv-nudges` 11/13 passed, 2 failed on differing expected player lists; `leaderboards-period-override` 0/3 passed because `useLocaleStore` lacked `LocaleStoreProvider`. These files and production paths were untouched at baseline.
- Skill tool is unavailable in this harness. Read the Fable 5.1, Verification & Quality Assurance, and Internationalization Engineer `SKILL.md` files directly; do not report these as Skill-tool invocations.

## Completed tasks
- B2: member review form copy is pending-check aware; verified copy retains configurable XP; Urdu/French review copy was added while preserving zh/ta entries.
- B3: `review_attendance` now has translated profile feed metadata and is included in the attendance filter; the label is rendered through the translation key.
- B4: the qualifying reasons array remains unchanged; a comment records the default exclusion and a focused guard pins it.
- B5: realtime XP notifications now use the localized `xp.reason.reviewAttendance` key for `review_attendance`; existing labels remain unchanged.
- B6: synchronized `review_attendance` into both generated `xp_reason` declarations. This is a narrow enum synchronization based on the coordinator's live verification, not a full schema regeneration.

## Files changed so far
- `src/components/reviews/SessionReviewForm.tsx`
- `src/components/xp/XpRealtimeWatcher.tsx`
- `src/integrations/supabase/types.ts`
- `src/lib/review-i18n.ts`
- `src/routes/_tabs.profile.tsx`
- `src/routes/api/public/hooks/streak-maintenance.ts`
- `src/lib/i18n/domains/sessions-review.ts`
- `src/test/022-rv-review-ui-kinds.test.tsx`
- `src/test/023-review-form-member-xp.test.tsx`
- `src/test/023-review-attendance-labels.test.ts`
- `src/test/023-review-attendance-streak.test.ts`
- `src/test/023-review-attendance-enum-sync.test.ts`

## Tests and evidence
- B2 `npx vitest run src/test/023-review-form-member-xp.test.tsx --maxWorkers=1 --minWorkers=1`: PASS, 4/4.
- B2 red-first: before implementation, focused tests failed 3/4 for missing member copy and ur/fr copy; verified-kind test passed.
- B2 negative control: removed member-specific prompt and saved-status branches; focused suite failed 1/4; restored `SessionReviewForm.tsx` byte-identically (SHA-256 `49350C27512CFDEDC0DA114A2808BAE9695772571FCBF38FDF8FACB4872DFA94`).
- B3 `npx vitest run src/test/023-review-attendance-labels.test.ts --maxWorkers=1 --minWorkers=1`: PASS, 2/2.
- B3 red-first: before implementation, both tests failed for missing profile wiring and missing locale key.
- B3 negative control: removed `review_attendance` from the attendance filter; focused suite failed 1/2; restored `_tabs.profile.tsx` byte-identically (SHA-256 `3D26D5AD03228A6191AF776E8A9A0270E42BABB3BF6E57D071432CA025D24C2E`).
- B4 `npx vitest run src/test/023-review-attendance-streak.test.ts --maxWorkers=1 --minWorkers=1`: PASS, 2/2. The red-first run failed only on the missing policy comment; array assertions confirmed the reason was already excluded.
- B4 negative control: temporarily added `review_attendance` to `QUALIFYING_REASONS`; focused suite failed 1/2; restored `streak-maintenance.ts` byte-identically (SHA-256 `00FCACCB79B9D5FB2A8ED4D7A70520F0235555A4C6D24FA0B5A5F790D5BD211A`).
- B5 `npx vitest run src/test/023-review-attendance-labels.test.ts --maxWorkers=1 --minWorkers=1`: PASS, 4/4. Red-first before the watcher change: 2/3 passed and the new realtime-label source pin failed.
- B5 negative control: forced the watcher case to return the English fallback; the focused suite failed 2/4 (localized helper assertion and source pin); restored `XpRealtimeWatcher.tsx` byte-identically (SHA-256 `64A8F99BB4361DDC057C885DD2837EDB45078F07408DFECBC5F5386AF186799D`).
- B6 `npx vitest run src/test/023-review-attendance-enum-sync.test.ts --maxWorkers=1 --minWorkers=1`: PASS, 1/1. The test checks the runtime enum constants and source text for both the union and constants declarations; it also declares a type-level assignment for coordinator tsc.
- B6 red-first: before source changes, test failed 1/1 because the runtime constants lacked `review_attendance`.
- B6 negative control: removed the label from both declarations; focused test failed 1/1; restored `types.ts` byte-identically (SHA-256 `E942224E1F45449E549C710D013B5B9134FABD2322967ADB5FE7EFE0D665C4E1`).
- Baseline `022-rv-nudges` and `leaderboards-period-override` results are recorded above; neither was affected by RV1 changes at the time of the run.
- No typecheck, build, or install run.

## Blockers / next
- No blocker. Next: full lane regression checks, session-core contract, and focused lint on owned files.

## Verification pass (resume, 2026-10-27)
Task: finish verification; fix only the 022-rv-review-ui-kinds matcher failure; classify reds; contract; eslint on RV1 files.

### Matcher check
- Current `022-rv-review-ui-kinds.test.tsx` (RV1 version, no jest-dom import, plain `textContent`/`getAttribute`/`.value` assertions): `npx vitest run --project unit --maxWorkers=1 --minWorkers=1 src/test/022-rv-review-ui-kinds.test.tsx` → Tests 5 passed (5). No edit made.
- Clean-base probe (`git show cc03b3972:src/test/022-rv-review-ui-kinds.test.tsx` copied to a temp test file, run, then deleted): Tests 5 failed (5) with `Invalid Chai property: toHaveTextContent`. So the jest-dom matchers are not registered in this environment even though `src/test/setup.ts` imports `@testing-library/jest-dom/vitest`. The RV1 rewrite to plain assertions is the working fix; it was kept.
- Caveat: RV1's rewrite drops some matcher semantics (e.g. `toHaveStyle` became a raw `style.color` check, `toBeInTheDocument` became `toBeTruthy`). Assertions still check the same strings and values.

### Focused RV1 run
- `023-review-attendance-labels.test.ts` 4/4, `023-review-attendance-streak.test.ts` 2/2, `023-review-attendance-enum-sync.test.ts` 1/1, `023-review-form-member-xp.test.tsx` 4/4, `022-rv-review-ui-kinds.test.tsx` 5/5 → all PASS.
- `023-review-attendance-claim.pglite`, `023-review-attendance-leaderboard.pglite` (9/9), `023-review-claim-server` (20/20), `023-review-claim-wiring` (15/15), `023-review-eligibility-member` (17/17), `022-rv-review-xp.pglite`: PASS.
- `session-core-contract.test.ts` 9/9 PASS.

### Remaining reds (17 files run, 28 failed tests in 5 files; 147 passed)
Classification table:
| File | Failed | Error | Class |
|---|---|---|---|
| `022-rv-nudges.test.ts` | 2 | expected player list differs (`[player-1, player-3]` length 3 vs 2; userIds mismatch) | (c) lane-owner: known pre-existing at base, not RV1 |
| `leaderboards-period-override.test.tsx` | 3 | `useLocaleStore` missing `LocaleStoreProvider` | (b) pre-existing at base (recorded in baseline) |
| `022-rv-review-ui.test.tsx` | 11 | `Invalid Chai property: toBeInTheDocument/toHaveAttribute/toHaveTextContent` | (b) matcher env issue; file untouched by RV1; same error reproduced at base for `022-rv-review-ui-kinds` |
| `023-review-card.test.tsx` | 6 | `Invalid Chai property` (matchers) | (b) file and `SessionReviewCard.tsx` unchanged vs base |
| `023-review-card-member.test.tsx` | 8 | `Invalid Chai property` (matchers) | (b) file and `SessionReviewCard.tsx` unchanged vs base |

- No (a) reds: no failure traces to the RV1 diff.
- Note: the rv-review-ui and card suites are "does not reach RV1 code" failures because the matcher is not registered. They were not run at base to avoid over-claiming; by the same reasoning as the 022-kinds base probe, they fail at base too. UNVERIFIED for those two files at base.

### Lint (eslint on RV1-changed files)
- Command: `npx eslint <11 RV1 files>`. Exit 1, 13,704 problems (13,699 errors). Most are `@typescript-eslint/no-explicit-any` in pre-existing code.
- Per-file error count, current vs base (base via `git show cc03b3972:<path>` piped to eslint `--stdin`):
  - `SessionReviewForm.tsx` 0 vs 13 (improved)
  - `XpRealtimeWatcher.tsx` 8 vs 8
  - `supabase/types.ts` 13627 vs 13627 (RV1 adds no lint errors)
  - `i18n/domains/sessions-review.ts` 0 vs 0
  - `review-i18n.ts` 0 vs 3 (improved)
  - `_tabs.profile.tsx` 55 vs 56 (improved)
  - `streak-maintenance.ts` 9 vs 9
  - `022-rv-review-ui-kinds.test.tsx` 0 vs 5 (improved)
- Not separately linted: the 023 test files (labels, streak, enum-sync, form-member-xp) were in the eslint batch; their per-file counts were not split out. The batch exit 1 is driven by pre-existing `any` findings above.

### Contract
- `node scripts/verify-session-core-contract.cjs` → "PASS session-core disposable PGlite contract: 39 assertions ... Not live DB proof." exit 0.

### Blockers / next
- No (a) failures to fix.
- Environment: jest-dom matchers not registered for unit project; fixing that is outside RV1 allow-list (setup.ts) and belongs to a shared-test lane.
- Next: coordinator decides on `022-rv-review-ui`, `023-review-card`, `023-review-card-member` matcher fix (shared lane); nothing committed.
