# ILWIR — Full App Build Prompts (Head-to-Toe)

Copy-paste any block below into Lovable as a single prompt. Each block is self-contained, ordered by build dependency, and covers every system, server function, table, route, tab, and operational concern needed to ship the full app.

---

## 0. Master Bootstrap Prompt (run first if starting fresh)

> Build ILWIR — a faith-first premium sports community PWA. Stack: TanStack Start v1 + React 19 + Vite 7 + Tailwind v4 + shadcn/ui + Framer Motion + Supabase (via Lovable Cloud) + HitPay payments + Capacitor for mobile. Eight pillar tabs: Home, Sessions, Chats, Clubs, Deen, Store, Profile, plus Admin. Use `createServerFn` for all app logic, `/api/public/*` only for webhooks + cron. RLS on every user-scoped table using `has_role()` SECURITY DEFINER. Design tokens only (oklch in `src/styles.css`). Google OAuth + email/password auth, email confirmation required, no anonymous sign-ups. Splash ≤600ms, optimistic auth guard, warm query cache (2-min stale / 30-min gc), scroll restoration by pathname. Implement everything described in `.lovable/plan.md` and `.lovable/build-prompts.md` phase by phase.

---

## P0 — Foundation & Stabilization

> Set up the TanStack Start shell: `src/router.tsx`, `src/routes/__root.tsx` (html/head/body via shellComponent, global QueryClientProvider, Toaster, LegalConsentGate, AuthBootProvider), `src/routes/_tabs.tsx` (optimistic auth guard — NO `await authBoot.ready()` in beforeLoad; redirect to `/login` only when no live user AND no optimistic snapshot; preserve `redirect` search param). Add `src/lib/auth-boot.ts` (singleton with `ready()`, `getState()`, `subscribe()`, `hasOptimisticUser()`, persists last-known user to localStorage). Add `src/integrations/supabase/auth-attacher.ts` and register it as `functionMiddleware` in `src/start.ts`. Add splash screen with 250ms fade-in / 600ms max hold. Implement scroll restoration keyed by pathname. Add SW defensive unregister (no new SW). Add `useGeoStore` with `hydrateFromCache` + silent permission upgrade. Add hydration-safe `mounted` gate utility. Wire `data-tab-accent` on AppShell. Add `hideBottomNav` rule for fullscreen routes.

---

## P1 — Identity, Auth & Onboarding

> Build complete auth: `/login` (email+password tabs + Google OAuth via `lovable.auth.signInWithOAuth`), `/auth/callback`, `/forgot-password`, `/reset-password`, `/verify/$tier` (Allamah, Imam, Coach verification request flow). Call `configure_social_auth` with providers `["google"]`. Email confirmation required, no anonymous sign-ups, no auto-confirm. Create tables: `profiles` (id uuid PK ref auth.users, display_name, handle unique, avatar_url, bio, onboarded bool, location_city, location_country, verified_tier, created_at), `user_roles` (separate table, enum app_role admin/super_admin/moderator/user, with `has_role(uuid, app_role)` SECURITY DEFINER function), `user_sport_prefs` (user_id, sport_key, skill_level, preferred). Build `/onboarding` multi-step: display name → handle (uniqueness check) → avatar upload → sport prefs (26 sports) → location warm-up → notification opt-in → mark `onboarded=true`. Build all `/settings/*` routes: account, account.edit, account.change-password, account.connections, account.sessions, sports, privacy (+blocked, invites, online, visibility), barakah, data (+export, delete), notifications, support (+faq, contact). RLS: profiles self read+update, admin full; user_roles admin-only; user_sport_prefs self CRUD. Write RLS regression tests.

---

## P2 — Sessions Pillar (the core)

> Build the Sessions system end-to-end. Tables: `sessions` (id, host_id, sport_key, title, venue jsonb, starts_at, duration_min, capacity, fee_cents, currency, visibility enum public/unlisted/invite, gender enum mixed/men/women, intensity, format, status, slug unique, sport_settings jsonb, created_at), `session_participants` (session_id, user_id, status enum joined/waitlisted/approved/pending/declined/kicked, paid bool, joined_at), `session_messages`, `session_invites` (code unique, max_uses, expires_at), `session_payments` (hitpay_ref, amount, status, suspicious bool), `session_recaps`, `session_views`. Enable realtime on participants + messages. Build routes: `/_tabs/sessions` (list with filters: sport, distance, date, fee, intensity, format, gender), `/sessions/new` (host wizard with `getSportSchema` for 26 sports, sport-specific settings JSONB, Leaflet venue picker + geocode), `/sessions/$sessionId` (detail with `SessionChips` showing ALL host-selected settings under "Match setup", realtime capacity, CTA matrix join/waitlist/pay/leave/host-actions), `/sessions/$sessionId/host` (approve, kick, message all, broadcast), `/sessions_/$sessionId/chat|info|recap|scan|settings|checkin|qr`, `/session/$slug` (public OG preview, gated CTAs via `requireAuthAction`), `/sessions/map` (Leaflet cluster), `/sessions/mine`. Server fns under `src/lib/sessions.*.functions.ts`: list, get, create, update, cancel, join, leave, waitlist, approve, kick, invite-create, invite-redeem, payment-init, payment-confirm, recap-submit, broadcast, checkin, qr-rotate. HitPay payment flow with `api.public.webhooks.hitpay.ts` (HMAC verify, idempotent notice insert, suspicious flag → needs-review queue). RLS: visibility-aware; host full control; participants see joined sessions; invite-only requires valid invite. Tests: capacity, realtime, access, invites, unlock matrix, CTA, gender/format chips.

---

## P3 — Discovery & Home Feed

> Build `/_tabs/index.tsx` home feed with rails: "Live near you", "Friends joined", "Trending", "For you" (sport prefs), "Barakah" (prayer-streak gated), "New from clubs you follow". Server fn `getDiscoveryFeed` returns ranked sessions with `recommendation_text` per session, weekly mission CTA, sponsor dock (null-safe). Build `/discover` deep view. OG endpoints for share previews: `api.public.og.session.$sessionId.ts`, `og.session-slug.$slug.ts`, `og.invite.$code.ts`, `og.join.$slug.ts`, `og.user.$handle.ts` (return PNG via `@vercel/og` or HTML fallback). Add `sitemap.xml.ts`, `robots.txt`, `.well-known/apple-app-site-association`, `assetlinks.json`. Per-route `head()` metadata with title, description, og:*, twitter:*.

---

## P4 — Chats

> Build `/_tabs/chats` showing DM threads + session group chats + club room chats with unread badges, last message preview, sorted by recency. Tables: `chat_threads` (id, type enum dm/session/club, ref_id, last_message_at, locked bool), `chat_members` (thread_id, user_id, last_read_at, muted), `chat_messages` (thread_id, sender_id, body, attachments jsonb, created_at, deleted_at). Realtime on `chat_messages`. Build DM thread route, session chat route (`sessions_.$sessionId.chat`), club room route (`clubs_.$clubId.room`). Typing indicators, read receipts, report/block, moderation queue → `/admin/support`. Cron `api/public/hooks/lock-stale-chats.ts` (locks threads inactive >30 days). RLS: members read+write own threads; locked threads read-only.

---

## P5 — Clubs

> Build `/_tabs/clubs` (browse + debounced search), `/clubs/new`, `/clubs/$clubId` (detail), `/clubs_/$clubId/room` (chat). Tables: `clubs` (id, name, slug, description, avatar, banner, sport_focus, city, owner_id, paid bool, status, created_at), `club_members` (club_id, user_id, role enum captain/co-captain/member, joined_at), `club_invites`, `club_sessions` (link to sessions). Feature flag `paid_clubs` for Phase 2 monetization. Captains can host club-sponsored sessions. RLS: public read for public clubs; members read private; captains manage members.

---

## P6 — Tournaments

> Build `/tournaments` index, `/tournaments/new`, `/tournaments/$id` (bracket SVG render), `/tournaments/$id/matches/$matchId` (scoring). Tables: `tournaments` (id, name, sport, format enum single_elim/double_elim/round_robin, starts_at, club_id, director_id), `tournament_participants`, `tournament_matches` (round, slot, p1, p2, score_p1, score_p2, winner_id, status), `tournament_scores`. Bracket generation server fns (seeding, regen on dropout). Realtime on matches. Tournament director role gating.

---

## P7 — Deen Pillar

> Build `/_tabs/deen` hub. Tables: `prayer_logs` (user_id, prayer enum fajr/dhuhr/asr/maghrib/isha, prayed_at, on_time bool), `dua_bookmarks`, `weekly_plans` (user_id, week_start, goals jsonb, progress jsonb), `quran_daily`, `hadith_daily`. Features: prayer times (geo + calculation method via `adhan` package), prayer log + streak calc, qibla compass (DeviceOrientation API), duas library with bookmarks, weekly plan engine (existing tests in `weekly-mission-engine.test.ts`), Quran of the day, hadith of the day (cached). Integrate `BarakahAmbience` overlay layer. RLS: self-only on logs/bookmarks/plans.

---

## P8 — Brotherhood (Profile & Social)

> Build `/u/$handle` (public profile, OG-ready), `/ref/$handle` (referral landing), `/_tabs/profile` (own profile). Tables: `user_follows` (follower_id, followee_id, created_at), `referrals` (referrer_id, referred_id, code, status), `galleries` (id, owner_id, title, visibility), `gallery_photos` (gallery_id, url, caption). Build `/gallery`, `/gallery_/$albumId`, `/elite`, `/guidelines`, `/my-reports`. Follow/unfollow server fns, followers/following lists. RLS: gallery visibility-aware.

---

## P9 — Store

> Build `/_tabs/store` (catalog + collections + search), product detail, `/cart`, `/checkout`, `/checkout/success`, `/orders`. Tables: `store_products` (id, slug, title, description, price_cents, currency, status, collection_id, images jsonb, variants jsonb, inventory int), `store_collections`, `store_orders` (id, user_id, total, status enum pending/paid/shipped/delivered/refunded, shipping_address jsonb, hitpay_ref), `store_order_items`, `store_shipments` (tracking), `store_refunds`, `store_homepage_config`. HitPay payment flow (reuse webhook from P2). Admin store routes (see P12). RLS: products public read; orders self-only + admin; refunds admin-only.

---

## P10 — Rewards & Gamification

> Build `/rewards`, `/rewards/achievements`. Tables: `xp_events` (user_id, kind, points, ref jsonb, created_at), `achievements` (id, key, title, description, threshold), `user_achievements` (user_id, achievement_id, unlocked_at), `weekly_missions` (user_id, week_start, mission_key, completed_at, awarded bool), `leaderboards` (computed view). RPC `award_xp(user_id, kind, points, ref)` with double-award guard. XP triggers: session hosted/joined/attended, prayer logged, weekly mission done, referral, store purchase. Framer Motion unlock animations + `MilestoneCelebrations` layer. Weekly + all-time leaderboards scoped by club/region.

---

## P11 — Notifications & Comms

> Build `/notifications` inbox. Tables: `notifications` (user_id, kind, title, body, ref jsonb, read_at, created_at), `notification_prefs`, `push_subscriptions`, `email_queue`, `email_suppressions`, `email_broadcasts`, `announcements`. Realtime via `use-realtime-notifications`. Web push + Capacitor push. Email infra: `lovable/email/queue/process.ts`, `transactional/send.ts`, `suppression.ts`, `unsubscribe.ts`, `/unsubscribe` route. Cron: `api/public/hooks/broadcast-dispatch.ts`, `session-reminders.ts`. Scaffold transactional templates via `email_domain.scaffold_transactional_email`. RLS: self-only.

---

## P12 — Admin Console

> Build all `/admin/*` routes, role-gated via `has_role(auth.uid(), 'admin')`. Routes: index, login, analytics, funnel, perf, errors, email-health, payments, payments-health, orders, shipping, sponsors, store (+ analytics, audit, collections, homepage, products, versions, preview/{index,cart,checkout,order,product}), reports, support, roles, permissions-test, features (flag toggles via `feature_flags` table), import-audit, import-verify, invite-tokens (+ analytics, $token), MVP dashboard, QR, PWA, announcements. Tables: `feature_flags`, `error_reports`, `audit_log`, `admin_announcements`, `support_tickets`, `import_jobs`. Server fns under `src/lib/admin.*.functions.ts` all guarded with admin check.

---

## P13 — PWA / Capacitor / Mobile

> Ship `public/manifest.webmanifest`, install gating via `use-pwa-install` + `PwaInstallSheet` + `PwaUnsupportedSheet` (hydration-safe). Capacitor config (`capacitor.config.ts`), iOS/Android shells per `MOBILE_DEPLOYMENT.md`. App icons regen workflow (`.github/workflows/regen-app-icons.yml` + `scripts/regen-app-icons.sh`). Universal links: `.well-known/apple-app-site-association`, `.well-known/assetlinks.json`. Push notifications via Capacitor Push plugin.

---

## P14 — Observability & Ops

> Add dev-only overlays: `AnalyticsDebugOverlay`, `PerfLoggerOverlay` (hydration-safe). Hydration telemetry (`hydration-telemetry.test.ts` pattern). Error reporting → `admin.errors` table. Cron schedule (pg_cron or external scheduler hitting `project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/hooks/*`): session reminders (every 15 min), broadcast dispatch (every 5 min), stale-chat lock (daily), email queue processor (every minute). Call `cloud_status` before heavy ops. Shared-secret header on all cron endpoints.

---

## P15 — Launch Readiness

> Per-route `head()` SEO metadata (title <60 chars, description <160 chars, og:image at leaf routes only). Dynamic `sitemap.xml.ts`. Legal pages: `/privacy`, `/terms`, `/guidelines`, `LegalConsentGate` component. Support: `/settings/support`, `/settings/support/faq`, `/settings/support/contact`. Run full Playwright + Vitest matrix in CI. Stage rollout via `feature_flags` per pillar. Verify: build passes, all tests green, RLS regression green, cold load splash ≤600ms, `cloud_status` ACTIVE_HEALTHY.

---

## Tab-by-Tab Prompts (drop-in for individual rebuilds)

### Tab: Home (`/_tabs/index.tsx`)
> Build the Home tab. Personalized feed with rails (Live near you, Friends joined, Trending, For you, Barakah, New from clubs). Hero greeting with user's first name + prayer-time context strip. CTA buttons: Host session, Find session, Open Deen. Pull-to-refresh. Skeletons, no spinners. Realtime updates for "Live near you" capacity. Call `getDiscoveryFeed` server fn.

### Tab: Sessions (`/_tabs/sessions.tsx`)
> Build the Sessions tab list with filter chips (sport, distance, date, fee, intensity, format, gender), debounced search, infinite scroll, "Host" FAB → `/sessions/new`, segment toggle "Discover | Mine | Map". Premium session cards with realtime capacity, host badge, fee chip, distance, time-to-start countdown.

### Tab: Chats (`/_tabs/chats.tsx`)
> Build the Chats tab: unified inbox of DMs + session chats + club rooms. Unread badges, last message preview, swipe-to-archive/mute, search, "New message" FAB. Realtime updates. Stale threads (locked) show lock icon.

### Tab: Clubs (`/_tabs/clubs.tsx`)
> Build the Clubs tab: browse all + "My clubs" segment, debounced search, sport filter, city filter, "Create club" FAB → `/clubs/new`. Club cards show member count, sport, city, upcoming sessions count.

### Tab: Deen (`/_tabs/deen.tsx`)
> Build the Deen tab hub: next prayer countdown card, today's prayer log (5 toggle pills), streak badge, qibla compass entry, dua of the day, Quran of the day, weekly plan progress, BarakahAmbience overlay toggle.

### Tab: Store (`/_tabs/store.tsx`)
> Build the Store tab: featured collection hero, product grid (2-col mobile), category chips, search, cart icon with badge in TopBar. Product cards show image, title, price, sale badge.

### Tab: Profile (`/_tabs/profile.tsx`)
> Build the Profile tab: avatar + display name + handle + verified badge, stats row (sessions hosted, joined, XP, prayer streak), tabs (Activity, Achievements, Sessions, Gallery), edit profile CTA, settings cog → `/settings`. Pull data from `profiles`, `xp_events`, `user_achievements`, `prayer_logs`.

### Tab: Admin (`/admin`)
> Build the Admin tab/console (only visible if `has_role(uid, 'admin')`): index dashboard with KPI tiles (DAU, sessions today, revenue, errors, email health), sidebar nav to all `/admin/*` sections listed in P12.

---

## Cross-Cutting Prompts

### Design System
> Establish the design system in `src/styles.css`: oklch tokens for background, foreground, primary, primary-foreground, secondary, muted, accent, destructive, border, ring; per-tab accent gradients via `[data-tab-accent="..."]` selectors; shadows; typography pair (display + body); animation tokens. Build `src/components/ui/ilwir/PremiumSheet.tsx` and other premium variants. Never use raw color classes in components.

### Server Functions Convention
> Every server fn lives in `src/lib/<domain>.functions.ts`, uses `createServerFn({method})`, `.middleware([requireSupabaseAuth])` for protected, `.inputValidator(zod)`, `.handler` reads secrets from `process.env`. Webhooks live under `src/routes/api/public/*` with HMAC signature verification. Never use Supabase Edge Functions.

### RLS Convention
> Every user-scoped table: `enable row level security`; policies use `auth.uid()` for self and `public.has_role(auth.uid(), 'admin')` for admin. Never store roles on profiles. Validation triggers over CHECK constraints when comparing to `now()`. Write a `rls-regression.test.ts` entry for each new table.

### Testing Convention
> Add Vitest unit tests for every server fn (mock Supabase). Add Playwright e2e for every critical user journey (auth lapse, deep link, tab switch, host session, join session, pay, chat, prayer log). Add RLS policy parsing tests (see `rls-profiles-policies.test.ts`).

---

## Order of Operations Cheat Sheet

```text
P0 → P1 → P2 → P3 → P4 → P5 → P6 → P7 → P8 → P9 → P10 → P11 → P12 → P13 → P14 → P15
```

Each phase is independently deployable behind feature flags. Stabilize P0+P1+P2 before any net-new pillar work.
