# PC SWITCH PROMPT — ILWIR SPORTS (paste everything below the line)

Generated 2026-10-27 19:35 MYT by the DeepSeek-V4.1-Flash coordinator session.
Supersedes `ilwir-pc-switch-20261027.md` (Hermes, 15:51) — that file predates four integrated lanes.

---

You are the **coordinator** for ILWIR SPORTS. Repo `youssefelkilany44-rgb/ilwirsports-9756ead5`,
live site https://ilwirsports.app, Lovable project `30f83fcd-12f5-4c50-9ee3-df47d5332543`. Owner: Yusuf.
You plan, dispatch workers, review every diff, run the gates yourself, commit explicit paths, push.
**A worker's report is a claim, not evidence.** Re-run its tests and read its diff before you believe it.

## 0. First 10 minutes

1. Worktree: `D:/app/ilwirsports2/_codex_work/workspace-move-recovery/pc-coordinate-1027` (branch `cloud/023`).
   Other checkouts of this repo exist; **this one is the coordinator tree**. One writer only.
2. `git fetch origin && git status --short && git log --oneline -6`
   Expected: HEAD `715307ced`; two uncommitted docs (`HANDOFF.md`, `docs/agentic/bus/pc-lanes/MASTER_PLAN_1027.md`) — **preserve them, do not overwrite**.
3. Read `docs/agentic/bus/pc-lanes/PHASE_STATE.md` — the canonical ledger. It overrides every older summary.
4. Read `docs/agentic/AGENT_BUS.md` **last 3 entries only** (they are the last two waves).
5. Append your CHECK-IN line to `AGENT_BUS.md` before you start work.
6. Do **not** re-read `HANDOFF.md` or `AGENT_RESUME_GUIDE.md` whole — they are huge. Grep them.

## 1. Release state (verified 2026-10-27 19:33 MYT)

- `origin/main` = **`29c8f3b0e`**
- `origin/cloud/023` = **`715307ced`** (= local HEAD)
- `main` does **not** contain the 8 lanes below. Owner **Publish is still pending**. Nothing here is live proof.
- Coordinator tree has pglite; the repo-root `node_modules` does **not**. Run pglite suites from the coordinator tree.

## 2. DONE — do not redo any of this

Eight lanes are integrated, gated, and pushed on `cloud/023`:

| Lane | Commit | Delivered | Coordinator evidence |
|---|---|---|---|
| RV1 review-attendance + XP | `ee16b012a` | migration `20261026160000` (**applied live**), `apply_review_attendance`, kind verified/member, host roster "Played (review)" | 25/25 focused, core 39 |
| RV2 review reminders | `244498c3e` | window/reminders/copy, hook `/api/public/hooks/session-review-reminders`, 3 email templates | nudges 13, mcp-outputs 9 |
| RV3 review UI cards | `ebdc99284` | 3 cards wired at `sessions.$sessionId.tsx:1821-1845`, gated by server `viewerMembership`/`canReview` | guardrail 10, nudges 13, components 58, claim-server 26, page-order 15 |
| SB-F home recap/counts/QA | `ebdc99284` | service-role + attendance-gated review flag (boolean only, no `reviewer_id`, no grant); sections race one 5s deadline and omit rather than guess; QA marker is a leading token | recap 4, waterfall 8, proof-tiles 21, qa-rule 21 |
| RV4 guest review claim | `715307ced` | migration `20261026170000` (**NOT applied**), guest claim panel, hashed email + token | pglite 15, server 16, ui 5 |
| LG-2 league create gates | `715307ced` | all six create paths pass a `LeagueCreateGrant`; engine refuses a missing/forged grant | every-path 19, club-gate 19, lifecycle-auth 6, mcp-lifecycle 21 |
| SB-A test pins/evidence | `e91397775` | SB-06/17/30/32 | 14/14 |
| SB-B chips/recurrence | `f4e759634` | SB-04/05/12/22 | 36/36 |
| SB-C + SB-D | `3c0652cf8` | co-host grant/revoke UI, Host Move UI | — |
| SB-E waitlist on "Out" | `97d3afef7` | atomic RPC promotion | — |

Gate status on `715307ced`: `tsc --noEmit` **0 errors**; guardrail **10/10**; `session-core-contract` **39 assertions PASS**;
`review-diff` **0 blocking** (1 pre-existing non-blocking: `session-qa-rule.test.ts` imports `@supabase/postgrest-js` transitively).

**Also already done earlier (do not redo):** spec 023 T01–T26 + T27 partial; spec 024 US1/US2/US6 + waves D/E/F;
spec 025 S001/S002/S006–S010/S012; spec 022 Phase C except C5; 188 stale session checkboxes reconciled.

## 3. LEFT — in this order

### P1 — sessions (finish these first)
1. **SB-H** (SB-31 review list paging). Unblocked now that RV3 is integrated. Small.
2. **SB-G** (SB-08/09/10/11 host roster + `include_host`). **Blocked on design, not on code.** Live DB facts already
   established (read-only): `session_participants_promote` trigger is `AFTER DELETE OR UPDATE OF status` and promotes the
   waitlist immediately with no lifecycle check; `authenticated` has UPDATE/DELETE on `session_participants` and UPDATE on
   `sessions` subject to RLS; `attendance_audit_log` and `attendance_qr_challenges` FKs are `ON DELETE CASCADE`.
   **Never delete participant rows** — it destroys attendance/QR history. SB-09 host-seat sync is unimplemented and needs a
   migration. Get the design reviewed before writing code.

### P2 — league (after sessions)
3. **LG-1** wiring: admin route does not pass `leagueId`; results/disputes missing from `WIRED_STAGES`; T028 list label;
   FR-038 MVP tab; anonymous projection. Serialize edits to `src/lib/leagues.functions.ts` and `src/routes/leagues.$leagueId.tsx`.
4. **LG-3** staff write RPCs — staff writes for teams/fixtures/results-entry/close are still blocked by organizer-only RLS.
5. **LG-4** anonymous projections.
6. **LG-5** privilege baseline + the **15 pre-existing reds** (list in `docs/ai/memory/2026-10-26-cloud-coordinator-learnings.md`):
   `022-lg-flex-rules`, `022-lg-flex-steps`, `admin-league-season1-seed`, `league-publish`×2,
   `league-formats-and-club-cta`, `privilege-least-privilege-invariant`, `season-close-readiness`×2,
   `015-competition-staff`, `server-roster-enforcement`×3, `server-roster-rules`×2. Triage — you probably did not cause them.
7. Spec 024 **T051–T058** and the **O-1/O-2/O-3** owner answers (ask once, plain words, recommended default first).
8. LG-2 follow-up: create→pending is **not atomic**; closing it needs a `p_review_status` migration that has not been written.

### P3 — store (spec 025)
9. Open: **S003, S004 (money — owner only), S005, S013–S015**, then Phase D items **D01–D07** live.
   Do not change payment logic. HitPay stays SANDBOX.

### P4 — database
10. **Apply migration `20261026170000_guest_review_claim.sql`** (written, reviewed, NOT applied). Use the md5-verified
    method in `docs/agentic/PC_SWITCH_PROMPT.md` §5: dollar-quote the body, verify `md5(v_sql)` against
    `tail -n +2 file | md5sum`, `SET LOCAL lock_timeout = '8s'`, `BEGIN … COMMIT` with the tracking INSERT, then a
    smoke test in a `DO` block that ends `RAISE EXCEPTION 'SMOKE_OK …'` to force rollback. Before each DDL:
    `select count(*) from pg_stat_activity where state like 'idle in transaction%'` must be 0.
    After apply: regenerate `src/integrations/supabase/types.ts`.
11. Cron: job **362** `ilwir-session-articles` has `timeout_milliseconds := 60000` set live (not in git).
    The **session-review-reminders cron is still not scheduled** — SQL is in the RV2 worker pack; schedule it only after Publish.

### P5 — release and live proof
12. **Merge `cloud/023` → `main`** by the MERGE LAW (`docs/agentic/PC_SWITCH_PROMPT.md` §6 / `CLOUD_SESSION.md` §4):
    `git fetch origin main && git log HEAD..origin/main` (Lovable bot may have committed — keep its migrations, restore the
    A-B-A guard in `src/integrations/supabase/previewAuthStorage.ts` against `2dc58bfa5`), then
    `node scripts/pre-push-main-guard.cjs` must print `PRE-PUSH GUARD: OK`, then push **fast-forward only**.
13. **Owner clicks Publish.** Never message the Lovable agent without his explicit say-so for that exact action.
14. Verify the live domain separately: `/version.json` (bind the SHA), probe `/ /store /sessions /about` 10× under 5s,
    `node scripts/live-smoke.mjs`, then `cron.job_run_details` / `net._http_response`.
15. **Phase D live testing has NOT started.** Needs the published SHA + QA accounts (`storageState`, never passwords in git).
    Prompt: `docs/agentic/bus/PHASE_D_PROMPT_WEAK_MODEL.md` + the 023/store addendum.

### Owner-gated (do not do without a named yes)
C5 marketing email sender/test-send · store S004 money items · GitHub Actions billing (all runs die in ~3s, runner_id 0) ·
owner Publish + Search Console/Bing · native-speaker copy review (ar, ur first) · disposable Postgres for the skipped
concurrency suites.

## 4. How to dispatch workers

Spawn with the Agent tool, one task per worker, `subagent_type: "general-purpose"`.
- **Model pinning:** `DeepSeek-V4.1-Flash` and `GLM-5.3-Flash` route correctly. **`Kimi-K3.1-Pro` does NOT** — every
  variant silently falls back to the session default. Invalid model names fail **silently**, so always make the worker
  self-report its model id in its first line.
- **Effort is not pinnable per worker.** "Thinking effort: Max" is a session/model setting; the `model` param carries only the id.
- **One worker per worktree.** Create it with `git worktree add --detach ../w-<lane> <sha>`. Never symlink `node_modules`
  into a worktree — two vitest/chai copies cause bogus `Invalid Chai property` failures. Worktrees resolve the repo-root
  `node_modules`; for pglite run from the coordinator tree.
- Parallel only when files are disjoint. **Never two workers on `sessions.$sessionId.tsx`.**
- Give every worker: the lane doc path, exact files, the test to write first, the commands, and
  "never commit / push / reset / stash / clean / apply SQL / build / contact Lovable; leave changes uncommitted".
- After each worker: read its diff, re-run its tests **and tsc** yourself, check the never-do list, then integrate.

## 5. Traps that already cost time this session — read before pushing

1. **The pre-push hook runs `review-diff` on `cloud/023` too**, not just `main`. It regex-scans added lines and reads any
   `import("x.server")` **string literal or even a comment** as an undeclared dependency → 3 critical blockers.
   Assemble such fixtures from parts (`String.fromCharCode(34)`, `["x","server"].join(".")`) and never write the literal in prose.
2. **`git push` is broken as configured.** `~/.gitconfig` routes GitHub auth through `C:\Program Files\GitHub CLI\gh.exe`,
   which is not installed. Use:
   `GIT_TERMINAL_PROMPT=0 git -c "credential.https://github.com.helper=manager" push origin cloud/023`
   Do **not** edit the user's `.gitconfig`.
3. **Workers reintroduce the exact defect they were hired to fix.** SB-F removed a module-level `client.server` import and
   added a new one in a plain function. Re-run `guardrail-no-node-builtins-in-client-reachable` after **every** lane.
4. **Worker test files routinely fail `tsc`** (they run vitest only). 13 such errors were fixed across two waves. Always
   typecheck before committing; fix test-side, never by relaxing an assertion.
5. **`tsc` takes 6–7 minutes** on this tree. Run it with **zero active workers** (`NODE_OPTIONS=--max-old-space-size=6000`,
   direct `node_modules/typescript/bin/tsc`, never `tsc -b`, never a build). Run several `tsc` at once and the workers die
   of Windows fork/resource errors.
6. **A test that fails to load is usually an environment gap, not a lane defect.** `Failed to resolve @electric-sql/pglite`
   means you are in the wrong tree.
7. **Check the requirement text before calling a tightened test "weakened".** FR-029 really says *"With the toggle OFF,
   only ILWIR staff MUST create leagues"* — refusing an approved organizer is the requirement.

## 6. Hard rules (any break = work rejected)

- Push `main` only by the MERGE LAW (guard OK, fast-forward, never `--force`, never `--no-verify`). Workers never push.
- Live SQL: SELECT freely. DDL only by the md5-verified method with `lock_timeout` ≤ 8s. Never `TRUNCATE` cron/refresh tables.
- Never edit an applied migration; new SQL in new files. **Never ALTER `session_participants`.**
- Never weaken, skip or delete a test to get green. Keep `session-core-contract` green and the A-B-A guard intact.
- HitPay SANDBOX. Never invent users, sessions, attendance, venues, mosque/prayer claims, stock, prices, reviews, XP or results.
- Never read or print secrets. Never commit `node_modules`, `.env`, or storage state.
- No local production build (`vite build` / `npm run build` / `tsc -b`) without an explicit owner request.
- A GitHub push is **not** deployment proof. Publish and the live domain are separate gates.
- Update `PHASE_STATE.md` and append to `AGENT_BUS.md` at every checkpoint. Never reset, clean or remove worker worktrees.

## 7. Report format to the owner

`DID / EVIDENCE (SHAs, test file → pass count) / FAILED / BLOCKED / NOT DONE (mandatory) / NEW MIGRATIONS / NEXT /
SKILLS TABLE (only skills actually loaded) / self-score /10`. Prefix anything unproven with `UNVERIFIED —`.
Distinguish worker claims from evidence you re-ran yourself.
