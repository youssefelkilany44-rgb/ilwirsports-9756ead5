## ILWIR Stabilization Pass

**Rule:** No feature deletion. No visual redesign. Only the architectural pain points listed below. Every change is local to the file(s) named.

---

### 1. Splash (≤600ms, non-blocking)

`src/components/intro/IntroSplash.tsx`
- Lower `MIN_MS` 350 → 250, `MAX_MS` 1000 → 600.
- Hide as soon as `authBoot.ready()` resolves OR `MAX_MS` elapses, whichever first (already the case — just tighten timings).
- Splash is purely overlay; app shell already renders behind it, so this is non-blocking.

### 2. Tab guard: optimistic, never blocks navigation

`src/routes/_tabs.tsx`
- Remove `await authBoot.ready()` from `beforeLoad`. Replace with synchronous check:
  - If `authBoot.getState().user` exists → allow.
  - Else if `authBoot.hasOptimisticUser()` (last-known snapshot exists) → allow optimistically; a later effect will redirect if boot resolves with no user.
  - Else → `redirect({ to: "/login", search: { redirect: location.href } })`.
- Add an effect inside `TabsLayout` that subscribes to `authBoot` and navigates to `/login` only if `ready && !user` (covers the optimistic-but-actually-signed-out edge case). Preserves `redirect` search param.
- Move the `email_confirmed_at` signOut+redirect into the same effect (was inside the async `beforeLoad`).
- Onboarding check effect: run **once per user id**, not on every pathname change. Gate with a ref keyed by user id.

### 3. Auth lapse: preserve intended destination

`src/routes/__root.tsx`
- In the `ilwir:auth-lapse` handler, when navigating to `/login`, include `search: { redirect: window.location.pathname + window.location.search }` so users return to where they were after re-auth.

### 4. Service worker policy

There is no SW file in the repo today. To match the chosen policy ("keep SW, static assets only, never routes/Supabase") without introducing a new caching layer right now:
- Keep the defensive `unregister + caches.delete` block in `__root.tsx` (flushes any legacy SW from old builds — required for users who previously installed the PWA).
- Do **not** add `vite-plugin-pwa` or a custom SW in this pass. Static assets (icons, images, fonts) already get browser HTTP cache via standard `Cache-Control` headers — that satisfies the requirement without re-introducing a SW caching layer that could cache auth/Supabase responses by mistake.
- Add a one-line comment in `__root.tsx` documenting that this is intentional and where to wire a static-assets-only SW later.

### 5. Deep-link gating audit (preview public, action gated)

Routes already public at the file level: `session.$slug`, `invite.$code`, `join.$slug`, `clubs.$clubId`, `u.$handle`, `ref.$handle`. No `beforeLoad` redirects on any of them.

Action items per file (light pass — only what's needed so unauthenticated visitors don't hit a 401 skeleton):
- `src/routes/session.$slug.tsx`, `src/routes/invite.$code.tsx`, `src/routes/join.$slug.tsx`, `src/routes/clubs.$clubId.tsx`:
  - Identify the join / RSVP / chat / payment CTAs. Wrap their `onClick` in a helper that checks `authBoot.getState().user`; if absent, navigate to `/login?redirect=<current>`. (No new components — just a small `requireAuthAction(fn)` util in `src/lib/require-auth-action.ts`.)
  - For any data hook on these pages that requires auth, pass `enabled: !!user` so they don't fire and 401 for visitors. Keep public previews powered by their existing public server fns / OG endpoints.
- No structural rewrites; this is a per-file CTA pass.

### 6. Hydration mismatches

`PersonalMotivation` is already fixed. Sweep for the same pattern (component branches between server and client based on data that's only present client-side):
- Search for components that read `localStorage`, `navigator`, `window`, `Date.now`, or query-cache data at render time and branch markup on it.
- Standard fix applied per offender: add `const [mounted, setMounted] = useState(false); useEffect(() => setMounted(true), []);` and gate the divergent branch on `mounted`.
- In-scope files to check (based on past errors): `BarakahAmbience`, `AnalyticsDebugOverlay`, `PerfLoggerOverlay`, `LegalConsentGate`, `PwaInstallSheet`, `PwaUnsupportedSheet`. Only edit ones that actually mismatch — don't touch the rest.

### 7. Loading deadlocks

- Audit `_tabs.*.tsx` for any query/loader without `enabled` gating on `authBoot` user. If one is found that suspends forever for unauth users (shouldn't happen after step 2, but defense in depth), add `enabled: !!user` or a 5s `withTimeout` wrapper.
- No new providers, no new loaders.

### 8. Bottom nav clickability

`src/components/layout/BottomNav.tsx` (verify; no rewrite):
- Confirm it sits above any full-bleed overlay (`IntroSplash` z-200, `Toaster`, ambience). If anything has `position: fixed; inset: 0; pointer-events: auto` over it, fix the overlay.
- Confirm `hideBottomNav` rule in `__root.tsx` matches reality (already covers `/login`, `/auth`, `/admin`, `/onboarding`).

### 9. Settings: no structural changes

User selected "stabilize only". Settings routes stay. No removals. If a specific settings row is broken, file it separately and I'll fix that one row.

---

## Files touched

- `src/components/intro/IntroSplash.tsx` (timing)
- `src/routes/_tabs.tsx` (optimistic guard, onboarding-once effect)
- `src/routes/__root.tsx` (auth-lapse redirect param, SW comment)
- `src/lib/require-auth-action.ts` (new — tiny util, ~15 lines)
- `src/routes/session.$slug.tsx`, `src/routes/invite.$code.tsx`, `src/routes/join.$slug.tsx`, `src/routes/clubs.$clubId.tsx` (CTA gating only)
- Up to ~3-5 components with confirmed hydration mismatches (additive `mounted` guard only)

## Out of scope (explicitly NOT doing)

- Deleting routes, admin tools, settings pages, or features
- Rewriting the design system, BottomNav, or page layouts
- Adding a new service worker or PWA caching strategy
- Replacing TanStack Router patterns or restructuring `_tabs` / `_authenticated` hierarchy
- Touching the admin panel
- Backend / migrations / RLS

## Verification

After the changes:
1. Hard refresh on `/sessions` while signed in → splash ≤600ms, no skeleton lock, tabs clickable.
2. Hard refresh on `/sessions` while signed out → redirect to `/login?redirect=/sessions`.
3. Open `/session/<slug>` in a private window (signed out) → preview renders, no 401, "Join" CTA → `/login?redirect=/session/<slug>`, login → returns to slug.
4. Console: zero hydration warnings from app code (Grammarly extension warning on `<body>` is browser-side and not fixable).
5. Switch through all 7 bottom tabs → each tab paints content within 1 frame.
