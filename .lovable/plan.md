# ILWIR — Full Product Implementation Plan

A complete, phase-ordered build plan covering every system already in the codebase plus what's needed to harden, finish, and ship the whole app. Nothing is skipped — every pillar, every supporting subsystem, every operational concern.

---

## 0. Guiding Principles

- **Faith-first, premium feel** — Barakah/atmosphere layers, Deen-aware UX, no haram surfaces.
- **Optimistic, never blocking** — splash ≤600ms, optimistic auth guard, warm query cache, scroll restoration by pathname.
- **TanStack Start everywhere** — `createServerFn` for app logic, `/api/public/*` only for webhooks + cron.
- **Supabase RLS on every user-scoped table** — `has_role()` SECURITY DEFINER pattern, never store roles on profiles.
- **Design tokens only** — `src/styles.css` oklch tokens, never raw color classes.
- **Stabilize before extending** — finish `.lovable/plan.md` stabilization pass before net-new features.

---

## 1. Phases (high-level order)

```text
P0  Foundation & Stabilization      (auth boot, splash, tab guard, hydration, SW policy)
P1  Identity & Onboarding            (signup, OAuth, profiles, sport prefs, handle, verification)
P2  Sessions Pillar                  (host wizard, detail, chips, realtime capacity, payments, recap)
P3  Discovery & Home Feed            (geo, rails, friends-joined, prayer barakah rail, OG previews)
P4  Chats                            (DM + session chat, unread, locks, realtime, moderation)
P5  Clubs                            (browse, create, room, members, roles, paid clubs phase-gate)
P6  Tournaments                      (creation, bracket, matches, scoring, live updates)
P7  Deen                             (prayer times, log, qibla, duas, weekly plan, streaks)
P8  Brotherhood                      (follows, profiles, referrals, gallery, u/$handle, ref/$handle)
P9  Store                            (catalog, cart, checkout, HitPay, orders, shipping, admin)
P10 Rewards & Gamification           (XP, achievements, weekly missions, leaderboards)
P11 Notifications & Comms            (in-app, push, email queue, suppression, unsubscribe)
P12 Admin Console                    (analytics, features, payments health, errors, roles, store ops)
P13 PWA / Capacitor / Mobile         (manifest, install gating, universal links, app icons)
P14 Observability & Ops              (perf overlay, hydration telemetry, error reporting, cron)
P15 Launch Readiness                 (SEO, sitemap, legal, support, QA matrix, rollout)
```

Each phase ships independently behind feature flags (`feature_flags` table already exists).

---

## 2. Phase Detail

### P0 — Foundation & Stabilization
Execute `.lovable/plan.md` in full:
- Splash 250/600ms timing.
- `_tabs.tsx` optimistic guard (no `await authBoot.ready()` in `beforeLoad`).
- `__root.tsx` auth-lapse preserves `redirect` search param.
- SW policy: keep defensive unregister, no new SW.
- Deep-link gating audit on `session.$slug`, `invite.$code`, `join.$slug`, `clubs.$clubId`, `u.$handle`, `ref.$handle` — `requireAuthAction` util for CTAs.
- Hydration mismatch sweep (`mounted` gate pattern).
- Loading deadlock audit on `_tabs.*.tsx` queries (`enabled: !!user`).
- Bottom nav z-index + `hideBottomNav` rule verification.
- Wire `attachSupabaseAuth` in `src/start.ts` (verify).

### P1 — Identity & Onboarding
- `/login`, `/auth/callback`, `/forgot-password`, `/reset-password` — email + Google OAuth (call `configure_social_auth` providers: ["google"]). No anonymous sign-ups. Email confirmation required.
- `/onboarding` flow: display name, handle, avatar, sport prefs (`user_sport_prefs`), location permission warm-up (`useGeoStore.hydrateFromCache`), notification opt-in.
- `profiles` table: `onboarded` flag drives `_tabs.tsx` redirect (once-per-user-id ref).
- `/verify/$tier` for verified hosts (Allamah, Imam, Coach tiers).
- Settings: account, change password, connections, sessions list, edit profile, sports, privacy (blocked, invites, online, visibility), barakah, data export/delete, notifications, support.

### P2 — Sessions Pillar
- `/sessions` list (tab) — filters: sport, distance, date, fee, intensity, format, gender.
- `/sessions/new` host wizard — 26 sports via `getSportSchema`, sport-specific `sport_settings` JSONB, venue picker (Leaflet + geocode), capacity, fee, visibility, invite rules.
- `/sessions/$sessionId` detail — `SessionChips` renders ALL host-selected settings under "Match setup" group, realtime participants, capacity countdown, CTA matrix (join/waitlist/pay/leave/host-actions).
- `/sessions/$sessionId/host` — host console (approve, kick, message all, broadcast).
- `/sessions/$sessionId/chat`, `/info`, `/recap`, `/scan`, `/settings`, `/checkin`, `/qr`.
- `/session/$slug` — public preview (OG-ready), gated CTAs via `requireAuthAction`.
- `/sessions/map` — Leaflet cluster map.
- `/sessions/mine` — hosted + joined.
- Payments: HitPay flow, `api.public.webhooks.hitpay.ts` (verify signature), payment_notices, refund path, suspicious flag, needs-review queue.
- Realtime: `session_participants`, `session_messages` via Supabase channels.
- Server fns: ~40 in `src/lib/sessions.*.functions.ts` (already partially present).
- Tests already exist: capacity, realtime, access, invites, unlock matrix, CTA, gender/format chips — keep green.

### P3 — Discovery & Home Feed
- `/_tabs/index.tsx` — rails: Live near you, Friends joined, Trending, For you (prefs), Barakah (prayer-streak gated), New from clubs you follow.
- `getDiscoveryFeed` server fn (exists) — extend with: recommendation_text per session, weekly mission CTA, sponsor dock (null-safe).
- `/discover` deep view.
- OG endpoints: `api.public.og.*` for session, slug, invite, join, user.
- Sitemap.xml, robots.txt, well-known apple/android universal links.

### P4 — Chats
- `/_tabs/chats` — DM + session chat list, unread badges, last message preview, sort by recency.
- DM threads, session group chats, club room chats (`clubs_.$clubId.room`).
- Lock-stale-chats cron (`api/public/hooks/lock-stale-chats.ts`).
- Realtime via Supabase channels; typing indicators; read receipts; report/block; moderation queue → admin.support.

### P5 — Clubs
- `/_tabs/clubs` browse + search (debounced).
- `/clubs/new`, `/clubs/$clubId` detail, `/clubs_/$clubId/room` chat.
- Members table, roles (captain, co-captain, member), invite flow, paid-clubs feature flag (Phase 2).
- Club-sponsored sessions.

### P6 — Tournaments
- `/tournaments` index, `/tournaments/new`, `/tournaments/$id` detail (bracket SVG), `/tournaments/$id/matches/$matchId` scoring.
- Bracket generation (single/double elim, round-robin), seeding, score entry, live updates via realtime.
- Tournament director role.

### P7 — Deen
- `/_tabs/deen` hub.
- Prayer times (geo + method), prayer log (`prayer_logs`), streak calc.
- Qibla compass (device orientation).
- Duas library, bookmarks.
- Weekly plan engine (`weekly-mission-engine` tests exist).
- Quran of the day, hadith of the day (cached).
- BarakahAmbience layer integration.

### P8 — Brotherhood
- `/u/$handle` public profile (OG-ready), `/ref/$handle` referral landing.
- Follows (`user_follows`), followers/following lists.
- Gallery (`/gallery`, `/gallery_/$albumId`) — albums, photos, RLS by owner + visibility.
- `/elite`, `/guidelines`.
- `/my-reports` user-submitted reports.

### P9 — Store
- `/_tabs/store` catalog, collections, search.
- Product detail, variants, inventory, shipping zones.
- `/cart`, `/checkout`, `/checkout/success`, `/orders`.
- HitPay payments; refunds; order status; tracking.
- Admin store: products, collections, homepage, versions, audit, analytics, preview routes.

### P10 — Rewards & Gamification
- `award_xp` RPC (exists). XP events: session hosted/joined/attended, prayer logged, weekly mission done, referral, store purchase.
- `/rewards`, `/rewards/achievements`.
- Achievements catalog, progress, unlock animations (Framer Motion, milestone celebrations layer already present).
- Weekly missions; double-award guard (test exists).
- Leaderboards (weekly/all-time, scoped by club/region).

### P11 — Notifications & Comms
- `/notifications` inbox; realtime via `use-realtime-notifications`.
- Push (Capacitor + web push later).
- Email: Lovable Email queue (`lovable/email/queue/process.ts`, `transactional/send.ts`, `suppression.ts`, `unsubscribe.ts`). Templates scaffold via `email_domain` tools.
- Broadcast dispatch cron (`api/public/hooks/broadcast-dispatch.ts`).
- Session reminders cron (`api/public/hooks/session-reminders.ts`).
- Announcements (admin → users).

### P12 — Admin Console
All routes already scaffolded — finish UIs + wire data:
- `/admin` index, `/admin/login`, role-gated via `has_role('admin')`.
- Analytics, funnel, perf, errors, email-health, payments + payments-health, orders, shipping, sponsors, store (+ analytics/audit/collections/homepage/products/versions/preview), reports, support, roles, permissions-test, features (flag toggles), import-audit, import-verify, invite-tokens (+ analytics + $token), MVP dashboard, QR, PWA, announcements.

### P13 — PWA / Capacitor / Mobile
- `manifest.webmanifest` (exists), install gating (`use-pwa-install`, `PwaInstallSheet`, `PwaUnsupportedSheet` — hydration-safe).
- Capacitor config, iOS/Android shells (`MOBILE_DEPLOYMENT.md`).
- App icons regen workflow (`.github/workflows/regen-app-icons.yml`).
- Universal links: `.well-known/apple-app-site-association`, `assetlinks.json`.

### P14 — Observability & Ops
- AnalyticsDebugOverlay, PerfLoggerOverlay (dev only, hydration-safe).
- Hydration telemetry (`hydration-telemetry` tests).
- Error reporting → `admin.errors`.
- Cron schedule: session reminders, broadcast dispatch, stale-chat lock, email queue processor.
- `cloud_status` check before heavy ops.

### P15 — Launch Readiness
- Per-route `head()` metadata (title, desc, og:*, twitter:*).
- Sitemap.xml dynamic generation.
- Legal: `/privacy`, `/terms`, `/guidelines`, LegalConsentGate.
- Support: `/settings/support`, FAQ, contact form.
- E2E matrix (Playwright specs already extensive — run in CI).
- Rollout via feature_flags per pillar; staged enable.

---

## 3. Data Model (≈120 tables, already present — finalize RLS)

Groups: identity (profiles, user_roles, user_follows, user_sport_prefs, verifications), sports/venues, sessions (+ participants, messages, views, invites, payments, recaps), clubs (+ members, roles, room messages), tournaments (+ matches, scores), store (products, variants, collections, orders, shipments, refunds), deen (prayer_logs, dua_bookmarks, weekly_plans), gamification (xp_events, achievements, missions), comms (notifications, email_queue, suppressions, broadcasts), platform (feature_flags, announcements, audit logs, error_reports).

**Action**: audit every table for RLS policies using `has_role()` SECURITY DEFINER; add validation triggers (no CHECK with `now()`); never touch `auth.*`, `storage.*`, `realtime.*`.

---

## 4. Server Layer

- ~100+ `createServerFn` modules under `src/lib/*.functions.ts`, all using `requireSupabaseAuth` middleware + `attachSupabaseAuth` client middleware.
- Public routes only under `/api/public/*`: HitPay webhook (HMAC verify), cron hooks (shared-secret header), OG image generators.
- Never use Supabase Edge Functions on this stack.
- Lovable AI Gateway for any AI (coach, recommendations) — no user API keys.

---

## 5. Design System

- `src/styles.css` oklch tokens; semantic only.
- shadcn/ui base + premium `src/components/ui/ilwir/*` (PremiumSheet etc.).
- Framer Motion for transitions; respect `prefers-reduced-motion`.
- Per-tab accent via `data-tab-accent` on AppShell (already wired).
- Typography pair + palette already chosen; do not redesign.

---

## 6. Cross-Cutting Concerns

- **Auth lapse recovery**: e2e tests exist — keep green.
- **Scroll restoration by pathname** (router config — done).
- **Query cache**: 2-min stale / 30-min gc; warm; no refetch-on-mount.
- **Geo**: hydrate from cache, silent upgrade if permission granted.
- **Offline**: optimistic rollback tests; queue mutations where safe.
- **i18n**: structure for future RTL/Arabic (Phase 2 roadmap).

---

## 7. Verification Per Phase

Each phase ships only when:
1. Build passes (strict TS).
2. Relevant Playwright + Vitest specs green.
3. RLS regression test green.
4. Manual smoke: signed-out deep link, signed-in tab switch, cold load ≤600ms splash.
5. `cloud_status` ACTIVE_HEALTHY.

---

## 8. Out of Scope (explicit)

- Replacing TanStack Start, Tailwind, shadcn, Supabase, HitPay.
- Native rewrite outside Capacitor.
- New SW caching layer in P0 (deferred).
- Rewriting admin UI shells.
- Arabic/RTL localization (Phase 2 roadmap).

---

## 9. Technical Section (for engineers)

- **Routing**: file-based, flat dot convention; `_tabs.tsx` shell, `_authenticated` only where loader needs session. Never call protected serverFn in public route `loader`.
- **Server fns**: `.middleware([requireSupabaseAuth])`, `.inputValidator(zod)`, `.handler` reads `process.env` inside.
- **Supabase clients**: browser `client.ts` for auth/realtime; middleware-injected `supabase` in server fns; `client.server.ts` admin only inside verified webhook handlers.
- **Migrations**: via migration tool only; no `ALTER DATABASE`; validation triggers over CHECK; never edit `types.ts`, `client.ts`, `client.server.ts`, `auth-middleware.ts`, `auth-attacher.ts`, `.env`.
- **Secrets**: `add_secret` for HitPay, cron shared secrets, push keys; read via `process.env` in handlers.
- **Cron URLs**: `project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/hooks/*`.

---

## 10. Deliverable Checklist (ship gate)

- [ ] P0 stabilization merged
- [ ] Auth + onboarding complete, Google OAuth enabled
- [ ] All 8 pillar tabs render content within 1 frame on tab switch
- [ ] RLS audited on all 120 tables
- [ ] HitPay live + webhook verified
- [ ] Email queue + suppression + unsubscribe live
- [ ] Cron hooks scheduled and idempotent
- [ ] Admin console role-gated and functional
- [ ] PWA installable; universal links resolve
- [ ] All Playwright specs green in CI
- [ ] Per-route SEO metadata + sitemap
- [ ] Legal pages + consent gate
- [ ] Feature flags allow staged rollout per pillar
