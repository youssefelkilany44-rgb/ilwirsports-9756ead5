# Spec 024 — Team League Phase A: reference products

Read date: 2026-10-26. Method: WebFetch and WebSearch were run in this pass.

**Network status.** Direct page fetches failed at DNS for every target (`getaddrinfo ENOTFOUND`): futbola.my, fotmob.com, leagueapps.com, teamsnap.com, sofascore.com. Those product pages were **not fetched**. WebSearch worked, but it returns search snippets and third-party listings, not the product pages. Each claim below is tagged:

- `[SCREENSHOT]` read from the owner's screenshot `docs/agentic/screenshots/team-league-futbola/screencapture-futbola-my-tournament-html-2026-10-26-16_08_00.png`. Verified by viewing the image.
- `[SEARCH]` from a WebSearch snippet only. UNVERIFIED — not fetched (network). Treat as a lead, not a fact.
- `UNVERIFIED — not fetched (network)` where no source could be reached.

No numbers were invented. Where a number is not on the screenshot or in a snippet, it is not stated.

---

## 1. futbola.my — Semi Veteran League, Season 2 · 2026 (primary reference)

Screenshot evidence `[SCREENSHOT]`:

- Header: "FUTBOLA SVL", league name, "Season 2 · 2026", "6 teams · Double round-robin · 10 matchweeks · 30 matches".
- League status card: "Matchweek 8 complete · Next matches · 16 October 2026".
- Tabs: Overview · Table · Matches · Stats · Teams.
- Latest results (Matchweek 8, with timestamps and FT label) and Next up (Matchweek 9, with times).
- League table: Pos, Team (crest + short code), P, W, D, L, GF, GA, GD, Pts, Form (last five coloured chips W/D/L). Footnote: "Provisional ordering is points, goal difference, goals scored, then team name until official tie-break rules are added." The table is labelled "After Matchweek 8".
- Match Centre: matchweek picker, match list with FT scores, match details with a goal timeline (minute, player, assist name, "Goal" link), an MVP line, and three media links: Full Match, Veo, Gallery. Sub-tabs Details · Lineups · Stats.
- Season leaders: Top scorers, Top assists, Yellow cards, Red cards. Top five each with "View all".
- Season 2 Teams: crest and short code tiles, each linking to a team page.

Relevance to ILWIR: the layout is the target for Overview / Table / Fixtures / Teams / Leaders. Our gaps are in `journey.md` §1 (P2–P7). Two points to copy: the provisional tie-break footnote (we must state the real rule), and the media-link row on each match.

Not known from the screenshot: back-end model, who enters results, and whether there is a Stats tab with data. `UNVERIFIED — not fetched (network)` for anything beyond the screenshot.

## 2. Sofascore — league page (match and leaders reference)

- `[SEARCH]` none run for Sofascore specifically. WebFetch of sofascore.com failed (DNS). `UNVERIFIED — not fetched (network)`.
- Expected use: league standings, match detail with lineups, player leaders. Do not claim any feature until a page is read.

## 3. FotMob — league table, matches, stats, teams (match-centre reference)

- `[SEARCH]` a WebSearch returned third-party scrapers and tools that draw on FotMob data. They state that a league has standings with home/away/form splits, season fixtures and results, top players by rating, goals and assists, and per-match team stats (possession, xG, shots).
- `[SEARCH]` The same search did not find FotMob's own tab layout. The tab names Matches / Stats / Teams are UNVERIFIED for FotMob itself.
- Caution for our scope: FotMob's stats (possession, xG, shots) are OUT of scope for Phase A (owner Q3: no shots or possession).
- Sources seen (secondhand): soccerdata.readthedocs.io/en/stable/datasources/FotMob.html; apify.com/normdata/fotmob-scraper; apify.com/incognito_mode/fotmob-league-scraper.

## 4. LeagueApps (organiser and staff roles reference)

- `[SEARCH]` LeagueApps Play app listing (apps.apple.com/us/app/leagueapps-play/id1534160239): designated coaches and staff can enter game scores in the mobile app, create games and events, send RSVP reminders, track attendance; players and parents see schedules and tournament brackets.
- `[SEARCH]` GetApp listing (getapp.com/club-management-software/a/leagueapps): organisers can make standings and schedules publicly visible; rapid results entry with one-click participant notifications. Review-site summary, not the vendor's own page.
- `[SEARCH]` Staff role: no source found for a dedicated scorekeeper role separate from coach or admin. Our scoped "league staff" role (owner Q4) has no confirmed external equivalent.
- Relevance: supports the captain-enters-results pattern (owner Q2) and the staff-approval step. Pricing and plans: UNVERIFIED — not fetched (network). Nothing about pricing is used in this spec.

## 5. TeamSnap and Spond (team and availability reference)

- TeamSnap: WebFetch failed (DNS). `UNVERIFIED — not fetched (network)`. Not searched further in this pass.
- Spond: not attempted in this pass. `UNVERIFIED — not fetched (network)`.
- Relevance: team-level roster and availability. Out of Phase A scope; listed for completeness only.

---

## 6. What we take from the set (decisions for the spec)

| Pattern | Source | Used in spec |
|---|---|---|
| Matchweek picker and status card ("Matchweek N complete / next matches") | futbola `[SCREENSHOT]` | FR-004, FR-005 |
| Tie-break footnote under the table | futbola `[SCREENSHOT]` | FR-006 |
| Goal timeline plus MVP plus Full Match / Veo / Gallery links | futbola `[SCREENSHOT]` | FR-011, FR-012 |
| Leaders in four boards with "View all" | futbola `[SCREENSHOT]` | FR-014 |
| Staff enter results, scoped to one league | LeagueApps `[SEARCH]` (coach and staff entry) | FR-020, FR-024 |
| Standings and schedule visible to the public | LeagueApps `[SEARCH]` | FR-004 |
| Shots, possession, xG | FotMob `[SEARCH]` | Excluded (owner Q3) |

## 7. Unverified items (for the spec's "UNVERIFIED" list)

1. futbola.my back-end model and who enters results `UNVERIFIED — not fetched (network)`.
2. FotMob, Sofascore, LeagueApps, TeamSnap, Spond own pages `UNVERIFIED — not fetched (network)`.
3. Veo and Google Photos share-link behaviour: not checked. The default in the owner answers is pasted URLs only.
4. Sources from WebSearch are secondhand snippets, not product pages.
