## Premium weather-aware sports intelligence

A connected set of changes that adds venue environment awareness (indoor/outdoor) and a calm, athlete-tone weather companion to the session lifecycle.

### 1. Data model

Migration on `public.sessions`:

- Add `venue_type text not null default 'outdoor'` with `CHECK (venue_type in ('indoor','outdoor'))`.
- Backfill heuristically: existing rows stay `outdoor` (safer default — players still get alerts).
- Index not needed (low-cardinality, queried with session row).

No new tables. Weather data is fetched on demand (Open-Meteo, no API key) and cached in memory + React Query staleTime.

### 2. Session creation (`sessions.new.tsx`)

- New required **Venue Environment** segmented control: **Indoor / Outdoor**, placed right under the Venue inputs.
- Adds `venue_type` to form state, validates non-null, sends in insert.
- Live host guidance line under the control:
  - Indoor → "Protected from rain and weather interruptions."
  - Outdoor → "Players may receive weather safety updates near session time."

### 3. Weather companion (new module)

`src/lib/weather.ts` (client-safe):
- `fetchVenueForecast({ lat, lng, at })` → Open-Meteo hourly forecast nearest to session start. Returns `{ tempC, precipitationProb, windKph, uvIndex, condition, summary }`.
- `deriveRainTone(precipitationProb)` → `ideal | light | medium | high | storm`.
- `getWeatherCopy({ tone, isRamadan })` → calm guidance string (athlete tone, softer copy if Ramadan).

`src/components/sessions/WeatherCompanion.tsx`:
- Premium guidance card. Two variants:
  - **Indoor** → emerald shield card, single reassurance line ("Indoor venue · rain won't affect gameplay"). No live data fetch.
  - **Outdoor** → 5-cell grid: temp, rain %, wind, UV, condition icon. Soft amber/rose accent when tone ≥ medium. Footer guidance line.
- Skeleton-first, never blocks render; uses TanStack Query with `staleTime: 10 min`.

### 4. Session detail (`sessions.$sessionId.tsx`)

- Render `<WeatherCompanion />` between the existing visibility line and the venue Row.
- Pass `venue_type`, `lat`, `lng`, `start_at`, plus Ramadan flag from existing barakah setting (if present, fallback false).
- Replace generic outdoor weather banner (if any) with this single component.

### 5. Chips (`SessionChips.tsx`)

- Add a small **INDOOR / OUTDOOR** chip:
  - Indoor → emerald, Home/Shield icon.
  - Outdoor → mist, CloudSun icon.
- Insert after the Access chip; respects existing `max` slice.

### 6. Smart notifications (existing `weather-alerts.functions.ts`)

- Add a scheduled trigger: `src/routes/api/public/hooks/weather-check.ts` that the existing cron pings (same pattern as `session-reminders.ts`). For each session starting in ~3h that has `venue_type='outdoor'`, fetch forecast, derive tone, call `notifyOutdoorWeatherRisk` server fn logic inline (refactored into a shared helper so the cron can call it without auth middleware).
- Dedupe already handled (`enqueue_notification` 30-min window per `sessionId:tone`).
- Indoor sessions are filtered out → no spam.
- Tone copy aligned with brief (light / medium / high / storm + safe-journey wording on storm).

### 7. Out of scope (named so users don't expect it)

- **Map weather overlay**: deferred. The session map already uses Leaflet tiles; a rain radar layer adds runtime cost and a paid tile provider. Will deliver as a follow-up slice once provider is decided.
- Air quality (AQI) — Open-Meteo's free AQI endpoint is a separate request; deferred to a follow-up to keep this slice tight. Brief lists it; I'll surface a "Air quality" cell as `—` placeholder so the layout is forward-compatible.

### Files touched

- migration: add `venue_type`
- `src/lib/weather.ts` (new)
- `src/components/sessions/WeatherCompanion.tsx` (new)
- `src/components/sessions/SessionChips.tsx` (indoor/outdoor chip)
- `src/routes/sessions.new.tsx` (form field + guidance + insert)
- `src/routes/sessions.$sessionId.tsx` (mount companion)
- `src/lib/weather-alerts.functions.ts` (export shared `sendWeatherAlert` helper)
- `src/routes/api/public/hooks/weather-check.ts` (new cron endpoint)

### Implementation order

1. Migration (venue_type).
2. `weather.ts` helper + `WeatherCompanion` component.
3. Wire into session creation + session detail + chips.
4. Cron endpoint for proactive alerts.

Awaiting approval before running the migration.
