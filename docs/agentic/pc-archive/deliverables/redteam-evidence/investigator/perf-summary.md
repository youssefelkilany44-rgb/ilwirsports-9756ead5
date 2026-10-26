# ILWIR SPORTS — Frontend Performance Red Team (investigator)

Targets: **CANDIDATE** `http://127.0.0.1:5199` (build `3beb04faa`, branch `codex/release-accelerator-0922`) · **PREVIEW** `id-preview--30f83fcd…lovable.app` (UNUSABLE — Lovable auth bridge) · **PRODUCTION BASELINE** `https://ilwirsports.app` (build `fe319cb6d`).

Tooling: Playwright 1.61.1 full Chromium, mobile 390×844, PerformanceObserver (LCP/CLS/long-task) + CDP metrics. Raw metric JSON per run is in this directory.

> **Dev-vs-prod caveat (applies to every candidate number):** the candidate is a Vite **dev** server — unminified modules, HMR, no route chunking, per-route dev CSS aggregation. Absolute timings there are **not** production defects. **CLS is geometry-driven and is directly comparable** (shift geometry matched prod exactly). Structural issues (waterfalls, duplicate requests, blocking fonts, unoptimized LCP image) persist in production.

## Core Web Vitals

| Route | Target | TTFB | FCP | LCP | CLS | Long tasks (n / total / max) | Requests |
|---|---|---|---|---|---|---|---|
| Home | CANDIDATE (dev) | 1200 | 3392 | 6192–9912 | 0.0012 | 4 / 581 / 170 | 823 (806 JS, dev-only) |
| Home | PROD baseline | 785 | 1520 | 2824–3736 | 0.0006 | 4 / 397 / 174 | 65 (45 JS) |
| Store | CANDIDATE (dev) | 281 | 2900 | 5284–6084 | **0.0622** | 4 / 389 / 160 | 765 (737 JS) |
| Store | PROD baseline | 2306 | 3964 | 3524–5296 | **0.0622** | 4 / 450 / 219 | 59 (34 JS) |
| PDP | CANDIDATE (dev) | 5661 | 7336 | 9944 | **0.2204** | 4 / 379 / 128 | 791 (755 JS) |
| PDP | PROD baseline | 3987 | 5044 | 6448 | **0.208** | 2 / 243 / — | 69 (34 JS) |
| Chats | CANDIDATE | → redirect `/login?redirect=%2Fchats` (auth required) | | | | | |
| Home | PREVIEW | N/A — redirects to `lovable.dev/login` | | | | | |

**LCP element is the same on home and store, candidate and prod: `/icon-512.png`, a 429,753 B PNG.** No page-level JS exceptions (`pageerror`) were observed on any route.

## Top findings

1. **PERF-01 (P1) PDP CLS 0.22** — exceeds the ≤0.1 target. Prod PDP also 0.208, so it is **pre-existing, not a candidate regression**. Shift source: hero/media DIV reflows inset→full-bleed `(x20,y105,350×725) → (x0,y57,390×420)`; skeleton `aspect-[4/5]` (`ProductDetail.tsx:557`) vs real gallery `aspect-square` (`ProductGallery.tsx:329`).
2. **PERF-02 (P1) LCP = unoptimized 430 KB PNG** (`/icon-512.png`) on home **and** store, candidate **and** prod.
3. **PERF-03 (P1) "Feed took too long to load"** — root cause is a **3-hop serial Supabase chain** in `getHomeFeed`, not a short timeout:
   `auth.getClaims` (`home.functions.ts:101`) → `Promise.allSettled([…10 queries incl. 3 count:exact full scans…])` (`:130`) → `loadHomeFeedFollowups` second batch (`:214`). The client hard-caps at **7000 ms** (`_tabs.index.tsx:539`) with up to **2 retries** (`:552`). Measured `getHomeFeed` = **1694 ms** (candidate dev, guest) / **1286 ms** (prod, guest); authenticated is higher. **Fix direction: collapse the serial hops — do NOT raise the timeout.**
4. **PERF-04 (P2) duplicate `getStoreOffersPublic`** on `/store`, 2–3× (~1.6 s each): `Cart.tsx:267` uses queryKey `['store-offers']`, `PromoBanner.tsx:47` uses `['store-offers-banner']` — same server fn, different cache keys ⇒ no React Query dedup.
5. **PERF-05 (P2) PDP error path** — 4× `HTTP 400 /api/public/log-error`, 3× "Couldn't load. Tap retry…" toasts, `store.functions` 4833 ms (candidate dev).
6. **PERF-06 (P2) render-blocking Google Fonts** stylesheet (4 families) on every route (`__root.tsx:338-342`).
7. **PERF-07 (P2) prod first-load JS** `main-BK-ECRc9.js` = **1,041,678 B** on every route (route chunking otherwise present).
8. **PERF-08 (P2) prod `/store` TTFB 2306 ms.**
9. **PERF-09 (P3) store CLS 0.0622** (candidate + prod; within target).
10. **PERF-11 (P3) duplicate `analytics_events`** POSTs (2–4×/page).

## Realtime
Exactly **one** Supabase realtime WebSocket per page (candidate + prod); no channel closes/reconnects in an 8 s window; **no channel proliferation observed for guests**. Source design (`user-realtime-hub.ts`) is one ref-counted channel per user (`user-notif-hub:<userId>`). **UNVERIFIED —** authenticated per-user channel count and per-card `sp:*` proliferation could not be observed (no test credentials; `/chats` → `/login`).

## Duplicate-request groups (normalized)
| Target | Route | Count | Status | Request |
|---|---|---|---|---|
| CANDIDATE | /store | 3 | 200 | `_serverFn` getStoreOffersPublic |
| CANDIDATE | /product/* | 4 | 400 | `/api/public/log-error` |
| CANDIDATE | /store | 4 | 201 | supabase `analytics_events` |
| PROD | /store | 4 | 201 | supabase `analytics_events` |
| PROD | / | 2 | 200 | supabase storage render sponsor logo (same uuid, diff width/quality) |

## Defect table
| ID | Sev | Area | Metric | Expected | Actual | Evidence | Suspected root cause | Target |
|---|---|---|---|---|---|---|---|---|
| PERF-01 | P1 | PDP layout | CLS | ≤0.10 | 0.2204 (prod 0.208) | candidate-pdp.json / prod-pdp.json `clsSources` | hero reflow inset→full-bleed; skeleton `aspect-[4/5]` vs gallery `aspect-square` (`ProductDetail.tsx:557`, `ProductGallery.tsx:329`) | CANDIDATE (+prod pre-existing) |
| PERF-02 | P1 | LCP image | LCP element weight | optimized | `/icon-512.png` 429,753 B | all `vitals.lcpUrl` | PWA icon used as largest contentful image, no WebP/dimensions | CANDIDATE + PROD |
| PERF-03 | P1 | Home feed | feed latency | within budget | 3 serial hops; 1694/1286 ms; 7 s client cap | `home.functions.ts:101,130,214`; `_tabs.index.tsx:539,552` | auth→batch1→followups serialization | CANDIDATE |
| PERF-04 | P2 | Store fetch | duplicate requests | 1 | 2–3× same server fn | candidate-store.json `dupes` | `Cart.tsx:267` vs `PromoBanner.tsx:47` different query keys | CANDIDATE |
| PERF-05 | P2 | PDP errors | failed reports/toasts | clean load | 4×400 log-error, 3 toasts, 4833 ms fn | candidate-pdp.json | dev data-load failure + log-error endpoint 400 | CANDIDATE |
| PERF-06 | P2 | Fonts | render-blocking | non-blocking | googleapis CSS blocks render | all runs; `__root.tsx:338` | third-party font CSS not self-hosted/preloaded | CANDIDATE + PROD |
| PERF-07 | P2 | Bundle | first-load JS | smaller | 1,041,678 B entry | prod-home.json `big` | large shared entry chunk | PROD baseline |
| PERF-08 | P2 | Store | TTFB | <800 ms | 2306 ms | prod-store.json `nav` | server data latency | PROD baseline |
| PERF-09 | P3 | Store | CLS | ≤0.10 | 0.0622 | cand/prod-store `clsSources` | content shifts down ~20 px | CANDIDATE + PROD |
| PERF-10 | P3 | Route tree | dev modules | n/a | 806 modules; routeTree 291,829 B | candidate-home.json | eager route imports (DEV-ONLY) | CANDIDATE (dev) |
| PERF-11 | P3 | Analytics | duplicate beacons | batched | 2–4×/page | prod-store.json `dupes` | per-event inserts | CANDIDATE + PROD |

## Evidence files
`candidate-home.json`, `candidate-store.json`, `candidate-pdp.json`, `candidate-chats.json`, `prod-home.json`, `prod-store.json`, `prod-pdp.json`, `preview-home.json`, `cand-ws-*.json`, `prod-ws-sessions.json`, `perf-findings.json`. Harness: `measure.cjs`, `ws.cjs`, `summarize.cjs`.
