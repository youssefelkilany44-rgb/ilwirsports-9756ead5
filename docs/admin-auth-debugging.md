# ILWIR — Admin Auth Debugging & Testing

This document covers the redirect-trace debug flag and the Playwright +
Vitest suites that guard the admin auth surface against regressions
where unauthenticated visitors slip through to the user-facing `/login`
page instead of `/admin/login`.

## `DEBUG_AUTH_REDIRECTS` environment variable

A debug flag that turns the redirect tracer
(`src/lib/redirect-trace.ts`) on. When enabled, every guarded redirect
in the admin auth flow records a structured audit entry **and** prints a
line to the active console.

### How to enable

| Where | How to enable |
|---|---|
| Server (SSR, server fns, dev server stdout) | `DEBUG_AUTH_REDIRECTS=1` in the shell that starts `vite dev` / the prod server |
| Browser (page console) | `localStorage.setItem("debugAuthRedirects", "1")` then reload — or set `window.__DEBUG_AUTH_REDIRECTS__ = true` before navigation (e.g. via Playwright `addInitScript`) |

The flag is **off by default** in every environment. Leaving it off
makes `traceRedirect()` a hard no-op (zero allocations, no log lines).

### What gets logged

Each entry has the shape:

```ts
interface RedirectAuditEntry {
  ts: string;                       // ISO timestamp
  pathname: string;                 // pathname where the redirect originated
  source: string;                   // e.g. "admin.beforeLoad", "admin.support.beforeLoad"
  target: string;                   // e.g. "/admin/login"
  ctx?: Record<string, unknown>;    // optional extras (reason, pathname, …)
}
```

The console line format is:

```
[redirect] <iso-ts> <pathname> source=<src> -> target=<tgt> {…ctx…}
```

The last 200 entries are kept in a ring buffer and exposed on the
browser as `window.__authRedirectLog__` so Playwright can snapshot the
chain with `page.evaluate(() => window.__authRedirectLog__)`.

### Example log output

Unauthenticated hard refresh of `/admin/support` with the flag on:

```
[redirect] 2026-05-30T20:31:04.812Z /admin/support source=admin.support.beforeLoad -> target=/admin/login {"pathname":"/admin/support","reason":"no-session"}
[redirect] 2026-05-30T20:31:04.815Z /admin/support source=admin.beforeLoad -> target=/admin/login {"pathname":"/admin/support","reason":"no-session"}
```

A signed-in non-staff user navigating to `/admin`:

```
[redirect] 2026-05-30T20:31:09.207Z /admin source=admin.beforeLoad -> target=/admin/login {"pathname":"/admin","reason":"not-staff"}
```

A soft auth lapse fired from the root provider after a 401:

```
[redirect] 2026-05-30T20:31:42.001Z /admin/diagnostics source=__root.auth-lapse -> target=/admin/login {"pathname":"/admin/diagnostics"}
```

## Playwright suites

All admin auth specs live in `e2e/` and run against either a local dev
server or a deployed preview URL.

```bash
# Local dev server (recommended for active development)
bunx playwright install chromium     # one-time
DEBUG_AUTH_REDIRECTS=1 bun dev &     # start server with tracing on
PLAYWRIGHT_BASE_URL=http://localhost:8080 \
  DEBUG_AUTH_REDIRECTS=1 \
  bunx playwright test e2e/admin-auth.spec.ts \
                       e2e/admin-auth-hardening.spec.ts \
                       e2e/admin-auth-roles.spec.ts \
                       e2e/admin-redirect-chain.spec.ts \
  --project=chromium

# Against a published preview URL
PLAYWRIGHT_BASE_URL=https://id-preview--<project-id>.lovable.app \
  bunx playwright test e2e/admin-redirect-chain.spec.ts
```

### Suite map

| Spec | What it guards |
|---|---|
| `e2e/admin-auth.spec.ts` | Smoke: `/admin/login` renders, `/admin` redirects to `/admin/login`, no loop with `/login`. |
| `e2e/admin-auth-hardening.spec.ts` | Hard refresh + post-hydration client transitions across 7 admin routes — none may land on `/login`. |
| `e2e/admin-auth-roles.spec.ts` | Unauthenticated / expired-session / wrong-role users hitting every nested admin route. |
| `e2e/admin-redirect-chain.spec.ts` | HTTP-level snapshot of `(status, location)` per admin path. Any regression in the redirect chain fails this spec with an inline diff. |
| `e2e/admin-authenticated-access.spec.ts` | Signs in as staff and asserts every nested `/admin/*` route loads with **zero** redirects to `/admin/login` or `/login`. |

### Required env vars

| Var | Purpose | Used by |
|---|---|---|
| `PLAYWRIGHT_BASE_URL` | Origin under test (default `http://localhost:8080`). | All specs |
| `DEBUG_AUTH_REDIRECTS` | Turn on the redirect tracer in server stdout and forward to the browser. | All admin-auth specs |
| `ADMIN_E2E_EMAIL` / `ADMIN_E2E_PASSWORD` | Seeded super-admin credentials. Sign-in & authenticated-access tests skip if unset. | `admin-auth.spec.ts`, `admin-authenticated-access.spec.ts` |
| `NON_STAFF_E2E_EMAIL` / `NON_STAFF_E2E_PASSWORD` | A regular signed-up user with **no** staff role. Wrong-role bucket skips if unset. | `admin-auth-roles.spec.ts` |

## Redirect-loop guard

The tracer enforces a hard cap of `MAX_REDIRECT_HOPS` (10) consecutive
redirects without a successful navigation. Every call to
`traceRedirect()` increments a counter; the (MAX+1)th call throws
`RedirectLoopError` with the recent chain attached. The admin guard
calls `notifyNavigationSuccess()` on a session-present pass so legitimate
multi-hop navigations don't accumulate. Unit coverage lives in
`src/test/redirect-loop.test.ts`.

## CI workflow

`.github/workflows/admin-redirect-trace.yml` runs the four admin redirect
suites with `DEBUG_AUTH_REDIRECTS=1` on every PR that touches admin
routes, the guard, the tracer, or the specs. The job uploads
`/tmp/dev.log`, `/tmp/playwright.log`, the Playwright HTML report, and
all `test-results/` (including `auth-redirect-log.json` attachments)
as the `admin-redirect-trace-logs` artifact.

## Auto-export of the audit ring buffer on failure

`e2e/_helpers/auth-redirect-log.ts` exposes
`attachRedirectLogOnFailure`, wired into every admin spec via
`test.afterEach(...)`. On any failure it snapshots
`window.__authRedirectLog__` and attaches it as
`auth-redirect-log.json` to the failing test, so the full redirect
chain is visible from the Playwright report (and the workflow
artifact) without re-running the test locally.

## Vitest unit coverage

- `src/test/admin-guard.test.ts` — guard redirect behaviour (SSR + client).
- `src/test/redirect-loop.test.ts` — tracer loop detection + reset semantics.

Run:

```bash
bun run test -- admin-guard
bun run test -- redirect-loop
```
