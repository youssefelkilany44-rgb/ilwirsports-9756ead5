# Spec036 R208 — Cloudflare-safe mosque request isolation (19 Nov 2026 MYT)

## /speckit.constitution and /speckit.specify
Production evidence (read-only `client_error_occurrences`) at 2026-11-18 11:32:17Z and 11:32:28Z from public `/sessions/abb1befa-56cc-45e1-8393-2f95e527784f`: `session-detail` and `query-cache` errors named `venue-nearest-mosque` and **"This promise was created by a request that has since ended, so it can never settle"** with Workers `handle_cross_request_promise_resolution`. These are real recorded failures, not a theoretical warning.
Server `src/lib/nearest-mosque.functions.ts` held a module-scope `overpassChain` pending Promise and two `inflight`/ `listInflight` maps retaining Promise objects across distinct Cloudflare HTTP requests. Any later request awaiting a prior request's promise can fail or hang. Confirmed with official Cloudflare Workers request-scoped I/O guidance.

Required: remove cross-request pending I/O without losing verified OSM identity, DB/memory cache, no-mosque honesty, existing route links, prayer times or user privacy. Never invent mosque coordinates/names, bypass auth, mutate booking, payment, XP or membership.

## /speckit.clarify
The established 30-day verified mosque hit TTL and 60-second upstream-miss TTL remain. Caching a finished data object is not reusing an I/O promise. Postgres nearest_mosque_cache remains canonical cross-instance cache. User-triggered refresh bypasses memory+DB as before. Keep 3 primary Overpass mirrors and bounded aborts. No new migrations/credentials.
A numeric per-isolate start limiter is **not** a global concurrency guarantee; no shared Promise/Response/fetch object is retained. Under heavy bursts it declines excess scheduling and returns `found:false,reason:unavailable`; capacity-only misses must NOT enter 60-second negative cache.

## /speckit.plan
Extract `createOverpassRateLimiter` as a pure, testable numeric reservation object, default 1,500ms spacing and 3,000ms maximum waiting before fail-closed. In server module, each handler owns fetch, timers and returned promise inside its own HTTP request. Remove `overpassChain`, `inflight`, `listInflight`. Cache only resolved object values; return verified stale DB results when upstream unavailable. When capacity shed, do not cache a negative result.
No change to join/auth/payment/source data.

## /speckit.tasks
- [x] A: grounded live error with exact Cloudflare message; inspected owning server boundary.
- [x] B: read and applied PC diagnosing-bugs, spec-kit and code-review skills and official Workers best practices.
- [x] C: RED deterministic regression — 4/5 new tests passed and source test failed on `overpassChain` with exact structural trigger (new pure limiter already existed).
- [x] D: removed persistent pending Promise references, request-local waiting, pure numeric start reservations.
- [x] E: protected overload path from negative cache poisoning, retained DB/memory verified cache.
- [x] F: GREEN 16/16 across `036-r208-overpass-worker-isolation` (6), `nearest-mosque-honesty` (4), `033-phase-a-map-contract` (6).
- [ ] G: source diff review, freeze lock, 8GB TypeScript and protected `PRE-PUSH GUARD: OK`; no local Vite build.
- [ ] H: PR expected-head merge, exact Lovable source import, ONE deployment, matching `x-deployment-id` and R208-reviewed source digest, real guest Chrome session detail/map tests and 27/27 live smoke.
- [ ] I: postrelease production error recurrence check, real mobile/consented account/OSM provider behavior, 10x under-5s SSR SLO. Do not mark all Spec036 37 owner annotations done.

## /speckit.analyze — alternatives ruled out
Do not disable the Cloudflare compatibility flag: it hides request-context violations and could introduce leakage. Do not store global `fetch`/Promise/Response handles or trust in-memory dedupe across requests. A durable distributed lock would be overengineering for this isolated public mosque lookup; the existing DB cache plus per-isolate conservative spacing is sufficient for this scoped fix.
The structural red/green test catches the explicit hazardous module state. It is not yet proof of zero errors in production under real load; live read-only telemetry and browser acceptance remain required.

## /speckit.implement and /speckit.converge
**DID:** targeted source change + explicit capacity miss behavior. **EVIDENCE:** source red/green and vitest counters above. **FAILED:** none after focused green. **BLOCKED:** real production and host runner CI until separate gates. **NOT DONE:** authenticated/new-player/payment/Google indexing, provider 5xx behavior and strict performance SLO. **NEXT:** guarded release law.

### SKILLS TABLE
| Skill | Invoked | Actual effect |
|---|---|---|
| diagnosing-bugs | Read `C:\\Users\\joo\\.claude\\skills\\diagnosing-bugs\\SKILL.md` | Repro-first red/green loop and owner error specificity |
| spec-kit | Read `C:\\Users\\joo\\.claude\\skills\\spec-kit\\SKILL.md` | Explicit scope, clarifications, plan, tasks, analysis and converge |
| code-review | Read `C:\\Users\\joo\\.claude\\skills\\code-review\\SKILL.md` | Differential review of existing cache, privacy and auth boundary |
