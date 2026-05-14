# Smart Discovery Engine — Home Tab

A staged build. Each phase ships independently and is usable on its own. Everything is driven by real Supabase data (`sessions`, `session_participants`, `profiles`, `sports`, `clubs`) plus live geolocation and the user's behavior history. No dummy content.

## Phase 1 — Foundation (this turn)

Goal: replace the static home feed with a smart, location- and time-aware grid of dynamic session sections that already feels alive.

1. **Geolocation hook** — `useUserLocation()`
   - Requests browser geolocation once on Home mount, caches in localStorage with timestamp + accuracy.
   - Falls back to Kuala Lumpur center (3.139, 101.6869) on deny / timeout / SSR.
   - Exposes `{ lat, lng, source: "gps" | "fallback", accuracy }`.
   - Subtle inline banner the first time: "Allow location to see games near you" with a Use KL button.

2. **Server function** — `getSmartHome` (`src/lib/smart-home.functions.ts`)
   - Inputs: `{ lat, lng, nowIso, tz }`.
   - One trip to Supabase pulling the next 7 days of non-cancelled sessions with sport, host, capacity, joined count, lat/lng + the user's join history, favorite sports, and recent venues.
   - Returns a normalized `{ sessions, joinedCounts, userPrefs, friendsJoinedSessionIds }` payload.

3. **Pure grouping engine** — `src/lib/smart-sections.ts`
   - Distance via haversine; reuses existing `formatDistance`.
   - Builds these sections from a single sessions array (no extra DB hits):
     - Starting Soon (≤ 90 min)
     - Sessions Tonight (today after 17:00 local)
     - Almost Full (≥ 70% filled, not full)
     - Last Spots Left (1–3 spots left)
     - Nearby Under 5 KM
     - Nearby Under 10 KM
     - Weekend Sessions (Sat/Sun upcoming)
     - After Work Sessions (weekday 18:00–22:00)
     - Late Night Football (≥ 22:00, sport = football/futsal)
     - Your Sports (matches `userPrefs.favoriteSportIds`)
     - Beginner Friendly Tonight
     - Happening This Week
   - Each section: `{ key, title, subtitle, sessions, urgency }`. Hidden when empty, never padded with junk.

4. **Smart section UI** — `src/components/home/SmartSection.tsx`
   - Horizontal snap carousel of `PremiumSessionCard` (carousel variant, already aligned).
   - Title + dynamic subtitle ("3 starting within 5 km", "2 futsal in 45 min"). Subtitles are computed, not hardcoded.
   - "Starting Soon" gets a pulsing emerald glow; "Almost Full" / "Last Spots Left" get an animated gold urgency chip; new `LiveSpotsLeft` micro-component shows "6 left" with a soft ping.

5. **Wire into Home** — `src/routes/_tabs.index.tsx`
   - Replace static section list with `<SmartSection>` mapped over the grouping output.
   - Keep `LiveNearYou` hero on top but feed it real live count + nearest live session id.
   - Respect existing `useMotionPreference` so all glows/pings honor the reduced-motion setting.

6. **Tests** — `src/test/smart-sections.test.ts`
   - Grouping is deterministic for a fixed `now`; covers Starting Soon window, weekend boundaries, capacity edges (uncapped, oversold), distance buckets, empty-section suppression.

## Phase 2 — AI ranker + behavior personalization (next turn)

- New server fn `rankSessionsForUser` that calls Lovable AI Gateway (`google/gemini-3-flash-preview`) with a compact JSON of: candidate sessions (id, sport, start, distance km, fill %, beginner/competitive flag) + user signals (favorite sports, last 30 joined-sport pattern, average distance, time-of-day pattern, hosting count, barakah streak).
- Tool-calling response → ranked `[{ id, score, reason }]`.
- New sections fed by the AI ranker: **Recommended For You**, **Recently Joined By Players Like You**, **Trending Near You**, **Continue Your Routine** ("Your Thursday football is back").
- Cached per user for 10 min; invalidated on join/leave.

## Phase 3 — Social + Barakah-aware sections

- `Friends Playing Nearby` (joins from users sharing ≥ 1 session with the current user in last 90 days).
- `Fajr Sports Club` (sessions starting 05:00–07:30 local).
- `Barakah Sessions` (Barakah-tagged sessions when user has an active barakah streak).
- `Popular Around Kuala Lumpur` (top by joined count last 24h within 25 km).

## Phase 4 — Live realtime polish

- Realtime subscription on `session_participants` to update spots-left counters and re-rank "Almost Full" / "Last Spots Left" without a refresh.
- "Players Joining Now" floating ping on cards that received a join in the last 60 s.
- Auto-refresh of section subtitles every 60 s (countdowns, "starting in X min").
- Activity feed strip ("Aiman just joined Futsal at TPM").

## Technical notes

- All grouping is pure; the server fn returns raw rows so the same data drives every section without N requests.
- Section components are memoized on `sessions.length + lat + lng + bucketed-now` so re-renders stay cheap.
- All new colors via existing semantic tokens (`emerald-core`, `emerald-glow`, `gold`, `pearl`, `mist`); no raw hex in components.
- Reduced-motion path disables pulses, pings, and section auto-refresh animations.
- AI Phase 2 calls are server-only via `createServerFn`; the Lovable API key is never exposed to the client.

I'll start Phase 1 right after you approve this plan.