# Smart "Live Near You" + Sessions Discovery Engine

A multi-turn rebuild of the Home tab into a dynamic, location/time/behavior-aware discovery feed. No more static dummy rails — every section is generated from real DB data, current time, GPS, and learned user behavior, with a Lovable AI re-ranking pass for "Recommended For You".

---

## Turn breakdown

### Turn 1 — Foundation (this turn)
1. **DB migration** (new tables + RLS):
   - `user_sport_prefs` — favorite sports, skill level, preferred distance km, preferred time bands (morning/afternoon/evening/late_night), barakah_mode flag.
   - `user_follows` — follower_id / followed_id (for Friends Playing rails).
   - `session_views` — lightweight log (user_id, session_id, viewed_at) for trending + "players like you joined" signals.
   - Indexes on `(user_id)`, `(followed_id)`, `(session_id, viewed_at)`.
2. **Pure rail engine** in `src/lib/discovery.ts`:
   - `classifySession(session, ctx)` returns labels: `starting_soon | tonight | tomorrow | this_week | weekend | morning | afternoon | evening | late_night | almost_full | last_spots | nearby_3 | nearby_5 | nearby_10 | nearby_25` etc.
   - `buildRails(sessions, ctx)` returns ordered `{ id, title, subtitle, sessions[], tone }` rails, dropping empty ones.
   - Pure + unit-testable, no React.
3. **Server fn** `getDiscoveryFeed` (in `src/lib/discovery.functions.ts`):
   - Loads sessions in next 30 days (status active, capacity-aware), user prefs, follows, recent views, profile, geo passed from client.
   - Returns sessions + prefs + friend joins so the client can compute rails + animations.
4. **Home rail components**:
   - `<DiscoveryRail>` horizontal-scroll shell with emerald/gold accents, animated section header, count chip.
   - `<SmartSessionCard>` with live capacity, "Starting in Xm" countdown, urgency chip ("6 left"), "Almost Full" pulsing badge, "Hot" glow when view-rate is high.
   - Respects existing reduced-motion preference (`useMotionPreference`).
5. **Home tab integration** (`src/routes/_tabs.index.tsx`):
   - Replace static carousels with rails returned from the engine.
   - Keep existing LiveNearYou hero but feed it real `liveCount` + `liveSessionId` from the engine.
6. **Tests** for `classifySession` + `buildRails` (Vitest).

### Turn 2 — AI re-ranking + behavior signals
- `recommendSessions` server fn calls Lovable AI Gateway (`google/gemini-3-flash-preview`) with: user prefs, last 20 joined sessions, last 20 viewed sessions, candidate pool. Returns ranked IDs + a one-line "why".
- 10-min cache keyed by user + minute-bucket.
- Adds rails: **Recommended For You**, **Recently Joined By Players Like You**, **Your Thursday Football Is Back** (pattern-detected weekly habit).

### Turn 3 — Friends + Barakah + atmosphere polish
- **Friends Playing Nearby**, **Players You Know Joined**.
- **Barakah Sessions** + **Fajr Sports Club** when barakah_mode on or based on prayer_logs streak.
- "Players Joining Now" realtime micro-animation on cards via Supabase realtime channel on `session_participants`.
- Floating particles + cinematic header for the Live hero.

### Turn 4 — Settings + onboarding
- Settings sheet for sport prefs, preferred distance slider, preferred time bands, barakah toggle.
- Onboarding step to seed prefs on first home visit.

---

## Technical details (Turn 1)

**Tables**
```text
user_sport_prefs
  user_id (uuid, pk, fk auth.users)
  favorite_sport_ids uuid[]
  skill_level text  -- beginner|intermediate|advanced|any
  preferred_distance_km int default 10
  preferred_time_bands text[] default '{evening}'
  barakah_mode boolean default false
  updated_at timestamptz

user_follows
  follower_id uuid
  followed_id uuid
  created_at timestamptz
  pk (follower_id, followed_id)

session_views
  id uuid pk
  user_id uuid
  session_id uuid
  viewed_at timestamptz default now()
  index (session_id, viewed_at desc), (user_id, viewed_at desc)
```

**RLS**
- `user_sport_prefs`: read/write own row.
- `user_follows`: insert/delete where `follower_id = auth.uid()`; select where either side is auth.uid() OR `followed_id` is public (allow read all for "X friends joined" counts).
- `session_views`: insert own; select own + admin.

**Rail engine inputs**
```ts
type RailCtx = {
  now: Date;
  geo?: { lat: number; lng: number };
  prefs?: UserSportPrefs;
  friendIds: Set<string>;
  participantIndex: Map<string, { joinedCount: number; friendsJoined: number }>;
  viewVelocity: Map<string, number>; // views in last 6h
};
```

**Rails emitted (Turn 1)** — only when they have ≥1 session:
1. Starting Soon (≤90 min)
2. Sessions Tonight (today after 17:00, before 23:59)
3. Last Spots Left (remaining ≤ 2)
4. Almost Full (pct ≥ 70 and not full)
5. Nearby Under 5 km
6. Nearby Under 10 km
7. Your Sports (matches favorite_sport_ids)
8. Beginner Friendly Tonight
9. Competitive This Week
10. Weekend Sessions
11. After Work (today/tomorrow 18:00–22:00)
12. Late Night Football (football & ≥22:00)
13. Happening This Week
14. Trending Near You (top viewVelocity within 25 km)
15. Popular Around <area> (uses reverse-geo area string already in store)

Each rail also exports a `tone: 'urgent' | 'live' | 'warm' | 'calm'` that maps to the section header color and animation intensity.

---

## Out of scope this turn
- AI gateway call (Turn 2)
- Realtime "X joining now" pings (Turn 3)
- Settings UI / onboarding step (Turn 4)
- New friends graph UI (Turn 3)

After you approve, I'll run the migration, then implement Turn 1 in one batch.
