# Admin league page: every input, the server function it calls, and the result

Page: `/admin/leagues/$leagueId` (`src/routes/admin.leagues.$leagueId.tsx`).
Status: this is the MAP only (C3-E-i). The owner's one-flow layout (Create, Manage season, Players, Matches, Disputes, Payments, Close) is NOT built; the page still shows the panels listed here. Controls are not removed in this pass, and no dead or duplicate button has been proven absent yet.

Guard notation: "staff" = `requireCompetitionStaff` (server, `COMPETITION_ROLES`). "RPC" = a SECURITY DEFINER SQL function that writes `admin_audit_log` in the same transaction as the change. Functions marked "existing" were not re-audited in this pass; their guard and audit are whatever that function already does.

| # | Panel | Input | Server function | Guard | Writes and audit | Result shown |
|---|---|---|---|---|---|---|
| 1 | League details | name, sport, city, region, description, logo | `staffUpdateLeague` | staff | RPC `manage_league_lifecycle` `league.update` (field allow-list; audited before/after) | toast saved; page refetch |
| 2 | League visibility | Hide / Show | `staffManageLifecycle` (`league.hide` / `league.show`) | staff | RPC `manage_league_lifecycle` (audited) | toast saved |
| 3 | League archive | Archive | `staffManageLifecycle` (`league.archive`) | staff | RPC; archives the league and closes its seasons' registration (audited) | toast archived |
| 4 | League delete | Check, then Delete (after confirm) | `staffPreviewLeagueDelete`, then `staffDeleteLeague` | staff | `league_delete_counts` (read); `delete_league_if_unused` refuses paid, pending, active, played, scheduled, open, club-honour and kept-history records, otherwise audited `league.delete` | counts list with localized labels; blocked text and Archive offer |
| 5 | Season details | name, starts, ends, max teams, code of conduct | `staffUpdateSeason` | staff | RPC `season.update` (field allow-list; audited) | toast saved |
| 6 | Season entry price | RM amount (strict, no silent zero), confirm | `staffSetSeasonEntryPrice` | staff | RPC `season.price.update`: future payments only, paid and pending amounts untouched, audited old and new; refused for completed seasons; expected price compared under lock | toast saved (future payments only); completed seasons show "price locked" |
| 7 | Season visibility, registration, archive | Hide / Show / Archive / Open / Close registration | `staffManageLifecycle` (`season.*`) | staff | RPC `manage_league_lifecycle` (audited) | toast saved or archived |
| 8 | Season reopen | Reason (8 or more characters), Reopen | `staffManageLifecycle` (`season.reopen`) | staff; pre-check `seasonReopenDecision` | RPC; refused while the league is hidden, archived or draft, the season is hidden, or it is not completed (audited on success) | toast reopened, or the refusal reason |
| 9 | Season close | Close (readiness checklist first) | `getSeasonCloseReadiness`, then `executeSeasonCloseWithReadiness` with `closeFlexSeason` (flex) or `closeLeagueSeason` (team) | existing close gate | existing: disputes block unless staff override with a reason; override audited before the close | toast closed, or the blocking checklist |
| 10 | Season delete | Check, then Delete (after confirm) | `staffPreviewSeasonDelete`, then `staffDeleteSeason` (sends the previewed record back) | staff | `season_delete_counts` (read); `delete_season_if_unused` re-checks the record under lock and refuses on the same blockers, audited `season.delete` | counts list; blocked text and Archive offer; a changed record asks staff to check again |
| 11 | Player issues | Load (on request) | `staffGetSeasonPlayerIssues` | staff; read-only | reads `order_entitlements`, `payments` (status failed), `flex_matches` (status disputed), `profiles` | per-player failed payments and disputed matches; "failed joins and conduct refusals are not recorded yet" |
| 12 | Create season | name, dates, entry fee, max teams, code of conduct | `createFlexSeason` (flex) or `createSeason` (team) | existing create engine | the shared audited create path | toast created |
| 13 | Season staff controls | Void a fixture | `voidFixture` | existing | existing | toast with the function's summary |
| 14 | Season staff controls | Auto-confirm stale match sheets | `autoConfirmStaleMatchSheets` | existing | existing | toast with the function's summary |
| 15 | Season staff controls | Postponement queue: decide a request | `listPostponementRequests`, `decidePostponement` | existing | existing | list and toast |
| 16 | Season staff controls | Notify captains | `notifySeasonCaptains` | existing | existing | toast |

Notes for the coordinator:
- Rows 1 to 10 and 12 go through the server guard first; hiding a button is not the guard.
- Row 6 writes only `league_seasons`. It does not change `league_teams.amount_cents` or `orders.total_cents`, which the test `022-c3-league-lifecycle.pglite` proves.
- Row 11 is the only read-only panel added in C4. Failed joins and conduct-gate refusals are shown as not recorded because no table records them yet.
- MCP tools for these writes: `staff_manage_league_lifecycle` (rows 1 to 10 and 12, preview then confirm). Rows 13 to 16 are existing MCP or server paths and were not re-listed here.
- Not done: the one-flow layout, the Players, Matches, Disputes, Payments and Close tabs as separate sections, the staff Lens inline actions (C3-E-h), and the staff reschedule UI (C3-E-f).
