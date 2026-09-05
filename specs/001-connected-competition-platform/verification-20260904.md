# ILWIR-A4 verification — 2026-09-04

**Authoring Lane:** Agent 4 (`ILWIR-A4`), reviewed by Agent 3 in convergence round  
**Commit SHA:** `de4e49dca`  
**Model & Provider:** `nemotron-3.5-lightning:free` via `openrouter` (fallback chain: `muse-spark-1.3-contributor-free` [rate limited] → `deepseek-v4-pro-0813` via `nvidia` [timed out] → `nemotron-3.5-lightning:free` via `openrouter`)  
**Target:** `https://ilwirsports.app` (published target only)

## TestSprite

CLI preflight: `testsprite --version` → `0.6.0`; `testsprite auth status` → authenticated as Yusuf Hatem, production endpoint, project `889b0e3a-12c8-45c0-8df1-c92072318442`.

Dry-run commands completed for all four connected-competition plans. Each returned the CLI sample response `test_dryrun_create_2026` and explicitly reported `[dry-run] sample response — not from the server`:

- `test-plan-club-lifecycle.json`
- `test-plan-flex-ladder.json`
- `test-plan-store-checkout.json`
- `test-plan-team-league-matchday.json`

The billed real suite was not run: no owner “go” was provided.

## Browser matrix

Read-only Playwright/Chrome measurements against the published target. Viewports: 360px, 390px, 1440px wide × 900px high. Locales were set with `ilwir.locale` and `ilwir_locale`; `document.documentElement.lang`/`dir` were checked. For every sampled page, `scrollWidth === innerWidth`; no horizontal overflow was measured.

### Finding A — `/clubs` is auth-gated

The requested `/clubs` page navigates to `/login?redirect=%2Fclubs` in English and to `/login?redirect=%2Flogin%3Fredirect%3D%252Fclubs` in Arabic. This is a route/access result, not a visual clipping claim.

- URL: `https://ilwirsports.app/clubs`
- Viewports/locales: 360×900 en, 390×900 en, 1440×900 en; 360×900 ar, 390×900 ar, 1440×900 ar
- Exact text/element: `Welcome back.` on the resulting sign-in page
- Measurement: the sign-in page was rendered with `scrollWidth === innerWidth` at all six sizes; no clipped element was measured. The requested `/clubs` content was not available to measure because the route redirected to sign-in.
- Owner lane: route/auth or clubs-directory owner

### Finding B — no usable public club detail page was discoverable

The public `/clubs` route did not expose a detail link because it redirected to sign-in. The only concrete club ID available in the local connected-competition fixture data was probed as a candidate and rendered the error state below; this is evidence of the published response for that candidate, not proof that every club ID is absent.

- URL: `https://ilwirsports.app/clubs/2ea64c53-f948-4e5c-aa34-7132594c6807`
- Viewports/locales: 360×900 en → `Club not found`, rect `{x:111.1,y:140,width:137.8,height:28,right:248.9,bottom:168}`; 390×900 en → `{x:126.1,y:140,width:137.8,height:28,right:263.9,bottom:168}`; 1440×900 en → `{x:651.1,y:140,width:137.8,height:28,right:788.9,bottom:168}`. The same Arabic probes rendered the same English error heading with the same centered rectangles at each corresponding width.
- Exact text/element: `Club not found` (`H1`); supporting text: `We couldn't load this club right now.`
- Owner lane: clubs data/public-detail owner

### Finding C — Arabic create-club step label remains English

- URL: `https://ilwirsports.app/clubs/new`
- Exact text/element: `Step 1 of 11` (`P`, class `font-mono text-[10px] uppercase tracking-[0.22em] text-mist`)
- Viewports/locales: en and ar at 360×900 → rect `{x:20,y:81,width:320,height:15,right:340,bottom:96}`; en and ar at 390×900 → `{x:20,y:81,width:350,height:15,right:370,bottom:96}`; en and ar at 1440×900 → `{x:20,y:81,width:1400,height:15,right:1420,bottom:96}`.
- Finding: `document.documentElement.lang === "ar"` and `dir === "rtl"` in Arabic, but the visible step label remains English. This is an i18n/content finding, not overflow; `scrollWidth === innerWidth` at all six sizes.
- Owner lane: create-club/i18n owner

### Control — `/compete`

`https://ilwirsports.app/compete` rendered at all six locale/viewport combinations with no horizontal overflow (`scrollWidth === innerWidth`). English `H1 Compete` measured x=56,y=20,w=59.6,h=20 at 360px; x=56,y=20,w=59.6,h=20 at 390px; x=392,y=20,w=59.6,h=20 at desktop. Arabic rendered `document.documentElement.lang === "ar"`, `dir === "rtl"`, and translated competition copy at 360px; no clipping finding was recorded.

## Verdict

INCONCLUSIVE for full connected-competition verification: the billed TestSprite suite is owner-gated, `/clubs` requires authentication, and a usable published club-detail fixture was not available. Responsive overflow: no finding. Arabic translation: one finding on `/clubs/new`.

NOT DONE: real TestSprite suite; authenticated club directory/detail journey; flex/team/checkout fixture journeys.

NEXT SAFE ACTION: owner provides an explicit TestSprite “go” and a disposable authenticated public-club/detail fixture URL or ID; route the `Step 1 of 11` translation finding to the create-club/i18n lane.
