# ILWIR SPORTS — Product Requirements Document (PRD) v2.0

> Companion to: `docs/design.md`, `docs/ILWIR-SPORTS-MASTER-RECONSTRUCTION-PROMPT.md`,
> `docs/ILWIR-SPORTS-DESIGN-RECONSTRUCTION-SYSTEM.md`.
> This PRD is a **reconstruction spec** — it documents the existing
> ILWIR SPORTS ecosystem (the canonical source of truth is the uploaded
> codebase). Nothing here is a redesign.

---

## 1. Product Summary

**ILWIR SPORTS** is a premium global sports super-app for athletes and
sports communities. It blends:

- **Sport** — sessions, clubs, tournaments, matches, brackets, standings.
- **Identity** — profile, verified tiers, club affiliation, badges.
- **Spirituality (Deen)** — prayer times, qibla, faith-aligned content.
- **Social** — chats, friend activity, "people you might know", presence.
- **Lifestyle / Commerce** — values-aligned athletic store, orders.

Operating across 16+ countries with localized SEO, hreflang, and RTL
support. Brand promise: *No Ego. Just ILWIR.*

## 2. Target Users

- Athletes booking and hosting local sessions (futsal, padel, football,
  pickleball, tennis, squash, etc.).
- Club organizers running recurring sessions, tournaments, member chats.
- Tournament admins managing brackets, standings, match lifecycle.
- Faith-aligned users wanting prayer times, qibla, Barakah ambience.
- Store customers buying ILWIR-aligned apparel and gear.

## 3. Information Architecture — 7 Tabs

The app is shipped as a 7-tab bottom navigation (see
`src/components/layout/BottomNav.tsx`). Order, icons, and accents are
canonical.

| # | Tab      | Route       | Icon         | Accent token   |
|---|----------|-------------|--------------|----------------|
| 1 | Home     | `/`         | Home         | `home`         |
| 2 | Sessions | `/sessions` | Calendar     | `sessions`     |
| 3 | Chats    | `/chats`    | MessageCircle| `chats`        |
| 4 | Clubs    | `/clubs`    | Shield       | `clubs`        |
| 5 | Deen     | `/deen`     | BookOpen     | `deen`         |
| 6 | Store    | `/store`    | ShoppingBag  | `store`        |
| 7 | Profile  | `/profile`  | User         | `profile`      |

Tabs live inside the `_tabs` layout (`src/routes/_tabs.tsx`) with
`AppShell` + `PageTransition`. Auth gate is synchronous-optimistic;
unauthenticated users are bounced to `/login`.

### Per-tab scope

- **Home** — personalized feed: live near you, friend activity, sponsor
  dock, weekly mission, Barakah ambience, personal motivation, intro
  splash on first run.
- **Sessions** — discover, filter (segmented sport picker), join, RSVP,
  approve, host. Sessions have public (`/join/<slug>`) and private/club
  (`/invite/<CODE>`) share URLs (see `src/lib/routes.ts`).
- **Chats** — 1:1 and session/club chats, voice notes, reactions,
  typing dots, presence, attachments, unread counts.
- **Clubs** — discover, follow, club detail, members, share sheet,
  card skeletons during load.
- **Deen** — prayer times, qibla, faith content, GoldDrift ambience
  (static-premium, no looping animations).
- **Store** — product grid, product cards, cart, checkout wizard,
  orders, notifications.
- **Profile** — identity, verified tier (Elite), saved items, settings,
  legal consent, push subscribe.

## 4. Functional Requirements

### 4.1 Auth & Onboarding
- Email/password + Google OAuth (via Lovable broker — see
  `tanstack-supabase-integration`).
- Email confirmation gate; unconfirmed users are signed out + bounced.
- Onboarding flow checked once per user (`profiles.onboarded`).
- Avatar crop modal, identity merge, profile cache invalidation.

### 4.2 Sessions
- Create / edit / cancel sessions.
- Visibility: `public` | `private` | `club` | `unlisted`.
- Access: `open` | `request-approval` | `private`.
- RSVP with capacity, waitlist, QR check-in.
- Invite tokens (signed short codes + long base64url tokens).
- Match lifecycle (start, score, end, ownership transitions).
- Realtime capacity, approvals, chat lifecycle.
- ETA toast settings + accuracy chart.

### 4.3 Clubs
- Discover, search (debounced), follow, member list.
- Club share sheet with canonical premium URL.
- Club detail with sessions, members, chat.

### 4.4 Tournaments
- Bracket, leaderboard, match cards, standings table.
- Match lifecycle e2e + extended flows.

### 4.5 Chats
- 1:1, session, club, support.
- Voice bubbles, recorder, reactions, typing dots, attachments.
- Unread badges, presence heartbeat, realtime notifications.

### 4.6 Deen
- Prayer times (formatted, locale-aware).
- Qibla direction.
- Barakah backdrop + GoldDrift (static-premium).

### 4.7 Store
- Product cards, product detail, cart, checkout wizard.
- Orders list (skeleton, no spinner).
- Payments: optimistic UI, needs-review states, idempotent notices,
  suspicious-payment handling (see `src/test/payments-*`).

### 4.8 Profile & Settings
- Identity, saved, settings sub-routes.
- Legal consent gate, legal reader.
- Push subscribe card.
- PWA install / update / unsupported sheets.

### 4.9 Admin
- Activity timeline, staff roles, hardened auth, re-auth flow.
- Non-staff access blocked; redirect chain audited via e2e.

### 4.10 SEO & i18n
- Per-route `head()` metadata (title, description, og:*).
- Hreflang coverage across 16+ markets.
- JSON-LD validation, localized landing pages
  (e.g. `/en-my/futsal-kuala-lumpur`).
- RTL for Arabic markets.

## 5. Non-Functional Requirements

- **Motion policy** (Core memory): static-premium, no ambient loops, no
  animated backgrounds. Animation reserved for tap feedback, modal /
  sheet transitions, skeleton→content swap, one-shot celebrations
  (reduced-motion gated). Reference feel: Instagram / Strava / NRC.
- **Performance**: tab-switch perf marks, page transitions non-blocking,
  preload disabled on bottom nav, virtualization where needed.
- **Hydration safety**: SSR-sensitive classes (e.g. `animate-spin`)
  gated on a `mounted` flag.
- **Skeletons**: static `<Shimmer/>` only — never per-row Framer.
- **Backdrop blur**: never `backdrop-blur-2xl/3xl` on hot surfaces;
  prefer `backdrop-blur-md` or solid bg.
- **Security**: RLS on all user-data tables, `has_role` SECURITY DEFINER
  for role checks, GRANTs explicit per migration, public `/api/public/*`
  endpoints verify signatures.
- **Backend**: TanStack `createServerFn` is the default server layer
  (no new Supabase Edge Functions).
- **Realtime**: `notifications` table joined to `supabase_realtime`
  publication.

## 6. URL & Share Architecture

Canonical origin: `https://ilwirsports.app`. All share/OG URLs go
through `src/lib/routes.ts` helpers — never `window.location.origin`,
never `?id=` query params, never UUIDs in share links.

- `/u/<handle>` — user
- `/session/<slug>` — session
- `/club/<slug>` — club (alias of `/clubs`)
- `/join/<slug>` — PUBLIC session share
- `/invite/<CODE>` — PRIVATE / CLUB / UNLISTED session share
- `/ref/<handle>` — referral
- `/deen/<slug>`, `/store/<slug>`, `/host`, `/verify/<tier>`, `/elite`

## 7. Success Metrics

- Tab-switch latency (perf marks already instrumented).
- RSVP → check-in conversion.
- Session host retention (sessions hosted / month).
- Club follow → active participation.
- Store conversion + order success rate.
- Push opt-in rate, notification CTR.
- Auth lapse recovery success (e2e suites cover this).

## 8. Out of Scope

- Redesign of any existing surface.
- New animation systems beyond the motion policy.
- Migrating server logic to Supabase Edge Functions.
- Replacing 7-tab IA.

## 9. References (canonical sources of truth)

- `docs/design.md` — design system + copy-cat directive.
- `docs/ILWIR-SPORTS-MASTER-RECONSTRUCTION-PROMPT.md`
- `docs/ILWIR-SPORTS-DESIGN-RECONSTRUCTION-SYSTEM.md`
- `src/components/layout/BottomNav.tsx` — 7-tab canonical order.
- `src/routes/_tabs.tsx` — tab layout + auth gate.
- `src/lib/routes.ts` — URL & share architecture.
- `public/llms.txt` — market coverage.
- `mem://design/motion-policy.md` — motion rules.
