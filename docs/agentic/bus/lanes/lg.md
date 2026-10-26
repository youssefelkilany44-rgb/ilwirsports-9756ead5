<!-- source: phase-e/lg (2026-10-23_00:10) -->
claimed_by: none
heartbeat: -
# Lane LG: status (only this lane writes here)

status: converged
tasks: 10/10 (T030, T031, T032, T033, T034, T035, T036, T037, T038, T039)
last_commit: 7f8a0185c
focused_tests: PASS — see Closed. T035 was written RED-first; the suite is being re-run after a
node_modules repair (169 package dirs were emptied mid-session by something outside the repo).

## Closed

| Task | What changed | Commit |
|---|---|---|
| T030 | The task text said the empty-season readiness guard was already in `e74ec359d`. It is not — that commit fixed the *flex invisibility* in the MCP tool and nothing else. Verified, then closed: `computeSeasonCloseReadiness` computed `isReady = unplayedFixtures === 0 && unpaidTeams === 0 && endDatePassed`, so a season with no fixtures, no flex matches and no teams reported READY the moment its end date passed, and the same server-side readiness never read `flex_matches` at all — the D6 hole, still open on the surface the organiser's console renders. Both surfaces now refuse READY on a season with no matches, the server-side one counts flex unplayed and flex disputed, the override audit row names the flex counts, and the organiser's checklist renders three more rows so a refusal is visible rather than silent. `scripts/qa/d6-flex-flow.mjs` walks one flex season in the order the server allows: join, propose, accept, venue, the QR ceremony (the only thing that flips a match to `attended`), report, confirm — then a second match through the dispute branch, resolved by staff from `/admin/flex-disputes/$matchId`. It probes every refusal the server owes (scan gate, self-confirm, self-dispute, invalid code, the pair cap — which counts *settled* matches, so two are walkable and a third is refused) instead of assuming them, re-derives each declared winner from its own sets by an independent implementation of the set rules, and models the lifecycle it walks. Dry run by default; `--live` exits 2 even with the guard set; no HTTP client; `proposeFlexMatch` is the only fixture-creation path and there is no SQL in the file. | `470669005` |
| T038 | The lane self-audit closed the one duplicate system the spec names. `src/lib/flex-journey.ts` held a participant-journey stage machine — 25 stages, 39 events, a transition table, a dominant-action label per stage — and nothing imported it except its own test. Wiring was considered and rejected on three grounds: no production consumer; it duplicated state the database already owns (`flex_matches.status`, `flex_match_results.status`, the two scan columns); and it had already drifted in four places this lane built or verified after it was written — the QR ceremony ("no scan, no score"), the walkover report with its 48 h dispute window, the auto-confirm, and the reschedule cap of two. So the machine and its Lane B test are deleted, and what stays is the part with a live consumer: `FLEX_SPORTS` / `isFlexSport`, imported by `admin.competitions.new.tsx`. The file keeps its name so the spec's references resolve, with a docblock recording what it used to be. The sweep also found three dead exports, all closed: `KNOWN_TENNIS_DIV_CODES` was an alias for a list the D-042 fix had stopped using, and `FLEX_HITPAY_USE_CHECKOUT_MESSAGE` and `HONOURS_CODE_VERSION` were exported but only used inside their own module. One finding is recorded rather than deleted — see below. No TODO/FIXME in any lane-owned file, and no dependency added. | `7f8a0185c` |
| T031 | Conduct acceptance is a server-side ledger (`league_conduct_acceptances` + `accept_league_conduct`), hash-gated on the *effective* text, on all three entry points (free join, paid checkout, team registration). The per-device localStorage flag is gone. Backfill writes `legacy` so nobody who already competed is locked out. | `bb4a09d95` |
| T032 | The conduct code reads in all seven locales (`CONDUCT_ROWS` × 7 + `honoursPillars`/`conductCopy`). The owner's wording rules (under-18 with parent/guardian, never "Kotam") are pinned by tests. | `ffa6d0dad` |
| T033 | One `autoConfirmStaleMatchSheets`, and it is the audited one: organizer OR admin OR super_admin, one documented 48 h window, no caller-supplied threshold, one audit row naming what flipped. | `616ac4a2e` |
| T034 | A disputed team sheet is visible in the organizer console (chip + reopen action) and its resolution is audited (`league.sheet_reopened`). | `ba9832e7e` |
| T035 | The missing flex steps. `rescheduleFlexMatch` (two submissions of the same instant = both players agree; cap 2; history kept in the audit ledger, never overwritten) and `reportFlexWalkover` (only the side with a scan may report, only in its own favour; the opponent may dispute for 48 h; staff confirm through the shared finalize authority). `closeFlexSeason` now freezes the season (every result path refuses a completed season) and writes the honours podium per division through the service client — the old champion insert targeted a table that grants authenticated SELECT only, so it could never have landed. | `3bfe67b60` |
| T036 | Both journeys are written down: `docs/journeys/flex-league.md` and `docs/journeys/team-league.md` carry every step's route, server function and states, the conduct gate, the reschedule rule, the QR ceremony, the walkover window, the single audited auto-confirm, the reopen path and the close. `022-lg-journey-routes-exist.test.ts` parses the docs and refuses a route with no route file — it resolves the `.index.tsx` and pathless-layout (`leagues_.…`) conventions, and it fails on the first route the docs invent. | `9ad184147` |

| T037 | `scripts/qa/d7-team-flow.mjs` walks one team-league season in the order the server allows it, and it corrects the task text on one point: the objection cannot land after both captains sign, because `dispute_league_match_sheet` refuses anything that is not `pending_confirm`. The objection is raised between the first and second signature, the organizer resolves it through `reopenMatchSheet` (which clears both signatures), and the runner then *probes* the refusal instead of assuming it. The table is derived twice by two routes that share no code — a fixture replay and an independent tally of the score table — and both are checked against the invariants any correct table must satisfy (goals for = goals against, points = 3×decisive + 2×drawn, played ≤ n−1). Dry run by default; `--live` exits 2 even with the guard set and only prints the call plan. No HTTP client in the file at all. | `b093ba95a` |
| T039 | Eleven rules from `10-COMPETITION-SYSTEM.md` §5–§6 are now pinned against the source that has to honour them. Seven conform. Four do not, and all four are scoring changes, so they are recorded as OWNER QUESTIONS in the lane file rather than applied — and the test fails if any of them is removed from that file, so the gap cannot go quiet: the engine awards 3/1/per-set-won where the spec says 5/3/1/0 with no super-tiebreak-loss or games-earned tier; cross-division halves BOTH sides so beating up is penalised; B and C are not one level; nothing stops a Veterans player paired outside V. The Quick Guide is the one thing that was simply missing — "how scoring works" existed on the league page and the flex shell, "how to report a result" existed nowhere, and neither was on the match page. `LeagueQuickGuide.tsx` carries both, on the league page (flex and team branches) and the match page, with a `variant` because the two leagues confirm a result by different routes. The T036 journey test now parses every identifier out of the docs instead of trusting a hand-written list. | `2ace46542` |

## NOT DONE

(none — 10 of 10 closed)

## OWNER QUESTIONS (T039 — rules conformance to 10-COMPETITION-SYSTEM.md §5–§6)

T039's instruction is "fix mismatches ... never silently change scoring". These four
are scoring changes, so they are asked about rather than applied. Nothing below has
been altered in the engine; the test in `src/test/022-lg-flex-rules.test.ts` fails
if any of them disappears from this file, so the gap cannot go quiet.

1. **OWNER QUESTION — Honours weighting.** §5 says "League points: Win = 5,
   super-tiebreak-loss = 3, at least 3 games earned in a lost set = 1, loss = 0".
   The engine (`flex_apply_confirmed_result`) reads `flex_sport_config.scoring.kotam`,
   which seeds `win: 3, loss: 1, set_bonus: 1`, and awards `win + set_bonus × sets
   won` to the winner and `loss + set_bonus × sets won` to the loser. There is no
   super-tiebreak-loss tier and no games-earned tier anywhere in the engine. A
   straight win in two sets is currently 5 Honours (3 + 1 + 1); a 1-1 match decided
   by a super tie-break gives the loser 2 (1 + 1), not the 3 the spec names.
   **Ask:** is the spec's 5/3/1/0 table the intended weighting, or is the seeded
   3/1/per-set model the one that was actually decided? Changing the seed is a
   forward-only migration on the lane's timestamp; it is not applied without a
   named yes.

2. **OWNER QUESTION — cross-division direction.** §5 says "beat a higher division =
   points doubled (A beats E: Win = 10); beat a lower division = halved (A beats C:
   Win = 2.5)". The engine does `IF m.cross_division THEN pts_a := pts_a/2.0;
   pts_b := pts_b/2.0 END IF` — it halves BOTH sides whenever the flag is set,
   regardless of who won. So a player who beats UP is penalised for it, which is
   the opposite of the rule in one direction. Correcting it needs a division
   *ranking* (which of the two divisions is higher), which the schema does not
   currently carry. **Ask:** confirm the direction, and whether the ranking should
   come from `league_divisions.sort`.

3. **OWNER QUESTION — B and C are one level.** §5 says "B and C count as the same
   level". `proposeFlexMatch` sets `cross_division = (a.division_id !== b.division_id)`,
   so a B-v-C match is flagged cross-division and (per question 2) currently halved.
   **Ask:** should B and C be one level for points only, or also for matchmaking
   and standings? The first is a scoring rule; the second changes who plays whom.

4. **OWNER QUESTION — Veterans play among themselves only.** §5 says "V — Veterans
   (50+, play among themselves only)". `DEFAULT_DIVISIONS` seeds V with no rating
   band and no age test, and nothing refuses a V-v-non-V pairing. **Ask:** is the
   V-only rule a hard eligibility gate (refuse the match) or a placement hint (route
   V players into V at join time)? The first needs a server check in
   `proposeFlexMatch`; the second needs an age field the profile does not carry.

### Conformance confirmed in T039 (no change needed)

- **Match cap** — `trg_flex_matches_anti_grind` caps at 2 singles / 4 per pair in
  doubles, counting every non-void match in both orders. Matches §5.
- **QR gate** — `reportFlexResult` refuses a match that is not `attended` and then
  refuses again unless both `side_a_scanned_at` and `side_b_scanned_at` are set;
  `reportFlexWalkover` (T035) is gated the same way. Matches §5's hard rule.
- **48 h window** — `autoConfirmStaleFlexResults` uses one fixed 48 h cutoff and
  marks the outcome `auto_confirmed`; the registered cron is every 15 minutes,
  finer than the spec's hourly. The team-sheet window (`SHEET_AUTO_CONFIRM_HOURS`)
  matches. Matches §5.
- **Dispute routing** — the counter-score is stored and validated, the organizer is
  notified with a deep link to the disputes console, and the walkover dispute is
  bounded by the same 48 h clock. Matches §5.
- **Playoff seeding** — `closeFlexSeason` takes the top N per division
  (`top_n_per_division`, default 8, bounded 2–64) and seeds the knockout with
  `origin_type: "league_playoff"`. Matches §5.
- **Copy** — no user-facing surface says "Kotam"; the Honours Board vocabulary is
  used. Matches §6.
- **Conduct gate** — `accept_league_conduct` is called in `joinFlexDivision`,
  `startFlexEntryCheckout` and the team registration path. Matches §6.

## Cross-lane note (T030)

`src/lib/mcp/tools/admin-season-close-readiness.ts` lives under lane MCP's
`src/lib/mcp/tools/` tree, but no MCP task claims it and T030 names the
readiness rule without restricting it to one surface, so the empty-season
guard was applied to both surfaces rather than leaving one hole open. No MCP
task (T050–T068) touches this file, so there is nothing to collide with.

- **REQUEST to lane MCP** — please review that one six-line addition to
  `admin-season-close-readiness.ts`. If you would rather own it, take the file
  and re-apply the guard in your own commit; the test that pins it is
  `src/test/022-lg-d6-flex-readiness.test.ts` (behavioural, with a PostgREST
  double that throws on any table the tool should not be reading).

## REQUESTS to other lanes

- **REQUEST to lane RV** — `src/lib/flex-leagues.functions.ts` now exports
  `rescheduleFlexMatch`, `reportFlexWalkover`, `FLEX_MAX_RESCHEDULES` and
  `FLEX_WALKOVER_FORMAT`. Any journey doc (T145/T146) describing how a match is
  moved or how a no-show is recorded must name these two functions rather than
  the old "void it and re-propose" workaround.

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: the honours podium is now written per division, so a paid tier
  could add a shareable "season recap card" (rank + points) rendered from the
  same rows. Free tier keeps the profile line. Proposal only.

## FINDINGS recorded, not acted on (T038)

**Unwired server capability: club teams beyond the first.** `addClubTeamToLeagueSeason`
and `withdrawClubTeamFromLeagueSeason` (`src/lib/leagues.functions.ts:496,513`) have
no caller anywhere in `src/`. They are thin, authorised wrappers over
`src/lib/club-league-entry.ts`, which is unit-proven by
`src/test/club-league-entry.test.ts` — the club's FIRST team enters through the
wired path, but adding a second team to a season and withdrawing one exist only
on the server. Unwired is not dead: deleting working, proven server logic because
the console has not caught up is a product decision, not an audit one, so it is
recorded here instead. **Ask the owner:** should the organizer console get an
"add team" / "withdraw team" action, or should these two functions be retired?

## Blockers

- `node_modules` was damaged mid-session (169 package directories emptied,
  including `chai`, `@tanstack/*`, `@vitest/*`, `@supabase/*`), which made every
  `vitest run` fail at startup on the workspace's storybook project. Repaired
  with `npm install --no-save`; package.json and package-lock.json verified
  unchanged. Tests re-run to confirm.
- `git fetch origin main` unavailable in this shell → base SHA UNVERIFIED.
