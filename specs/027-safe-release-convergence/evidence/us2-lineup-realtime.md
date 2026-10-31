# US2 — Bench Capacity and Live Roster

Spec 027, Phase 4 (T010–T019). Worktree `w-ms-1028`.

Evidence class: **FIXED LOCALLY / LOCALLY TESTED**. No live realtime
publication and no two-account deployed session were exercised.

## Bench contract (T010, T012, T014, T015)

`position_limits.SUB` already stored the per-team substitute cap, and
`host_set_lineup_settings` already refused unsafe reductions with
`SUB_CAP_FULL`. No migration and no new column were added.

| Layer | Change |
|---|---|
| `lineup.functions.ts:97` | Strict optional `bench_per_team: int 0..99` |
| `lineup.functions.ts:110` | Passes `benchPerTeam` to the owning server function |
| `lineup.server.ts:81` | `INVALID_BENCH` message |
| `lineup.server.ts:607` | Refuses non-integer / out-of-range before any RPC |
| `lineup.server.ts:610` | `SUB = benchPerTeam ?? defaultLimits(...).subCap` |
| `TeamsLineupStep.tsx:40` | `benchPerTeam` on the shared draft |
| `TeamsLineupStep.tsx:98` | Payload includes `bench_per_team` only when chosen |
| `TeamsLineupStep.tsx:441` | “Bench players per team” control with the hint |
| `TeamsLineupStep.tsx:452` | Typed values clamp to 0..99 |
| `TeamsLineupStep.tsx:286` | Edit sheet saves the bench on blur through the same fn |
| `sessions.new.tsx` | Creation already spreads `lineupSavePayload`, so the bench saves with the lineup |
| `ManageSessionSheet.tsx:1992` | Edit sheet seeds `benchPerTeam` from `position_limits.SUB` |

Invariants proved:

- explicit `3` → `p_position_limits.SUB = 3`;
- omitted → the capacity-derived cap (30 players, 2 teams, 11 starters = 4);
- `0` is a valid bench;
- `-1`, `100`, `2.5` → `INVALID_BENCH` with zero RPC calls;
- non-host → `NOT_HOST` with zero RPC calls;
- the RPC's `SUB_CAP_FULL` refusal surfaces and writes no audit;
- no RPC argument carries capacity, and a PGlite run confirms
  `sessions.capacity` is unchanged after a bench increase;
- lowering the bench below occupied SUBs raises `SUB_CAP_FULL` and drops
  nobody.

Seven-locale keys were added to `sessions-lineup.ts`: `bench` and `benchHint`.
The hint states that bench capacity does not change how many players can join.
Translations are machine-drafted like the rest of the file and still need a
native-speaker pass.

## Realtime (T011, T016)

`src/hooks/use-session-detail-realtime.ts`:

| Anchor | Change |
|---|---|
| `:50` | `visibilitychange` listener registered for hidden→visible reconciliation |
| `:78` | `session_participants` now listens to `*` (INSERT join, DELETE leave/kick, UPDATE status) |
| `:92` | `session_lineup_spots` `*` invalidates the lineup |
| `:105` | `session_lineup_settings` `*` invalidates the lineup |
| `:169` | `SUBSCRIBED` status reconciles after a reconnect |
| `:174` | Listener and channel removed on unmount |

Every handler only invalidates `["session", id]` and `["session-lineup", id]`
(or the attendance/pass keys). No private roster state is rebuilt from a
realtime payload; the participant handler calls no `setQueryData`.

### Public/anon realtime — not permitted

`20261026130000_session_lineup.sql:499` grants `SELECT` on
`session_lineup_spots` to `authenticated` only. An anonymous public viewer
cannot receive those rows or their changes, so a public realtime hook would
never fire and would only widen the surface. No
`use-public-lineup-realtime.ts` was added. Public viewers get the existing
public read on mount; the plan's “only where realtime authorization permits
it” condition is not met.

## Failed read versus empty (T017)

Before: `loadSessionLineup` returned `null` for both “no such session” and
“the read failed”, and swallowed settings/spots errors into an empty lineup.

After: `readSessionStrict`, `readSettingsStrict`, `readSpotRowsStrict` throw on
a read error while a genuinely missing row still returns `null`. Both the
member and public loaders use them.

The session route now keeps the lineup block mounted when the lineup query
errors for a Football/Futsal session
(`sessions.$sessionId.tsx:588`), so the block's existing error + retry state
shows instead of silently falling back to the plain participant list.

## Tests (T010, T011, T018, T019)

New:

- `src/test/027-lineup-bench.test.tsx` — 14 tests: payload, server contract,
  control bounds, edit-sheet save, WhatsApp list sharing the same bench cap.
- `src/test/027-session-realtime.test.tsx` — 8 tests: participant `*`,
  lineup spots/settings, `SUBSCRIBED`, visibility, teardown, denied viewer,
  no payload reuse.
- `src/test/027-lineup-read-states.test.ts` — 8 tests: member and public
  failed-read versus absent-session versus genuinely empty.

Extended:

- `src/test/023-session-lineup.pglite.test.ts` — 2 new tests (bench reduction
  refusal with no player dropped; larger bench leaves capacity unchanged).

Command and result:

```bash
cd "D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-ms-1028" && \
NODE_OPTIONS="--experimental-loader=file:///D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-ms-1028/.tmp/vitest-pinned-runner-loader.mjs" \
node ./node_modules/vitest/vitest.mjs run --workspace .tmp/vitest.unit.config.ts \
  src/test/023-wizard-lineup.test.tsx \
  src/test/026-lineup-join-and-pick.test.tsx \
  src/test/023-lineup-server.test.ts \
  src/test/023-session-lineup.pglite.test.ts \
  src/test/027-lineup-bench.test.tsx \
  src/test/027-session-realtime.test.tsx \
  src/test/027-lineup-read-states.test.ts \
  src/test/023-mcp-lineup.test.ts
```

Result after the final share-text test: **8 files, 166 tests, 0 failed**
(the earlier run without that test was 165; the bench file grew from 13 to 14).

TypeScript `node --max-old-space-size=8192 ./node_modules/typescript/bin/tsc
--noEmit` exits 0.

## Not proven

- **UNVERIFIED —** live realtime publication. The tables must be in the
  `supabase_realtime` publication with the right RLS for the deployed project;
  no authorized live database path was available.
- **UNVERIFIED —** two populated viewers (host + player) observing joins,
  leaves, claims and settings changes without refresh, and reconnection
  recovery on a real device. The hook logic is unit-proven; delivery is not.
- **UNVERIFIED —** the 375 px rendered bench control. No browser measurement
  was run in this phase.
- **NOT DONE —** a native-speaker pass on the six machine-drafted bench
  translations.
