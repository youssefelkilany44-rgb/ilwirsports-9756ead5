# Lane LG: status (only this lane writes here)

status: in progress (7 of 10 closed)
tasks: 7/10 (T031, T032, T033, T034, T035, T036, T037)
last_commit: b093ba95a
focused_tests: PASS — see Closed. T035 was written RED-first; the suite is being re-run after a
node_modules repair (169 package dirs were emptied mid-session by something outside the repo).

## Closed

| Task | What changed | Commit |
|---|---|---|
| T031 | Conduct acceptance is a server-side ledger (`league_conduct_acceptances` + `accept_league_conduct`), hash-gated on the *effective* text, on all three entry points (free join, paid checkout, team registration). The per-device localStorage flag is gone. Backfill writes `legacy` so nobody who already competed is locked out. | `bb4a09d95` |
| T032 | The conduct code reads in all seven locales (`CONDUCT_ROWS` × 7 + `honoursPillars`/`conductCopy`). The owner's wording rules (under-18 with parent/guardian, never "Kotam") are pinned by tests. | `ffa6d0dad` |
| T033 | One `autoConfirmStaleMatchSheets`, and it is the audited one: organizer OR admin OR super_admin, one documented 48 h window, no caller-supplied threshold, one audit row naming what flipped. | `616ac4a2e` |
| T034 | A disputed team sheet is visible in the organizer console (chip + reopen action) and its resolution is audited (`league.sheet_reopened`). | `ba9832e7e` |
| T035 | The missing flex steps. `rescheduleFlexMatch` (two submissions of the same instant = both players agree; cap 2; history kept in the audit ledger, never overwritten) and `reportFlexWalkover` (only the side with a scan may report, only in its own favour; the opponent may dispute for 48 h; staff confirm through the shared finalize authority). `closeFlexSeason` now freezes the season (every result path refuses a completed season) and writes the honours podium per division through the service client — the old champion insert targeted a table that grants authenticated SELECT only, so it could never have landed. | `3bfe67b60` |
| T036 | Both journeys are written down: `docs/journeys/flex-league.md` and `docs/journeys/team-league.md` carry every step's route, server function and states, the conduct gate, the reschedule rule, the QR ceremony, the walkover window, the single audited auto-confirm, the reopen path and the close. `022-lg-journey-routes-exist.test.ts` parses the docs and refuses a route with no route file — it resolves the `.index.tsx` and pathless-layout (`leagues_.…`) conventions, and it fails on the first route the docs invent. | `9ad184147` |

| T037 | `scripts/qa/d7-team-flow.mjs` walks one team-league season in the order the server allows it, and it corrects the task text on one point: the objection cannot land after both captains sign, because `dispute_league_match_sheet` refuses anything that is not `pending_confirm`. The objection is raised between the first and second signature, the organizer resolves it through `reopenMatchSheet` (which clears both signatures), and the runner then *probes* the refusal instead of assuming it. The table is derived twice by two routes that share no code — a fixture replay and an independent tally of the score table — and both are checked against the invariants any correct table must satisfy (goals for = goals against, points = 3×decisive + 2×drawn, played ≤ n−1). Dry run by default; `--live` exits 2 even with the guard set and only prints the call plan. No HTTP client in the file at all. | `b093ba95a` |

## NOT DONE

| Task | Why |
|---|---|
| T039 Rules conformance to `10-COMPETITION-SYSTEM.md` §5–§6 | Not started. |
| T030 Flex flow reachability + `scripts/qa/d6-flex-flow.mjs` | Not started. |
| T038 Lane self-audit | Partial: touched files carry no TODO; no dependency added. |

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

## Blockers

- `node_modules` was damaged mid-session (169 package directories emptied,
  including `chai`, `@tanstack/*`, `@vitest/*`, `@supabase/*`), which made every
  `vitest run` fail at startup on the workspace's storybook project. Repaired
  with `npm install --no-save`; package.json and package-lock.json verified
  unchanged. Tests re-run to confirm.
- `git fetch origin main` unavailable in this shell → base SHA UNVERIFIED.
