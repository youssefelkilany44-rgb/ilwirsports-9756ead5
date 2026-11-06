# Feature specification · 032

Scope: premium session detail's faith context, OSM map, nearby mosques and discovery only. Source: owner's 7 Nov 6 browser annotations.

FR-032-01: A verified, RLS-accessible session context returns a display prayer from confirmed session times and venue-local canonical prayer schedule. Prefer during, then nearest before within 6h, then nearest after within 2h. Distinguish relation with explicit minutes. Independent RSVP reminder `prayer` stays unchanged.
FR-032-02: If no verified prayer is available, never show a guessed prayer. Missing GPS, permissions or weather do not block other session facts.
FR-032-03: Rotate at least 4 bilingual original reflections, using Arabic RTL and English LTR markup, alternating subtle in-bound motion, no live announcements on every rotation, pause on hover/focus and reduced-motion override.
FR-032-04: Matchday Info is discoverable by a subtle reduced-motion-safe halo and retains proper `aria-expanded`, `inert` and unblocked keyboard/click handling.
FR-032-05: Shared Leaflet basemap always begins with canonical OSM tiles and visible attribution, not Mapbox; optional keyed CARTO backup only; ready follows actual tileload, failed has destination and external navigation fallback.
FR-032-06: Real sport destination marker and real named mosque markers appear after both map and data resolve, independent of order, with OSM-specific identity and no fictional results.
FR-032-07: Mosque provider uses only verifiable OSM named tags, memory/DB saved good data, rate-limited bounded retries, online/visible resume, and Google Maps external search if still unavailable.
NFR-032-01: Mobile 320/375/424, respectful premium dark emerald/gold contrast, SSR safe, no new dependencies, migrations, secrets or payment changes.
NFR-032-02: Public OSM/Overpass limitations disclosed, map routes never falsely display straight-line ETA, coordinate permission privacy respected.
