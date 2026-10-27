# MASTER DISPATCH PLAN — 2026-10-27 (PC coordinator)

Read-only planning pass at `cloud/023` HEAD `366862630`. Supersedes the ad-hoc "next lane" lines in  
`pc-lanes/PHASE_STATE.md:22-40` for **ordering only**; the ledger stays authoritative for **status**.  
Owner order is binding: sessions first → league → store → Phase D live (`PC_SWITCH_PROMPT.md:51-56`).

Hard constraints for every wave (do not re-derive):

- Max **3** workers. No coordinator `tsc` while any worker is alive; max 2 workers while vitest runs  
  (`pc-lanes/PHASE_STATE.md:74`). Workers never commit/push/apply SQL/build/contact Lovable (`:15`).
- One writer per file. Allow-lists below are the contract; a lane that needs a file outside its list stops and reports.
- Nothing is "done" on a worker report: coordinator reviews the diff, re-runs the named tests, commits explicit paths  
  (`:16`, `README.md:10`).

---

## 1. PHASE POSITION — spec 022

| Item                                                 | State                                                                                                                                              | Citation                                                     |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Phase ledger headline                                | `phase = B` — **historical snapshot**, explicitly not to be restarted                                                                              | `bus/PHASE_STATE.md:1`, `:12`                                |
| Spec 022 Phase C                                     | **closed except C5 marketing email**                                                                                                               | `PC_SWITCH_PROMPT.md:36`                                     |
| C5 remainder                                         | messaging/campaigns → staff remove-kick → reschedule UI+MCP → Staff Lens → admin league flow → MCP always-online → C3-B/C → C3-E1                  | `bus/PHASE_C5_FINISH_BRIEF.md:21-48`                         |
| C5 as a task row                                     | `T27` is the **only unchecked box in spec 023**                                                                                                    | `specs/023…/tasks.md:201`                                    |
| T27 actual progress                                  | consent + signed unsubscribe + List-Unsubscribe shipped (`T27b` DONE); **sender, ledger writes, footer link, test-send NOT built**                 | `specs/023…/PROGRESS.md:185`, `:199`                         |
| Migrations 140000/140100/140150/140200/140300/160000 | **APPLIED live**, md5-verified, tracked — do not reapply                                                                                           | `PC_SWITCH_PROMPT.md:29`, `OWNER_DECISIONS_2026-10-26.md:49` |
| `20261026130300` marketing consent                   | **CONFLICT**: `PC_SWITCH_PROMPT.md:28` says applied+tracked; `PROGRESS.md:185` says "NOT applied" → coordinator read-only check before any C5 work | both cited                                                   |
| Live build                                           | `live_sha` = owner must Publish; `/version.json` still shows the older build                                                                       | `bus/PHASE_STATE.md:18`, `:76`                               |

**Phase D is NOT unblocked yet.** It needs (a) a pushed SHA, (b) the owner's Publish click, (c) test accounts +  
storageState. Entry criteria verbatim:

| Entry criterion                                                                                                                                         | Citation                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `D0`: open `/version.json`, write `build`; **mismatch ⇒ STOP, report `WRONG BUILD`**; `build: unknown` ⇒ `UNVERIFIED — build unknown`, run by behaviour | `PHASE_D_PROMPT_WEAK_MODEL.md:51-54`, `:167` |
| D0 load probe: `/`, `/sessions`, `/store`, `/about` ×10 hard refresh, non-200 or >5 s = report                                                          | `:53-54`                                     |
| Accounts created through the real Sign-up page with `+qa` plus-addresses                                                                                | `:40`                                        |
| Staff roles cannot be self-granted — owner grants admin/store_manager/moderator/tournament_manager                                                      | `:44`                                        |
| Signed-in state minted by `node scripts/qa/capture-auth-state.mjs`; env vars set by owner on the test PC                                                | `:158`, `CLOUD_SESSION.md:85`                |
| Evidence folder `D:\app\ilwirsports2\_codex_work\phase-d-evidence\<YYYY-MM-DD>\`                                                                        | `:35`                                        |
| Pass/fail vocabulary PASS · FAIL · NOT RUN · NOT LIVE · UNCLEAR; a `NOT RUN` in any SC row = spec row unproven                                          | `:210-218`                                   |

---

## 2. PHASE D — who does what

| Step                                                              | Owner action                                                                         | Agent-doable                                                         | Citation                                          |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------- |
| Publish the pushed SHA in Lovable                                 | **YES** — only the owner clicks Publish; agents never message the Lovable agent      | —                                                                    | `bus/PHASE_STATE.md:76`, `PC_SWITCH_PROMPT.md:62` |
| Read the live build                                               | —                                                                                    | `curl https://ilwirsports.app/version.json`                          | `PHASE_D…:51`, `:167`                             |
| Create `+qa` accounts + confirm emails                            | owner keeps Gmail inbox open / grants access                                         | agent signs up through the UI                                        | `:40-43`                                          |
| Passwords                                                         | written **only** to `D:\qa-auth\accounts.md`; never in report/screenshot/chat/commit | —                                                                    | `:41-42`, `CLOUD_SESSION.md:87`                   |
| Storage state for signed-in checks                                | **YES** — sets env vars named in the script header                                   | `node scripts/qa/capture-auth-state.mjs`                             | `:158`, `CLOUD_SESSION.md:81-85`                  |
| Staff roles (admin, store_manager, moderator, tournament_manager) | **YES** — grants roles to the named accounts                                         | —                                                                    | `:44`                                             |
| Sandbox payment                                                   | owner provides the DuitNow test QR (else `NOT RUN: no test QR`)                      | HitPay **sandbox only**                                              | `:19-20`, `:66`                                   |
| Live smoke / 40-load probe                                        | —                                                                                    | `node scripts/live-smoke.mjs`, 10× each of 4 routes                  | `:206`, `PC_SWITCH_PROMPT.md:62`                  |
| DB assertions inside checks                                       | —                                                                                    | Lovable `query_database` **SELECT only**; writes ⇒ `FOR COORDINATOR` | `:161`                                            |
| Lane order                                                        | —                                                                                    | D0 → D1..D9 → addendum A0 → S23-01..19 → MCP-01..03 → ST-01..08      | `:56-123`, `:165-206`                             |

---

## 3. REMAINING WORK — every unchecked task

Counts: **023 = 1**, **024 = 58**, **025 = 13** → **72 open boxes** in scope. (Spec 022 has 188 open boxes but is  
reconciled for sessions in `SESSION_BACKLOG.md:20-21`; out of lane scope.) `024` has **0 checked** boxes even though  
most code exists — that spec's tasks.md was never ticked.

### 3a. Spec 023 (1 open)

| ID  | Title                                                               | Lane   | Depends                      | Migr | Owner      | Wave     | Note                                                               |
| --- | ------------------------------------------------------------------- | ------ | ---------------------------- | ---- | ---------- | -------- | ------------------------------------------------------------------ |
| T27 | Marketing email, safely — sender + ledger + footer link + test-send | C5/T27 | owner Q6; 130300 state check | N    | **Y** (Q6) | after P1 | `tasks.md:201`; consent+unsubscribe already done `PROGRESS.md:199` |

Open `PARTIAL` rows with **no** unchecked box (real work, no checkbox to tick): T05 (`PROGRESS.md:11`),  
T23 (`:13`), T15+T16 (`:194`) — do not treat 023 as finished on the box count alone.

### 3b. Spec 024 (58 open) — grouped, every ID covered

`stale?` = code **and** a named test exist at HEAD by grep; box not ticked; **not re-run in this pass**.

| Task IDs   | Scope                                                | Lane         | Depends   | Migr                        | Owner | Wave    | Evidence at HEAD                                                                                                                                                                                            |
| ---------- | ---------------------------------------------------- | ------------ | --------- | --------------------------- | ----- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T001, T002 | baseline + migration timestamps                      | LG-1 (coord) | —         | N                           | N     | 0       | `tasks.md:18-20`                                                                                                                                                                                            |
| T003–T008  | media-url, tiebreak v2, staff-stages                 | LG-1         | —         | N                           | N     | 0       | `stale?` `media-url.ts:63`, `standings-order.ts:147-152`, `staff-stages.ts:15-23` + 3 tests                                                                                                                 |
| T009–T011  | M1 + static/RLS probes                               | —            | applied   | **applied**                 | N     | —       | `stale?` `20261026140000…sql`, `league-phase-a-migration-static.test.ts`, `league-phase-a-rls.test.ts`                                                                                                      |
| T012–T013  | matchweek status, form chips                         | LG-1         | —         | N                           | N     | 3       | `stale?` `matchweek-status.ts:50`, `form.ts:20`                                                                                                                                                             |
| T014–T016  | Overview / Table / Fixtures tabs                     | LG-1         | T012/T013 | N                           | N     | 3       | `stale?` `leagues.$leagueId.tsx:371-395` + 3 tab tests                                                                                                                                                      |
| T017       | team links from table/fixtures                       | LG-1         | T014      | N                           | N     | 3       | `stale?` `leagues.$leagueId.tsx:872,1161,1173,1389,1429`                                                                                                                                                    |
| T018       | public privacy/projection audit                      | LG-1         | —         | N                           | N     | 3       | `stale?` `league-public-privacy.test.ts` (4 its)                                                                                                                                                            |
| T019–T020  | MatchDetail FT/MVP/lineups                           | LG-1         | —         | N                           | N     | 3       | `stale?` `MatchDetail.tsx:107,281,286-310`                                                                                                                                                                  |
| T021–T022  | entry validation + captain guard                     | LG-1         | —         | N                           | N     | 3       | `stale?` `match-entry-validation.ts:52`, `league-match-events.functions.ts:133`                                                                                                                             |
| T023, T025 | captain report panel + confirm/dispute banners       | LG-1         | T021/T022 | N                           | N     | 3       | `stale?` `CaptainMatchReport.tsx` mounted `leagues_.$leagueId.team.$teamId.tsx:247`; `league-captain-report.test.tsx`                                                                                       |
| T024       | sheet gate + pending exclusion                       | LG-1         | T022      | N                           | N     | 3       | `stale?` `league-pending-excluded.test.ts`, `league-sheet-confirm.functions.ts:227`                                                                                                                         |
| T026       | decision-reason validation                           | LG-1         | —         | N                           | N     | 3       | `stale?` `decision-reason.ts:20` + test                                                                                                                                                                     |
| **T027**   | Results/Disputes panels mounted                      | **LG-1a**    | —         | N                           | N     | 3       | **code+tests exist, MOUNT OPEN**: `LeagueAdminShell.tsx:47-49` needs `leagueId`; admin route never passes it (`leagues.$leagueId.admin.tsx:139-157`)                                                        |
| T028       | Void label on public fixtures                        | LG-1c        | —         | N                           | N     | 3       | `stale?` `leagues.$leagueId.tsx:1149` + `league-void-match.test.ts`                                                                                                                                         |
| T029       | M2 staff sheet decision                              | —            | applied   | **applied**                 | N     | —       | `20261026140100…sql`                                                                                                                                                                                        |
| T030       | standings change exactly once                        | LG-1         | T029      | N                           | N     | 3       | `stale?` `league-standings-once.test.ts`                                                                                                                                                                    |
| T031–T032  | leaders + MVP award board                            | LG-1         | —         | N                           | N     | 3       | `stale?` `leaders.ts:84,147` + 2 tests                                                                                                                                                                      |
| **T033**   | Leaders UI + "View all"                              | **LG-1d**    | T031      | N                           | N     | 3       | partial: `LeaderBoards` + `/leaders` wired (`LeaderBoards.tsx:139`); **`mvp` tab still uses raw `getSeasonMvps`** (`leagues.$leagueId.tsx:1464`)                                                            |
| T034       | team page content                                    | LG-1         | —         | N                           | N     | 3       | `stale?` `leagues_.$leagueId.team.$teamId.tsx:176`, `league-team-page.test.tsx`                                                                                                                             |
| T035–T037  | M3 media RPCs + panel + public links                 | LG-1         | applied   | **applied**                 | N     | 3       | `stale?` `20261026140200…sql`, `MediaLinks.tsx`, `MatchDetail.tsx:178-181`; **public RPC not called from the route** (`LG-1b`)                                                                              |
| T038–T040  | grants tests, M4, admin shell                        | LG-1         | applied   | **applied**                 | N     | 3       | `stale?` `20261026140300…sql`, `league-admin-shell.test.tsx`                                                                                                                                                |
| **T041**   | per-stage wiring (`WIRED_STAGES`)                    | **LG-3**     | T027/T036 | N                           | N     | 4       | open: `stage-model.ts:28` = `["media"]` only; `league-staff-wiring.test.ts:9-11` states the DB RLS blocks it                                                                                                |
| T042       | close stage + refusal list                           | LG-1         | —         | N                           | N     | 3       | `stale?` `CloseStagePanel.tsx:34-41` + `league-season-close-blockers.test.ts`                                                                                                                               |
| T043–T044  | tie-break control + grant UI                         | LG-1         | T039      | N                           | N     | 3       | `stale?` `LeagueStaffAccessSection.tsx:69` mounted `admin.leagues.$leagueId.tsx:184`                                                                                                                        |
| T045       | MCP staff-write guard review                         | LG-1         | —         | N                           | N     | 3       | `stale?` `staff-team-league-action.ts:111` + `league-mcp-guard.test.ts`                                                                                                                                     |
| T046–T049  | club-create toggle, gate, approval queue             | LG-2         | T047      | maybe (review_status param) | N     | 3       | `stale?` `admin.features.tsx:66`, `leagues.new.tsx:78`, `admin.competitions-queue.tsx:33` — **but the legacy `createLeague` bypass is real** (`leagues.functions.ts:103`, `lifecycle-create.server.ts:100`) |
| T050       | conduct gate regression                              | LG-1         | —         | N                           | N     | 3       | `stale?` `league-conduct-gate.test.ts` (8 its)                                                                                                                                                              |
| **T051**   | tier perks don't touch XP/points                     | LG-5         | —         | N                           | N     | 5       | **open — file absent**: `src/test/league-no-xp-change.test.ts` does not exist                                                                                                                               |
| T052–T054  | regression, conditional guard, pre-push gate         | coord        | all LG    | N                           | N     | 5       | `tasks.md:164-170`                                                                                                                                                                                          |
| T055–T058  | owner-gated apply, live proof, SC-003, screen states | coord+owner  | Publish   | applied                     | **Y** | Phase D | `tasks.md:170-176`                                                                                                                                                                                          |


### 3c. Spec 025 (13 open)

| ID      | Title                                                       | Lane    | Depends               | Migr | Owner      | Wave           |
| ------- | ----------------------------------------------------------- | ------- | --------------------- | ---- | ---------- | -------------- |
| S003    | Bulk update not bound to previewed plan (`tasks.md:19`)     | S003    | —                     | N    | N          | 4              |
| S004    | Refund confirm not token-bound — **MONEY PATH** (`:25`)     | S004    | —                     | N    | **Y** (Q7) | 5              |
| S005    | Article status publishes with no preview/drip check (`:31`) | S005    | —                     | N    | **Y** (Q7) | 5              |
| S013    | Two import protocols for one job (`:79`)                    | S013    | owner picks protocol  | N    | **Y** (Q7) | 3 (spare slot) |
| S014    | Role split import/retry/feed/attach vs rest (`:85`)         | S014    | owner states intent   | N    | **Y** (Q7) | 5              |
| S015    | Live text edits apply without preview (`:91`)               | S015    | —                     | N    | **Y** (Q7) | 4              |
| D01–D07 | Phase D live store checks (`:105-128`)                      | Phase D | Publish + QA accounts | N    | **Y**      | Phase D        |

### 3d. The 14 PC lanes (status per `pc-lanes/PHASE_STATE.md:22-40`)

| Lane | Status              | Depends on            | Migr                        | Owner                    | Wave | Spec rows                                                                                 |
| ---- | ------------------- | --------------------- | --------------------------- | ------------------------ | ---- | ----------------------------------------------------------------------------------------- |
| RV2  | **running** (`:25`) | RV1 ✓                 | N                           | N                        | 0    | `022-rv-nudges` ×2, `023-review-mcp-outputs` ×7                                           |
| SB-C | **running** (`:30`) | none                  | N (unless index gap proven) | N                        | 0    | SB-03 = 022 T219                                                                          |
| SB-D | **running** (`:31`) | none                  | N                           | N                        | 0    | SB-23                                                                                     |
| RV3  | queued (`:26`)      | RV2 integrated        | N                           | N                        | 1    | cards into `sessions.$sessionId.tsx` (not wired: grep = 0 hits)                           |
| SB-E | ready (`:32`)       | none                  | N                           | N                        | 1    | SB-14/SB-15 = 022 T296/T297 (`rsvp.functions.ts:74-133` still JS count-then-update)       |
| SB-F | ready (`:33`)       | none                  | N                           | N                        | 1    | SB-13/SB-24/SB-25 (`home.functions.ts:79`, no `session-qa.ts`, no `PostSessionRecapCard`) |
| RV4  | queued (`:27`)      | RV3 integrated        | **Y** 170000                | N                        | 2    | owner D2 (`OWNER_DECISIONS:39`)                                                           |
| SB-G | queued (`:34`)      | SB-E integrated       | **Y** include_host seat     | N (Q2/Q3 answered by D9) | 2    | SB-08/09/10/11                                                                            |
| SB-H | queued (`:35`)      | RV3 integrated        | N                           | N                        | 2    | SB-31 (`session-reviews.functions.ts:443` `.limit(50)`)                                   |
| LG-1 | queued (`:36`)      | sessions priority     | N                           | N                        | 3    | 024 T012–T050 wiring (a)–(f)                                                              |
| LG-2 | ready (`:37`)       | —                     | maybe                       | N                        | 3    | 024 T046–T049 + create-gate hole                                                          |
| LG-3 | queued (`:38`)      | LG-1 (same hot files) | **Y** 180000                | N                        | 4    | 024 T041 + staff write RPCs                                                               |
| LG-4 | queued (`:39`)      | LG-1                  | **Y** (anon RPCs)           | N                        | 4    | 024 FR-014/FR-008                                                                         |
| LG-5 | queued (`:40`)      | all LG                | N                           | N                        | 5    | 024 T051 + 15 old reds                                                                    |

Integrated already (do not re-dispatch): RV1 `ee16b012a`, SB-A `e91397775`, SB-B `f4e759634` (`:24,28,29`).

---

## 4. DISPATCH WAVES (≤3 concurrent, disjoint allow-lists)

| Wave | Lanes                                 | Allow-list separation                                                                                                                                                                                                                                    | Gate                                                                        |
| ---- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 0    | **RV2, SB-C, SB-D** (already running) | RV2 = `session-review/*` + MCP review tools + `email/router.ts`; SB-C = `sessions_.$sessionId.settings.tsx` + new cohost fns; SB-D = `SessionLineupBlock.tsx` + new `HostMoveSheet.tsx`                                                                  | —                                                                           |
| 1    | **RV3, SB-E, SB-F**                   | RV3 = `sessions.$sessionId.tsx` + review cards; SB-E = `rsvp.functions.ts` + waitlist tests; SB-F = `_tabs.index.tsx` + `home.functions.ts` + new `session-qa.ts` + `recap-auto.server.ts` + `automation.server.ts`                                      | RV2 integrated                                                              |
| 2    | **RV4, SB-G, SB-H**                   | RV4 = new `170000` + `SessionReviewForm.tsx` + guest-claim fns; SB-G = `SessionDetailParts.tsx` + `sessions.functions.ts` (payload) + `session-manage.functions.ts` + new migration; SB-H = `session-reviews.functions.ts` + `SessionReviewsSection.tsx` | RV3 + SB-E integrated                                                       |
| 3    | **LG-1, LG-2, S013**                  | LG-1 = `leagues.$leagueId.tsx` + admin route + `stage-model.ts` + `league-match-events.functions.ts`; LG-2 = `lifecycle-create.server.ts` + `leagues.functions.ts` (create path) + `club-league-create*`; S013 = store import tools only                 | all sessions lanes integrated                                               |
| 4    | **LG-3, LG-4, S003/S015**             | LG-3 = `leagues.functions.ts` (**sole writer**) + new `180000`; LG-4 = new anon RPCs + public pages + `MatchDetail`; store = `store-order-ops.server.ts` / `store-update-live-product.ts`                                                                | LG-1 integrated; LG-2 integrated before LG-3 touches `leagues.functions.ts` |
| 5    | **LG-5 + coordinator gates**          | LG-5 = `privilege-exposure-baseline.json` + red triage; coord = T052/T053/T054 + `regen-route-tree.mjs` + single `tsc`                                                                                                                                   | LG-3 + LG-4 integrated; **zero live workers**                               |

Serialization the waves must respect: RV2→RV3→RV4; SB-G after SB-E; SB-H after RV3; LG-1/LG-3/LG-4 all serialize on  
`src/lib/leagues.functions.ts` and `src/routes/leagues.$leagueId.tsx`; LG-5 last (`README.md:9`).  
Coordinator after each wave: `node scripts/regen-route-tree.mjs .` (new routes: `/leagues/$leagueId/leaders`,  
`session-review-reminders` hook), then one `tsc` with no workers alive (`PC_SWITCH_PROMPT.md:52`, `:62`).

---

## 5. MIGRATIONS EXPECTED (coordinator applies; workers never write SQL)

| Lane | File                                            | What                                                                                    | Citation                 |
| ---- | ----------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------ |
| RV4  | `20261026170000_guest_review_claim.sql`         | `claim_token_hash` column + service_role-only `claim_guest_session_review` + revokes    | `pc-lanes/RV4.md:39`     |
| SB-G | `<ts>_session_include_host_seat.sql`            | seats/unseats the host on `include_host`, refuses when full                             | `pc-lanes/SB-G.md:37`    |
| LG-3 | `20261026180000_league_staff_stage_rpcs.sql`    | per-stage SECURITY DEFINER RPCs (teams/fixtures/results/close)                          | `pc-lanes/LG-3.md:37`    |
| LG-2 | optional                                        | `review_status` param on `create_league_with_lifecycle_audit` to close the two-step gap | `pc-lanes/LG-2.md:37`    |
| LG-4 | new, timestamp after 180000                     | anon-safe projection RPCs (match events, squads, leaders, MVP, roster)                  | `pc-lanes/LG-4.md:37`    |
| RV2  | **no migration** — cron only, **after Publish** | `ilwir-session-review-reminders` `*/10 * * * *`, `timeout_milliseconds := 60000`        | `pc-lanes/RV2.md:45`     |
| —    | already applied, never reapply                  | 140000, 140100, 140150, 140200, 140300, 160000                                          | `PC_SWITCH_PROMPT.md:29` |

Apply method: **`PC_SWITCH_PROMPT.md:59`** (§5 runbook) — dollar-quoted body, md5 gate vs `tail -n +2 file | md5sum`,  
`SET LOCAL lock_timeout='8s'`, dry-run in `BEGIN…ROLLBACK` that *executes* the new functions, `pg_stat_activity` must show  
0 `idle in transaction`, tracking row into `supabase_migrations.schema_migrations`, then regenerate  
`src/integrations/supabase/types.ts`. `query_database` returns only the last statement and times out at 60 s.  
Also update `privilege-exposure-baseline.json` in LG-5 for every new anon/authenticated definer function.

---

## 6. OWNER QUESTIONS STILL OPEN (recommended default first; do not re-ask what `OWNER_DECISIONS` answered)

| #  | Question                                                                                                                                                                               | Recommended default                                                                                            | Blocks                                            |
| -- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 1  | Publish the pushed SHA in Lovable, and set up Bing Webmaster + Search Console for the session stories                                                                                  | yes, publish now                                                                                               | **everything live**, Phase D, RV2 cron, T055–T058 |
| 2  | Marketing email sender for T27 — approve code with a test-send to yourself only (no campaign send)                                                                                     | yes, test-send only                                                                                            | T27                                               |
| 3  | Store: S004 refund token-binding (money), S003 bulk-update binding, S005 article-status preview, S013 one import protocol, S014 role split, S015 live-text preview                     | S004+S003+S015 do it; S013 pick `preview→confirm` as the single protocol; S014 keep admin-only for money paths | 6 store boxes                                     |
| 4  | Spec 024: O-1 both captains confirm then staff publish · O-2 red = 3 yellows fair-play · O-3 MVP per match + season board · may a staff-published result replace the two-captain rule? | O-1/O-2/O-3 as written; staff publish only after a dispute                                                     | LG-1/LG-3 close stage                             |
| 5  | May the coordinator run `node scripts/build-gate.cjs --run` once on this PC (needs ≥10 GiB free)?                                                                                      | yes, once, with no workers alive                                                                               | build proof                                       |
| 6  | Review-attendance: confirm the attendance leaderboard keeps counting QR `attended_at` only (claimed players excluded)                                                                  | yes, keep QR-only                                                                                              | closes the last D1 detail                         |
| 7  | Disposable Postgres (CI container or URL) for the 9 skipped session suites + the two-concurrent-Out test                                                                               | yes, provide a URL                                                                                             | SB-15 final, SB-36, SB-37                         |
| 8  | Waitlist T-60 confirmation + arrival-time prompt — exact copy and timing                                                                                                               | build it with a 60-minute prompt, messaging only                                                               | SB-14 remainder                                   |
| 9  | Who reviews the machine-drafted copy (ar, ur first)?                                                                                                                                   | a native speaker per locale, ar/ur first                                                                       | SB-33                                             |
| 10 | "The other fee" — is it the product feeds (Google XML / Meta CSV / TikTok CSV)?                                                                                                        | yes, feeds; verify after Publish                                                                               | store feeds                                       |
| 11 | Seed one open session near KL as the CUJ-2 fixture (or a standing QA session)?                                                                                                         | one standing `[QA]` session near KL                                                                            | SB-07 (022 T276/T311)                             |
| 12 | GitHub Actions are dead (every run fails in ~3 s, `runner_id` 0) — check Settings → Billing/Actions                                                                                    | check billing                                                                                                  | CI evidence for T052/T054                         |
| 13 | Owner device tests: push (FCM), Capacitor deep link, camera/QR; and approval for the session-articles pg_cron job                                                                      | run the three device checks; approve the cron                                                                  | SB-18, SB-28                                      |

Already answered — never re-ask: "saturation" (closed), attendance = joined-then-review only (`D1`, `D12`),  
guest email match (`D2`), host shown only as Host chip / `include_host` seats the host (`D9` Q2/Q3), WhatsApp labels stay  
English (`D9` Q11), keep footer links (`D9` Q12), payment tick stays "Payment check needed" (`D9` Q16).

---

## 7. DOC CONFLICTS AND METHOD LIMITS

> RESOLVED 2026-10-27 (coordinator, live read-only `select version,name from supabase_migrations.schema_migrations where version>='20261026000000'`): `20261026130300 marketing_email_consent` IS tracked live. All 14 migrations 090000..160000 tracked. PROGRESS.md:185 is stale.  
> (read before trusting a number)

1. `20261026130300` marketing-consent migration: `PC_SWITCH_PROMPT.md:28` says applied+tracked; `PROGRESS.md:185` says NOT  
   applied → **UNVERIFIED**, needs one read-only `query_database` check.
2. Spec 024 `tasks.md` has **0 of 58** boxes ticked although the code and named tests exist for most rows — the box count  
   is not a progress measure for 024. Treat `stale?` rows as "code present, not re-run here".
3. `OPEN_TASKS_INVENTORY.md` counts disagree with the files (`SESSION_BACKLOG.md:352`): use the grep counts in §3.
4. This pass ran **no** tests, tsc, build, browser, or live SQL. Every `stale?` claim is grep + file existence only.
5. `pc-lanes/README.md:1` and `PC_SWITCH_PROMPT.md:1` still say "GPT-6 Luna, effort max" — overridden by  
   `pc-lanes/PHASE_STATE.md:7` (Haiku 5.5 + deepseek-v4.1-flash primary; Luna last resort).
