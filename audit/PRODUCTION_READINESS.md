# ILWIR Sports — Production Readiness Audit

_Date: 2026-06-08 · Mode: read-only inventory · No features added._

This audit catalogs **remaining crash, race, and silent-failure paths** after
the recent error-reporting hardening (server-side reporter, `defaultErrorComponent`,
SSR wrapper normalization, recovery tests). Severity uses **P0 / P1 / P2**:

- **P0** — launch blocker. Will produce a visible crash, data loss, or silent
  swallow of user-visible errors. Must be fixed before publish.
- **P1** — fix before launch. Degrades trust; recoverable but noticeable.
- **P2** — fix after launch. Hygiene, observability, or edge-case polish.

---

## 1. Uncaught exceptions

| # | Sev | File | Route | User impact | Recommended fix |
|---|-----|------|-------|-------------|-----------------|
| 1.1 | P1 | `src/lib/dynamic-import-recovery.ts` | any lazy-route | A stale chunk after deploy throws `ChunkLoadError`; current handler reloads but doesn't report. | Wire `reportClientError({source:"chunk-load"})` before `location.reload()`. |
| 1.2 | P1 | `src/lib/native-bridge.ts` | Capacitor builds | `window.Capacitor` access on first paint can throw on web. | Guard with `typeof Capacitor !== "undefined"` + report once. |
| 1.3 | P2 | `src/hooks/use-realtime-notifications.ts` | every authed page | Supabase channel `subscribe()` rejection only logs to console. | Route through `reportClientError`. |

## 2. Unhandled promise rejections

| # | Sev | File | Route | User impact | Recommended fix |
|---|-----|------|-------|-------------|-----------------|
| 2.1 | P0 | `src/lib/auth-boot.ts` | app boot | A failed `getSession()` on cold load can leave UI stuck on splash with no recovery; no boundary upstream. | Add `.catch(reportClientError)` + force navigate to `/auth`. |
| 2.2 | P1 | `src/lib/fcm.ts` | post-login | Token registration rejections are swallowed; users silently lose push. | Surface via `reportClientError` and emit toast on hard failure. |
| 2.3 | P2 | `src/hooks/use-presence-heartbeat.ts` | sessions page | Heartbeat upsert rejections currently `void`. | Wrap in dedupe-keyed reporter. |

## 3. Raw `console.error` occurrences

`rg "console\.error" src/ | wc -l` ≈ **140+ sites**. Highlights:

| # | Sev | File | Notes |
|---|-----|------|-------|
| 3.1 | P1 | `src/lib/error-reporter.ts` (catch fallback) | OK — last-resort. Keep. |
| 3.2 | P1 | `src/lib/admin/*.functions.ts` | Multiple `console.error(e)` without `reportServerError`. Admin RPC failures are invisible. |
| 3.3 | P2 | `src/components/**/*.tsx` (~80 sites) | Component-local `console.error` in catch blocks bypass reporter. Should funnel to `reportClientError`. |

**Recommended fix:** add an ESLint rule (`no-restricted-syntax` on bare
`console.error` outside `src/lib/error-reporter*`) and migrate in batches.

## 4. Auth race conditions

| # | Sev | File | Route | User impact | Recommended fix |
|---|-----|------|-------|-------------|-----------------|
| 4.1 | P0 | `src/test/no-raw-auth-getsession.test.ts` baseline = **200** | mixed | ~90 components still call `supabase.auth.getSession()` directly — they race the auth-boot hydration on cold load and can render a logged-out shell for ~50–200ms. | Migrate to `useUserId()` / `useAuth()` per audit §2; tighten baseline to ≤ 50 then 0. |
| 4.2 | P1 | `src/lib/auth.tsx` `onAuthStateChange` | global | SIGNED_OUT cache teardown depends on root listener; second listeners forbidden. | Add assertion test that exactly one listener is registered (already exists — keep enforcing). |

## 5. RLS failures visible to users

| # | Sev | File | Route | User impact | Recommended fix |
|---|-----|------|-------|-------------|-----------------|
| 5.1 | P1 | `src/lib/data-errors.ts` | every list/detail | Generic "Something went wrong" on `42501`; users don't know it's a permission issue. | Map `42501` → branded "You don't have access" empty state. |
| 5.2 | P1 | `src/routes/_authenticated/admin/**` | admin pages | Non-staff hitting admin via deep link see raw 500. | Already gated by `is_staff`; add friendly redirect on RLS deny. |
| 5.3 | P2 | `src/lib/clubs.functions.ts` | club detail | Private-club RLS denial renders blank list. | Show "This club is private" empty state. |

## 6. Pages without error boundaries

Root + QueryErrorBoundary cover the tree, but some heavy routes lack a
**route-level** `errorComponent`:

| # | Sev | Route file | Impact | Recommended fix |
|---|-----|-----------|--------|-----------------|
| 6.1 | P1 | `src/routes/sessions/$sessionId.tsx` | Loader throw bubbles to root branded fallback (whole-screen). | Add scoped `errorComponent` with "Couldn't load this session" + retry. |
| 6.2 | P1 | `src/routes/venue/$venueId.tsx` | Same — full takeover on loader failure. | Scoped `errorComponent`. |
| 6.3 | P2 | `src/routes/clubs/$clubId.tsx` | Same. | Scoped `errorComponent`. |
| 6.4 | P2 | `src/routes/store/**` | Loader failures crash to root fallback. | Scoped `errorComponent` per leaf. |

## 7. Upload / download failure paths

| # | Sev | File | User impact | Recommended fix |
|---|-----|------|-------------|-----------------|
| 7.1 | P0 | `src/hooks/use-media-upload.ts` | DM media upload that fails mid-flight leaves a "pending" bubble forever. | Add timeout + `reportClientError` + UI retry affordance. |
| 7.2 | P1 | `src/lib/image-compress.ts` | OOM on huge images silently throws; user sees nothing. | Catch + toast "Image too large" + report. |
| 7.3 | P1 | `src/lib/pending-uploads.ts` | Background retry exhaustion is not surfaced. | Emit "Couldn't send — tap to retry" UI. |
| 7.4 | P2 | poster/share download paths | `URL.createObjectURL` failures are unreported. | Wrap + report. |

## 8. Network failure paths

| # | Sev | File | User impact | Recommended fix |
|---|-----|------|-------------|-----------------|
| 8.1 | P0 | TanStack Query default config (`src/lib/query-client.ts`) | Offline / flaky network → many queries `retry:false` per route, blank screens. | Audit per-query `retry`; ensure mutations have onError → toast + report. |
| 8.2 | P1 | `src/lib/fcm.functions.ts` | FCM registration network failure swallowed. | Report + reschedule. |
| 8.3 | P1 | All `createServerFn` callers in event handlers | No global mutation `onError`. Users see nothing if RPC times out. | Add `QueryClient` defaults `mutations.onError` → toast + report. |
| 8.4 | P2 | `public/firebase-messaging-sw.js` | SW fetch failures invisible. | Add `self.addEventListener("error", …)` posting to `/api/public/sw-error`. |

## 9. Crash paths that bypass reporting

| # | Sev | Path | Why it bypasses | Recommended fix |
|---|-----|------|-----------------|-----------------|
| 9.1 | P0 | Pre-React module-init throw in `src/start.ts` / `src/router.tsx` | Happens before `ReportingErrorBoundary` mounts; only `error-page.ts` HTML shown. | Add `globalThis.addEventListener("error", reportClientError)` in `src/start.ts` BEFORE router import. |
| 9.2 | P1 | SSR loaders under public routes | Throw → h3-500 → normalized → reported as `ssr.h3-swallowed` but **route is unknown** (we only have `response.url`). | Thread the original `request.url` into `normalizeCatastrophicSsrResponse`. |
| 9.3 | P1 | Service Worker (`firebase-messaging-sw.js`) | SW runs in its own scope; no reporter. | Post to `/api/public/sw-error` endpoint. |
| 9.4 | P2 | Web Worker / OffscreenCanvas (poster gen) | Worker errors not forwarded to main. | `worker.onerror = …` → report. |

---

## Ranked launch checklist

### P0 — Launch blockers (must fix)
- **2.1** auth-boot unhandled rejection → splash lock
- **4.1** 90+ raw `supabase.auth.getSession()` race sites
- **7.1** media upload stuck "pending" with no recovery
- **8.1** Query/mutation defaults on offline → blank screens
- **9.1** pre-React module-init throws bypass all reporting

### P1 — Fix before launch
- 1.1 chunk-load reload not reported
- 1.2 native-bridge guard
- 2.2 FCM rejection swallow
- 3.2 admin server fns log-only
- 4.2 single-listener assertion (keep enforcing)
- 5.1 / 5.2 RLS UX mapping
- 6.1 / 6.2 scoped route errorComponents for session + venue detail
- 7.2 / 7.3 image-compress + pending-uploads UX
- 8.2 / 8.3 FCM + global mutation onError
- 9.2 / 9.3 SSR route attribution + SW reporter

### P2 — Fix after launch
- 1.3 realtime subscribe report
- 2.3 presence heartbeat report
- 3.3 component-local `console.error` migration + lint rule
- 5.3 private-club empty state
- 6.3 / 6.4 scoped errorComponents for clubs + store
- 7.4 share/download report wrap
- 8.4 SW fetch-error reporter
- 9.4 worker.onerror forwarding

---

## What is already solid ✅
- Root `ReportingErrorBoundary` + `QueryErrorBoundary` + root `errorComponent`
- Router `defaultErrorComponent` (belt-and-braces)
- `src/server.ts` lazy import + try/catch + h3-500 normalization
- `src/lib/error-capture.ts` `globalThis` listeners
- `reportServerError` with 30s dedupe → `report_client_error` RPC
- Tests: `server-throw-recovery.test.tsx`, `error-recovery-extras.test.tsx`
- SECDEF role matrix + RLS regression suites + CI artifact verification (PR 15)

**Bottom line:** the **reporting + recovery spine is production-grade**. The five P0 items above are the only true launch blockers; everything else can ship in fast-follow PRs without risking user-visible crashes.
