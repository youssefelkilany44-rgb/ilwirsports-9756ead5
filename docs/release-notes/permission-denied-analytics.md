# Release note — 42501 permission-denied: analytics + dashboard + visual coverage

**Audience:** Support, QA, Data
**Area:** Data-error renderer, analytics, admin

## Analytics contract

Every render of `<PermissionDeniedView>` emits one event:

- **Event:** `data_error.permission_denied`
- **Props schema (frozen):**
  - `code` — `"PERMISSION_DENIED" | "UNAUTHENTICATED"`
  - `intent` — `"login" | "join-club" | "host-only" | "contact-support" | "back"`
  - `resource` — caller-supplied label (e.g. `"session"`) or `null`
  - `route` — **pathname only**, query + hash stripped, sanitized via `sanitizeUrl`. Token-bearing URLs are never persisted.
- **Dedupe:** 3s per `(code, intent, route)` so retries don't spam.

The payload deliberately omits `message`, `rawMessage`, `stack`, and any error fields. Unit tests in `src/test/permission-denied-analytics.test.ts` assert the payload schema and run a regex panel against JWTs, bearer tokens, `sk_*` keys, `password=`, `authorization=`, and `postgres://` connection strings.

## Dashboard query

Migration adds `public.permission_denied_breakdown(_days integer DEFAULT 7)` (SECURITY DEFINER, admin-only via `has_role`). Returns `(route, code, intent, event_count, unique_users, last_seen)` for the last N days, sorted by `event_count`.

Quick sanity check from psql or the admin SQL panel:

```sql
SELECT * FROM public.permission_denied_breakdown(7);
```

Suggested chart panels:
- **Stacked bar by intent** — `event_count` per `intent` per day
- **Top denied routes** — `route` × `SUM(event_count)` DESC LIMIT 20
- **UNAUTHENTICATED rate** — `code='UNAUTHENTICATED'` ratio (detects sign-out bugs)

## Visual regression

`e2e/permission-denied-visual.spec.ts` snapshots the four variants (`denied`, `join-club`, `host-only`, `login`) at mobile (iPhone 13) and desktop (1280×800) viewports. Snapshots are taken of the card only (`[data-testid="permission-denied-view"]`) with animations disabled. The spec mounts the dedicated `/dev/permission-denied?intent=…` harness route so the inputs stay deterministic.

To refresh baselines after an intentional design change:

```bash
bunx playwright test e2e/permission-denied-visual.spec.ts --update-snapshots
```

## Auth-redirect contract

`e2e/permission-denied-auth-redirect.spec.ts` verifies that a 42501 with message `"User must be authenticated"`:

1. Lands the user on `/auth`
2. Preserves the original path as `?next=` (or `?redirect=`)
3. Never visits the protected URL more than twice (no redirect loop)
4. Stays on `/auth` for ≥1.5s of idle after the redirect

## Files

- `src/lib/permission-denied-analytics.ts` — route sanitization + schema
- `src/test/permission-denied-analytics.test.ts` — schema + sensitive-data guard
- `src/routes/dev.permission-denied.tsx` — visual harness
- `e2e/permission-denied-visual.spec.ts` — screenshot regression
- `e2e/permission-denied-auth-redirect.spec.ts` — login-redirect contract
- migration `permission_denied_breakdown(integer)` — admin dashboard query
