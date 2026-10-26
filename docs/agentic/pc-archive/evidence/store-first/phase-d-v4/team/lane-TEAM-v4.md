# Lane TEAM (LEAGUE) — Phase D v4 live acceptance

- **Lane:** lane-TEAM-v4 (Team League, §11 T1–T4)
- **Target:** https://ilwirsports.app — live build `a809e5c745ee7916d994d8192f22c66374d08f0d` (lead preflight; `version.json` still reports `"build":"unknown"` / `edit/edt-91a590ce-…` — see **D-098**, not re-litigated here)
- **Run window:** 2026-10-08 ~19:35–20:15 MYT
- **Accounts:** QA only — `qa-admin@ilwirsports.app` (admin door), `qa-member`, `qa+wb-*` (wb-phase-d state), `qa+wb-v4-gate-*`, `qa+wb-v4-sessions-*`, and two new signups `qa+wb-v4-team-1/2@ilwirsports.app`. No real user. Passwords/tokens never printed.
- **SQL:** `mcp__lovable__query_database`, **SELECT only, with LIMIT** (writes were done through the live UI as a QA user, never via SQL).
- **Evidence dir:** `evidence/store-first/phase-d-v4/team/` (30 PNG + 13 log files, `_scripts/` reproducible harness).

---

## DID

1. **§0 organizer re-check (the gating question), with negative controls.**
   - SQL: `organizer_applications` = **0**, `profiles.can_organize` = **0/118**, `organizer_approved_at` = 0/118, `user_roles`: admin=2, moderator=1, user=113.
   - Live: **`/become-organizer` EXISTS and renders** (2-step apply form + eligibility checklist); `/compete` links *“Apply to become an organizer”*; `admin.organizers.tsx` (admin queue) exists. qa-member eligibility = 52 d ✓ / **2 of 5 sessions ✗**; qa-admin sees the same page.
   - **NEGATIVE CONTROL (gate works):** qa-member opened `/leagues/new`, submitted → server returned `Forbidden: you need to be an approved ILWIR Organizer to create a competition.` (captured in the server-fn response body).
   - **Conclusion: an organizer path exists** → T1–T4 are NOT blocked on capability. Two doors: the Organizer program (surface live; 0 applications so far) and the **admin door** (`organizer-capability.ts` → `admin`). qa-admin (`428c162c…`, role=admin) passes the gate; the whole run used that door. The organizer *program* itself remains empty — logged as context, not a blocker.
2. **T1 — create a QA team league + season + register (qa-admin / admin door).**
   - `/leagues/new` → “QA Team League v4” (futsal, Kuala Lumpur) → **league `bba716fc-101d-483b-9dfe-a140c65ab6d7`**, DB `format='team'`, `play_format='5v5'`, `status='open'`, `review_status='approved'`, organizer=qa-admin.
   - Console **renders** (`/leagues/<id>/console` — the v3 missing-`<Outlet/>` defect **D-006 is fixed in the live build**; verified at `a809e5c74` source line 81 `if (childMatches.length > 0) return <Outlet />`).
   - Published the league (“League published — it's live in Compete now”) → created a **FREE** season “QA Season v4” (`d23522de-49ac-4773-81fc-d9b26559fa9f`, `entry_fee_cents=0`, `max_teams=4`, `status='open'`) — free on purpose: **paid entry is BLOCKED by D-096**.
   - Registered **3 teams** through `/leagues/<id>/register/<seasonId>` (3-step wizard, roster + code of conduct + confirm): **QA Strikers** (captain qa-member, +flexA–D), **QA Titans** (captain qa-plus, +gate-1/gate-2/sessions-1/sessions-2), **QA Reserves** (captain v4-team-1). All free → **auto-confirmed** by the DB guard (see D-261).
3. **T2 — Team HQ `/leagues/<id>/team/<teamId>`.** Probed as captain and as non-manager; roster MIN negative control; roster MAX attempt; captaincy-transfer attempt; "player accepts" investigation; cross-team duplicate investigation. **Team HQ is broken live (D-255).**
4. **T3 — fixtures → results → standings; scan-audit.** Generated the double round-robin (**6 fixtures**, 3 teams), entered a result (3–1) via the console, verified **standings recomputed** (QA Titans 3 pts / 1st), rendered the public **Honours/Fixtures/Teams** tabs, opened `/match/<id>/scan-audit` for a real flex match **and** a random UUID.
5. **T4 — season-close readiness (dry-run only, no close pressed).** Set the QA season `status='active'` via `/admin/leagues/<id>` to light up the readiness surface → **it crashed both admin and console (D-256)**; called the MCP tool `admin_season_close_readiness` → **error (D-257)**.
6. **§0.7/0.8 — viewports & i18n.** 375 px first throughout; 1440 px for 2 key screens; ms + ar (RTL) for the public league page and the registration form.

---

## EVIDENCE

### Organizer re-check (negative controls)
| Signal | Value | Control |
|---|---|---|
| `organizer_applications` | **0** | table exists & queryable |
| `profiles.can_organize` | **0 / 118** | 118 profiles → query valid |
| `/become-organizer` live | **renders** (apply form + eligibility) | qa-member & qa-admin both |
| `/leagues/new` as qa-member | **refused**: `Forbidden: you need to be an approved ILWIR Organizer…` | server-fn body captured |
| qa-admin create | **succeeds** (league created) | admin door |

Raw: `s0-recon.log.txt`; `s0-member-become-organizer-375.png`, `s0-admin-become-organizer-375.png`, `s0-member-leagues-new-gate-375.png`, `s0-member-compete-375.png`.

### T1 — league/season/registration
| Item | Value |
|---|---|
| league | `bba716fc-101d-483b-9dfe-a140c65ab6d7` · format=`team` · sport=futsal · play_format=`5v5` · status=`open` |
| season | `d23522de-49ac-4773-81fc-d9b26559fa9f` · entry RM 0 · max_teams 4 |
| teams (SQL) | QA Strikers `5e3083ab…` (captain qa-member, featured, -25% elite), QA Titans `7400a8f2…` (captain qa-plus), QA Reserves `8f4105cd…` (captain v4-team-1) — all `confirmed`, roster 5 each |
| toasts | “League created”, “League published — it's live in Compete now”, “Season created”, “Elite priority slot — you're in!”, “You're in!” |

Raw: `s1-create.log.txt`, `s2-register.log.txt`; screenshots `s1-*`, `s2-*`.

### T2 — Team HQ (live states)
- Captain (qa-plus) on `/leagues/<id>/team/7400a8f2…`: after query retries settle the **whole route renders the error boundary “Something went wrong”**; console shows `Error: Could not find a relationship between 'league_team_players' and 'profiles' in the schema cache` and the app’s own `[blank-screen-serverfn-breadcrumb]` (serverFn `/_serverFn/53901dfce…`). Reproduced 3×.
- DB: `league_team_players.user_id` FK → **`auth.users`** (not `profiles`); the roster query embeds `profiles:profiles(...)` → PostgREST can never resolve it.
- Roster **MIN** (registration path) **enforced live**: continuing with 2 players → toast `Futsal requires 5–14 registered players.`
- Roster **MAX**: not reachable live (Team HQ roster path dead by D-255; the registration UI would need 14 distinct players and only ~10 spare QA accounts exist). Code-read only: `addRosterPlayer` refuses `count+1 > max` and `registerForLeagueSeason` calls `validateRosterSize`.
- “player accepts”: **no such step exists** (see D-258). 15 roster rows created across 3 teams; **0 notifications** to the named players.
- Cross-team duplicate: registering QA Reserves with `flexA` (already on QA Strikers) **succeeded** (D-259).

Raw: `s3-team-hq.log.txt`, `s3b-roster-probe.log.txt`, `s3c-teamhq-repro.log.txt`, `s3d-reg-rules.log.txt`; screenshots `s3b-captain-roster-375.png`, `s3c-roster-settled-375.png`, `s3d-min-refused-375.png`.

### T3 — fixtures / standings / scan-audit
| Item | Value |
|---|---|
| fixtures | **6** (`generateFixtures` → “Generated 6 fixtures”), double round-robin rounds 1–6, 3 teams |
| result | Round 1 **QA Titans 3 — 1 QA Reserves** (`status='played'`, `sheet_status='draft'`) → toast “Result recorded” |
| standings (SQL) | QA Titans 3 pts (1st), QA Strikers 0, QA Reserves 0 — recomputed automatically (trigger) |
| public page | OVERVIEW / HONOURS (position board) / FIXTURES / TEAMS / SCORERS / MVP / SEASONS all render |
| `/match/<id>/scan-audit` | **renders** for a real flex match `2711ffb2…` (empty for qa-admin) **and** for a random UUID (filters + empty; no 404) |
| console Score sheet | toggle renders, but its data fns fail: `…relationship between 'league_team_players' and 'profiles'…` **and** `…'league_match_events' and 'profiles'…` (D-255 family) |

Raw: `s4-fixtures.log.txt`; screenshots `s4-console-fixtures-generated-375.png`, `s4-public-honours-standings-375.png`, `s4-scan-audit-flex-real-375.png`.

### T4 — readiness (dry-run only; nothing closed)
- Set season `status='active'` via `/admin/leagues/<id>` (Save → “Season updated”). Then **both** `/admin/leagues/<id>` and `/leagues/<id>/console` render **“Something went wrong”**; console shows `permission denied for function list_public_league_teams`. The readiness checklist never renders.
- MCP `admin_season_close_readiness` (refreshed admin token) → `[query_failed] column league_seasons.end_date does not exist` for the QA season **and** for a random UUID (never reaches `not_found`).
- SQL: `list_public_league_teams` ACL = `{postgres, authenticated}` → `has_function_privilege('service_role',…,'execute') = false`; `league_seasons` has `starts_at`/`ends_at` (**no `end_date`**); `to_regclass('public.league_matches')` = **NULL** (control: `flex_matches`, `league_fixtures` exist).

Raw: `s5-readiness.log.txt`, `s5d-readiness-repro.log.txt`, `s5b-mcp-readiness.log.txt`, `_scripts/mcp-transcripts.jsonl`; screenshots `s5d-admin-active-crash-375.png`, `s5d-console-active-375.png`.

### i18n / viewports
- `ar` → `dir=rtl` on both key screens; `ms`/`en` → ltr. **Content is English-only in ms/ar** on the league + registration surfaces (D-260).
- 375 px captured throughout; 1440 px for the public league page + register form.
- Raw: `s6-i18n.log.txt`; `s6-public-{ms,ar}-375.png`, `s6-register-{ms,ar}-375.png`, `s6-public-en-1440.png`, `s6-register-en-1440.png`.

---

## FAILED

> Each item: `D-0xx · Pn · lane · title · steps · expected · actual · evidence path · suspected file:line`

**D-255 · P1 · lane-TEAM-v4 · Team HQ is unusable — the roster query can never resolve, and the route collapses to “Something went wrong”.**
- Steps: sign in as captain (qa+wb-plus) → open `/leagues/bba716fc…/team/7400a8f2…` → wait for the roster query.
- Expected: the season roster (5 players) + captain add/remove/transfer controls.
- Actual: `listTeamRoster` fails with `Could not find a relationship between 'league_team_players' and 'profiles' in the schema cache`; after React-Query retries the whole Team HQ route renders the error boundary (“Something went wrong”; the app logs `[blank-screen-serverfn-breadcrumb]`). Matchday and Results tabs are unreachable too. Reproduced 3×.
- Root cause: `league_team_players.user_id` FK → `auth.users` (not `profiles`), so the PostgREST embed `profiles:profiles(display_name, avatar_url)` cannot resolve.
- Evidence: `s3-team-hq.log.txt`, `s3b-roster-probe.log.txt`, `s3c-teamhq-repro.log.txt`, `s3b-captain-roster-375.png`, `s3c-roster-settled-375.png`.
- Suspected: `src/lib/league-roster.functions.ts:89` (+ DB FK `league_team_players_user_id_fkey → auth.users`).

**D-256 · P1 · lane-TEAM-v4 · Season-close readiness crashes the organizer console AND the admin league page.**
- Steps: qa-admin → `/admin/leagues/bba716fc…` → set season status = `active` → Save → reload; then open `/leagues/bba716fc…/console`.
- Expected: the SeasonCloseReadiness checklist (Unplayed fixtures / Disputed sheets / Played without both signatures / Unpaid teams / end date).
- Actual: `permission denied for function list_public_league_teams` → query error → **both routes render “Something went wrong”**. The readiness surface is unreachable; the console is bricked for any `active` season.
- Root cause: `getSeasonCloseReadiness` runs with `supabaseAdmin` (service_role) and calls RPC `list_public_league_teams`, whose EXECUTE is granted only to `authenticated` (`has_function_privilege('service_role',…,'execute') = false`).
- Evidence: `s5-readiness.log.txt`, `s5d-readiness-repro.log.txt`, `s5d-admin-active-crash-375.png`, `s5d-console-active-375.png`.
- Suspected: `src/lib/season-close-readiness.functions.ts:42,85` + `src/lib/public-league-teams.ts:42` (missing `GRANT EXECUTE … TO service_role`).

**D-257 · P1 · lane-TEAM-v4 · MCP `admin_season_close_readiness` cannot run — it reads a non-existent column and table.**
- Steps: MCP `tools/call admin_season_close_readiness {season_id}` for the QA season, and for a random UUID.
- Expected: a readiness report (`READY`/`BLOCKED` + counts) or `[not_found]` for the unknown id.
- Actual: `[query_failed] column league_seasons.end_date does not exist` **for both** (the season read fails before any readiness logic; the random UUID never reaches `not_found`). The tool then reads `league_matches`, which does not exist, so even after the column fix it would silently report READY.
- Evidence: `s5b-mcp-readiness.log.txt`, `_scripts/mcp-transcripts.jsonl`; SQL: `league_seasons` has `starts_at`/`ends_at` (no `end_date`), `to_regclass('league_matches')=NULL`.
- Suspected: `src/lib/mcp/tools/admin-season-close-readiness.ts:26` (`end_date`) and `:44` (`league_matches`).

**D-258 · P2 · lane-TEAM-v4 · Players are placed on a roster with no invite/accept step (T2 expects “captain invites, a player accepts”).**
- Steps: register a team naming 4 players (Team A/B/C); inspect the named players’ notifications and any accept surface.
- Expected (T2): an invitation the player accepts.
- Actual: `register_league_team` (RPC) and `addRosterPlayer` insert `league_team_players` rows directly; **no invite table exists** (`league_team_players`, `league_teams` only), **no notification** is sent to the named players (0 rows), and no accept UI exists. 15 roster rows created silently.
- Evidence: `s2-register.log.txt`, `s3d-reg-rules.log.txt`; SQL (no league invite table; `notifications` = 0 for the named players).
- Suspected: `src/lib/leagues.functions.ts` `registerForLeagueSeason` → `rpc register_league_team`; `src/lib/league-roster.functions.ts:154`.

**D-259 · P2 · lane-TEAM-v4 · A player can be registered on two teams in the same season (registration path bypasses the one-team rule).**
- Steps: register a 3rd team “QA Reserves” naming `qa+wb-flexa`, already rostered on “QA Strikers”.
- Expected: refused — `addRosterPlayer` refuses exactly this (“one player, one team per season”).
- Actual: registration **succeeded**; `flexA` is now on both QA Strikers and QA Reserves (SQL proof).
- Evidence: `s3d-reg-rules.log.txt`; SQL (`league_team_players` join → flexA on 2 teams).
- Suspected: `register_league_team` RPC (no cross-team check) vs `src/lib/league-roster.functions.ts:127–140`.

**D-260 · P2 · lane-TEAM-v4 · League + registration surfaces are English-only in `ms` and `ar` (RTL direction is correct).**
- Steps: public league page + register form at 375 px in `ms` and `ar`.
- Expected: localized copy.
- Actual: identical English text in both (“OVERVIEW / HONOURS / FIXTURES / TEAMS…”, “TEAM NAME”, “Registered roster”, “Continue”, “Free”); `dir=rtl` correct for `ar`. Same family as **D-178** (membership pages).
- Evidence: `s6-i18n.log.txt`, `s6-public-ar-375.png`, `s6-register-ar-375.png`, `s6-public-ms-375.png`.
- Suspected: missing ms/ar keys for league/competition surfaces.

**D-261 · P3 · lane-TEAM-v4 · Misleading “Elite priority slot” copy — free teams are auto-confirmed for every tier, so the priority/approval copy is dead on free seasons.**
- Steps: register a free team as an Elite captain.
- Expected: copy reflecting the real outcome.
- Actual: “Elite priority slot — you're in!” even though the DB guard `guard_league_team_registration` confirms **all** `amount_cents=0` teams (approved_by = captain) regardless of tier; the register page’s “Submitted — pending organizer approval” branch and the console’s Approve/Decline buttons are unreachable for free seasons.
- Evidence: `s2-register.log.txt`; SQL `guard_league_team_registration` definition.
- Suspected: `src/routes/leagues.$leagueId.register.$seasonId.tsx:157–159`.

**D-262 · P3 · lane-TEAM-v4 · React hydration mismatch (#418) on league surfaces.**
- Steps: load `/leagues/new`, Team HQ, `/match/<id>/scan-audit` (375 px, logged-in).
- Expected: no hydration error.
- Actual: `pageerror Minified React error #418 (args: HTML)` fires on each; root cause not determined in this lane (SSR/CSR divergence).
- Evidence: `s1-create.log.txt`, `s3c-teamhq-repro.log.txt`, `s4-fixtures.log.txt`.
- Suspected: not localised — recommend the DESIGN/I18N lane pick this up.

---

## BLOCKED

| Case | Verdict | Reason |
|---|---|---|
| **T1 paid registration fee** | **BLOCKED (owner)** | **D-096** — `HITPAY_SANDBOX_SALT` missing from the live runtime → no sandbox payment can execute. The paid rail (`payment_method='hitpay'` → `startLeagueTeamCheckout`) was therefore not exercised; the free season (RM 0) was used instead. |
| **T2 roster MAX boundary (futsal 14)** | **BLOCKED (by D-255 + account budget)** | The only roster-management surface (Team HQ) is dead (D-255); the registration UI would need 14 distinct players and only ~10 spare QA accounts exist. MAX rule verified by code read only. |
| **T2 non-captain server-side refusal (live)** | **BLOCKED (masked by D-255)** | Team HQ hides all roster controls for everyone, so the “non-manager cannot edit” negative control is inconclusive live; verified by code read only (`ROSTER_FORBIDDEN_MESSAGE`, `assertRosterManager`). |
| **T2 captain score-sheet sign-off / MVP vote (live)** | **BLOCKED (by D-255)** | Lives in Team HQ → Results tab, which renders the error boundary. |
| **T4 season close execution** | **NOT DONE by design** | §0.5 / T4: dry-run/readiness only — **no close was pressed** on any season. |

---

## NOT DONE

- No paid-entry run (D-096). No refund/withdraw run.
- Did not press “Close season → playoffs” (dry-run only) and did not seed a playoff.
- Did not exercise the console Score sheet beyond opening it (its data fns fail — D-255 family).
- Did not attempt to fix anything; no writes outside the QA league; **no SQL writes at all**.
- **State left behind (honest note):** the QA season `d23522de…` is left at `status='active'` — setting it active is what triggers D-256, and it could not be reverted through the UI because the admin page crashes; reverting needs a write outside the tester’s SELECT-only scope. All other artefacts are QA-only (`format='team'`, `organizer_id=qa-admin`).
- Parity research: none this pass (relied on the v3 L6 parity bar already in the ledger).

---

## NEXT

1. **Eng (P1):** fix `listTeamRoster` — embed via the correct relation (`profiles!league_team_players_user_id_fkey`) or add a `profiles` FK / join profiles separately (`src/lib/league-roster.functions.ts:89`). Re-test Team HQ end-to-end.
2. **Eng (P1):** `GRANT EXECUTE ON FUNCTION public.list_public_league_teams(uuid,uuid[]) TO service_role` (or stop calling it with the service client in `season-close-readiness.functions.ts:85`). Re-test readiness on an `active` season.
3. **Eng (P1):** fix the MCP tool — `end_date` → `ends_at`, and point the fixture check at `league_fixtures` (not the non-existent `league_matches`) (`admin-season-close-readiness.ts:26,44`).
4. **Owner:** D-096 (HitPay sandbox salt) to unblock paid league entry, then re-run T1 paid.
5. **Eng (P2):** decide the roster consent model — either implement the invite/accept step (D-258) or document that captains add players directly; add the missing cross-team guard to `register_league_team` (D-259).
6. **Eng (P2):** add ms/ar keys for league + registration surfaces (D-260).
7. **QA:** re-run T2/T4 once D-255/D-256/D-257 land; then exercise roster MAX, non-captain refusal, and score-sheet sign-off live.

---

## SKILLS TABLE

| Skill / tool | How used | Produced |
|---|---|---|
| `qa` (Skill) | Structured Test → evidence → classify → report discipline for T1–T4 | this report, D-255…D-262 |
| `review` (Skill) | Read the **live-build** source (`git show a809e5c74:…`) for `leagues.functions.ts`, `league-roster.functions.ts`, `season-close-readiness.functions.ts`, `admin.leagues.$leagueId.tsx`, `console.tsx`, `register.tsx`, `team.tsx`, the MCP tool — to root-cause each finding to a file:line | D-255/D-256/D-257 root causes |
| Playwright (`chromium-1243`, headless) | Drove the whole journey: create league/season, 3 registrations, approvals, fixtures, results, admin status change, scan-audit, i18n/viewports | 30 screenshots, 13 logs, `_scripts/` harness |
| `mcp__lovable__query_database` (SELECT only) | Organizer re-check, league/team/fixture/standings state, FK/ACL/trigger/function-definition proofs (with negative controls) | DB-backed evidence for every claim |
| Live MCP client (OAuth refresh + Streamable-HTTP) | Called `admin_season_close_readiness` with a refreshed admin token | D-257 (`[query_failed]`) + transcript JSONL |

---

## self-score: 7.5 / 10

Full T1–T4 coverage with DB-backed, negatively-controlled evidence and three P1s independently root-caused to file:line (roster embed, service-role grant, MCP column/table); deductions for the roster-MAX boundary not being reachable live, the non-captain refusal being masked by D-255, and for leaving the QA season at `active` (a side-effect of D-256 that could not be reverted within the SELECT-only tester scope).

---

### Artifacts
- Logs: `s0-recon.log.txt`, `s1-create.log.txt`, `s2-register.log.txt`, `s3-team-hq.log.txt`, `s3b-roster-probe.log.txt`, `s3c-teamhq-repro.log.txt`, `s3d-reg-rules.log.txt`, `s4-fixtures.log.txt`, `s5-readiness.log.txt`, `s5b-mcp-readiness.log.txt`, `s5c-dom-probe.log.txt`, `s5d-readiness-repro.log.txt`, `s6-i18n.log.txt`
- Screenshots: `s0-*` (4), `s1-*` (4), `s2-*` (10), `s3-*`/`s3b-*`/`s3c-*`/`s3d-*` (13), `s4-*` (8), `s5*` (5), `s6-*` (6)
- Harness: `_scripts/{lib.mjs, s0-recon.mjs, s1-create.mjs, s2-register.mjs, s3-team-hq.mjs, s3b-roster-probe.mjs, s3c-teamhq-repro.mjs, s3d-reg-rules.mjs, s4-fixtures.mjs, s5-readiness.mjs, s5b-mcp-readiness.mjs, s5c-dom-probe.mjs, s5d-readiness-repro.mjs, s6-i18n.mjs, state.json, mcp-transcripts.jsonl}`
