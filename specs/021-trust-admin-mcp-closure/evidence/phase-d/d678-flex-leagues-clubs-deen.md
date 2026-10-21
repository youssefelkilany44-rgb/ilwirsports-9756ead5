# D6 / D7 / D8 — Flex, team leagues, clubs, Deen, profile, membership (spec 021, Phase D)

Date: 2026-10-21. Live `https://ilwirsports.app`, deployed build `556481d6`. Surfaces swept in a real
browser as `qa_buyerpro` (onboarded buyer), plus live data checks.

Scripts: `scripts/qa/d678-surfaces.mjs` (15-route sweep), `scripts/qa/d67-league-probe.mjs`.

---

## 1. Surface sweep — 15/15 render, 0 failures

| Route | Status | Notes |
| --- | --- | --- |
| `/sessions` | 200 | renders |
| `/sessions/<id>` | 200 | renders; one console message "Account changed while loading" (token rotated by the auth mint immediately before the run — test artefact) |
| `/sessions/mine` | 200 | renders |
| `/leagues` | 200 | renders the league list |
| `/leagues/<team-league-id>` | 200 | renders (thin body, no console errors) |
| `/leagues/<team-league-id>/console` | 200 | **"Organizers only."** — correct gate for a plain buyer |
| `/leagues/<flex-league-id>` | 200 | renders |
| `/leaderboards` | 200 | renders |
| `/clubs` | 200 | renders |
| `/clubs/new` | 200 | renders (create form) |
| `/deen` | 200 | renders |
| `/profile` | 200 | renders (4.8k chars) |
| `/membership` | 200 | renders |
| `/membership/overview` | 200 | renders |
| `/memberships` | 200 | renders |

No page errors on any surface; the only console noise was the stale-account artefact above.

## 2. Data truth (live)

```
leagues 5 · league_teams 3 · league_fixtures 6 · flex_standings 6
clubs 114 · club_members 119
```

The two league kinds are distinct in the schema as expected (team-league standings vs `flex_standings`
— separate tables, matching the known "different RPCs/triggers" note), and both have rows.

## 3. D8 — the "zero worship analytics" requirement is VIOLATED

The D8 line in the phase plan is *"Clubs, Deen, Profile, Membership (+ zero worship analytics)"*.
The live analytics table holds **303** worship-related events:

| Event | Count | User-linked | Props |
| --- | --- | --- | --- |
| `prayer_context_load` | 177 | mostly yes | `outcome`, `reason` (incl. `no_coords`), `render_latency_ms`, `session_id` |
| `nearest_mosque_load` | 114 | yes | `cache_source`, **`distance_m`** (e.g. 655, 835), `render_latency_ms`, `session_id` |
| `nearest_mosque_retry` | 4 | — | — |
| `prayer_location_saved` | 4 | yes | `{source: "change"}` |
| `prayer_location_cleared` | 4 | yes | `{}` |

First seen 2026-07-22, last 2026-10-18/20 — i.e. this is live, ongoing telemetry, not a legacy batch.

**D8-F1 (P1 against the stated requirement).** No raw coordinates are stored (props carry no lat/lng,
and `prayer_context_load` explicitly records `reason: "no_coords"` as a failure), so this is not
geolocation capture. But `nearest_mosque_load` records **the distance from the user to the nearest
mosque** against a `user_id`, and `prayer_location_saved` records that a user saved a prayer location.
Together those are a behavioural signal about religious practice — exactly what "zero worship
analytics" excludes. Fix: stop emitting these five events (or strip `user_id` and `distance_m` and
keep only aggregate load/latency counters), and delete the existing rows.

## 4. What is verified vs not

**Verified:** every listed surface renders for a signed-in buyer with no page errors; the organizer
console is gated ("Organizers only."); the league/club/flex data exists and the tables are distinct.

**Not verified (needs fixtures or roles this lane does not have):**
- Flex match flow (propose → confirm → result → dispute). `flex_standings` has 6 rows but no QA match
  was created in this lane; match creation is a competition write outside the approved scope.
- Team-league fixture management as an organizer (the console is correctly closed to a buyer, and no
  organizer QA account has the league role).
- Club create/join/manage (`/clubs/new` renders; the create action was not submitted — it would add a
  club to a catalogue that is already carrying 114, and the sitemap lists 105 of them).
- Membership purchase/upgrade (moves money → not attempted). `/membership` and `/membership/overview`
  render for a FREE-tier buyer; the tier data itself was checked in D10 (`get_active_membership_tier`).
- Profile edit / phone verification (writes to the user's own row + sends an OTP → owner ✍).

## 5. Findings

| ID | Sev | Summary |
| --- | --- | --- |
| D8-F1 | **P1** | 303 worship-related analytics events exist (5 event names, user-linked, `distance_m` included) against an explicit "zero worship analytics" requirement |

## 6. Lane verdict

The surfaces are healthy — 15/15 render, the organizer console is properly gated, and the league/club
data is real. The one blocker is D8-F1: the Deen analytics contradict the requirement in the plan, and
it is live data, not a code path that might be dormant. D6/D7 are **render-verified, flow-unverified**;
D8 is **render-verified with one P1 data finding**.
