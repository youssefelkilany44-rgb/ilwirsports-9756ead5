## Phase 6 — Sports Session System

Build a complete session creation, discovery, joining, and attendance system on top of the existing `sessions`, `session_participants`, and `session_chat_messages` tables. All work uses Supabase (browser client + `requireSupabaseAuth` server fns) and Cloudflare R2 for any media (banners later — sessions don't need uploads in this phase).

### 1. Data layer (server functions)

Create `src/lib/sessions.functions.ts` with `createServerFn` + `requireSupabaseAuth`:

- `createSession` — insert into `sessions` (host_id = userId), zod-validated input (title, sport_id, start_at, end_at, venue_name/address/lat/lng, capacity, fee_cents, visibility, min_skill, club_id?, description, recurrence?).
- `updateSession` / `cancelSession` — host-only, RLS enforces.
- `joinSession` — insert into `session_participants` with status `joined` if `count(joined) < capacity` else `waitlisted`. Use a Postgres function `join_session(_session_id)` (SECURITY DEFINER) for atomic capacity check.
- `leaveSession` — delete own participant row; promote first waitlisted to joined via trigger or SQL function `promote_waitlist`.
- `checkInWithQr` — verify `qr_token` matches and user is participant; mark `status = 'attended'` (new enum value).
- `listNearbySessions` — input: lat, lng, radius_km, filters (sport_id, skill, fee, date range, visibility); returns sessions ordered by haversine distance; computed in SQL (`earthdistance` or manual cos/sin formula).
- `listMySessions` — hosting + joined, upcoming/past tabs.
- `getSessionDetail` — session + sport + host profile + participant list + counts.

### 2. Migration

```sql
-- Add attendance + recurrence
ALTER TYPE participant_status ADD VALUE IF NOT EXISTS 'attended';
ALTER TYPE participant_status ADD VALUE IF NOT EXISTS 'waitlisted';

ALTER TABLE sessions
  ADD COLUMN recurrence_rule text,        -- RRULE string, nullable
  ADD COLUMN parent_session_id uuid;      -- for generated occurrences

CREATE INDEX sessions_geo_idx ON sessions (lat, lng);
CREATE INDEX sessions_start_at_idx ON sessions (start_at);

-- Atomic join with capacity check
CREATE FUNCTION public.join_session(_session_id uuid)
RETURNS participant_status LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _cap int; _joined int; _status participant_status; _uid uuid := auth.uid();
BEGIN
  SELECT capacity INTO _cap FROM sessions WHERE id = _session_id;
  SELECT count(*) INTO _joined FROM session_participants
    WHERE session_id = _session_id AND status = 'joined';
  IF _joined < _cap THEN _status := 'joined'; ELSE _status := 'waitlisted'; END IF;
  INSERT INTO session_participants(session_id, user_id, status)
    VALUES (_session_id, _uid, _status)
    ON CONFLICT (session_id, user_id) DO UPDATE SET status = EXCLUDED.status;
  RETURN _status;
END $$;

-- Trigger: when someone leaves, promote oldest waitlisted
CREATE FUNCTION public.promote_waitlist() RETURNS trigger ...;
CREATE TRIGGER session_participants_promote AFTER DELETE OR UPDATE ON session_participants ...;
```

### 3. UI routes (under `_authenticated` guard)

- `src/routes/_tabs.sessions.tsx` — rebuild as discovery feed: top filter bar (sport pill row, skill, fee free/paid, date chips Today/Tomorrow/Week, distance slider), map toggle, list of `SessionCard` sorted by distance. "Live near you" pulse strip at top.
- `src/routes/sessions.new.tsx` — multi-step create form (Basics → Venue (map picker) → Capacity & Fee → Visibility & Skill → Recurrence → Review). Framer-motion step transitions.
- `src/routes/sessions.$sessionId.tsx` — detail page: hero, host card, venue map static image, capacity bar, participants avatars, **Dua Before Leaving Home** modal on Join click ("Ameen, Let's Play"), Join/Leave/Waitlist button, host-only Edit/Cancel/QR.
- `src/routes/sessions.$sessionId.checkin.tsx` — QR scanner page (uses `@zxing/browser`) for hosts and self-check-in via deep link `/sessions/:id/checkin?token=...`.
- `src/routes/sessions.$sessionId.qr.tsx` — host shows QR (uses `qrcode` lib) tied to `qr_token`.

### 4. Components

- `SessionCard` (already exists) — extend with distance, capacity bar, fee badge, skill chip.
- `SessionFilters` — sticky filter bar.
- `VenueMapPicker` — Leaflet + OpenStreetMap (no API key) for picking lat/lng + reverse-geocode via Nominatim.
- `SessionMapView` — Leaflet markers for nearby sessions.
- `DuaBeforeLeavingModal` — emerald glass modal with arabic/transliteration/meaning + audio (from `duas` table, slug `leaving-home`), "Ameen, Let's Play" CTA.
- `CapacityBar`, `ParticipantAvatars`, `ShareSheet` (WhatsApp, copy link, calendar .ics download).

### 5. Geolocation & maps

- Use browser `navigator.geolocation` + Zustand `useGeoStore` (lat, lng, permission state). Fallback: profile.location text → Nominatim geocode.
- Maps: **Leaflet + OpenStreetMap tiles** (free, no key). Already aligns with privacy/perf. Add `leaflet`, `react-leaflet` deps.
- Distance computed server-side; client receives `distance_km`.

### 6. Notifications (in-app only this phase)

Insert into `notifications` from server functions on:
- session created (notify club members if club_id)
- user joins (notify host)
- waitlist promoted (notify user)
- session cancelled (notify all participants)
- 1h-before reminder — defer to a pg_cron public route in a later phase; stub it now with a `/api/public/cron/session-reminders` route guarded by `CRON_SECRET`.

Add `notifications` insert RLS via SECURITY DEFINER helper `create_notification(_user_id, ...)`.

### 7. Sharing

- Web Share API with fallback.
- WhatsApp deep link with prefilled message.
- `.ics` calendar export — generate client-side.
- Public read-only share URL (visibility=public sessions render via existing RLS).

### 8. Recurrence

Store `RRULE` string on parent session. On create, expand next 8 occurrences via `rrule` npm lib into child rows with `parent_session_id`. Editing parent prompts "this/all future".

### 9. QR attendance

- Each session row has `qr_token` (already in schema).
- Host opens `/sessions/:id/qr` → big QR encoding `https://<app>/sessions/:id/checkin?token=<qr_token>`.
- Participant scans → hits checkin route → server fn validates token + participant + within session window (start_at − 30m to end_at) → sets status `attended`.

### 10. Scope cuts (deferred)

- Live tournament scoring → Phase 9.
- Voice notes / chat media uploads → Phase 7 (chat phase).
- Push notifications → Phase 13.
- Apple/Google Calendar OAuth sync → later; `.ics` is enough now.
- Paid session payment capture → Phase 10 (Store & Payments). Mark `fee_cents > 0` sessions as "Pay at venue" placeholder.

### Files to create/edit

```
supabase/migrations/<new>.sql          -- enum values, indexes, join_session, promote_waitlist
src/lib/sessions.functions.ts          -- all server fns
src/lib/geo.ts                         -- haversine, Zustand geo store
src/lib/ics.ts                         -- .ics generator
src/components/sessions/
  SessionFilters.tsx
  VenueMapPicker.tsx
  SessionMapView.tsx
  DuaBeforeLeavingModal.tsx
  CapacityBar.tsx
  ParticipantAvatars.tsx
  ShareSheet.tsx
  QrScanner.tsx
src/components/cards/SessionCard.tsx   -- extend
src/routes/_tabs.sessions.tsx          -- rewrite
src/routes/sessions.new.tsx
src/routes/sessions.$sessionId.tsx
src/routes/sessions.$sessionId.qr.tsx
src/routes/sessions.$sessionId.checkin.tsx
src/routes/api/public/cron/session-reminders.ts  -- stub
```

Deps: `leaflet`, `react-leaflet`, `@zxing/browser`, `qrcode`, `rrule`, `date-fns` (likely already).

### Open questions

1. Maps: Leaflet + OSM (free, no key) vs Mapbox/Google (richer, needs key). Default Leaflet — confirm?
2. Paid sessions in this phase: gate join behind payment, or "Pay at venue" placeholder until Phase 10? Default placeholder.
3. Recurrence UX: full RRULE or simple presets (daily/weekly/biweekly + end date)? Default simple presets.
