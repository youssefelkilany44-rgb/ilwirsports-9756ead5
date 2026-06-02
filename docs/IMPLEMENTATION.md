# ILWIR SPORTS — Product Implementation Plan v2.0

> Companion to `docs/PRD.md`. This document describes **how** the
> existing ILWIR SPORTS app is implemented, so a reconstruction stays
> faithful. The uploaded codebase remains the canonical source of truth.

---

## 1. Stack

- **Framework**: TanStack Start v1 (React 19, Vite 7, file-based routing
  in `src/routes/`).
- **Styling**: Tailwind CSS v4 via `src/styles.css` (native `@import`,
  theme tokens in `oklch`). Semantic tokens only — never raw colors.
- **State / data**: TanStack Query (loaders use
  `context.queryClient.ensureQueryData(queryOptions)`; components use
  `useSuspenseQuery`).
- **Motion**: Framer Motion, scoped to the motion policy
  (`mem://design/motion-policy.md`). Static `<Shimmer/>` for skeletons.
- **Backend**: Lovable Cloud (Supabase under the hood). All app-internal
  server logic uses `createServerFn` from `@tanstack/react-start`.
  Webhooks / cron under `src/routes/api/public/*`.
- **Auth**: Supabase Auth — email/password + Google via the Lovable
  broker. `requireSupabaseAuth` middleware on protected server fns;
  `attachSupabaseAuth` registered in `src/start.ts` so the browser
  attaches the bearer token automatically.
- **Realtime**: Supabase Realtime (`notifications` table is in the
  `supabase_realtime` publication).
- **PWA / Mobile**: Capacitor (see `capacitor.config.ts`,
  `MOBILE_DEPLOYMENT.md`), Firebase messaging SW
  (`public/firebase-messaging-sw.js`), installable PWA with update +
  unsupported sheets.

## 2. Repo Layout

```
src/
  routes/              # file-based routes (TanStack Router)
    __root.tsx
    index.tsx
    _tabs.tsx          # 7-tab layout + auth gate
    _tabs/
      index.tsx        # Home
      sessions.*       # Sessions tab + subroutes
      chats.*          # Chats
      clubs.*          # Clubs
      deen.*           # Deen
      store.*          # Store
      profile.*        # Profile + settings
    api/public/*       # webhooks, cron, public endpoints
    invite.$code.tsx   # /invite/<CODE> reader
    join.$slug.tsx     # /join/<slug> reader
    session.$slug.tsx  # premium session URL
    club.$slug.tsx     # premium club URL
  components/
    layout/            # AppShell, BottomNav, page transitions
    cards/             # SessionCard, ClubCard, ProductCard
    sessions/ clubs/ chat/ deen/ store/ profile/ admin/
    tournaments/       # Bracket, MatchCard, StandingsTable, Leaderboard
    ui/                # shadcn + ilwir/* primitives (Segmented, Shimmer)
  lib/
    routes.ts          # canonical URL/share helpers
    motion.ts          # transitions, tap presets
    feature-flags.ts   # per-tab live/coming_soon/maintenance
    nav-log.ts perf.ts geo.ts auth-boot.ts timeout.ts
  integrations/
    supabase/          # client.ts, client.server.ts, auth-middleware.ts,
                       # auth-attacher.ts, types.ts (all auto-generated)
    lovable/           # Lovable broker (OAuth)
  hooks/               # use-* helpers
  test/                # vitest suites (RLS, share URLs, e2e logic)
e2e/                   # Playwright specs (auth, admin, match lifecycle)
supabase/              # config.toml only; migrations live in docs/db-dump
docs/                  # PRD, IMPLEMENTATION, reconstruction prompts
```

## 3. Routing & Tabs

- 7 tabs canonical (see PRD §3). Implemented in
  `src/components/layout/BottomNav.tsx` with a shared `LayoutGroup` and
  per-tab accent tokens (`--tab-accent`, `--tab-accent-glow`).
- Feature flags can mark a tab `coming_soon` or `maintenance` — the dot
  badge appears top-right of the icon.
- `_tabs` layout uses a **synchronous-optimistic** auth gate:
  - live user → allow,
  - optimistic snapshot → allow + downgrade in-component if needed,
  - otherwise → `redirect({ to: "/login", search: { redirect } })`.
- `PageTransition` wraps `<Outlet/>` (keyed on pathname, no
  `AnimatePresence mode="wait"` — incoming tab must not block on
  outgoing exit).

## 4. Auth Flow

1. `/login` (and `/signup`) — email/password forms + Google button via
   `lovable.auth.signInWithOAuth("google", { redirect_uri })`.
2. `authBoot` hydrates session, exposes `getState()`, `subscribe()`,
   `hasOptimisticUser()`.
3. Root subscribes once to `supabase.auth.onAuthStateChange` to
   `router.invalidate()` + `queryClient.invalidateQueries()`.
4. `requireSupabaseAuth` middleware on server fns; `attachSupabaseAuth`
   client middleware attaches `Authorization: Bearer <token>`.
5. Onboarding check runs once per user after `_tabs` mounts; redirects
   to `/onboarding` if `profiles.onboarded === false`.
6. Admin routes use additional staff-role checks (`has_role`
   SECURITY DEFINER) with hardened re-auth.

## 5. Data Layer

- **Browser client**: `@/integrations/supabase/client` for realtime,
  auth listeners, and simple reads.
- **Authenticated server fns**: `createServerFn(...).middleware([requireSupabaseAuth]).handler(...)`.
- **Admin server fns**: `supabaseAdmin` from `client.server` — only
  inside server fns / verified webhook handlers. Never imported from
  components.
- **Loaders** call public server fns only (no `supabaseAdmin` directly,
  no protected fn from a public route loader — would 401 during SSR).
- **Query keys**: every cache entry must have a `queryFn` (covered by
  `src/test/query-keys-have-queryfn.test.ts`).

## 6. Database & RLS

- Migrations live under `docs/db-dump/supabase/migrations/` (canonical
  history). New migrations go through the migration tool.
- Every public-schema table: `CREATE TABLE` → `GRANT` → `ENABLE RLS` →
  `CREATE POLICY` in the same migration.
- Roles in a separate `user_roles` table; `has_role(_user_id, _role)`
  SECURITY DEFINER for policy checks. Never store roles on `profiles`.
- Realtime: `ALTER PUBLICATION supabase_realtime ADD TABLE
  public.notifications;` (already applied).

## 7. URL & Share Implementation

All share/OG URLs flow through `src/lib/routes.ts`:

- `buildJoinUrl(slug)` → `/join/<slug>` for public sessions.
- `buildInviteUrl(code)` → `/invite/<CODE>` for private/club/unlisted.
- `buildSessionShareUrl({ id, slug, visibility, inviteCode })` selects
  the canonical URL by **visibility**, not access.
- UUID detection (`looksLikeUuid`) rewrites legacy
  `/sessions/<uuid>` deep links.
- Premium prefixes: `/u`, `/session`, `/club`, `/join`, `/invite`,
  `/ref`, `/deen`, `/store`, `/host`, `/verify`, `/elite`, `/discover`.

## 8. Motion & Design Tokens

- Tokens in `src/styles.css` (oklch). Surfaces, gradients, shadows,
  per-tab accent pairs.
- Components compose tokens via Tailwind utilities (`bg-[var(--surface-glass)]`,
  `text-pearl`, `text-mist`, `text-onyx`, glow utilities).
- Motion utilities in `src/lib/motion.ts` (`transitions.fast`,
  `transitions.springSoft`, `tap`).
- `Segmented` (`src/components/ui/ilwir/Segmented.tsx`) is the canonical
  sliding-pill control (used in filters, sport pickers, view toggles).

## 9. Performance Rules

- `markTabSwitchStart(to)` on every bottom-nav click.
- `preload={false}` on `<Link>` inside the bottom nav.
- `contain: layout paint style` on the nav bar.
- Skeletons are static `<Shimmer/>` — no per-row Framer animations.
- Hydration: guard `animate-spin` and other SSR-sensitive classes on a
  `mounted` flag.

## 10. Testing

- **Vitest** (`src/test/*`) — unit + integration: RLS regressions,
  invite tokens, share URL hygiene, optimistic rollback, capacity
  realtime, payments flows, SEO/JSON-LD, etc.
- **Playwright** (`e2e/*`) — auth, admin redirect chain, match
  lifecycle, deep-link tab switch, PWA install gating, WhatsApp share
  flow.
- **CI** — workflows in `.github/workflows/` (db-access guard, db
  migration preflight, match lifecycle, load 20 users, etc.).

## 11. Build & Deploy

- Vite + TanStack Start handle SSR entry — no `entry-client.tsx` /
  `entry-server.tsx`.
- Wrangler config (`wrangler.jsonc`) for Cloudflare Workers target.
- Capacitor for native shells (iOS / Android) — see
  `MOBILE_DEPLOYMENT.md`.
- Versioning via `scripts/bump-version.sh`, surfaced through
  `public/version.json`.

## 12. Implementation Phases (reconstruction order)

1. **Shell** — `__root.tsx`, `_tabs.tsx`, `AppShell`, `BottomNav` (all 7
   tabs wired, accents, feature flags).
2. **Auth** — `/login`, `/signup`, Google broker, onboarding, profile
   bootstrap, `attachSupabaseAuth` wired in `src/start.ts`.
3. **Sessions** — list, detail, RSVP, invites, share URLs, realtime
   capacity, match lifecycle.
4. **Clubs** — discover, detail, share sheet, members.
5. **Chats** — 1:1, session, club; voice, reactions, presence.
6. **Deen** — prayer times, qibla, Barakah backdrop.
7. **Store** — products, cart, checkout, orders, payments.
8. **Profile / Settings** — identity, saved, legal, push, PWA.
9. **Admin** — staff guard, activity timeline, hardened re-auth.
10. **Tournaments** — bracket, standings, leaderboard, match cards.
11. **SEO / i18n** — per-route `head()`, hreflang, localized landings,
    JSON-LD, RTL.
12. **Hardening** — perf marks, hydration guards, RLS audits, e2e green.

## 13. Non-Goals

- Redesigning surfaces — fidelity wins over novelty (see
  `docs/ILWIR-SPORTS-MASTER-RECONSTRUCTION-PROMPT.md`).
- Replacing TanStack server fns with new Supabase Edge Functions.
- Adding ambient/looping animations (violates motion policy).

## 14. References

- `docs/PRD.md`
- `docs/design.md`
- `docs/ILWIR-SPORTS-MASTER-RECONSTRUCTION-PROMPT.md`
- `docs/ILWIR-SPORTS-DESIGN-RECONSTRUCTION-SYSTEM.md`
- `src/components/layout/BottomNav.tsx`
- `src/routes/_tabs.tsx`
- `src/lib/routes.ts`
- `mem://design/motion-policy.md`
