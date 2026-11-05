# Data model — Spec 030

**No schema change, no migration, no RLS change.** All entities below already
exist; this document records the shapes the client must keep honest.

## Entities (read / cache only)

| Entity | Source | Key fields | Spec 030 use |
|---|---|---|---|
| `sessions` | `src/lib/sessions.functions.ts` `getSessionDetail` | `id`, `host_id`, `lat`, `lng`, `venue_name`, `venue_address`, `start_at`, `end_at`, `capacity`, `sport_id`, `play_format`, `status` | venue/prayer cache key, Qibla venue fallback, creation map `canAdvance(0)` |
| `session_participants` | existing SELECTs | `session_id`, `user_id`, `status`, `position`, `rsvp_at` | `position`/`savePosition` write path kept after panel removal; map participation Set |
| `session_chat_messages` | live policies + `20261105120000` author trigger | `id`, `session_id`, `user_id`, `kind` | unchanged; no chat work in this spec |
| `profiles` | existing SELECTs | `id`, `display_name`, `avatar_url` | unchanged |
| prayer / mosque cache | server-side session-scoped cache (`getVenuePrayerContext`) | `status`, `results`, `fetchedAt`, `source`, `timezone` | R028-57 unavailable vs empty; R028-59 key includes coords + kickoff |
| discovery feed | `getDiscoveryFeed` (`src/lib/discovery.functions.ts`) | `sessions`, `prefs`, `geo`, `follows`, `views`, `prayer_logs` | FR-030-001 defined-result contract |
| AI recommendations | `getAiRecommendations` | `recommendations` | FR-030-001 defined-result contract |

## Query result contracts (Release A, enforced by `030-feed-never-undefined.test.ts`)

| Query | Undefined-read fallback | Why this shape |
|---|---|---|
| `["discovery-feed", …]` | `null` | consumers use `data?.sessions ?? []` and `data?.geo ?? null` |
| `["discovery-ai", …]` | `null` | `aiData?.recommendations ?? []` |
| `["friend-requests-incoming", uid]` | `null` | `requestsList?.length ?? 0` |
| `["chats-overview", uid]` | `[]` | `baseRows.map(...)` — `null` would crash |
| `["chats-universal-search", …]` | `{ players: [], clubs: [], sessions: [] }` | `ChatSearchResults` shape |
| nearby infinite queries (`sessions.map`, `_tabs.sessions`) | `{ items: [], nextCursor: null }` | `getNextPageParam` + `pages.flatMap(p => p?.items ?? [])` |
| map participation | `new Set<string>()` | `Set.has()` consumers |
| `["my-sessions-grouped", viewerId]` | `null` | already returns `null` on auth lapse |
| session detail | `{ session: null, participants: [], host: null, error: "SERVICE_FAILED" }` | matches `getSessionDetail`'s closed error-code set so the classifier reports a truthful retryable failure, not a false "not found" |

`readForSessionActor<T>(actorId, read): Promise<T>` stays unchanged — 15 callers
and `session-query-actor.test.ts` depend on its generic signature.

## Prayer/mosque result contract (FR-030-003)

```
type Lookup<T> =
  | { status: "ok";        results: T[]; fetchedAt: number; source: "official" | "approximate" }
  | { status: "unavailable"; fetchedAt: number; retryAfterMs: number }
  | { status: "empty";     results: [];     fetchedAt: number }
```

- `unavailable` is cached for ~60s only as a *failure* marker; it is never
  served as `empty`.
- Old ambiguous cached rows are preserved but never asserted as "no results".
- Cache key: `sessionId + actor + lat + lng + start_at`; visibility is
  revalidated before serving (R028-47/48).
- Overpass/prayer: auth where required, 8s timeout, cached fallback, 429
  back-off, friendly empty state (`FR-028-052`).

## Qibla / compass contract (FR-030-004)

```
type Bearing = {
  degrees: number;        // great-circle initial bearing, true north
  cardinal: string;
  origin: "gps" | "venue";
  accuracyM: number | null;
  approximate: boolean;   // true when uncalibrated / low GPS accuracy
}
type CompassMode = "auto" | "live" | "denied" | "unsupported";
```

- `auto` needs only coordinates; no sensor permission.
- `live` requires one explicit user gesture on iOS; listeners are removed on
  unmount; non-absolute readings ignored.
- `approximate` must be visible whenever precision cannot be justified.
- Haptics go through `src/lib/haptics.ts` (`haptic_enabled` + cooldown).

## Creation map contract (FR-030-005)

```
type VenueDraft = { venue_name: string | null; lat: number | null; lng: number | null }
```

`canAdvance(0)` continues to require `!!form.lat && !!form.lng`.
`validateSessionVenueDetailed` keeps "Drop a pin or pick a nearby venue so we can
show the map." No new persistence field.

## Privacy / authorization invariants

- No raw coordinates in analytics events.
- Location and orientation stay on-device; no server write of device heading.
- Server-side authorization unchanged; no RLS widening; the
  `session_chat_messages` author trigger stays live and untouched.
- All DB access in this spec is read-only SELECT through existing helpers.
