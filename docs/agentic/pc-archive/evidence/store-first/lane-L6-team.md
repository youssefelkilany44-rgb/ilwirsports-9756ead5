# Lane L6 — Team League (Phase D v2 live acceptance)

- Target: https://ilwirsports.app (build SHA `57b536b9c…`, Spec 016 tip)
- Account: `qa-admin@ilwirsports.app` (QA-Admin only; password never printed)
- DB: Lovable `query_database`, project `30f83fcd-12f5-4c50-9ee3-df47d5332543` (SELECT only)
- Date: 2026-10-06
- Evidence dir: `evidence/store-first/lane-L6/` (screenshots + raw text logs)

---

## DID

1. **G0 recon (SQL, 4 queries + negative controls).** Counted `organizer_applications`, `profiles.can_organize`, `profiles.organizer_approved_at`, `user_roles` role breakdown, and the full team/league table inventory.
2. **Capability-gate code read.** `src/lib/organizer-capability.ts` (the single definition of "who may organize"), `src/lib/leagues.functions.ts` (`createLeague`), `src/routes/leagues.new.tsx`, `src/routes/admin.organizers.tsx`.
3. **Team-league code read.** `src/lib/team-league.ts` (211 lines, state machine + admin-op policy), `src/lib/league-roster.functions.ts`, `src/lib/league-sheet-confirm.functions.ts` — to record the G2/G3/G5 guards that exist in code.
4. **Live UI recon as QA-Admin** (Playwright, chromium-1243, headless): `/leagues`, `/compete`, `/leagues/new`, `/admin/leagues`, `/admin/leagues/{id}`, `/admin/organizers`, team-league public + console, flex-league public + console + register. 9 screenshots + raw text.
5. **Route-graph verification** of the two child routes under `/leagues/$leagueId`.
6. **Parity research** (brief): Playtomic Leagues / LeagueApps Staff & Captain guides — the team-league parity bar.

## EVIDENCE

### G0 — does an organizer exist?
| Signal | Value | Negative control |
|---|---|---|
| `organizer_applications` | **0** | — |
| `profiles.can_organize = true` | **0 / 99** | 99 total profiles → query valid |
| `profiles.organizer_approved_at IS NOT NULL` | **0 / 99** | same |
| `user_roles` role = `organizer` | **0** | roles present: `user`=94, `admin`=3, `moderator`=1 → query valid |

**No Organizer-program participant exists.** But `organizer-capability.ts` allows **three** doors: `admin`, `profiles.can_organize`, `club_owner`. QA-Admin `428c162c…` holds `role=admin` → `canOrganize=true`. Founder `c4e67932…` is admin **and** owns **113 clubs**.
- Raw: `recon-team.out.txt` L5–64 (`/leagues` = ALL 5 · TEAM 1 · FLEX 4); `visit-admin-organizers.png` (queue renders, 0 rows).

### Team-league inventory (SQL)
| Table | Rows |
|---|---|
| `leagues` | **5** — 4 `flex_*` ACTIVE (owner = QA-Admin), 1 `format='team'` **DRAFT** |
| `league_seasons` | **4** — all belong to the 4 flex leagues, all `status='open'` |
| `league_divisions` | 12 (flex) |
| `league_teams` | **0** |
| `league_team_players` | **0** |
| `league_fixtures` | **0** |
| `league_fixture_squads` | **0** |
| `league_standings` | **0** |
| `league_match_events` | **0** |
| `season_close_jobs` | **0** |
| `organizer_earnings` / `organizer_payouts` | 0 / 0 |

Negative control: flex leagues **do** have 4 seasons → schema+query work; the team league genuinely has none.
The only team-format league: `bd141db4-53d8-4dd5-be47-844ad6a09761`, name **"ok"**, `status='draft'`, `organizer_id = c4e67932… (founder, do-not-touch)`, **0 seasons**.

### Live UI (QA-Admin)
- `/leagues` → "LEAGUE HALL", tabs ALL 5 / **TEAM LEAGUE 1** / FLEX LEAGUE 4; the team league shows `TEAM · INDEPENDENT · DRAFT`.
- `/compete` → Team League card ("Football 11v11 · Futsal 5v5") + `Create league` / `My organizing` visible (admin passes gate).
- `/leagues/new` → create-league form renders (name/sport/city/desc). Gate is **server-side** (`assertCanOrganize`); admin passes.
- `/admin/organizers` → "Organizer Applications" surface renders, **0 rows**.
- `/leagues/{team}/` (public) → tabs `OVERVIEW · HONOURS · FIXTURES · TEAMS · SCORERS · MVP · SEASONS` render; body = **"No seasons yet."** → Team League shell exists but is empty.
- Raw: `recon-team.out.txt`, screenshots `visit-*.png`.

### ⚠️ Independent defect found — organizer console & registration routes do not render
Navigating (logged-in admin, owner of the flex league) to:
- `/leagues/f901277a…/console` → renders the **public league page** (`h1 = "KL Tennis Singles Flex League"`), **no "Organizer console"** — confirmed again after a 6 s wait (`probe-console-6s`).
- `/leagues/bd141db4…/console` → public team page, no console.
- `/leagues/f901277a…/register/d5fb560d…` → public league page, no registration UI.

Root cause (structural): `routeTree.gen.ts` sets `'/leagues/$leagueId/console' → parentRoute: LeaguesLeagueIdRoute` (child of `/leagues/$leagueId`), but `src/routes/leagues.$leagueId.tsx` contains **no `<Outlet/>`** (grep: only `admin.leagues.tsx` has one). Child routes are therefore dropped and the parent public page renders instead. **This blocks G1 (create season) and G2 (register team) at the UI layer regardless of G0.**

### Parity bar (Playtomic / LeagueApps)
Organizer creates league+season → registration opens → captain registers a team (name + roster, min/max, fee) → add/invite players, transfer captaincy → round-robin fixtures published → **each side submits a lineup/score sheet → both captains confirm** → result moves the table → standings → season close → playoff bracket → champion. Both benchmarks enforce **captain-only roster edits** and **dual-side sheet confirmation**; staff can input/override scores and postpone. ILWIR models the same in code (`team-league.ts` state machine `draft→pending_approval→approved→confirmed→fixtures→in_play→playoffs→champion`; `TEAM_ADMIN_POLICY` incl. `pause/reopen/close_registration`, `replace_captain`, `regenerate_fixtures`, `record_forfeit`, `safe_delete` refuses when paid entries exist).

### G5 guards exist in code (cannot be exercised live)
- `ROSTER_FORBIDDEN_MESSAGE = "Only the team captain or the league organizer can change this roster."` (`league-roster.functions.ts:29`).
- `league_teams.captain_user_id` per side; `removeRosterPlayer` refuses to remove the captain ("Transfer the team first").
- `league-sheet-confirm.functions.ts` resolves `home.captain_user_id` / `away.captain_user_id`; `submitMatchSheet` guards "already waiting on the captains" / "Both captains have already signed"; the opponent captain is notified to sign their own sheet → an opponent cannot submit your sheet.

## FAILED
- None (no assertion failed). No PASS either — nothing was exercisable end-to-end.

## BLOCKED
| Case | Verdict | Reason / dependency |
|---|---|---|
| **G0** organizer exists | **BLOCKED (owner)** | `organizer_applications`=0, `can_organize`=0/99, `organizer_approved_at`=0/99, no `organizer` role. No approved organizer account exists. *(Nuance: admins/club-owners can organize; QA-Admin is admin, so the **capability** exists — only the Organizer **program** is empty.)* |
| **G1** create league+season → registration open | **BLOCKED (owner)** | No team-format league with a season exists (only team league is a founder-owned DRAFT, 0 seasons); creating one requires **writes** (forbidden this pass). Console route (the create-season UI) also does not render (see defect). |
| **G2** captains register teams / add players / transfer captaincy | **BLOCKED (owner)** | `league_teams`=0, `league_team_players`=0; `/leagues/$id/register/$seasonId` renders the public page (defect); needs a write-heavy multi-actor session. |
| **G3** fixtures → both captains submit sheets → result → table | **BLOCKED (owner)** | `league_fixtures`=0, `league_fixture_squads`=0, `league_standings`=0, `league_match_events`=0. |
| **G4** season close → playoff; staff postpone/cancel | **BLOCKED (owner)** | `season_close_jobs`=0; no active team season; postpone/cancel are staff actions requiring writes. |
| **G5** non-captain cannot edit roster; opponent cannot submit your sheet | **BLOCKED (owner)** | No teams/rosters/sheets exist to attack; guards verified only by **code read**, not live. |

Dependency for all: an approved organizer (or the use of an existing admin) **plus** write permission **plus** a populated team season.

## NOT DONE
- No live execution of G1–G5 (blocked above).
- Did not attempt to create a team league/season (writes prohibited; founder-owned draft untouched).
- Parity research kept to ~5 min (Playtomic/LeagueApps structure only; no deep feature-by-feature diff).
- Did not test `/leagues/$leagueId/team/$teamId` (no team row exists to load).

## NEXT
1. **Owner:** seed one approved organizer (`organizer_applications` → approve) **or** run G1–G5 as an admin, then run the full team journey in a **writable** QA pass.
2. **Owner/Eng:** fix the `/leagues/$leagueId` route — add `<Outlet/>` to `src/routes/leagues.$leagueId.tsx` so `…/console` and `…/register/$seasonId` render. This is not Team-League-specific; it also hides the Flex organizer console and season registration on the live build. **Recommend a dedicated bug ticket + a route-render regression test.**
3. Re-run L6 with: 1 organizer + 2 captains + 1 non-captain; verify G5 negative cases live.

## SKILLS TABLE
| Skill | Loaded | Used |
|---|---|---|
| `review` | ✅ | Route/gate code review of `organizer-capability.ts`, `leagues.functions.ts`, `team-league.ts`, roster/sheet functions; surfaced the missing-`<Outlet/>` route defect. |

## Self-score: 7.5 / 10
Solid, well-controlled SQL evidence (with negative controls) for G0 and the full team inventory; live UI confirmation as QA-Admin; and an **independent route-nesting defect** that explains why the console/register UI is unreachable. Deductions: no end-to-end case executed (all blocked), parity research shallow, and the console-defect root cause is inferred from the workspace source + live render rather than a bundle-level proof.

---
### Artifacts
- `evidence/store-first/lane-L6/recon-team.out.txt` — full UI text dumps
- `evidence/store-first/lane-L6/probe-team.out.txt` — console/register/admin probes
- `evidence/store-first/lane-L6/*.png` — screenshots (after-login, leagues, compete, leagues-new, admin-organizers, team public/console, flex console, admin league detail)
- `evidence/store-first/lane-L6/{pw,recon-team,probe-team,probe-console-6s}.mjs` — reproducible scripts
