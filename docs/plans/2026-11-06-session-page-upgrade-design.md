# Session Page Upgrade — design (2026-11-06)

Status: design reconciled against `origin/main` `a3c56233c`. Branch
`work/session-upgrade`. No push to main. Owner questions are recorded in
`docs/agentic/bus/REQUESTS.md`, not used as blockers.

## Problem

The session detail page still shows duplicated compass affordances, an AQI scale
toggle nobody asked for, a mosque lookup whose Retry is defeated by its own
cache, and a tile fallback that waits for seven errors. The owner also wants a
one-row quick strip above the match info.

## What already exists (do not rebuild)

Spec 030 already shipped, and is live:

- one `VenuePrayerSurface` with one Retry (children now accept `embedded`);
- `LuxuryQiblaCompass` with an automatic bearing from coordinates and a
  one-tap live dial;
- a draggable creation-map pin + skeleton;
- `DeferredMapMount`, `staleTime` on all eight detail queries.

So this upgrade is **smallest-change**: delete duplicates, add `refresh`, tighten
the tile threshold, simplify weather/AQI, add the strip.

## Approach chosen (of three)

1. **Reconcile on top of main (chosen).** Remove the old compass button/badge
   from `PremiumSessionMap`, keep `LuxuryQiblaCompass` as the single owner, then
   apply the remaining steps. Smallest diff, no regression to Spec 030.
2. Rebuild the Qibla card from the spec text. Rejected: duplicates Spec 030 and
   would delete tested behaviour.
3. Leave duplicates and only add the strip. Rejected: the owner named the
   duplicates as the bug.

## Steps

1. **Compass de-duplication.** `PremiumSessionMap.tsx:1700-1720` stops rendering
   its own badge and CTA; `LuxuryQiblaCompass` owns both. One line of guidance,
   one badge, "Details" fold for true-north/precision text.
2. **Map fallback.** `tile-provider.ts:66` switches after **2** errors in 3 s and
   reports `carto-dark`; the card shows a small "Basic map" label and a static
   venue + Navigate card if both providers fail.
3. **Mosque.** `nearest-mosque.functions.ts`: 60 s in-memory miss TTL, never a DB
   write for failures, `{ refresh: true }` bypass, 3 endpoints × 6 s with 2 s
   gaps, stale-if-error labelled "Saved result", one shared cache key for card
   and markers.
4. **Weather.** Five facts only, rain chance from the hourly value at kickoff,
   words not numbers, reduced-motion static icon, chips inside the card flow.
5. **AQI.** One US AQI scale, one word + one sentence, breathing ring, one real
   retry. Delete `AqiScaleToggle` usage and `european_aqi` reads.
6. **Reliability.** Server TTL caches + stale-if-error + per-card boundary.
7. **Quick strip.** 56 px, scrollable, next prayer + countdown + Navigate +
   neutral quote line.

## Error handling

Every card: loading, error, empty. Upstream failure never renders "none"; it
renders "couldn't load" plus one retry. No raw errors in the UI.

## Testing

Focused files only, one per step: compass single-owner, tile threshold, mosque
`refresh` + stale-if-error, AQI label mapping (no EU/US text), prayer rollover
after Isha. Then `tsc --noEmit` and `git diff --check`.

## Owner questions (recorded, not blocking)

1. 15–30 short quotes/duas with sources — until then only
   "Pray on time. Play with ikhlas." with no source claim.
2. Is a `pk.` Mapbox token set in the Lovable connection?
3. Paid/keyed backup for mosque search?
4. May a server cache table be added (migration)?
