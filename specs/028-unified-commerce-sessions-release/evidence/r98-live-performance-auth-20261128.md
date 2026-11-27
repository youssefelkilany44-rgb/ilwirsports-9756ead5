# R98 — Spec 028 all-seven-tabs, OAuth and memory — Phase ABCD

Date: 2026-11-28 MYT. Public production baseline R96 `/version.json` digest `c2bce14c7b5b12cd06173a7af9c96e42ca9fdcc1845c7d4df340440c216d0689`; R97 digest `fe521453d3898a278d9c05ff448888808f525a43b6d8f5c6d8f3398a1380a534` went live ~03:42 MYT. Compare mobile 390×844, Chrome headless from authorized Windows device. Do not treat developer-machine network timings as mobile throttled Lighthouse/Core Web Vitals evidence.

## A — Evidence and owner scope

Owner requirements: recheck full original Spec 028, amendments A1/A2, tasks T030–T037/T100–T117, Phase D NFR-1/NFR-4; all seven public tabs fast, stable SSR and navigation; OAuth Google/Apple and email entrypoints; no leaks. No Lovable AI chat while its preview is updating. No provider money activation without independent readiness approval.

Spec 028 NFR-1: mobile 375/390/430 CLS ≤0.1, LCP ≤2.5s; NFR-4: crash-free, realtime reconnect and cleanup; FR-028-040/041: public Sessions and auth-safe reads; FR-028-111: payment toggle propagation p95 ≤2s verified on two open browsers (not approximated by unit test).

- Seven actual nav paths from `src/lib/main-nav.ts`: Home /, Sessions /sessions, Chats /chats, Clubs /clubs, Deen /deen, Store /store, Profile /profile.
- Cold tab checks (page.goto, domcontentloaded + 800ms, no throttling): Home 4,761ms (DOMContentLoaded 3,954ms, ~1,518KB transfer); Sessions 3,437ms (DCL 2,626ms); Chats 1,291ms -> Login because unauthenticated; Clubs 1,471ms; Deen 1,274ms; Store 1,880ms (~369KB transfer); Profile 1,205ms -> Login (unauthenticated). Warm SPA Home/Sessions/Clubs/Deen/Store ~0.5–1.1s; protected Chats/Profile redirect to Login. The navigation harness incorrectly waited for protected route paths for 12s; those were test-harness timeouts, not page latency.
- Further cold HTTP probes (single curl each, unthrottled): / 2,532ms TTFB; /sessions 753ms; /store 1,921ms; /deen 2,850ms. Different times/timepoints: never claim uniform improvement/causality without paired after-release readings.
- Baseline SPA post-GC JS heaps: 16.3 MB -> 17.5 -> 18.0 MB across two 7-tab rounds; listener count 328 -> 415 -> 415, DOM node count 953 -> 287 -> 287. No demonstrated monotonic listener leak; query cache/route initialization might explain heap drift. More cycles and production memory profiling are Phase D tasks.
- **R97 live 5-round follow-up (390×844, Chrome CDP post-GC)**: JS heap 15.3 MB before rounds → 17.2 → 17.8 → 17.8 → 17.8 → 17.8 MB, DOM nodes 287 throughout rounds 1–5, listeners 419 throughout rounds 1–5. No monotonic growth after warm-up; zero page JS errors and zero 5xx responses. Protected Chats/Profile navigations properly redirected to Login and the harness no longer interpreted them as performance timeouts. SPA public-tab wall time during all five rounds: Home 853–983 ms, Sessions 602–634 ms, Clubs 848–887 ms, Deen 544–605 ms, Store 509–533 ms, unthrottled. This does **not** prove leak-free authenticated/long-duration use.
- Anonymous live auth checks: `/login` HTTP 200; email and password fields rendered and an empty sign-in was rejected client-side without a token request. Clicking Google opened `accounts.google.com` with no 4xx; clicking Apple opened `appleid.apple.com` with no 4xx; no page-level JS exceptions. These tests do **not** verify successful OAuth callback/account creation, real password session, Apple account app configuration, email delivery, or signed-in navigation; credential-backed owner testing still required.
- R97 live production PDP after exact digest activation: desktop 1280×800 browser successfully displayed verified `data-state=paused` checkout hold, Store catalog presented 3 public product links, Google/Apple/email UI rendered with no page exception; **desktop public smoke passed**. Mobile 390×844 browser found the same `data-state=paused` DOM element **inside `mt-8 hidden lg:block`**, so it was invisible to the user. An exact `:visible` locator timed out; this is a proven FR-028-111 mobile UX regression, not a backend failure. Mobile remediation is included in R98 and must be checked again on deployed source.

## B — Implementation

Root `src/routes/__root.tsx` had sequential independent reads:
`await getPublishedBranding().catch(fallback)`, then `await getPublicAdProviderSettings().catch(fallback)`, within the common TanStack root route loader used by every tab. Refactor to one `Promise.all` that starts both before awaiting either, preserving independent defaults, offline Arena path, locale, ad country and meta. No cache TTL changes, no money/security path changes. Source-protection tests verify shape and fallback.

## C — Gate

- R98 parallel root SSR regression and existing branding/offline-Arena/ads contracts: 31/31 passed across 4 suites.
- Pending: full TypeScript, production source digest and platform build; release only via protected fast-forward GitHub merge.
- R97 verified payment public projection migration `20261128110000` applied with ledger row and anon readback, while actual customer payment acceptance remains false and Sandbox. PR #220 already merged.
- Known baseline: `src/test/028-cfix-money-qr-ui.test.tsx` has a pre-existing missing test mock on untouched R96, not a money regression; require separate repair if referenced by full suite.

## D — Required after release

1. R97 public PDP, Store Catalog, admin status banner, settings Live-mode clear message, and **two distinct client contexts** for product/global payment update; no checkout charge. Verify against exact digest, not only Lovable editor status.
2. R98 paired cold and warm 7-tab loading plus LCP/CLS throttled mobile profile on served digest; test p95 tab paint and response TTFB.
3. Repeat 7-tab cycle ≥5 times after GC; report heap and listener counts with explicit baseline, and create a targeted memory task only for a reproducible trend.
4. Auth provider initiations are source+browser verified; final successful Google/Apple/email login, callback/session and MFA recovery need real owner test accounts. Do not invent success.
5. Return to Spec 028 uncovered FRs and task audit T099/T117, list provenance by SOURCE/TEST/REAL_DB/DEPLOYED, and escalate missing provider-only evidence rather than silently passing.
