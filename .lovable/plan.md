## Problem

Clicking **Create first article** on `/admin/articles` does nothing visible. Root cause is the most likely of two things, and the plan fixes both at once:

1. The CTA is a `<Link to="/admin/articles/$id" params={{ id: "new" }}>`. The target route's `beforeLoad` calls `requireAdminSession`, which silently throws a `redirect()` to `/admin/login` when the Supabase session has lapsed. TanStack Link swallows the redirect with no UI feedback, so the user sees "nothing happens". The nested `/login?redirect=/login?redirect=...` chain currently in the URL bar confirms a session/redirect loop.
2. Even with a valid session, the `<Link>` provides no pending/active feedback, so a slow `beforeLoad` round-trip also looks dead.

The same pattern is repeated on every SEO tab onboarding card (`View SEO Insights`, audit/scan quick links, etc.), so any one of them can feel dead.

## Scope (frontend only — no business logic changes)

### 1. `src/routes/admin.articles.tsx` — make the onboarding CTAs reliable
- Replace the onboarding `<Link>` buttons with a small `<NavButton>` that:
  - calls `useNavigate()` inside an async handler,
  - shows a `sonner` toast "Opening editor…" on click,
  - awaits `navigate({ to, params })`,
  - on `redirect`-throw or thrown `Response`, surfaces a toast: "Session expired — sign in again" and routes to `/admin/login?redirect=<current>`.
- Apply the same wrapper to the top-right `+ New article` button so both entry points behave identically.

### 2. `src/components/admin/AdminNavButton.tsx` (new, ~40 LOC)
- Tiny reusable component: `<AdminNavButton to params variant label />`.
- Wraps `useNavigate`, pending state, and the session-expired toast.
- Used by `admin.articles.tsx` first; other SEO tabs (insights/findings/audit/scan onboarding actions) get migrated in the same pass since they share the failure mode.

### 3. Pre-flight session check
- In `AdminNavButton`, before navigating call `supabase.auth.getSession()`. If absent, skip the navigation attempt and go straight to `/admin/login?redirect=<current>` with a clear toast — eliminates the silent `beforeLoad` redirect that produces "dead button" UX.

### 4. Diagnostics surface
- In `AdminTabDiagnostics`, when the most recent navigation attempt was bounced by `requireAdminSession`, render an inline amber row "Last navigation blocked: no session" so the user can see why a button appeared inert. (`AdminNavButton` writes this via a tiny module-level signal — no global store change.)

### 5. Sweep the other SEO tabs for the same dead-button pattern
- `admin.seo-insights.tsx`, `admin.seo-findings.tsx`, `admin.seo-audit.tsx`, `admin.seo-scan.tsx`, `admin.index.tsx`: replace onboarding/empty-state `<Link>` CTAs with `AdminNavButton` so none of them can silently fail.

## Out of scope
- No backend / DB / RLS changes.
- No changes to `requireAdminSession` semantics; we only surface its outcome.
- No new routes.

## Validation checklist
- With a valid admin session: click **Create first article** → `/admin/articles/new` editor mounts; toast "Opening editor…" appears briefly.
- With an expired session: click **Create first article** → toast "Session expired — sign in again", land on `/admin/login?redirect=/admin/articles`, return to articles after re-auth.
- Diagnostics row on `/admin/articles` shows "Last navigation blocked: no session" after a failed attempt.
- Repeat for `+ New article`, `View SEO Insights`, and the matching CTAs on the other 4 SEO tabs — all must give visible feedback in both states.
- No regressions to existing list rows (the `<Link to="/admin/articles/$id">` row links stay as `<Link>` — they already work and don't need the wrapper).
