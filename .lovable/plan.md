## Root cause of `ERR_TOO_MANY_REDIRECTS` on `/admin`

Two compounding bugs make `/admin` ↔ `/admin/login` bounce forever:

1. **Server functions never receive a bearer token from the browser.**
   `src/integrations/supabase/auth-middleware.ts` requires every protected
   server fn to carry `Authorization: Bearer <jwt>`. There is no client-side
   wiring that attaches that header — so every call to `getStaffRole()` (and
   every other authenticated server fn) returns `401`.

2. **`/admin` `beforeLoad` treats any failure as "not staff".**
   In `src/routes/admin.tsx`, `beforeLoad` calls `getStaffRole()`, the call
   401s, the catch block redirects to `/admin/login`. After login the user
   navigates back to `/admin`, the same 401 happens, redirect again. SSR
   running `beforeLoad` with no session compounds it into HTTP-level
   redirects → `ERR_TOO_MANY_REDIRECTS`.

Secondary issues observed during exploration:

- `admin/login` auto-fires `verifyAndEnter()` during render when `?return=1`
  is in the URL — this runs on every re-render, can navigate while the page
  is still loading, and races the OAuth callback.
- `_tabs` `beforeLoad` runs `supabase.auth.getSession()` during SSR (where
  `localStorage` does not exist) and may throw before the client hydrates.
- No global pending UI while the Supabase session restores from storage,
  which is the underlying cause the user describes as "loading forever" or
  "buttons don't respond on first paint".

## What this plan changes (logic only — no UI redesign)

### 1. Attach Supabase bearer token to every server-fn call

Create a new client-only middleware module and register it globally so
`createServerFn` requests include the live Supabase access token.

```text
src/integrations/supabase/server-fn-fetch.client.ts   (NEW)
src/start.ts                                          (register middleware)
```

The middleware:
- reads `supabase.auth.getSession()` on the client phase,
- if a session exists, calls `next({ headers: { Authorization: 'Bearer <token>' } })`,
- on the server phase it is a no-op.

This single fix makes `getStaffRole`, `listOrders`, `listShippingRates`,
`updatePaymentStatus`, `adjustVariantStock`, etc. work end-to-end.

### 2. Stop the `/admin` ↔ `/admin/login` loop

Rewrite the guards so they:
- skip on SSR (`if (typeof window === 'undefined') return;`),
- await `supabase.auth.getSession()` (hydrates from storage) before any
  staff check,
- only redirect on a genuine "no session" or "not staff" result — never
  on a network error,
- distinguish `isRedirect(e)` from real errors when re-throwing.

```text
src/routes/admin.tsx          // beforeLoad: SSR guard, hydrate session,
                              //   call getStaffRole; if it throws non-401,
                              //   render error instead of redirecting
src/routes/admin.login.tsx    // remove inline `void verifyAndEnter()` from
                              //   render; move to a useEffect that runs
                              //   once when ?return=1 is present
src/routes/auth.callback.tsx  // ensure session is set before navigating
```

### 3. Centralized auth-ready hook (no new UI)

Add `src/hooks/use-auth.ts` exporting `useAuthReady()` that returns
`{ user, isReady, isStaff }`. Components that need auth-aware behavior
(buttons that require sign-in, gated mutations) can read `isReady` to
disable themselves until hydration completes — preventing the "click does
nothing on first paint" symptom without changing layout.

### 4. Tighten existing route guards

- `_tabs.tsx`: replace direct `getSession()` race with the new auth-ready
  flow; keep redirecting unauthenticated users to `/login`.
- `admin.payments.tsx`, `admin.qr.tsx`: same pattern as `admin.tsx` so they
  behave consistently and never short-circuit on transient 401s.
- `login.tsx`: keep `onAuthStateChange` but only navigate after `isReady`
  to avoid a flash that re-triggers the listener.

### 5. Logout, session persistence, role checks

- Add `logout()` helper in `use-auth.ts` that calls `supabase.auth.signOut()`
  then `router.invalidate()` so query caches re-fetch.
- Persistence is already correct (`persistSession: true, autoRefreshToken: true`)
  — no change needed there.
- Role checks continue to use `user_roles` via the existing
  `is_staff` SQL function; nothing schema-side changes.

### 6. Interaction & navigation audit (logic only)

After the auth fix lands the visible "dead button" symptoms should mostly
clear. To be thorough, this plan reserves a follow-up pass to:

- replace any remaining `<a href="#">` placeholders with real `<Link>`
  navigation to detail routes that already exist (sessions, clubs,
  tournaments, products),
- ensure each bottom-tab item in `AppShell` uses `<Link to="..." />` (not
  `<button>` with no handler),
- verify modals/sheets close on backdrop click and `Esc`,
- fix any `pointer-events-none` / stacking-context issues by checking
  z-index of the `<Toaster />` and overlay layers (no style redesign,
  only surgical class tweaks where an overlay actually blocks taps),
- remove any `console.error` / `undefined function` references discovered
  during the pass.

This audit pass is logic-only and will not alter colors, spacing, or
component visuals.

## Files touched (summary)

```text
NEW:   src/integrations/supabase/server-fn-fetch.client.ts
NEW:   src/hooks/use-auth.ts
EDIT:  src/start.ts
EDIT:  src/routes/admin.tsx
EDIT:  src/routes/admin.login.tsx
EDIT:  src/routes/admin.payments.tsx
EDIT:  src/routes/admin.qr.tsx
EDIT:  src/routes/_tabs.tsx
EDIT:  src/routes/login.tsx
EDIT:  src/routes/auth.callback.tsx
AUDIT: src/components/layout/AppShell.tsx and tab routes for dead handlers
```

No changes to `src/styles.css`, design tokens, layout, or component
visuals. No new dependencies. No DB migrations.

## Verification checklist

1. Cold-load `/admin` while signed out → renders `/admin/login` once, no
   redirect chain.
2. Sign in with email → land on `/admin` dashboard, refresh stays on
   `/admin`.
3. Sign in with Google → callback returns to `/admin/login?return=1`,
   verifies once, navigates to `/admin`.
4. Sign in as a non-staff user → land on `/admin/login` with toast
   "Access denied", no loop.
5. From `/admin`, all sub-pages (orders, payments, store, shipping,
   sponsors, reports) load data — confirms bearer token reaches server fns.
6. Sign out from anywhere → returns to `/login` (or `/admin/login` for
   admin pages) with cache cleared.
7. Bottom nav tabs all navigate; previously dead cards on the home feed
   open the corresponding detail route.
