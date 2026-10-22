# Journey — Team league (club/team competition)

**Owner lane:** LG · **Spec:** 022 `FR-040`, `FR-043`, `FR-044` · **Status:** documented
against the shipped route tree and server functions.

A team league is a **fixture-list** competition: the organizer registers teams,
generates a fixture list, captains sign the match sheet after each game, and
standings are recomputed from the sheets. The difference from the flex ladder is
who arranges what — here the organizer schedules, and the players attest.

Every row names the **route**, the **server function** that owns the transition,
and the **states** it moves through. States in `code` are literal values in
`league_seasons.status` / `league_fixtures.status` / `league_match_sheets.sheet_status`.

---

## 1. Register

| Step | Route | Server function | States |
|---|---|---|---|
| Browse leagues | `/leagues` | — | — |
| Open a league | `/leagues/$leagueId` | — | — |
| **Accept the Code of Conduct** | `/leagues/$leagueId/register/$seasonId` | `registerForLeagueSeason` | `draft` → `open` |
| Pay the entry fee | `/leagues/$leagueId/register/$seasonId` | `startLeagueTeamCheckout` | `pending_payment` → `confirmed` |
| Club enters a season | `/admin/leagues/$leagueId` | `enterClubInLeagueSeason` | — |
| Approve / reject a registration | `/admin/leagues/$leagueId` | `approveRegistration` / `rejectRegistration` | `pending` → `confirmed` \| `rejected` |

The conduct step is the same gate the flex ladder uses and lives in the same
place: the client hashes the **effective** conduct text and sends
`conduct_version_hash`; `registerForLeagueSeason` recomputes it with
`league_conduct_expected_hash()` and refuses anything else with
`[conduct_required]`. Acceptance is a server-side row in
`league_conduct_acceptances` — a browser flag was never evidence.

## 2. Fixtures

| Step | Route | Server function | States |
|---|---|---|---|
| Generate the fixture list | `/admin/leagues/$leagueId` | `generateFixtures` | fixture `scheduled` |
| Turn a fixture into a session | `/admin/leagues/$leagueId` | `scheduleFixtureAsSession` | fixture `scheduled` |
| Enter a result | `/leagues/$leagueId/console` | `enterResult` | `scheduled` → `played` |

Fixtures are created **only** through `generateFixtures`. Nothing in the product
seeds a fixture with SQL, and the console shows the count it produced so an
organizer can tell a generated list from an empty one.

## 3. Sign the sheet

| Step | Route | Server function | States |
|---|---|---|---|
| Submit a match sheet | `/leagues/$leagueId/console` | `submitMatchSheet` | sheet `draft` → `submitted` |
| Confirm (other captain) | `/leagues/$leagueId/console` | `confirmMatchSheet` | `submitted` → `confirmed` |
| Dispute | `/leagues/$leagueId/console` | `disputeMatchSheet` | `submitted` → `disputed` |
| **Reopen a disputed sheet** | `/leagues/$leagueId/console` | `reopenMatchSheet` | `disputed` → `draft` |
| Auto-confirm after 48 h | cron | `autoConfirmStaleMatchSheets` | `pending_confirm` → `auto_confirmed` |

**One** `autoConfirmStaleMatchSheets` exists, in
`league-sheet-confirm.functions.ts`, and it is the audited one: organizer OR admin
OR super_admin, a single documented 48 h window derived from
`SHEET_AUTO_CONFIRM_HOURS`, no caller-supplied threshold, and one audit row
(`league.sheets_auto_confirmed`) naming how many sheets flipped. Every caller —
including the admin page — imports it from there.

A disputed sheet used to be invisible: the console never selected `sheet_status`,
so a captain who disagreed had nowhere to go and the organizer had no way to
resolve it. The console now shows a disputed chip and a **Reopen sheet** action,
gated on `sheet_status === "disputed"`, and the reopen writes a
`league.sheet_reopened` audit row with the actor, fixture and league. Reopening
clears both signatures, so the sheet has to be signed again from scratch.

## 4. Standings, MVP and close

| Step | Route | Server function | Result |
|---|---|---|---|
| Standings | `/leagues/$leagueId` | recomputed from confirmed sheets | — |
| Fixture MVP / vote | `/leagues/$leagueId/console` | `getFixtureMvp` / `castLeagueMvpVote` / `clearLeagueMvpVote` | — |
| Season MVPs | `/leagues/$leagueId` | `getSeasonMvps` | — |
| Close readiness checklist | `/admin/leagues/$leagueId` | `getSeasonCloseReadiness` | blockers listed |
| **Close the season** | `/admin/leagues/$leagueId` | `closeLeagueSeason` | `active` → `completed` |
| Archive the league | `/admin/leagues/$leagueId` | `adminArchiveLeague` | league `archived` |

Closing emits the honours rows (`season_complete` for every roster member with
their rank, `champion` for the rank-1 roster) and seeds the Playoffs. The close
control **stays enabled** when the season is not ready — the organizer may
override — but an override costs a typed season name and an audit row naming
exactly what was outstanding at that moment (unplayed fixtures, disputed sheets,
played-without-sign-off, unpaid teams), not the word "forced".

---

## Routes this journey touches

`/leagues` · `/leagues/$leagueId` · `/leagues/$leagueId/register/$seasonId` ·
`/leagues/$leagueId/console` · `/leagues/$leagueId/team/$teamId` ·
`/admin/leagues` · `/admin/leagues/$leagueId`
