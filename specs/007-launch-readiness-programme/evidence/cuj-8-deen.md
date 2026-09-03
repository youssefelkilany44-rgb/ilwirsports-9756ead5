# CUJ-8 Worship — Deen vs e-Solat (T080), measured @ 6ba3ff3db

## What was proven

- **Deen requires sign-in, not payment.** Anon `/deen` redirects to the auth
  wall. Signed-in member sees the full surface. No paywall markers anywhere
  ("free for every tier, forever" is honored in the rendered copy).
- **Barakah is a free mode toggle.** Clicking TURN ON BARAKAH opens no
  payment surface (URL unchanged, no checkout/RM/price markers) and unlocks
  the tracker, streak, Qibla, reminders.
- **Zone is labelled.** With KL geolocation the page claims
  "JAKIM e-Solat · zone WLY01" — correct resolution for (3.139, 101.687),
  and explicitly NOT the "Estimated" fallback.
- **Control (null-island geolocation) PASSES:** 477-char honest surface
  naming a default/chooser, no silent foreign-zone presentation.

## The discrepancy — Asr and Maghrib render +1 minute vs e-Solat

| Prayer | App shows | e-Solat WLY01 (`period=today` AND `period=week`) | Delta |
|---|---|---|---|
| Fajr | 05:59 | 05:59:00 | 0 |
| Dhuhr | 13:15 | 13:15:00 | 0 |
| Asr | **16:23** | 16:22:00 | **+1** |
| Maghrib | **19:20** | 19:19:00 | **+1** |
| Isha | 20:29 | 20:29:00 | 0 |

Source rows verified identical across both e-Solat period endpoints, so the
+1 originates app-side. Static audit of the pipeline found NO adjustment:
`toHHmm` truncates, no post-processing in `prayer-canonical.server.ts`,
the `IHTIYATI` map in `_tabs.deen.tsx` is debug-panel display-only, and the
UI renders `p.time` verbatim.

**Open hypotheses (owner to resolve):**
1. Stale cache: yesterday's (Sep 3) e-Solat row reads Asr 16:23 /
   Maghrib 19:20 — EXACTLY what the app shows. The page may render a cached
   row while labelling today. (Would also explain Fajr/Dhuhr/Isha matching:
   those barely move day-to-day.)
2. An unlocated +1 adjustment on two prayers in the timings path.

Either way the authority label claims official JAKIM rows while two prayers
differ from JAKIM by a minute — for worship times (Maghrib hedging fasting)
this is owner-triage material, not a cert.

## Verdict

**PARTIAL — 3/5 exact, 2/5 +1min, zone labelled, no paywall, honest
degradation.** T080's "match e-Solat" bar is not cleared until the +1 is
explained or fixed. Raw probes: `scripts/probe-deen*.mjs`.
