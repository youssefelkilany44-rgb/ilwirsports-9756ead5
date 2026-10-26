# Spec 024 — Team League, Phase A (discovery) brief

Status: **Phase A only (understand and decide). No code until the owner answers §5 and the chain
specify → clarify → plan → tasks → analyze has run.** Flex League is out of scope (owner: "Flex is good").

## 1. Why
The owner doesn't yet see how Team League works end to end, and likes the futbola.my league page
(`docs/agentic/screenshots/team-league-futbola/screencapture-futbola-my-tournament-html-2026-10-26-16_08_00.png`).
Goal: one clear journey, screen by screen, for the public, team captains, players and ILWIR staff, with a
league admin panel and a premium public league page.

## 2. What already exists in our code (verified 2026-10-26, file evidence)
- **Tables:** `leagues`, `league_seasons`, `league_divisions`, `league_teams`, `league_team_players`,
  `league_fixtures` (home/away score, `sheet_status` draft → pending_confirm → confirmed / disputed, per-side
  captain confirmation), `league_fixture_squads` (named squad per fixture, squad lock window),
  `league_match_events` (goal, own_goal, assist, yellow, red; optional minute; only for players named in the
  squad), `league_standings` + snapshot (derived only from the scoreline), `league_mvp_votes`,
  `league_season_celebrations`, `league_conduct_acceptances`, `season_close_jobs` (daily auto-close cron live).
- **Rules already enforced in SQL:** a goal can't move the table (events are attribution only); you can only be
  credited for a match you were named in; both captains must sign the sheet; a dispute goes to the organizer;
  postponement requests; squad lock.
- **Screens:** `/leagues`, `/leagues/new`, `/leagues/$id`, `/leagues/$id/register/$seasonId`,
  `/leagues/$id/console` (organizer console), `/leagues/$id/team/$teamId`, admin `/admin/leagues*`,
  `/admin/competitions*` (7-tab one-flow admin from Phase C3-E-i), Staff Lens inline actions (C3-E-h).
- **MCP:** `staff_team_league_action`, `staff_manage_league_lifecycle`, `competition_staff_action`,
  `admin_standings_review`, `admin_season_close_readiness`, `admin_close_season`.

## 3. futbola.my league page — what it shows (public front end only; their back end is not visible to us)
Header (league name, season, format "6 teams · double round-robin · 10 matchweeks", status "Matchweek 8
complete · next matches 16 Oct") → tabs Overview / Table / Matches / Stats / Teams → Latest results + Next up
by matchweek → League table (P W D L GF GA GD Pts + last-5 form chips, tie-break note) → Match Centre
(matchweek picker, match list, match details with goal timeline, MVP, links Full Match / Veo / Gallery; tabs
Details / Lineups / Stats) → Season leaders (top scorers, assists, yellow, red, "view all") → Teams grid (crest,
short code) → team pages.

## 4. Gap list (ours vs that page) — to confirm in Phase A
| Area | We have | Missing / to design |
|---|---|---|
| Matchweeks | fixtures with dates | matchweek number + "matchweek complete / next" status |
| Table | standings | last-5 form chips, tie-break rule shown, "after matchweek N" |
| Match centre | score, sheet, events, squads, MVP | public timeline view, Lineups tab, media links (full match video, Veo, gallery), match stats (shots etc. — no data yet) |
| Season leaders | events data | leaders board (goals, assists, yellow, red) + view-all pages |
| Teams | team page route | crest/short code, squad list, team stats, results |
| Admin | console + admin tabs + Staff Lens | a focused "League admin" sub-panel per league: setup → teams → fixtures → results/sheets → disputes → media → close |
| Roles | organizer, captains, staff | "league staff" role scoped to one league (sub-admin) — needs a decision |

## 5. Questions for the owner (answers go in `clarifications.md`)
1. Who can create a Team League — ILWIR staff only, or clubs/organizers too (staff approve)?
2. Who enters scores and match stats — staff only; organizer enters + both captains confirm + staff settles
   disputes (today's model); or each captain enters their own team's events and staff reviews before publish?
3. How deep is match detail — scorers/assists/cards/MVP (have now); plus lineups + video/gallery links; plus team
   stats (shots, possession)?
4. Should a league have its own "League admin" sub-panel with a scoped role (league staff who are not full
   admins)?
5. Media: are full-match videos/Veo links hosted elsewhere (YouTube/Veo URL pasted by staff) or uploaded?
6. Tie-break order: points → goal difference → goals scored → head-to-head? (futbola shows a provisional rule.)

## 6. Phase A deliverables (cloud coordinator, after answers)
- `specs/024-team-league-phase-a/journey.md`: every screen for public, player, captain, league staff, ILWIR admin
  (input → validation → output → empty/loading/error states), mapped to existing routes/RPCs.
- `research.md`: 3–5 reference league products (e.g. futbola.my, FotMob/Sofascore league pages, LeagueApps,
  TeamSnap) — what they show and who inputs what, with URLs and read dates.
- Then the spec-kit chain into `spec.md` / `plan.md` / `tasks.md` (Phase B build tasks), reusing the existing
  tables; any new data in new tables only.
