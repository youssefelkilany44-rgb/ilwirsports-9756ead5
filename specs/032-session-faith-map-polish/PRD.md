# Spec 032 · Session prayer context and OSM-first map polish

Date: 2026-11-06. Source: owner annotations 1–7 on ILWIR SPORTS session page, screenshots in this chat.

## Problem
Prayer data computed relative to kickoff was labelled “Next prayer”; this becomes misleading days before a session or when prayer falls during/after play. Static motto is repetitive; mobile map paints nearly black/empty, mosque directory sometimes fails, and Matchday Info has low discoverability.

## Users and outcomes
A player viewing a future session on a 320–424 px phone can immediately understand relevant prayer timing, open real directions, see a readable map with the selected sport marker and named OSM mosques, and find a clear fallback if upstream data fails.

## Owner requests and acceptance
- FR-01 [P1]: Every session uses its own start/end instants and venue timezone. Display prayer DURING session first, then closest fard before kickoff (within six hours), then one after ending (within two hours), with relation and truthful minutes; do not change existing RSVP reminder decisions.
- FR-02 [P2]: Rotate multiple respectful authored bilingual Arabic/English supplications or reminders; correct RTL/LTR direction, quiet motion, pause and reduced-motion protection. No falsely attributed scriptural claims.
- FR-03 [P2]: Premium Matchday Info card has subtle discoverability animation with semantic disclosure, working keyboard controls and inert hidden content.
- FR-04 [P0]: Use OpenStreetMap as the primary readable basemap, never Mapbox as tile source; don't invert OSM road labels; render real sport destination pin and named mosque markers. Attribute OSM correctly.
- FR-05 [P1]: If OSM tiles fail, use configured licensed CARTO only; if all fail show honest, actionable destination/Google Maps fallback. Never report map loaded before a tile paints.
- FR-06 [P1]: Mosque lookup immediately starts, returns ONLY actual named OSM records (nodes/ways/relations or building=mosque), deduplicates, caches and preserves previously verified markers during transient outages, and uses bounded automatic retries / online return. Provide external nearby mosque search; do not invent results, ETAs or “always available” claims.
- FR-07 [P1]: Navigation actions keep official Google Maps URLs and permission-appropriate Qibla fallbacks, responsive 320/375/424px contrast, no duplicate claims or obstructive overlay.

## Constraints
No migration, new secret/dependency, payment, RLS/auth rewrite or live data mutation. No autoplay audio. Public OSM tiles are community-funded best effort with no production SLA; respect caching, attribution and fair usage. Do not bypass geolocation/compass permission or pretend sensor is live.

## Acceptance evidence
Unit tests 032 for pure session relation, bilingual rotation/SSR/motion, 026 tile health, 031 hero/nav, nearest mosque honesty and existing session safety tests. Full compiler, targeted lint, guarded push; only verify live after SHA deployment is confirmed.

## Source grounding
VERIFIED: existing server composer and RSVP context in src/lib/rsvp.functions.ts, source prayer-next helpers, common basemap source in src/lib/map/tile-provider.ts, Overpass cache and mirror retry in nearest-mosque.functions.ts. USER-OBSERVED: screenshots show wrong labels, blank map and outage. UNKNOWN: current live Mapbox/OSM network tile health on each device; no guaranteed free endpoint. External: OSM tile policy and MDN motion/geolocation guidance.
