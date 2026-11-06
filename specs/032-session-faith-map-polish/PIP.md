# Implementation plan · Spec 032

## Dependencies and ordered milestones
1. Map reliability: make the shared provider OSM-first, preserve tileload readiness, optional keyed CARTO fallback only, fix dark inversion, reset LayerGroup/marker dependency, keep venue Google Maps link.
2. Mosque discovery: widen real OSM query to named nwr + building=mosque, deduplicate OSM identity, retain verified cached markers, bounded retries (4/15/60s), visibility/online resume, never invent names or distances.
3. Prayer intelligence: leave original RSVP prayer selection unchanged; add independent `display_prayer` to canonical session venue context using start_at/end_at and venue timezone, including next-day composer when end crosses local day. Render relation in shared hero/panel.
4. Bilingual copy and motion: add original Arabic/English reflection component; direction + hover/focus pause + reduced motion, quiet Matchday Info halo.
5. QA and release: unit tests + regression, Prettier, targeted ESLint, single TypeScript check, diff/guard review, commit+push only if green. Production build happens on platform, not on local PC.

## Files and ownership
- Prayer: `src/lib/prayer-next.ts`, `src/lib/rsvp.functions.ts`, `src/components/sessions/SessionQuickStrip.tsx`; `src/test/032-session-prayer-context.test.ts`, `src/test/031-session-detail-repair.test.tsx`.
- Motion: `RotatingSessionDua.tsx`, `MatchdayInfo.tsx`, `src/styles.css`, `src/test/032-session-reflections-and-disclosure.test.tsx`.
- Map: `src/lib/map/tile-provider.ts`, `PremiumSessionMap.tsx`, `VenueLiveMapCard.tsx`, map provider/convergence tests.
- Mosque: `src/lib/nearest-mosque.functions.ts`, nearest mosque honesty tests.
Only one writer for overlapping files. No DB migration.

## Risks and rollback
- OSM public tile refusal: show actionable fallback; optional paid keyed tile provider; request no bulk data.
- Overpass throttling: queue/dedup, bounded retries and cache, external Google Maps manual search; no fake records.
- Prayer source timezone mismatch: convert canonical venue-local prayer instants before comparing, test overnight, and preserve existing RLS visibility check + reminder selection. Rollback by reverting this UI-only spec's commit(s).
- SSR hydration: start movement after mount; use predictable first reflection.
- Security: maintain previewAuthStorage guard; no private session data exposed; no secrets.

## Exit
Focused tests green, TS compiler green, no NEW lint errors in touched UI/map/prayer logic, diff-reviewed, and `pre-push-main-guard.cjs` prints OK. On-site QA only after verified deployment fingerprint.
