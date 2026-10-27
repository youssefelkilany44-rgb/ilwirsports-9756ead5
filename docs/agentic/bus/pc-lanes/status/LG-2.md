# LG-2 — FR-029 / FR-030 on every league create path

Updated: 2026-10-27. Worktree: `D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-lg2-1027`
(detached HEAD `792a0ea79`, changes uncommitted).

## Spec

- FR-029: "With the toggle OFF, only ILWIR staff MUST create leagues."
- FR-030: "With the toggle ON, a club-created league MUST be saved with `leagues.review_status` pending and MUST
  NOT be public until staff approve it."

## Create paths found (league)

| Path | File:line | Gate before | Gate now |
|---|---|---|---|
| `createLeague` | `src/lib/leagues.functions.ts:103` (engine call `:123`) | staff/organizer only, no flag | shared gate + grant |
| `createFlexLeague` | `src/lib/flex-leagues.functions.ts:312` (`:337`) | staff/organizer only, no flag | shared gate + grant |
| `createOrganizerLeague` | `src/lib/organizer.functions.ts:629` (direct insert `:656`) | `loadCanOrganize` only, no flag | shared gate + grant |
| `createClubLeague` (`/leagues/new`) | `src/lib/leagues/club-league-create.functions.ts:87` | flag + pending | unchanged behaviour, now delegates to the shared gate/engine |
| staff MCP `league.create` | `src/lib/mcp/tools/staff-manage-league-lifecycle.ts:194` | `requireStaff` only | `requireStaff` + shared gate + grant |
| `seedSeasonOneLeagues` | `src/lib/admin-leagues.functions.ts:297` | `assertAdmin` | unchanged (admin-only, writes `approved` by design) |

Season create paths (`createSeason`, `createFlexSeason`, admin seed, MCP `season.create`) are unchanged: a
season cannot create a league, and `league_seasons` public read already requires an approved, non-draft parent
league (migration 20261026090100), so FR-030 cannot be bypassed through a season.

## What changed

- `assertMayCreateLeagueWith` now reads `clubs_may_create_leagues` fail-closed for every non-staff caller and
  returns a `LeagueCreateGrant`; refusal is `CLUB_CREATE_REFUSED_MESSAGE`.
- `createLeagueWithLifecycleAudit` requires the grant (brand + `actorId` match) and throws
  `LeagueCreateGateMissingError` when it is missing or forged; a `pending_review` grant applies a draft-only
  update and deletes the draft if that update does not apply.
- The `/leagues/new` pending step moved into the engine (one implementation, not two).
- All six callers pass a grant.

## Evidence

- Red first: `node ../node_modules/vitest/vitest.mjs run src/test/league-create-gate-every-path.test.ts`
  → 9 failed / 10 passed (19), including the four OFF-path assertions and the seam tests.
- Green: same command → 19/19.
- Negative control 1 (flag check replaced with `const flagOn = true`): 4 failed / 15 passed — exactly the four
  `FR-029 · switch OFF` per-path tests. Restored, `cmp` OK, md5 `eefef8ad58f2b2e9213e53bfe9691ec8`.
- Negative control 2 (grant check replaced with `if (false)`): 2 failed / 17 passed — both seam tests. Restored,
  `cmp` OK, same md5.
- Also green: `022-c3-lifecycle-create-authorization` 6/6, `022-c3-mcp-league-lifecycle` 21/21,
  `league-club-create-gate` 19/19 (run with a temp alias config because `@electric-sql/pglite` is not in the
  parent `node_modules`), `league-staff-wiring` 16/16, `league-create-gate-ui` 5/5,
  `w3-competition-wizard-routing` 5/5, `club-league-entry` 23/23,
  `guardrail-no-node-builtins-in-client-reachable` 10/10.

## Open / not done

- Pre-existing reds, unchanged and not caused by this lane: `league-publish` 2 failed / 15 passed at clean HEAD
  (stale pins for the old inline insert), `admin-league-season1-seed` 1 failed / 11 passed (generated
  `types.ts` enum is multi-line).
- The pending step is two statements (create RPC, then draft-only update) because
  `create_league_with_lifecycle_audit` has no `review_status` parameter. Closing it needs a forward-only
  migration adding `p_review_status`; NOT written here per the lane rule. Window: the league is
  `approved + draft`, which the public read excludes, so it is not publicly visible in the gap.
- `tsc` and build not run (coordinator owns both). No SQL applied.
