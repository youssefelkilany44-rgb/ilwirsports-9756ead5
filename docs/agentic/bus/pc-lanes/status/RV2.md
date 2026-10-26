# RV2 — Review reminders server pipeline: leftovers

Worker lane: RV2. Worktree `D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-rv2-1027`,
detached at `366862630`. Worker never commits. Coordinator owns review, route regen and cron SQL.

Read before starting: `docs/agentic/bus/pc-lanes/PHASE_STATE.md` (canonical ledger) and
`docs/agentic/bus/pc-lanes/RV2.md` (lane prompt), plus `AGENTS.md`.

---

## Task 1 — `requestSessionReviewNudgesForHost` eligibility (022-rv-nudges 13/13)

**Status:** DONE.

**Files**
- `src/lib/session-reviews.nudges.server.ts`

**Change**
- Roster select now reads `user_id,status,attended_at,moderation_status`.
- Eligible = `status === "joined"` OR (`status === "attended"` AND `attended_at`), and
  `(moderation_status ?? "active") === "active"`, host excluded, already-reviewed excluded.
  Same one-push cap, same stable key `session_review_nudge:<session>` plus the legacy `:1`/`:2`
  keys, same window bound (`review_window_closed`).
- Added `ParticipantNudgeRow` so the row projection is typed instead of inline.

**Red-first proof** (before the fix, base `366862630`):
`npx vitest run --project unit --minWorkers=1 --maxWorkers=1 src/test/022-rv-nudges.test.ts`
→ `Tests 2 failed | 11 passed (13)`, both failures the player-list length
(`[player-1, player-3]` vs expected 2 recipients + `player-no-show`).

**Green** (after the fix, same command) → `Tests 13 passed (13)`.

**Negative controls** (mutate source, run, restore byte-identical):
| id | mutation | result |
|---|---|---|
| NC1 | drop the `joined` branch (old attended-only rule) | `Tests 2 failed` |
| NC2 | ignore `moderation_status` | `Tests 5 failed` |

Restore md5 `4659fea7a48c1dd16ca7de02d6494aa7`, `identical: true` for both.

---

## Task 2 — MCP review outputs (023-review-mcp-outputs 9/9)

**Status:** DONE.

**Files**
- `src/lib/mcp/tools/get-session-review-link.ts`
- `src/lib/mcp/tools/host-request-reviews.ts`

**Change**
- Both tools select `id,title,slug,host_id,end_at,status`.
- The window comes from the shared `reviewWindowFor()` in `src/lib/session-review/window.ts`,
  not a second hand-rolled rule. A session with no `end_at` reports `open` (there is no window
  to be "not open" in) and the review RPC keeps enforcing the real rule.
- `get_session_review_link`: `review_status` `not_open | open | closed | cancelled`,
  `review_url`/`whatsapp_text` null unless open, `reviews_open_at` + `reviews_open_label`
  (`formatMytLabel`), and a `message` that names the label and says "when the session ends".
  `whatsapp_text` now comes from `buildReviewWhatsAppMessage` (title + link + XP, one line).
- `host_request_reviews`: before the end returns `ok:false reason:"reviews_not_open_yet"` with
  the open label and "link will be available then", **without** calling the nudge. Closed →
  `errorResult code review_window_closed` without nudging. Cancelled → `review_unavailable`.
  Open → nudge, then `title`, `review_status:"open"`, `review_url`, `whatsapp_text`,
  `whatsapp_url`, plus the existing article fields. Authorization unchanged (host-only,
  `forbidden` for anyone else). No new tools, registry count untouched.
- Copy fix: both descriptions claimed "at most two reminders"; the cap has always been one.

**Red-first proof** (base): `Tests 7 failed | 2 passed (9)` in `023-review-mcp-outputs.test.ts`
(missing `review_status`/`title`, no pre-session branch, no closed error, cancelled not reported).

**Green:** `Tests 9 passed (9)`, and `022-rv-review-link` 7/7, `023-mcp-review-links` 5/5,
`022-rv-mcp-content` 7/7, `023-mcp-session-article` 26/26 stay green.

**Negative controls**
| id | mutation | result |
|---|---|---|
| NC3 | always report the window `open` (pre-session link leaks) | `Tests 3 failed` |
| NC4 | ignore `status` (cancelled session reported open) | `Tests 1 failed` |

Restore md5 `5eeeb87c34d98e5c59d823c2dbb03f18`, `identical: true` for both.

---

## Task 3 — `TRANSACTIONAL_TEMPLATES` registration

**Status:** DONE.

**Files**
- `src/lib/email/router.ts`

Added `session-review-host`, `session-review-player`, `session-review-headsup` to
`TRANSACTIONAL_TEMPLATES` with a comment naming the sender. Before this, `categoryFor()` fell
through to its "unknown template" branch and logged a warning on every reminder email.
`email-single-domain-guard` and `w3-clubs-email-fail-closed` stay green.

**Negative control:** covered indirectly — no test pins the registry set membership; the
observable effect is the removed console warning. UNVERIFIED as a red-first pin.

---

## Task 4 — the negative controls that had never been run

**Status:** DONE (14 controls + 1 new pinning test).

| id | behaviour | mutation | result |
|---|---|---|---|
| NC5 | quiet hours (planner) | plan anyway while quiet | `Tests 1 failed` |
| NC6 | quiet hours (runner) | never compute quiet hours from prefs | `Tests 1 failed` |
| NC7 | cancelled/QA exclusion | plan for cancelled and `[QA]` | `Tests 2 failed` |
| NC8 | 50% follow-up | send follow-up even at half reviewed | `Tests 1 failed` |
| NC9 | dedupe (planner) | ignore recorded dedupe keys | `Tests 1 failed` |
| NC10 | 25-session cap | read one session past the cap | `Tests 1 failed` |
| NC11 | counts-only response | leak a title in the hook body | `Tests 1 failed` |
| NC12 | email failure isolation | let one provider throw kill the batch | `Tests 1 failed` |
| NC13 | dedupe as `idempotencyKey` | send a different key to the provider | `Tests 1 failed` |
| NC14 | runner claim guard | send even when the claim recorded nothing | **`Tests 16 passed` — control did not bite** |

Every restore was byte-identical (`identical: true` in the harness output, md5 per file recorded
below).

**NC14 finding.** The hook suite's `notifyUsers` fake always records the claim, and the planner
already drops keys that are on record, so deleting `if (claim.history < 1) return;` from
`reminders.server.ts` left all 16 hook tests green. The guard is real but was unpinned. Added
`src/test/023-review-reminders-claim.test.ts`: a claim that returns `history: 0` (the
preference-suppression path the planner cannot see) must produce no `create_notification` row
and no email, and must count `skipped: 1`, not a failure. Red-first: with the guard removed the
new test fails (`expected 1 to be +0`); restored, `Tests 1 passed (1)`.

**Gate runs**

| gate | command | result |
|---|---|---|
| guardrails | `npx vitest run --project unit --minWorkers=1 --maxWorkers=1 src/test/guardrail-*.test.ts` | 32 passed |
| session core contract (SQL) | `NODE_PATH=../w-rv1-1027/node_modules node scripts/verify-session-core-contract.cjs` | `PASS … 39 assertions` |
| session core contract (source) | `… src/test/session-core-contract.test.ts` | 9 passed |
| hook routes registered | `… src/test/api-hook-routes-registered.test.ts` | 25 passed |
| push gate r2 | `… src/test/push-gate-r2-server-routes.test.ts` | 5 passed |

Note on the SQL harness: this worktree has no `node_modules/@electric-sql/pglite`, so the script
was run with `NODE_PATH` pointing at another worktree's installed copy (first
`pc-coordinate-1027`, then `w-rv1-1027` after the former's `node_modules` vanished mid-session).
Nothing was installed and no live database was contacted.

## Lint note

`npx eslint --fix` on the five changed source files leaves two `@typescript-eslint/no-explicit-any`
errors in `session-reviews.nudges.server.ts` (lines 4 and 54) and two `no-restricted-syntax` warnings
in `email/router.ts`. Both are **pre-existing on base `366862630`** — verified by piping the base
blob through `eslint --stdin --stdin-filename` (2 `any` errors there too, same lines). The four other
changed files went from 5/10/7/3 errors on base to 0. The new test file carries 16 `any` errors of
the same kind every sibling suite in `src/test` already has (`023-review-reminders-hook.test.ts`
has 26), because the fake Supabase builder cannot be typed without the generated Database type.
No lint config was changed and no rule was disabled.

---

## Task 5 — humanizer / no-ai-slop pass

**Status:** DONE, small.

Loaded `humanizer` and `no-ai-slop` and read the three email bodies plus `copy.ts` against them.
The copy was already clean: no em dashes, no emoji, no banned vocabulary, no binary contrasts, no
throat-clearing. Two real fixes:
- `copy.ts` `host_headsup`: "Reviews count them as played and earn attendance XP, and real
  reviews fill in the session story page" → "Reviewing counts them as played and earns attendance
  XP, and the reviews fill in the session story page". The subject of "count" was ambiguous and
  "real reviews" implied some reviews are not real.
- `host-request-reviews.ts` description: replaced the em dash with a colon and dropped the false
  "two reminders" claim.

---

## Files touched (absolute)

- `D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-rv2-1027/src/lib/session-reviews.nudges.server.ts`
- `D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-rv2-1027/src/lib/mcp/tools/get-session-review-link.ts`
- `D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-rv2-1027/src/lib/mcp/tools/host-request-reviews.ts`
- `D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-rv2-1027/src/lib/email/router.ts`
- `D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-rv2-1027/src/lib/session-review/copy.ts`
- `D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-rv2-1027/src/test/023-review-reminders-claim.test.ts` (new)

No test that was red on purpose was edited. No SQL, no cron, no commit, no install.

## Restore hashes

```
4659fea7a48c1dd16ca7de02d6494aa7  src/lib/session-reviews.nudges.server.ts
a96e25574fcf27d13be570366bf39c6c  src/lib/session-review/reminders.ts
1380dd222e7bf91d3fbe8caf177539de  src/lib/session-review/reminders.server.ts
44d6f8d83e9a8c83ab5ed9f0ef752d5c  src/routes/api/public/hooks/session-review-reminders.ts
5eeeb87c34d98e5c59d823c2dbb03f18  src/lib/mcp/tools/get-session-review-link.ts
```

## Blockers

None.

## Next (coordinator)

1. `node scripts/regen-route-tree.mjs .` — no new route files were added, so this should be a no-op,
   but the lane prompt lists it as a coordinator step.
2. Cron SQL: **not written.** The lane prompt's "Cron SQL" paragraph describes the schedule but the
   task list never says to create the migration file, so it is left for the coordinator per the
   dispatch rule. The SQL to apply is in `RV2.md` §Cron SQL (`*/10 * * * *`,
   `timeout_milliseconds := 60000`, unschedule an existing job of that name first).
3. `tsc` and any build remain coordinator-only. Not run here.
4. Re-run the two target suites after integration; both are green at this worktree state.
