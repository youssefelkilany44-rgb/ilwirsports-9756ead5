## Goal

From the moment anyone clicks **ilwirsports.app**, the app must:
1. Either show the public landing/login (if not signed in), or
2. Show real content on every tab (if signed in) — never an infinite skeleton, never a blank screen.

No new features. No re-designs. Pure stabilization.

---

## What's actually wrong right now

I verified this against the live site, the network tab, and the codebase:

1. **Home is stuck on a skeleton on production.** The network shows zero `getHomeFeed` calls. That's because the user isn't authenticated (no Supabase session in this browser), so `useQuery({ enabled: isAuthenticated })` never fires.
2. **But the route guard let them in anyway.** `_tabs.beforeLoad` accepts an "optimistic" snapshot from `localStorage`, so a fresh visitor with stale storage (or no storage) lands on `/` with the tab shell rendered. The query is disabled → empty data → `normalizeHomeFeed(null)` → skeleton-looking shell forever.
3. **React error #310** (rendered fewer hooks) is firing on `_tabs.index.tsx` — the home page has a conditional hook order issue separate from the AtmosphereLayer one we already fixed.
4. **React error #418** (hydration mismatch) — SSR renders one tree, client hydrates a different one. Almost certainly from auth-dependent rendering on the home route.
5. **SponsorDock / sponsors fetch** still crashes occasionally on empty payloads and after the public-fn change.
6. The `useGeoStore` `request()` runs on every tab mount, the `getUserLocation` serverFn is hit even on the home skeleton, and a `403` on `discovery_prefs` (already worked around) still spams the console.

---

## Recovery plan

### Step 1 — Make the auth gate truthful

In `src/routes/_tabs.tsx`:
- Stop trusting the optimistic snapshot for the route guard. Use it only to skip the *visual* skeleton, never to grant entry.
- `beforeLoad` must `await authBoot.ready()` and then check the **real** `user`. If absent → `redirect({ to: "/login" })`. No more "let them in and hope for the best".
- Keep the optimistic snapshot in `useAuth()` for first-paint UI hints only.

### Step 2 — Make Home render real content or fail loudly

In `src/routes/_tabs.index.tsx`:
- Move all hooks (`useServerFn`, `useAuth`, `useGeoStore`, `useState`, `useRef`, `useQuery`, `useEffect`) above any conditional return. Fix the #310 hook-order crash.
- Drop `enabled: isAuthenticated` — by the time we render Home, the guard guarantees auth. Always fetch.
- Keep the existing 7s timeout + degraded banner + retry button (those are correct).
- Render the shell with empty arrays when degraded, never a perpetual skeleton.

### Step 3 — Eliminate the hydration mismatch (#418)

In `__root.tsx` and the home route:
- Ensure any branch that depends on `window`, `localStorage`, or `navigator` is wrapped so SSR and the first client render agree. Render the neutral state on the server, swap to the auth-aware UI inside a `useEffect` / `ClientOnly`.

### Step 4 — Harden the data layer

- `getHomeFeed`: each of the 9 parallel queries already tolerates failure individually, but the function should never throw on a single broken table. Wrap in `Promise.allSettled` and return safe defaults per slot. This makes the feed survive any single bad table/policy.
- `SponsorDock` + `SponsorMarquee`: render `null` when list is empty/undefined (already done — double-check and lock with the existing test).
- `LiveNearYou`: defend against `sessions === undefined` and missing `joinedCounts`.

### Step 5 — Stop redundant boot work

- `_tabs.tsx` currently calls `useGeoStore.getState().request()` on every mount even when permission isn't granted. Only call after the permission query confirms `granted`.
- Don't fire `getUserLocation` serverFn before auth is confirmed.

### Step 6 — Verify the published flow end-to-end

After the changes:
- Open `https://ilwirsports.app` in an incognito browser → must redirect to `/login`.
- Sign in → land on `/` with real content (sessions, clubs, stats) within ~2s, no skeleton freeze.
- Click each bottom tab (Sessions, Chats, Clubs, Deen, Store, Profile) → each renders content or a clear empty state.
- Force a timeout (block network) → degraded banner with working Retry button.
- Reload mid-session → no #418, no #310, no blank screen.

I'll run a build, hit each tab in the browser tool, and screenshot the result before declaring done.

---

## Technical details (for reference)

- Files touched: `src/routes/_tabs.tsx`, `src/routes/_tabs.index.tsx`, `src/routes/__root.tsx`, `src/lib/home.functions.ts`, `src/components/sponsors/SponsorDock.tsx`, `src/components/LiveNearYou.tsx`, `src/lib/auth.tsx` (small).
- No DB migrations needed — Lovable Cloud is healthy, schema is intact.
- No new dependencies.
- Existing tests in `src/test/home-feed-*.test.ts` and `sponsor-dock-null-safety.test.ts` continue to pass; I'll add one more for the hook-order regression.

---

## Out of scope (explicitly)

- New visual design, new sections, new features.
- Auth provider changes (Google OAuth stays exactly as configured).
- Edge functions (none touched).
- Anything cosmetic on tabs other than making them load real content.

Once you approve, I'll implement in order, verify in the browser, and report each tab's status.
