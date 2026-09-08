# Wave-2 UX/browser evidence — root takeover (2026-09-08)

Worker D (`feat/wave2-ux`) stalled: dev server up but wedged (36s CPU in
30 min, HTTP timeouts), no commits, clean tree. Root diagnosed the harness
failure, killed the wedged server, and took over the lane in the canonical
tree. D's branch remains at base; if D later reports, cherry-pick what's usable.

## Root cause of the stall

First SSR compile of this app takes ~4–5 min on this machine (vite reports
"ready" after ~25s but `/` doesn't respond until the route tree finishes
transforming). Playwright's default 30–90s navigation timeouts expire before
the first byte, so every navigation failed and the worker looped without
progress. Fix: warm the server, probe `/version.json` (static, fast) first,
then allow 90s+ per navigation.

## What root changed (canonical tree)

- Ported the 5-file overflow/hydration fix from reviewed
  `origin/codex/luna-release-qa-0908@3c83c8983` (compete + IntroSplash +
  `__root` overflow containment, LegalReader hydration, frozen legal year).
- `seo-preview-panel.tsx` → `-seo-preview-panel.tsx` per the `-` route-helper
  convention (§26), import updated in `product-dialog.tsx`. Kills the vite
  "does not export a Route" warning.
- `wave1-adsense-readiness.test.ts` type annotations from reviewed
  `42aca932f` (tsc RED→GREEN, zero runtime effect).
- `scripts/wave2-ux-probe.mjs`: the probe used below (system Chrome, no downloads).

## Probe (warm server, 2026-09-08, `test-results/wave2-ux/`)

12/12 navigations OK. Overflow 0px on all routes at 375 and 1280 —
the old `/compete` 381px-at-375px defect is gone. Zero pageerrors.

| route | w375 | w1280 | console errors |
|---|---|---|---|
| / | 0px | 0px | 0 |
| /store | 0px | 0px | 0 |
| /compete | 0px | 0px | 2 × guest-401 (see below) |
| /clubs | 0px | 0px | 2 × guest-401 (see below) |
| /sessions | 0px | 0px | 0 |
| /membership | 0px | 0px | 0 |

Guest-401 classification (fail-closed, correct): `getMyOrganizer`/`listMyClubs`
serverFns and `flex_players` anon REST refuse logged-out callers while the
public directory headings ("Compete", "The Clubs") render. Not a defect.

Screenshots: 12 PNGs (`{home,store,compete,clubs,sessions,membership}-w{375,1280}.png`)
+ `browser-qa.json`.
