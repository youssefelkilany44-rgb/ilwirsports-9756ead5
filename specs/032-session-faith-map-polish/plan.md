# Technical plan · 032

Existing stack: TanStack Start, React, Leaflet, Supabase Postgres, Vite CSS. Keep shared canonical server composer `composeCanonicalTimings` and existing RLS visibility check in `getVenuePrayerContext`.

**Display algorithm:** Build candidate timestamps from composer output for start day, prior day and after day only when overnight; compare in UTC using venue timezone. `selectSessionWindowPrayer` pure function produces `before|during|after` and minutes gap. `getVenuePrayerContext` returns optional `display_prayer`; keep `prayer` and reminder windows unmodified for RSVP compatibility. Cache fingerprint includes `end_at`.

**Map:** `createBaseLayer` chooses OSM always. Tileload fires `ready`, four rapid OSM tile errors switch to keyed CARTO if configured or `failed`; three backup errors `failed`. Map components show data-loading and fallback appropriately. OSM tile CSS has no colour inversion. Existing sport marker and mosque popup/safety HTML escaping remain. Leaflet initialisation state triggers marker effect when data arrived first.

**Mosque:** Existing Overpass endpoint race and in-memory + DB cache remain. Query tagged named Muslim place-of-worship nwr and building=mosque (including relation centers), dedup. UI preserves markers from same venue until new successful result, handles no-data & unavailable distinctly, retries 3 staggered times, reacts to online and visibility return.

**Motion:** Local, pure authored bilingual copy, first frame SSR stable, client interval while visible only, focus/hover pause, quiet aria-live, reduced-motion CSS. Disclosure animation is decorative and cannot intercept clicks.

**Review:** No DDL, store, billing, attendance, auth or locked dependencies. Test source truth, marker existence, tile source, fallback and copy. Do not locally run production vite build.
