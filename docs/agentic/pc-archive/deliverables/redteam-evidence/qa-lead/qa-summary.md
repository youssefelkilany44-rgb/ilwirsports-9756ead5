# QA Report — ILWIR SPORTS (candidate `3beb04faa`)

| Field | Value |
|-------|-------|
| **Date** | 2026-09-22 |
| **Candidate** | http://127.0.0.1:5199 — build `3beb04faa`, branch `codex/release-accelerator-0922` |
| **Worktree** | `D:/app/ilwirsports2/_codex_work/release-accelerator-0922` |
| **Preview (ref)** | https://id-preview--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app (`14cc53caf`) — PDP route 401s to curl |
| **Baseline (ref)** | https://ilwirsports.app (`fe319cb6d`) |
| **Tier** | Exhaustive (read-only) |
| **Tooling** | Playwright 1.61.1 (full chromium-1243) + @axe-core/playwright 4.12.1, 375×812 dsf2 mobile |
| **Screens visited** | HOME, SESSIONS, SESSIONS/MAP, CHATS, CLUBS, DEEN, STORE, PROFILE, LEADERBOARDS, COMPETE, TOURNAMENTS, REWARDS, MEMBERSHIP, DISCOVER, CART, NOTIFICATIONS, PDP, admin store preview |

## Health Score: 40/100

| Category | Score | Note |
|----------|-------|------|
| Console | 45 | Clean happy path; PDP + notifications throw; dev error-overlay exposed |
| Links | 85 | No dead links found on reachable routes |
| Visual | 60 | Store/nav clean; PDP is non-deterministic (error/splash/success) |
| Functional | 25 | **PDP renders correctly only ~2/8 loads; notifications crashes** |
| UX | 55 | Anonymous empty-state conflation; fabricated profile identity; PDP dead-end |
| Performance | 65 | HOME CLS 0; PDP CLS 0.10–0.24 depending on state; AVIF ladder blocked |
| Accessibility | 78 | 4 axe violations; 2 critical (aria-required-parent) |

## Top 3 Things to Fix

1. **QA-001 (P1)** — The candidate PDP is **non-deterministic**: across 8 loads it rendered correctly 2×, threw the error boundary 4×, and hung on a silent loading skeleton 2× (`SUPABASE_SERVICE_ROLE_KEY` missing → `<ProductDetail>` throws).
2. **QA-003 (P1)** — `/notifications` crashes for anonymous users (`rows.map is not a function`, `FriendRequestsCard.tsx:70`).
3. **QA-005 (P1)** — PDP: tapping the video thumbnail removes the whole gallery + its still thumbnails (`ProductDetail.tsx:934`) — dead end (live-observed; code-confirmed).

## Console Health

| Error | Count | First seen |
|-------|-------|------------|
| `Missing Supabase environment variable(s): SUPABASE_SERVICE_ROLE_KEY` (in `<ProductDetail>`) | 1–5 per load | /product/ilwir-obsidian-energy |
| `TypeError: rows.map is not a function` (in `<FriendRequestsCard>`) | 1 | /notifications |
| `[query-error] …` (product queries) | 3–5 | /product/ilwir-obsidian-energy |
| `401` on `/_serverFn/*` (anonymous; surfaces a dev overlay) | many | /clubs, /tournaments, /notifications, /chats, /cart |
| `net::ERR_BLOCKED_BY_ORB` on `*.avif` ladder | 8+/load | /product/ilwir-obsidian-energy |
| `google-analytics … net::ERR_ABORTED` | — | all routes (ignored noise) |

## Summary

| Severity | Count |
|----------|-------|
| P1 | 5 |
| P2 | 8 |
| P3/INFO | 3 |
| **Total** | **16** |

## PDP state matrix — four sampling windows (same server, same `.env`)

| Window | Loads | Success | Error boundary | Stuck loading | Who |
|--------|-------|---------|----------------|---------------|-----|
| **W1** | 8 | 2 | 4 | 2 | qa-lead |
| **W2** | 5 | 3 | **0** | 2 | qa-lead (anomaly) |
| **W3** | 6 | 0 | **6** | 0 | designer |
| **W4** | 8 | 2 | 4 | 2 | qa-lead (re-measured after W3) |

**Resolution (this is the key finding):** the flap is **NOT** caused by the env key being added/removed, and **NOT** by a server restart.
- Candidate `.env` mtime = `2026-09-22 06:11:05` (unchanged since the worktree was created); `SUPABASE_SERVICE_ROLE_KEY` count = **0**. The workspace `.env` is also 0. The key was **never** in the file.
- The dev server `vite` (PID 15280) was created `2026-09-22 23:14:46` and has **not restarted since**.
- **Same base URL for every window**: `lib.cjs:4` hardcodes `CANDIDATE = 'http://127.0.0.1:5199'`; all scripts import that constant, and `127.0.0.1:5199` is the only local host:port in the script set (`_portprobe.txt`). No alternate/second instance was ever used.
- ⇒ There was **no key-supply event to timestamp**, and no harness/instance inconsistency. W2 was an anomaly of the *same* process on the *same* port.

**Mechanism:** `client.server.ts:9-41` throws when the key is absent and exposes `supabaseAdmin` as a lazily-memoised Proxy singleton; `store-public.functions.ts:49` has a **separate public-catalogue path** that needs no service-role key. The PDP races between the static catalogue (success) and the admin client (throws) → server-side nondeterminism. **File D1 as a code defect (nondeterministic data path), not config instability.**

## Per-route error rate (W2 window, 5 fresh-context loads each, 375×812)

| Route | Dev overlay | Error boundary | Stuck loading | Clean | avg console errs | 401/load |
|-------|-------------|----------------|---------------|-------|------------------|----------|
| /product/ilwir-obsidian-energy | 0/5 | 0/5 | **2/5** | 5/5 | 0 | 0 |
| /store | 0/5 | 0/5 | 0/5 | 5/5 | 0 | 0 |
| /clubs | **5/5** | 0/5 | 0/5 | 0/5 | 2.0 | 2 |
| /login | 0/5 | 0/5 | 0/5 | 5/5 | 0 | 0 |
| /notifications | **5/5** | **5/5** | 0/5 | 0/5 | 2.0 | 1 |
| /tournaments | **5/5** | 0/5 | 0/5 | 0/5 | 1.0 | 1 |

**Reading:** the dev error overlay is **deterministic (5/5)** on every route that fires an anonymous 401 serverFn call — it is *not* intermittent. The designer's single `/login` sighting occurred during the dev-server crash window (0/5 in steady state).

## Key measurements (evidence)

- **PDP reliability**: 4 windows on the SAME server + SAME `.env` → W1 2/4/2, W2 3/0/2, W3 0/6/0, W4 2/4/2 (success/error/stuck). `.env` mtime unchanged (2026-09-22 06:11, key count 0); vite PID 15280 up since 23:14:46 → **code-level nondeterminism, not config**.
- **PDP (success state)**: `galleryPresent=true`, `railPresent=true`, `thumbCount=5` (`Play product video` + `image 1..4 of 4`), counter `1 / 4`, video-by-default = **false**, `Buy now` present, heroImgs 9.
- **PDP after tapping the video thumb**: `thumbCount 5 -> 0`, `galleryPresent true -> false`, counter `1 / 4 -> null`, `heroImgs 9 -> 0`, no still left to click (**dead end**). Confounded: the after-click screenshot landed on the error boundary.
- **PDP CLS**: 0.104 (error state, 3 shifts) up to 0.237 (largest single shift 0.132 from the `fixed bottom-24 right-3 z-[9999]` error-toast container). **Baseline PDP CLS** = 0.209. **HOME CLS** = 0.
- **Bottom nav**: 7 items @ `50×60`, nav `375×75` at y=738, `bottomGap=0`. **Ask ILWIR FAB** `75×44` @ (284,681).
- **axe** across 12 routes: 4 violations — `/deen` & `/profile` `aria-required-parent[critical]` (2 nodes each); `/compete` & `/rewards` `target-size[serious]` (2 nodes each, e.g. 14×24).
- **AVIF ladder**: every `*.avif` request blocked (`net::ERR_BLOCKED_BY_ORB`); falls back to PNG.
- **Offline**: Chromium dino page (`ERR_INTERNET_DISCONNECTED`), no app shell.
- **Auth-resolving `/profile`**: fabricated identity `@ilwir / ROOKIE / LV·1 / 0 XP` shown for ~4s, then flips to sign-in wall.

## Issues

### QA-001 — Candidate PDP has a nondeterministic data path (P1, functional)
**URL:** `/product/ilwir-obsidian-energy`
1. Load the PDP repeatedly → **Observe:** the state flaps between success / error-boundary / stuck-loading (see the four-window matrix above).
2. Error state: "This piece hit a snag", red toast, `BACKEND ERRORS` panel; console `Missing Supabase environment variable(s): SUPABASE_SERVICE_ROLE_KEY` in `<ProductDetail>`.
3. Success state: full gallery + 5-thumb rail + `Buy now` (public catalogue, no service-role call). Stuck state: silent `pdp-loading` skeleton, 0 console errors.
- **Root cause:** `client.server.ts:9-41` (throws without the key; lazily-memoised Proxy singleton) vs `store-public.functions.ts:49` (public-catalogue path that needs no key) — a race between two data sources. **Code defect, not config instability** (`.env` unchanged, server never restarted).
- **Evidence:** `pdp-states.json` (W1), `errorrate.json` (W2), `pdp-states-w4.json` (W4), `_envprobe.txt`, `_procprobe.txt`, `_cacheprobe.txt`.

### QA-003 — `/notifications` crashes anonymously (P1, functional)
1. Open `/notifications` signed-out → **Observe:** role=alert "Something went wrong…".
2. Console: `TypeError: rows.map is not a function at FriendRequestsCard.tsx:80`; serverFn 401.
- **Root cause:** `src/components/social/FriendRequestsCard.tsx:70` — unguarded `rows.map`.
- **Evidence:** `err-_notifications.png`, `errors.json`.

### QA-005 — PDP video selection removes still thumbnails (P1, functional; live-observed, confounded)
- Success state: rail has 5 thumbs + counter `1 / 4`. After tapping `Play product video`: rail → 0, gallery → gone, counter → null, heroImgs → 0, no still left to click (dead end). The after-click screenshot landed on the error boundary, so attribute cautiously.
- **Code:** `ProductDetail.tsx:874` `showVideoHero = hasVideo && (mediaFocus==='video' || images.length===0)`; `:934` swaps `<ProductGallery>` → `<ProductVideo>`, unmounting the thumb rail (`ProductGallery.tsx:436-512`).
- **Evidence:** `pdp-video.json`, `media-after-video.png`.

### QA-015 — AVIF ladder blocked by ORB (P2, performance)
Every `*.avif` request (`signal-jersey-320.avif`, `match-kit-960.avif`, …) fails with `net::ERR_BLOCKED_BY_ORB`; the `<picture>` falls back to PNG. Check the CDN `Content-Type` for `.avif`.

### QA-016 — `/api/public/log-error` returns 400 (P3, console)
The app's own error-reporting endpoint rejects the payload.

### QA-004 — Auth-resolving profile shows a fabricated identity (P1, ux)
`/profile` renders `@ilwir / ROOKIE / LV·1 / 0 XP` for ~4s before the sign-in wall. AUTH_LOADING must not equal anonymous.

### QA-002 — Dev `BACKEND ERRORS` overlay exposed in the UI (P1/P2, console)
Raw console errors + component stacks rendered in-page on any error. **Deterministic (5/5)** on the routes that fire an anonymous 401 serverFn call (`/clubs`, `/notifications`, `/tournaments`); 0/5 on `/login` and `/store` in steady state. Verified: the `eyJ…` fragment is a **TanStack server-fn ID (base64url, no dot-segments), not a JWT** — 0 three-segment tokens found; treat as internal-identifier disclosure, not a credential leak.

### QA-006..QA-014 — a11y & polish
`aria-required-parent` on `/deen`+`/profile`; `target-size` on `/compete`+`/rewards`; focus not visible on some `/store` controls; sub-44px header/footer targets; junk tournament "klklkk"; CLS 0.10–0.24; `/clubs` anonymous empty-state conflation; no offline shell; dev-server instability.

## Ship Readiness

| Metric | Value |
|--------|-------|
| Health score | 40/100 |
| Issues found | 16 (P1: 5, P2: 8, P3/INFO: 3) |
| Fixes applied | 0 (read-only red-team; no code modified) |
| Blocked | PDP scopes B/C (PDP renders ~2/8), auth flows, realtime, admin, RTL |

**Verdict: DO NOT SHIP** — the highest-value surface (PDP) renders correctly only ~2 of 8 loads and the notifications page crashes for signed-out users.

## Evidence index (this dir)

Scripts: `lib.cjs`, `01-recon.cjs`, `02-store.cjs`, `03-pdp.cjs`, `04-pdp-generic.cjs`, `05-routes.cjs`, `06-a11y.cjs`, `07-gallery.cjs`, `08-shell.cjs`, `09-errors.cjs`, `10-a11y-detail.cjs`, `11-deeplinks.cjs`, `12-leak.cjs`, `13-pdp-media.cjs`, `14-pdp-retry.cjs`, `15-pdp-final.cjs`, `16-pdp-states.cjs`, `17-pdp-video.cjs`.
Results: `recon-home.json`, `recon-store.json`, `recon-pdp.json`, `recon-pdp2.json`, `routes.json`, `a11y.json`, `a11y-detail.json`, `shell.json`, `errors.json`, `deeplinks.json`, `leak.json`, `pdp-states.json`, `pdp-video.json`, `pdp-final.json`, `pdp-media.json`, `pdp-retry.json`, `pdp-prod.json`, `gallery-base.json`, `gallery-cand.json`.
Screenshots: `cand-*.png`, `prod-*.png`, `route-*.png`, `err-*.png`, `pdpstate-*.png`, `media-initial.png`, `media-after-video.png`, `media-after-still.png`.
