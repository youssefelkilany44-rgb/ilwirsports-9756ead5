# Release note — 42501 permission-denied UI

**Audience:** Support, QA
**Area:** Web app — data-error renderer
**Files:** `src/lib/data-errors.ts`, `src/lib/permission-denied-analytics.ts`,
`src/components/PermissionDeniedView.tsx`

## What changed

When the backend returns Postgres SQLSTATE `42501` (RLS denial) or a
SECURITY DEFINER `RAISE EXCEPTION`, the app no longer shows a generic
"Something went wrong." Instead, `getFriendlyDataError` now classifies the
error and `<PermissionDeniedView>` renders one of four tailored screens.

## Sub-case → UI mapping

| Raw message contains | Code / intent | Heading | Primary CTA |
| --- | --- | --- | --- |
| `User must be authenticated`, `not authenticated`, expired JWT | `UNAUTHENTICATED` / `login` | **Sign in required** | "Sign in" → `/auth` |
| `must be a member`, `join this club` | `PERMISSION_DENIED` / `join-club` | **Members only** | "Join club" → `/clubs/{id}` (or `/clubs`) |
| `Only host …`, `Only the session host …` | `PERMISSION_DENIED` / `host-only` | **Host only** | "Go back" |
| Any other 42501 / `permission denied for …` | `PERMISSION_DENIED` / `contact-support` | **Access Denied** | "Go back" + "Contact Support" (mailto) |

`RLS_VIOLATION` (insert/update blocked) keeps its own copy: "Action not
allowed — contact an admin".

## Analytics

Every render fires `data_error.permission_denied` with:
- `code` — `PERMISSION_DENIED` or `UNAUTHENTICATED`
- `intent` — `login | join-club | host-only | contact-support | back`
- `route` — `window.location.pathname`
- `resource` — caller-supplied or decoded from the DataError envelope

Deduped 3s per (code, intent, route) so a noisy retry loop doesn't spam.

## QA verification

1. **Members only:** Sign in as a user not in club X, open a private
   session of X → expect the "Members only" card with a "Join club"
   button that links to `/clubs/{clubId}`.
2. **Host only:** As a non-host participant, try to trigger a host-only
   action → "Host only" card with "Go back".
3. **Sign in:** Sign out, hit a protected session URL directly → "Sign
   in required" card with a button to `/auth`.
4. **Generic:** Hit any other 42501 → "Access Denied" card with
   "Contact Support" (mailto:support@ilwirsports.app) and "Go back".
5. **Analytics:** In DevTools → Console, watch the `[analytics]` debug
   lines while reproducing each case; confirm one event per case with
   the right `intent` and current `route`.

## Rollback

Revert the three files above. No DB migration. No env vars.
