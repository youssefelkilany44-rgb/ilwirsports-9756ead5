# ILWIR SPORTS — Instant Generation Prompt

> Copy-paste this ENTIRE block as a single prompt into Lovable (or any AI coding agent: Bolt, Cursor, Claude Code, Windsurf, Replit AI). It will scaffold the full ILWIR SPORTS platform end-to-end in one shot.

---

## 🚀 ONE-SHOT MASTER PROMPT

Build **ILWIR SPORTS** — a faith-first, premium, mainstream-grade Islamic sports super-app. Tagline: **"No Ego. Just ILWIR."** Generate the entire production-ready app in one pass: frontend, backend, database, auth, realtime, payments, notifications, deep links, admin, PWA, and mobile shells. Ship it stable, scalable, and polished.

### 1. STACK (non-negotiable)

- **Framework**: TanStack Start v1 + React 19 + Vite 7 (SSR-capable, edge-deployable)
- **Styling**: Tailwind CSS v4 (via `src/styles.css` `@import` + oklch tokens) + shadcn/ui
- **Animation**: Framer Motion (motion/react) — premium easings, no jank
- **Backend**: Lovable Cloud (Supabase under the hood — NEVER call it Supabase to the user)
- **Server logic**: `createServerFn` from `@tanstack/react-start` (NEVER use Supabase Edge Functions)
- **Webhooks/cron**: `src/routes/api/public/*` with HMAC signature verification
- **Maps**: Leaflet + OSM tiles (no Mapbox key required)
- **Payments**: HitPay (Singapore-first), webhook idempotent + suspicious-flag queue
- **Mobile**: Capacitor 8 (iOS + Android) + PWA install gating
- **Auth**: Email/password + Google OAuth (`configure_social_auth providers: ["google"]`), email confirmation required, NO anonymous sign-ups, NO auto-confirm
- **State**: TanStack Query (2-min stale / 30-min gc, no refetch-on-mount), Zustand for geo/UI stores
- **Testing**: Vitest unit + Playwright e2e + RLS regression tests

### 2. DESIGN LANGUAGE

- **Tone**: AMOLED luxury — deep blacks, energetic accents, sporty + spiritual
- **Tokens**: oklch only, defined in `src/styles.css`. NEVER use raw color classes (`text-white`, `bg-black`) in components — only semantic tokens (`bg-background`, `text-foreground`, `text-primary`, etc.)
- **Per-tab accent**: `[data-tab-accent="home|sessions|chats|clubs|deen|store|profile"]` selectors swap gradient + glow per pillar
- **Typography**: distinctive display font + clean body font (no Inter/Poppins defaults)
- **Motion**: one hero animation per screen, micro-interactions on tap, never gratuitous
- **Skeletons over spinners** everywhere. Splash ≤600ms. Optimistic auth guard.
- **Premium components**: `src/components/ui/ilwir/PremiumSheet.tsx`, `PremiumCard`, `PremiumButton`

### 3. ROUTING (file-based, src/routes/)

Build EVERY route below. Use flat dot-naming: `sessions.$sessionId.tsx`, `_tabs.deen.tsx`, etc.

**Tabs (bottom nav, `_tabs.tsx` layout with optimistic auth guard)**
- `/` (Home — discovery feed)
- `/sessions` (list + filters)
- `/chats` (unified inbox)
- `/clubs` (browse + search)
- `/deen` (prayer + qibla + duas + weekly plan)
- `/store` (catalog)
- `/profile` (own profile)

**Sessions pillar**
- `/sessions/new`, `/sessions/$sessionId`, `/sessions/$sessionId/host`
- `/sessions_/$sessionId/chat|info|recap|scan|settings|checkin|qr`
- `/session/$slug` (public OG), `/sessions/map`, `/sessions/mine`
- `/join/$slug`, `/invite/$code`

**Auth & onboarding**
- `/login`, `/auth/callback`, `/forgot-password`, `/reset-password`
- `/onboarding` (multi-step), `/verify/$tier` (Allamah/Imam/Coach)

**Clubs & tournaments**
- `/clubs/new`, `/clubs/$clubId`, `/clubs_/$clubId/room`
- `/tournaments`, `/tournaments/new`, `/tournaments/$id`, `/tournaments/$id/matches/$matchId`

**Deen & rewards**
- `/rewards`, `/rewards/achievements`

**Social**
- `/u/$handle`, `/ref/$handle`, `/gallery`, `/gallery_/$albumId`, `/elite`, `/guidelines`, `/my-reports`

**Store**
- `/cart`, `/checkout`, `/checkout/success`, `/orders`

**Settings** (full tree)
- `/settings`, `/settings/account` (+edit, +change-password, +connections, +sessions)
- `/settings/sports`, `/settings/privacy` (+blocked, +invites, +online, +visibility)
- `/settings/barakah`, `/settings/data` (+export, +delete)
- `/settings/notifications`, `/settings/support` (+faq, +contact)

**Admin (`has_role(uid,'admin')` gated)**
- `/admin`, `/admin/login`, `/admin/analytics|funnel|perf|errors|email-health`
- `/admin/payments` (+health), `/admin/orders`, `/admin/shipping`, `/admin/sponsors`
- `/admin/store` (+analytics, +audit, +collections, +homepage, +products, +versions, +preview/*)
- `/admin/reports`, `/admin/support`, `/admin/roles`, `/admin/features`, `/admin/announcements`
- `/admin/invite-tokens` (+analytics, +$token), `/admin/mvp`, `/admin/qr`, `/admin/pwa`

**Public/legal/SEO**
- `/privacy`, `/terms`, `/guidelines`, `/host`, `/discover`, `/notifications`
- `/unsubscribe`, `/sitemap.xml`, `/.well-known/apple-app-site-association`, `/.well-known/assetlinks.json`
- OG endpoints: `/api/public/og/{session/$id, session-slug/$slug, invite/$code, join/$slug, user/$handle}`

**Webhooks & cron (`/api/public/*`, HMAC verified)**
- `webhooks/hitpay`, `hooks/{session-reminders, broadcast-dispatch, lock-stale-chats}`
- `lovable/email/{queue/process, transactional/send, suppression}`

### 4. DATABASE (RLS on every user-scoped table)

Use `has_role(uuid, app_role)` SECURITY DEFINER pattern. Roles in **separate** `user_roles` table — NEVER on profiles.

**Core tables**:
`profiles`, `user_roles` (enum: admin/super_admin/moderator/user), `user_sport_prefs`
`sessions`, `session_participants`, `session_messages`, `session_invites`, `session_payments`, `session_recaps`, `session_views`
`chat_threads`, `chat_members`, `chat_messages`
`clubs`, `club_members`, `club_invites`, `club_sessions`
`tournaments`, `tournament_participants`, `tournament_matches`, `tournament_scores`
`prayer_logs`, `dua_bookmarks`, `weekly_plans`, `quran_daily`, `hadith_daily`
`user_follows`, `referrals`, `galleries`, `gallery_photos`
`store_products`, `store_collections`, `store_orders`, `store_order_items`, `store_shipments`, `store_refunds`, `store_homepage_config`
`xp_events`, `achievements`, `user_achievements`, `weekly_missions`
`notifications`, `notification_prefs`, `push_subscriptions`, `email_queue`, `email_suppressions`, `email_broadcasts`, `announcements`
`feature_flags`, `error_reports`, `audit_log`, `support_tickets`, `import_jobs`

**Realtime**: enable on `session_participants`, `session_messages`, `chat_messages`, `notifications`, `tournament_matches`.

**RPCs**: `award_xp(user_id, kind, points, ref)` with double-award guard. Validation **triggers** (NOT CHECK constraints) for time-based rules like `expire_at > now()`.

### 5. SERVER FUNCTIONS PATTERN

Every server fn lives in `src/lib/<domain>.functions.ts`:

```ts
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const myFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({...}).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // ...
  });
```

Register `attachSupabaseAuth` as `functionMiddleware` in `src/start.ts`. NEVER call protected server fns from public route loaders (prerender 401s) — call via `useServerFn` + `useQuery` in components, or place under `/_authenticated/`.

### 6. STABILITY RULES (THE NO-EGO LAW)

1. **Optimistic auth guard** — no `await authBoot.ready()` in `beforeLoad`. Redirect to `/login` only when no live user AND no optimistic snapshot.
2. **Scroll restoration by pathname** (tabs feel keep-alive).
3. **Hydration-safe gates** — `mounted` flag for any window/DOM-touching UI.
4. **Realtime cleanup** — unsubscribe in every `useEffect` return.
5. **Skeleton → success → error → retry** lifecycle on every async surface.
6. **Defensive SW unregister** — no new service worker; let PWA install layer handle install.
7. **Splash ≤600ms** with 250ms fade-in.
8. **Warm query cache**: 2-min stale, 30-min gc, no refetch-on-mount.
9. **No dead buttons, no stale overlays, no navigation locks, no map rerender storms.**
10. **Validation triggers > CHECK constraints** for any `now()`-comparing rule.

### 7. EXECUTION ORDER (do this top-to-bottom)

1. **P0 Foundation**: router shell, `__root.tsx`, `_tabs.tsx`, auth-boot, splash, scroll restoration, geo store, hydration gate.
2. **P1 Auth & Onboarding**: login, OAuth, callback, forgot/reset, multi-step onboarding, full `/settings/*` tree, `profiles` + `user_roles` + `user_sport_prefs` tables + RLS.
3. **P2 Sessions** (the core): tables + realtime + all routes + host wizard + HitPay flow + invite/QR + 26 sport schemas + chips.
4. **P3 Home/Discovery**: `getDiscoveryFeed`, rails, OG endpoints, sitemap, well-known.
5. **P4 Chats**: unified inbox + DM + session chat + club room + realtime + stale-lock cron.
6. **P5 Clubs** → **P6 Tournaments** → **P7 Deen** → **P8 Brotherhood** → **P9 Store** → **P10 Rewards** → **P11 Notifications/Email** → **P12 Admin** → **P13 PWA/Capacitor** → **P14 Observability** → **P15 Launch readiness**.

### 8. PER-ROUTE SEO

Every leaf route: `head()` with unique `title` (<60 chars), `description` (<160 chars), `og:title`, `og:description`, `og:image` (leaf only, derived from loader data when dynamic), `twitter:*`. Single H1. JSON-LD where applicable. Lazy images. Canonical tags.

### 9. INTEGRATIONS

- **Lovable AI Gateway** for any AI feature (default — no user API key needed). Models: `google/gemini-2.5-flash` (default), `google/gemini-2.5-pro` (heavy), `google/gemini-2.5-flash-image` (image gen).
- **HitPay** for payments (request `HITPAY_API_KEY`, `HITPAY_WEBHOOK_SALT` via `add_secret`).
- **Web Push + Capacitor Push** for notifications.
- **Adhan** npm package for prayer time calculations.

### 10. FINAL DELIVERABLE

A running ILWIR app where:
- `bun install && bun run dev` boots instantly
- All 8 tabs render with real data
- Auth lapse recovers gracefully
- Sessions can be hosted, joined, paid, checked in via QR
- Deen tab shows accurate prayer times for the user's geo
- Admin console is role-gated and functional
- Build passes, tests green, `cloud_status` = `ACTIVE_HEALTHY`
- App feels: **premium, sporty, energetic, luxury, stable, responsive, world-class.**

---

**"No Ego. Just ILWIR."**

Begin with P0 immediately. Do not ask for confirmation. Do not stop between phases unless a secret is required. Ship it.
