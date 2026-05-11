# Fix: home page returning the white SSR error fallback

## Root cause

- `src/routes/_tabs.tsx` `beforeLoad` skips the auth check on the server (`if (typeof window === "undefined") return`), so unauthenticated traffic reaches `/_tabs/index` during SSR.
- `/_tabs/index.tsx` triggers `getHomeFeed`, a server function guarded by `requireSupabaseAuth`. Without a session it throws `401 Unauthorized` (visible in network logs), which the worker normalizes to the catastrophic-error HTML page shown in the screenshot.

## Plan

1. **Make `_tabs` redirect unauthenticated users on every render path**
   - Remove the `typeof window === "undefined"` early return in `src/routes/_tabs.tsx` `beforeLoad`.
   - Use `getSupabaseServerClient` (or the existing server-fn header helper) so `beforeLoad` can read the auth cookie during SSR and `throw redirect({ to: "/login" })` when no session exists.
   - Result: SSR for `/` either renders an authenticated tree or 302s to `/login` — it never tries to call protected server fns without credentials.

2. **Guard the home feed query so it can never crash the route**
   - In `src/routes/_tabs.index.tsx` add an `enabled` flag tied to a lightweight `useAuth()` check so `useQuery(["home-feed"])` only fires once a session exists.
   - Wrap the `queryFn` in try/catch; on auth errors (401/403) return the empty `HomeFeed` shape from `normalizeHomeFeed(null)` instead of throwing, so the existing `ReportingErrorBoundary` is reserved for real bugs.
   - Pass `retry: (count, err) => !isAuthError(err) && count < 2` to avoid retry storms on 401.

3. **Surface a friendly empty state instead of the crash**
   - When `enabled` is false (no session yet) render the existing `HomeSkeleton` instead of the spinner-only branch so the layout stays stable until redirect kicks in.

4. **Verify**
   - Use `browser--navigate_to_sandbox` and reload `/` in both signed-out and signed-in states; confirm signed-out goes to `/login` and signed-in renders the feed.
   - Run `bunx vitest run` (existing home-feed + query-keys regression tests must still pass).

## Files touched

- `src/routes/_tabs.tsx` — server-aware auth guard in `beforeLoad`.
- `src/routes/_tabs.index.tsx` — `enabled` + safe-fallback `queryFn` for the `home-feed` query.

No schema changes, no new dependencies, no UI redesign.
