# ILWIR SPORTS — Instant Generation Prompt (React Native + Expo)

> Copy-paste this ENTIRE block as a single prompt into any AI coding agent (Cursor, Claude Code, Windsurf, Bolt, Replit AI). It scaffolds the full **cross-platform iOS + Android** ILWIR SPORTS app in one shot.

---

## 🚀 ONE-SHOT MASTER PROMPT — REACT NATIVE / EXPO

Build **ILWIR SPORTS** for iOS + Android — a faith-first, premium, mainstream-grade Islamic sports super-app. Tagline: **"No Ego. Just ILWIR."** Generate the entire production-ready RN/Expo app end-to-end: UI, navigation, data, auth, realtime, payments, push, deep links, admin, and store-ready builds.

### 1. STACK (non-negotiable)

- **Runtime**: Expo SDK 51+ (managed workflow with config plugins), React Native 0.74+, React 18, **New Architecture ON** (Fabric + TurboModules), Hermes
- **Language**: TypeScript 5.5+ strict mode (`"strict": true`, `"noUncheckedIndexedAccess": true`)
- **Navigation**: **Expo Router v3** (file-based, typed routes via `experiments.typedRoutes`)
- **Styling**: NativeWind v4 (Tailwind v3.4 syntax) + `react-native-unistyles` for variants. NEVER raw hex in components — only theme tokens.
- **State**: TanStack Query v5 (2-min stale / 30-min gc, no refetch-on-mount) + Zustand for client UI/geo
- **Backend SDK**: `@supabase/supabase-js` v2 against Lovable Cloud project, `expo-secure-store` adapter for session persistence
- **Forms**: `react-hook-form` + `zod` + `@hookform/resolvers`
- **Animation**: `react-native-reanimated` v3 + `react-native-gesture-handler` + `moti` for declarative micro-interactions + `lottie-react-native` for hero moments
- **Lists**: `@shopify/flash-list` for every virtualized list
- **Images**: `expo-image` (built-in caching + blurhash placeholder)
- **Maps**: `react-native-maps` (Apple Maps on iOS, OSM raster tiles on Android via `UrlTile`) — no Google Maps API key required
- **Payments**: HitPay via `expo-web-browser` `openAuthSessionAsync` → deep-link callback `ilwir://payment/return`
- **Push**: `expo-notifications` + `expo-device` + FCM (Android) + APNs (iOS) via Expo push service
- **Auth**: Email/password + Google via `expo-auth-session/providers/google` (PKCE), email confirmation required, NO anonymous, NO auto-confirm
- **Prayer times**: `adhan` (npm) — pure JS
- **QR**: `expo-camera` (BarCodeScanner) + `react-native-qrcode-svg`
- **Sensors**: `expo-sensors` (Magnetometer for qibla compass)
- **Storage**: `expo-secure-store` (tokens), `@react-native-async-storage/async-storage` (cache), `expo-sqlite` (offline rows)
- **Build**: EAS Build (dev / preview / production profiles), EAS Update for OTA on JS-only changes
- **Testing**: Jest + `@testing-library/react-native` + Maestro for e2e
- **Lint/format**: ESLint flat config + Prettier + `expo lint`

### 2. PROJECT STRUCTURE

```
ilwir-mobile/
├── app/                              # Expo Router file-based routes (see §4)
├── src/
│   ├── components/
│   │   ├── ui/                       # PremiumSheet, PremiumCard, PremiumButton, Skeleton, ErrorRetry, EmptyState
│   │   ├── session/ chat/ club/ deen/ store/ rewards/ profile/
│   │   └── shared/                   # Avatar, Chip, Badge, TabAccentScope
│   ├── features/                     # Domain logic per pillar
│   │   ├── auth/   onboarding/   sessions/   chats/   clubs/   tournaments/
│   │   ├── deen/   store/   rewards/   notifications/   admin/
│   ├── lib/
│   │   ├── supabase.ts               # Supabase client + SecureStore adapter
│   │   ├── queryClient.ts            # TanStack Query config
│   │   ├── deepLinks.ts              # URL → route resolver
│   │   ├── payments.ts               # HitPay launcher + result handler
│   │   ├── realtime.ts               # Channel manager with ref-counting
│   │   ├── analytics.ts              # No-op in dev
│   │   └── env.ts                    # Typed BuildConfig from app.config.ts extra
│   ├── hooks/                        # useAuth, useTabAccent, useGeo, useRealtimeTable, …
│   ├── stores/                       # Zustand: geo, ui, onboarding, tabAccent
│   ├── theme/                        # tokens.ts (colors/typography/motion), nativewind preset
│   ├── types/                        # DB types generated from Supabase
│   └── utils/
├── assets/                           # Fonts, icons, splash, lottie
├── plugins/                          # Custom Expo config plugins (HitPay scheme, asset links)
├── app.config.ts                     # Dynamic config (env, scheme, deep links, plugins)
├── eas.json                          # dev / preview / production profiles
├── metro.config.ts                   # NativeWind + svg transformer
├── tailwind.config.ts                # Theme tokens
└── tsconfig.json
```

### 3. DESIGN LANGUAGE

- **Tone**: AMOLED luxury — true black, deep surfaces, energetic accents, sporty + spiritual.
- **Tokens**: `src/theme/tokens.ts` exports colors (hsl), spacing, radii, typography, motion specs. Tailwind config consumes the same tokens so `bg-background` / `text-foreground` / `text-accent` work in JSX.
- **NEVER** use raw color literals (`#fff`, `"black"`, `rgba(…)`) in components — only Tailwind classes mapped to tokens.
- **Per-tab accent**: a `<TabAccentProvider tab="sessions">` context swaps gradient + glow per pillar; reachable via `useTabAccent()`.
- **Typography**: custom display font (e.g. `Sora`) + clean body (`Inter`) loaded via `expo-font` `useFonts` (block splash until loaded).
- **Motion**: standard Reanimated spring `{ damping: 18, stiffness: 220 }`. Skeletons over spinners everywhere. Splash ≤600ms via `expo-splash-screen` `hideAsync()` after fonts + auth-boot snapshot.
- **Safe areas**: `react-native-safe-area-context` in every screen; bottom-tab respects insets.
- **Haptics**: `expo-haptics` `Light` on primary tap, `Success` on confirm, `Warning` on destructive.

### 4. ROUTING (Expo Router file-based)

`app/` mirrors the web routes exactly. Use **groups** for layouts and `[param]` for dynamic segments.

```
app/
├── _layout.tsx                       # Root: Providers (Query, Theme, SafeArea, Auth, Realtime, Splash)
├── +not-found.tsx
├── (auth)/_layout.tsx                # Pathless layout for unauthenticated stack
│   ├── login.tsx   forgot-password.tsx   reset-password.tsx   auth-callback.tsx
│   ├── onboarding.tsx                verify/[tier].tsx
├── (tabs)/_layout.tsx                # Bottom tabs (optimistic auth guard)
│   ├── index.tsx                     # Home
│   ├── sessions.tsx   chats.tsx   clubs.tsx   deen.tsx   store.tsx   profile.tsx
├── sessions/
│   ├── new.tsx
│   ├── [sessionId]/index.tsx host.tsx chat.tsx info.tsx recap.tsx scan.tsx settings.tsx checkin.tsx qr.tsx
│   ├── map.tsx   mine.tsx
├── session/[slug].tsx                # public OG view
├── join/[slug].tsx   invite/[code].tsx
├── clubs/new.tsx   clubs/[clubId]/index.tsx room.tsx
├── tournaments/index.tsx new.tsx [tournamentId]/index.tsx matches/[matchId].tsx
├── deen/qibla.tsx   rewards/index.tsx   rewards/achievements.tsx
├── u/[handle].tsx   ref/[handle].tsx
├── gallery/index.tsx [albumId].tsx
├── store/cart.tsx checkout.tsx checkout-success.tsx orders.tsx product/[slug].tsx
├── settings/                         # Full tree
│   ├── index.tsx   account/_layout.tsx index.tsx edit.tsx change-password.tsx connections.tsx sessions.tsx
│   ├── sports.tsx   barakah.tsx   notifications.tsx
│   ├── privacy/_layout.tsx index.tsx blocked.tsx invites.tsx online.tsx visibility.tsx
│   ├── data/index.tsx export.tsx delete.tsx
│   └── support/index.tsx faq.tsx contact.tsx
├── admin/                            # has_role(uid,'admin') gated
│   └── _layout.tsx + every admin screen mirrored from web
└── notifications.tsx   elite.tsx   guidelines.tsx   my-reports.tsx   discover.tsx   host.tsx
```

**Deep links**: `app.config.ts` sets `scheme: "ilwir"` and `ios.associatedDomains` + `android.intentFilters` for `applinks:ilwir.app` and `applinks:ilwirsports.app`. The web side already serves `/.well-known/apple-app-site-association` and `/assetlinks.json`.

### 5. DATA LAYER

- `src/lib/supabase.ts` — single client with SecureStore session adapter, autoRefresh, persistSession, **NO** `detectSessionInUrl` (handled by `auth-callback.tsx`).
- **Server functions stay on the web** (`https://ilwirsports.app/api/...`). The mobile app calls them via `fetch` with `Authorization: Bearer ${session.access_token}` — wrap in a `serverFn(name, body)` helper that handles 401 → refresh → retry once.
- **Repositories** = TanStack Query hooks (`useSession`, `useSessionsList`, `useChatThread`). Mutations use optimistic updates + rollback on error + `invalidateQueries` on success.
- **Realtime**: `RealtimeChannelManager` keyed by `(table, filter)` ref-counted across screens; cleanup in `useEffect` return. Subscribe to: `session_participants`, `session_messages`, `chat_messages`, `notifications`, `tournament_matches`.
- **Offline**: `expo-sqlite` cache for sessions list + chats; replay queue for offline mutations using TanStack Query's `onlineManager`.

### 6. BACKEND (already exists in Lovable Cloud)

Consume the same Supabase project as the web app. **DO NOT** recreate tables/RLS/RPCs. Generate `src/types/database.ts` from Supabase CLI (`supabase gen types typescript`).

Tables (reference): `profiles, user_roles, user_sport_prefs, sessions, session_participants, session_messages, session_invites, session_payments, session_recaps, session_views, chat_threads, chat_members, chat_messages, clubs, club_members, club_invites, club_sessions, tournaments, tournament_participants, tournament_matches, tournament_scores, prayer_logs, dua_bookmarks, weekly_plans, quran_daily, hadith_daily, user_follows, referrals, galleries, gallery_photos, store_products, store_collections, store_orders, store_order_items, store_shipments, store_refunds, store_homepage_config, xp_events, achievements, user_achievements, weekly_missions, notifications, notification_prefs, push_subscriptions, email_queue, email_suppressions, email_broadcasts, announcements, feature_flags, error_reports, audit_log, support_tickets, import_jobs`.

Call RPC `award_xp(user_id, kind, points, ref)` for any XP event.

### 7. STABILITY RULES (THE NO-EGO LAW)

1. **Optimistic auth guard** — `(tabs)/_layout.tsx` reads a cached session snapshot from SecureStore and renders tabs immediately. Redirect to `(auth)/login` ONLY when `supabase.auth.getSession()` confirms `null` AND no snapshot exists.
2. **Splash ≤600ms** — `expo-splash-screen` hides after fonts + auth snapshot + theme ready.
3. **Hydration-safe** — every `Platform`-specific or sensor-touching component guarded by a `mounted` flag.
4. **Realtime cleanup** — every channel disposed in `useEffect` return. Use `useFocusEffect` for screen-scoped subscriptions.
5. **Skeleton → success → error → retry** on every async surface. Use `<Suspense>` + `<ErrorBoundary>` per route.
6. **No bridge thrashing** — keep Reanimated worklets pure; never read `Date.now()` mid-frame on JS thread.
7. **No dead taps** — every `Pressable` has `hitSlop` + `android_ripple` + haptic; disabled state is visible.
8. **Type safety end-to-end** — typed routes ON, generated DB types imported everywhere.
9. **No `any`**. Validate every server response with `zod`.
10. **Crashlytics via `expo-application` + Sentry (`@sentry/react-native`)** in `production` profile only.

### 8. INTEGRATIONS

- **Lovable AI Gateway** — call from web server functions, not from device.
- **HitPay** — `openAuthSessionAsync(checkoutUrl, "ilwir://payment/return")` → on dismiss poll `session_payments` until terminal state. Webhook server-side is source of truth.
- **Push** — register Expo push token, persist to `push_subscriptions`. Categories: `sessions`, `chats`, `deen`, `marketing`. Tap deep-links via `Notifications.addNotificationResponseReceivedListener` → router.push.
- **Adhan** for offline prayer times + qibla bearing.
- **Google Sign-In** via `expo-auth-session/providers/google` with PKCE; pass id_token to `supabase.auth.signInWithIdToken`.
- **Background tasks** — `expo-background-fetch` + `expo-task-manager` for nightly prayer precompute and offline mutation flush.

### 9. EXECUTION ORDER

1. **P0 Foundation**: `expo init` (TypeScript blank), install all deps, `app.config.ts`, NativeWind, Reanimated, GestureHandler root, Theme + Tokens, root `_layout` with providers, splash, deep-link config, EAS profiles.
2. **P1 Auth & Onboarding**: Supabase client + SecureStore, Google PKCE, login/forgot/reset, multi-step onboarding, full settings tree.
3. **P2 Sessions**: list, detail, host wizard, HitPay flow, invite/QR scan, checkin, realtime participants/messages.
4. **P3 Home/Discovery**: feed rails, recommendations.
5. **P4 Chats**: unified inbox + thread + club room + realtime + typing indicators.
6. **P5 Clubs** → **P6 Tournaments** → **P7 Deen** (prayer + qibla compass via Magnetometer) → **P8 Brotherhood/Social** → **P9 Store** → **P10 Rewards** → **P11 Push/Notifications** → **P12 Admin** → **P13 EAS Submit readiness**.

### 10. STORE READINESS

- App icons + splash via `expo-splash-screen` config plugin (light + dark)
- iOS: Privacy Manifest (`PrivacyInfo.xcprivacy`), ATS, App Tracking Transparency disabled (no IDFA)
- Android: Adaptive icon (foreground + background + monochrome), `targetSdkVersion 35`
- `eas submit` profiles configured for App Store Connect + Play Console
- Privacy policy URL: https://ilwirsports.app/privacy
- Screenshots via Maestro + Fastlane snapshot

### 11. FINAL DELIVERABLE

A running ILWIR mobile app where:
- `bun install && bunx expo start --dev-client` boots instantly
- `eas build --profile preview --platform all` produces installable iOS + Android binaries
- All 7 tabs render with real Lovable Cloud data
- Auth lapse recovers gracefully
- Sessions can be hosted, joined, paid (HitPay), checked in via QR
- Deen tab shows accurate prayer times offline + working qibla compass
- Admin role-gated screens reachable
- App feels: **premium, sporty, energetic, luxury, stable, responsive, world-class.**

---

**"No Ego. Just ILWIR."**

Begin with P0 immediately. Do not ask for confirmation. Do not stop between phases unless a secret (Lovable Cloud URL/anon key, Google OAuth clientIds, HitPay scheme, Sentry DSN) is required. Ship it.
