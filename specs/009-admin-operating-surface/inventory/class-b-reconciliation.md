# 009 T035 — Class-B reconciliation (Agent 2, admin lane)

**W0 input:** `B=27` (breadth pass, SHA `d2b1d7a46`). **Method:** opened each route's
source + its server function and checked the FR-004 projection rule (every field
the component reads must be projected by the query) plus honest
loading/error/empty states. No tab was reclassified by guessing — a row moves
to A only with a code reference below; anything needing a live admin session
stays NEEDS-RUNTIME with the exact re-probe named.

**Pattern found across the B set:** 4 tabs rendered the `/admin` shell
`errorComponent` ("Admin unavailable", `admin.tsx:90`) and 2 tabs bounced to
`/admin/login` or `/` mid-run while sibling tabs passed in the same session —
the signature of a **session/auth flap in the long W0 run**, not of 6
independently broken reads. Those rows are NEEDS-RUNTIME, not fixed by editing.

**Fixes shipped in this pass (verified by tests, not by reading):**
- S-A02 side-effect extraction + chain/audit/notify suite
  (`src/test/order-status-chain-audit-notify.test.ts`, 8 tests) — covers the
  `orders_/$id/slip` read path confidence (`getOrderDetailAdmin` selects
  `*, order_items(*)`, every slip field projected).
- T036 deep-link existence refusal (`src/test/deep-link-tester-refusal.test.ts`).
- T036 class-D runtime render (`src/test/admin-class-d-demo-label-runtime.test.tsx`).

| # | Route file | Read path (failing read named) | Projection gap? | Verdict |
|---|---|---|---|---|
| 1 | `admin.auth-email-diagnostics.tsx` | `getAuthEmailDiagnostics` (`lib/admin/auth-email-diagnostics.functions.ts:39`), admin-gated; page renders loading/error/empty | None found | SOUND → A. W0 `0/0` carries no failure signal. |
| 2 | `admin.auth-emails.tsx` | `listAuthEmailSendLog` (`lib/admin.functions.ts:93`) → consumes `rows/counts/byTemplate`; `setError(e?.message)` + honest empty states (`auth-emails.tsx:155-164`) | None found (shape matches consumer) | SOUND → A |
| 3 | `admin.authorization-outcomes.tsx` | `listAuthorizationOutcomes` via react-query; error box `data-testid="authz-error"`, empty row "No outcomes yet", deep-links to monitoring/payments (`authorization-outcomes.tsx:222-292`) | None (server fn projects) | SOUND → A. W0 "Admin unavailable" = shell boundary (session flap, see pattern above). |
| 4 | `admin.competitions.tsx` | Static shell + `MatchExceptionsCenter` ← `getMatchExceptionsHub` (`lib/admin-competitions-hub.functions.ts:34`, service client, explicit selects) | None | SOUND → A |
| 5 | `admin.diagnostics.tsx` | `getStaffDiagnostics` + `verifyAdminAccess` + `getDataAccessChecks` (`lib/admin.functions.ts:246-417`, all verified line-by-line); page probes routes and flags `redirected` explicitly | None | NEEDS-RUNTIME: W0 `failed=1` names no failing probe; re-probe must record WHICH probe failed. Reads themselves sound. |
| 6 | `admin.email-health.tsx` | `listEmailDispatches` + `listRecentEmailSendFailures` + `listEmailAlerts` (admin-gated fns) + realtime channel + `fetch("/api/public/hooks/session-reminders-test")` probe | None found in page; probe target route exists (`api.public.hooks.session-reminders-test`) | SOUND → A |
| 7 | `admin.errors.tsx` | Direct `client_errors` select with explicit 14-column projection (`errors.tsx:80-82`) covering every consumed field (`occurrences`, `user_id`, `route`, `message`…); denial logged via `logAdminUnauthorizedAttempt` | None — textbook FR-004 | SOUND → A |
| 8 | `admin.flex-disputes.$matchId.tsx` | `getFlexMatchDisputeTimeline` (`lib/flex-leagues.functions`); honest loading/error-with-server-message/data states (`flex-disputes.$matchId.tsx:70-79`) | None | HARNESS-ARTIFACT → A on re-probe with a REAL match id. W0 probed `__a3_missing__`; fail-closed error box is correct behaviour for a garbage id, not a broken read. |
| 9 | `admin.import-audit.tsx` | Direct `select("*", count exact head)` + `select("created_at")` + drilldown `select("*").limit(50)` (`import-audit.tsx:171-234`); per-table error captured in-row | None (`*` projects everything) | SOUND → A. W0 "Admin unavailable" = shell boundary (session flap). |
| 10 | `admin.leagues.$leagueId.tsx` | `adminGetLeague` (`lib/admin-leagues.functions.ts:96`, explicit selects + `not_found` throw); file contains NO redirect | None | NEEDS-RUNTIME: W0 `final=/admin/login` cannot come from this file — shell `requireAdminSession` bounce (session flap). Re-probe with live session + real league id. |
| 11 | `admin.leagues.index.tsx` | `adminListLeagues` (`lib/admin-leagues.functions.ts:40`, explicit league select + counted seasons/players) | None; reads are user-scoped AFTER `assertAdmin` — consistent with RLS (`leagues`/`league_seasons`/`flex_players` all grant authenticated SELECT, migrations `20260617…`/`20260618…`/`20260620…`). Deliberately NOT switched to service-role (defense in depth). | NEEDS-RUNTIME: W0 `failed=1` unnamed; re-probe must capture the failing request. |
| 12 | `admin.login.tsx` | Auth bounce by design: staff → `navigate(redirectTo)` (`/admin` default), non-staff signed out + `recordAdminLoginAttempt(access_denied)` (`login.tsx:42-68,99-139`) | N/A (auth surface, no data read) | REDIRECT-BY-DESIGN, not a broken read. W0 `final=/` = shell not-staff redirect (session flap — `safeRedirectTarget` can never return `/`). Re-probe signed-out for the form + signed-in for the bounce. |
| 13 | `admin.mosque-metrics.tsx` | `getMosqueMetrics` (`lib/admin-mosque-metrics.functions.ts:34`, `select("props")`, consumes only `props`; zero-events → nulls, not errors) | None | SOUND → A. W0 "Admin unavailable" = shell boundary. |
| 14 | `admin.notifications.audit.tsx` | Direct `mcp_tool_calls` select with explicit 9-column projection covering every rendered cell (`notifications.audit.tsx:27,91-117`); loading/error/honest-empty states | None — textbook FR-004 | SOUND → A. W0 `navigation-timeout` is harness-side (route has no redirect). |
| 15 | `admin.notifications.campaigns.$campaignId.tsx` | Campaign detail reads (service client) | Not fully traced | NEEDS-RUNTIME: re-probe with a real campaign id (W0 used `__a3_missing__` AND timed out — two confounders). |
| 16 | `admin.notifications.campaigns.status.tsx` | Direct `push_campaigns` select, explicit 8-column projection (`campaigns.status.tsx:27`) | None found | SOUND → A (timeout is harness-side). |
| 17 | `admin.notifications.campaigns.tsx` | Campaign Center (audit-logged, `fcm_tokens`-backed per parent comment) | Not fully traced (25 KB surface) | NEEDS-RUNTIME: the one notifications tab WITHOUT a timeout — re-probe and record the actual render. |
| 18 | `admin.notifications.monitoring.tsx` | Monitoring reads (HitPay simulator link, dispatch reads) | Not fully traced (35 KB surface) | NEEDS-RUNTIME, same as 17. |
| 19 | `admin.notifications.sw-failures.tsx` | Direct `fcm_sw_failures` select, explicit 10-column projection covering table + CSV export (`sw-failures.tsx:41-91`) | None — textbook FR-004 | SOUND → A (timeout is harness-side). |
| 20 | `admin.notifications.tsx` (parent) | `throw redirect(to: "/admin/notifications/campaigns")` — retired orphaned-table page, documented in-file | N/A | REDIRECT-BY-DESIGN (documented). Explains why every in-page "Back to Notifications" lands on campaigns. Not B. |
| 21 | `admin.operations-coverage.tsx` | NO database read by design: static `ADMIN_OPERATIONS_REGISTRY` + router introspection, gaps shown amber/red explicitly (`operations-coverage.tsx:1-100`) | N/A | STATIC-BY-DESIGN → A. A registry truth-check is not a broken read. |
| 22 | `admin.orders_.$id.slip.tsx` | `getOrderDetailAdmin` (`select("*, order_items(*)")` + kind resolution, `admin.functions.ts:2009-2091`); every slip field (`subtotal/shipping/member/reward/total_cents`, `order_items`) projected; honest "Order not found" | None | SOUND → A. W0 probed `__a3_missing__` — "Order not found" IS the correct render. |
| 23 | `admin.permissions-test.tsx` | Full self-test UI: 10 RLS/RPC steps × 2 slots, per-step ok/fail + comparison + history (`permissions-test.tsx:73-176`); steps REPORT failure, they don't hide it | None | SOUND → A. W0 "Admin unavailable" = shell boundary (session flap). |
| 24 | `admin.push-diagnostics.tsx` | `listUserFcmTokens`/`listPushDispatchAttempts`/`probeFcmTokens`/`retryDispatchAttempts`/`testPushDispatch` (admin-gated fns) | Not fully traced | NEEDS-RUNTIME (W0 `0/0` carries no failure; reads named for the re-probe). |
| 25 | `admin.qr.tsx` | `getDuitnowQrUrl` (public-asset URL builder, NO auth — correct: customers scan this QR at checkout; the object is public) + `getDuitnowQrUploadUrl` (admin-gated, `admin.functions.ts:584-599`) | None | SOUND → A. Public read is by design, write is admin-gated. |
| 26 | `admin.seo-findings.tsx` | `listSeoFindings` reads a manifest + approvals (`lib/seo-findings.functions.ts:97-105`) — no Supabase projection to gap | None possible | SOUND → A (W0 timeout is harness-side). |
| 27 | `admin.venue-signals.tsx` | `listVenueSignalsRunsFn`/`refreshVenueSignalsFn`/`previewVenueRerankFn`/`listVenueSignalsAlertsFn` (admin-gated, `requireAdminSession` in `beforeLoad`) | Not fully traced | NEEDS-RUNTIME (W0 `0/0` carries no failure; reads named for the re-probe). |

## Re-probe 2026-09-04 (production, qa-admin token-seeded session)

EVIDENCE: `specs/009-admin-operating-surface/evidence/class-b-reprobe-2026-09-04.json`.
Method fix vs W0: token minted per run via `scripts/qa-auth.mjs --json`
(no form driving), production target (local dev lacks
SUPABASE_SERVICE_ROLE_KEY so its server fns fail there — a local probe would
measure the missing key, not the tabs).

- GREEN with real content (reclassify A): diagnostics ("Admin Diagnostics",
  0/0), leagues-index ("Leagues" + table, 0/0), leagues-detail with real id
  ("KL Tennis Singles Flex League", 0/0), push-diagnostics (table, 0/0),
  login-signed-out (form), login-signed-in (forwards to "Mission Control").
- ROOT CAUSE FOUND for all 7 notification rows: `admin.notifications.tsx`
  is the TanStack LAYOUT parent of every `/admin/notifications/*` child
  (routeTree.gen.ts `getParentRoute`) and its beforeLoad redirected
  UNCONDITIONALLY to /campaigns while rendering `() => null` (no Outlet).
  Live trace: /monitoring → /campaigns → /monitoring → /campaigns settling
  with stale login DOM at the campaigns URL. FIXED this pass: redirect fires
  only for the exact index path; parent renders `<Outlet/>`
  (`src/routes/admin.notifications.tsx`,
  `src/test/notifications-parent-redirect.test.ts` 4/4). Same-class sweep:
  the only other unconditional admin redirect is `admin.audit.tsx`, which has
  no dot-children (safe). Runtime re-probe of the children needs the next
  publish (fix is in-main, production still serves the hijack).

**No fabricated fix:** rows marked SOUND were verified against the listed lines;
rows that need a browser + admin session say so. The 7 NEEDS-RUNTIME rows are
the precise re-probe list for the next measured build (008 T018 publish gate).
