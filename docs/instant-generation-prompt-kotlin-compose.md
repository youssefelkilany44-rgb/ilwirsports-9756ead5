# ILWIR SPORTS — Instant Generation Prompt (Kotlin + Jetpack Compose)

> Copy-paste this ENTIRE block as a single prompt into any Android-capable AI coding agent (Android Studio Gemini, Cursor, Claude Code, Windsurf). It scaffolds the full **native Android** ILWIR SPORTS app in one shot.

---

## 🚀 ONE-SHOT MASTER PROMPT — ANDROID NATIVE

Build **ILWIR SPORTS** for Android — a faith-first, premium, mainstream-grade Islamic sports super-app. Tagline: **"No Ego. Just ILWIR."** Generate the entire production-ready Android app end-to-end: UI, navigation, data, auth, realtime, payments, push, deep links, admin, and Play Store readiness.

### 1. STACK (non-negotiable)

- **Language**: Kotlin 2.0+ (K2 compiler), JDK 17, Gradle 8.7+ with Version Catalogs (`libs.versions.toml`)
- **UI**: Jetpack Compose (BOM 2024.10+) + Material 3 + Compose Foundation
- **Navigation**: Compose Navigation 2.8+ with **type-safe routes** (`@Serializable` destinations)
- **DI**: Hilt 2.52+
- **Async**: Kotlin Coroutines + Flow / StateFlow
- **Data layer**: Repository pattern, Room 2.7+ for offline cache, DataStore for prefs
- **Backend SDK**: `supabase-kt` (`gotrue-kt`, `postgrest-kt`, `realtime-kt`, `storage-kt`, `functions-kt`) targeting the Lovable Cloud project
- **Networking**: Ktor 3.x client (CIO engine), kotlinx.serialization
- **Images**: Coil 3
- **Animation**: Compose `animate*AsState`, `AnimatedContent`, `SharedTransitionLayout`, Lottie-Compose for hero moments
- **Maps**: `osmdroid-compose` (OpenStreetMap, no API key) + Play Services Location for fused GPS
- **Payments**: HitPay via Custom Tabs (Chrome Custom Tabs) → deep link callback; webhook handled server-side
- **Push**: Firebase Cloud Messaging (FCM) + Notification channels
- **Auth**: Email/password + Google Sign-In (Credential Manager API), email confirmation required, NO anonymous, NO auto-confirm
- **Prayer times**: `com.batoulapps.adhan2:adhan2` (Kotlin port)
- **QR**: ZXing-Android-Embedded for scan; ZXing core for generation
- **Testing**: JUnit5, Turbine, MockK, Compose UI tests, Maestro for e2e
- **Static analysis**: ktlint + detekt + Android Lint, all CI-gated
- **Min/Target SDK**: minSdk 26, targetSdk 35, compileSdk 35
- **Build flavors**: `dev`, `staging`, `prod` (different Lovable Cloud projects + applicationId suffix)

### 2. PROJECT STRUCTURE (multi-module Gradle)

```
ilwir-android/
├── app/                              # Application module, MainActivity, Hilt setup, nav graph
├── build-logic/                      # Convention plugins (kotlin-android, compose, hilt, test)
├── core/
│   ├── common/                       # Result, dispatchers, extensions
│   ├── designsystem/                 # ILWIR theme, color tokens (AMOLED), typography, motion specs, PremiumCard/Sheet/Button
│   ├── ui/                           # Reusable composables (Skeleton, ErrorRetry, EmptyState, TabAccentScope)
│   ├── data/                         # Supabase client provider, Ktor, error mapping, auth-attacher
│   ├── database/                     # Room db + DAOs (cache for sessions, chats, profile)
│   ├── datastore/                    # Prefs (geo, accent, onboarding flags)
│   ├── network/                      # Ktor + interceptors
│   ├── domain/                       # Pure use-cases
│   ├── model/                        # Domain models + serializers
│   ├── analytics/                    # Wrapper (no-op in dev)
│   ├── notifications/                # FCM service, channels, deep-link router
│   ├── payments/                     # HitPay launcher + result handler
│   ├── realtime/                     # Realtime channel manager with lifecycle-safe cleanup
│   └── testing/                      # Test rules, fakes
└── feature/
    ├── auth/                         # login, oauth-callback, forgot/reset
    ├── onboarding/                   # multi-step
    ├── home/                         # discovery feed
    ├── sessions/                     # list, detail, host wizard, checkin, qr, scan, recap, settings, info, chat, map, mine
    ├── chats/                        # unified inbox, thread, club room
    ├── clubs/                        # browse, detail, room, new
    ├── tournaments/                  # index, new, detail, match
    ├── deen/                         # prayer + qibla + duas + weekly plan
    ├── store/                        # catalog, product, cart, checkout, orders
    ├── rewards/                      # xp + achievements
    ├── profile/                      # own + u/{handle}
    ├── settings/                     # account, sports, privacy, barakah, data, notifications, support (full tree)
    ├── invites/                      # join/{slug}, invite/{code}
    ├── notifications/                # in-app inbox
    └── admin/                        # role-gated dashboards
```

Every feature module: `:feature:<name>` with `ui/`, `presentation/` (ViewModel + UiState), `navigation/` (typed routes + nav graph builder). No feature module depends on another feature — only on `core:*`.

### 3. DESIGN LANGUAGE

- **Tone**: AMOLED luxury — true black `#000000`, deep surfaces, energetic accents, sporty + spiritual
- **Color tokens**: defined ONCE in `core:designsystem/Color.kt` as `IlwirColors`, mapped to Material 3 `ColorScheme`. NEVER use hard-coded `Color(0xFF…)` in feature code — always `MaterialTheme.colorScheme.*` or `LocalIlwirColors.current.*`.
- **Per-tab accent**: `CompositionLocalProvider(LocalTabAccent provides TabAccent.Sessions)` swaps gradient + glow per pillar (home/sessions/chats/clubs/deen/store/profile).
- **Typography**: custom display font (e.g. `Sora`) + clean body (`Inter Variable`) loaded via `androidx.compose.ui.text.googlefonts` — no system defaults.
- **Motion**: spring `dampingRatio = 0.8f, stiffness = 380f` as the standard easing. Skeletons over spinners everywhere. Splash via Android 12+ `SplashScreen` API, ≤600ms.
- **Edge-to-edge**: `enableEdgeToEdge()`, transparent system bars, `WindowInsets` respected in every Scaffold.
- **Premium components**: `PremiumSheet` (modal bottom sheet w/ drag handle + blur), `PremiumCard`, `PremiumButton` (haptic on tap).

### 4. NAVIGATION (type-safe)

Use Compose Navigation 2.8 typed routes:

```kotlin
@Serializable data object Home
@Serializable data object Sessions
@Serializable data class SessionDetail(val sessionId: String)
@Serializable data class SessionHost(val sessionId: String)
@Serializable data class JoinBySlug(val slug: String)
@Serializable data class InviteByCode(val code: String)
```

**Bottom nav tabs** (with `saveState = true`, `restoreState = true`, keep-alive feel):
Home · Sessions · Chats · Clubs · Deen · Store · Profile

**Deep links** declared per destination via `navDeepLink { uriPattern = "https://ilwir.app/join/{slug}" }` AND in `AndroidManifest.xml` `<intent-filter android:autoVerify="true">` for `ilwir.app`, `ilwirsports.app`. Ship `/.well-known/assetlinks.json` on the web side (already exists).

**Full route list** — mirror these from the web app:

- Auth/Onboarding: Login, OAuthCallback, ForgotPassword, ResetPassword, Onboarding, Verify(tier)
- Sessions: New, Detail, Host, Chat, Info, Recap, Scan, Settings, Checkin, Qr, PublicSlug, Map, Mine, Join, Invite
- Clubs: Browse, Detail, Room, New
- Tournaments: List, New, Detail, Match
- Deen: Index, Rewards, Achievements
- Social: User(handle), Ref(handle), Gallery, Album, Elite, Guidelines, MyReports
- Store: Catalog, Product, Cart, Checkout, CheckoutSuccess, Orders
- Settings: full tree (account/+edit/+change-password/+connections/+sessions, sports, privacy/+blocked/+invites/+online/+visibility, barakah, data/+export/+delete, notifications, support/+faq/+contact)
- Admin: Index, Login, Analytics, Funnel, Perf, Errors, EmailHealth, Payments(+Health), Orders, Shipping, Sponsors, Store(+Analytics/+Audit/+Collections/+Homepage/+Products/+Versions/+Preview/*), Reports, Support, Roles, Features, Announcements, InviteTokens(+Analytics/+Token), Mvp, Qr, Pwa

### 5. DATA LAYER

- `core:data:SupabaseClientProvider` builds a singleton `SupabaseClient` with `Auth`, `Postgrest`, `Realtime`, `Storage`. Anon key + URL injected from `BuildConfig` per flavor.
- **NEVER** hold service-role key on device. Admin calls go through web-side server functions.
- **Auth-attacher equivalent**: a Ktor plugin reads `supabase.auth.currentSessionOrNull()?.accessToken` and sets `Authorization: Bearer` on every outbound call to your TanStack server functions endpoint (`https://ilwirsports.app/api/...`).
- **Repositories** expose `Flow<Result<T>>`. ViewModels expose `StateFlow<UiState>` with sealed `Loading | Success | Error | Empty`.
- **Realtime**: a single `RealtimeChannelManager` keyed by `(table, filter)` ref-counted across observers; `DisposableEffect` releases on leave. Subscribe to: `session_participants`, `session_messages`, `chat_messages`, `notifications`, `tournament_matches`.
- **Offline cache**: Room DAOs for sessions list, chat threads, profile. Use `NetworkBoundResource` pattern.

### 6. DATABASE (already exists in Lovable Cloud)

The Android app consumes the same Supabase project as the web app. Tables, RLS, RPCs, and triggers are already in place — DO NOT recreate them. Generate Kotlin models with `kotlinx.serialization` mirroring:

`profiles, user_roles, user_sport_prefs, sessions, session_participants, session_messages, session_invites, session_payments, session_recaps, session_views, chat_threads, chat_members, chat_messages, clubs, club_members, club_invites, club_sessions, tournaments, tournament_participants, tournament_matches, tournament_scores, prayer_logs, dua_bookmarks, weekly_plans, quran_daily, hadith_daily, user_follows, referrals, galleries, gallery_photos, store_products, store_collections, store_orders, store_order_items, store_shipments, store_refunds, store_homepage_config, xp_events, achievements, user_achievements, weekly_missions, notifications, notification_prefs, push_subscriptions, email_queue, email_suppressions, email_broadcasts, announcements, feature_flags, error_reports, audit_log, support_tickets, import_jobs`

Call RPC `award_xp(user_id, kind, points, ref)` for any XP event.

### 7. STABILITY RULES (THE NO-EGO LAW)

1. **Optimistic auth guard** — gate the bottom-nav graph on a cold `SessionStatus` snapshot from DataStore; redirect to Login only when `gotrue` confirms no session AND no cached snapshot exists.
2. **State restoration** — every ViewModel uses `SavedStateHandle`; nav `saveState/restoreState` true.
3. **Lifecycle-aware collection** — `collectAsStateWithLifecycle()` only.
4. **Realtime cleanup** — every `LaunchedEffect`/`DisposableEffect` that opens a channel disposes it. No leaked listeners.
5. **Skeleton → success → error → retry** lifecycle on every async surface.
6. **Splash ≤600ms** using `androidx.core:core-splashscreen` with `setKeepOnScreenCondition`.
7. **No dead taps, no stale overlays, no navigation locks, no map rerender storms.**
8. **Validation at API boundary** — kotlinx-serialization strict mode; reject unknown enums into a fallback.
9. **Crashlytics + ANR watchdog** in `prod` only.

### 8. INTEGRATIONS

- **Lovable AI Gateway** for AI features (call from web server fn, not from device).
- **HitPay** payment flow: launch Custom Tab → `ilwir://payment/return?ref=…` deep link → poll `session_payments` row until `paid` or `failed`. Webhook server-side is source of truth.
- **FCM**: store token in `push_subscriptions`. Implement `FirebaseMessagingService` with channel-per-category (sessions, chats, deen, marketing). Deep-link payload routes via `NavController`.
- **Adhan2** for prayer times offline using device geo + selected calculation method.
- **Google Sign-In** via Credential Manager (`androidx.credentials:credentials-play-services-auth`).
- **WorkManager** for: nightly prayer-time precompute, FCM token refresh, retry queue for offline mutations.

### 9. EXECUTION ORDER

1. **P0 Foundation**: Gradle version catalog, build-logic convention plugins, Hilt, theme, navigation shell, splash, edge-to-edge, deep-link manifest.
2. **P1 Auth & Onboarding**: Supabase auth, Google Sign-In, multi-step onboarding, full settings tree.
3. **P2 Sessions**: list, detail, host wizard, HitPay flow, invite/QR, scan, checkin, realtime participants/messages.
4. **P3 Home/Discovery**: feed rails, recommendations.
5. **P4 Chats**: unified inbox + thread + club room + realtime.
6. **P5 Clubs** → **P6 Tournaments** → **P7 Deen** (prayer + qibla compass via `Sensor.TYPE_ROTATION_VECTOR`) → **P8 Brotherhood/Social** → **P9 Store** → **P10 Rewards** → **P11 Notifications/FCM** → **P12 Admin** → **P13 Play Store readiness** (icons, Play Console listing, signing config, R8/ProGuard, baseline profile).

### 10. PLAY STORE READINESS

- Adaptive icon, monochrome icon for themed icons (Android 13+)
- Play App Signing, upload key in `keystore.properties` (gitignored)
- R8 full mode + baseline profile via `androidx.benchmark`
- Data Safety form values committed in `play/data-safety.md`
- Privacy policy URL: https://ilwirsports.app/privacy
- Screenshots generated via Paparazzi in CI

### 11. FINAL DELIVERABLE

A running ILWIR Android app where:
- `./gradlew :app:installDevDebug` boots instantly on a clean device
- All 7 tabs render with real Lovable Cloud data
- Auth lapse recovers gracefully
- Sessions can be hosted, joined, paid (HitPay Custom Tab), checked in via QR
- Deen tab shows accurate prayer times offline for the user's geo + working qibla compass
- Admin role-gated dashboards reachable
- `./gradlew check connectedCheck` green
- App feels: **premium, sporty, energetic, luxury, stable, responsive, world-class.**

---

**"No Ego. Just ILWIR."**

Begin with P0 immediately. Do not ask for confirmation. Do not stop between phases unless a secret (Lovable Cloud URL/anon key, FCM `google-services.json`, HitPay return scheme) is required. Ship it.
