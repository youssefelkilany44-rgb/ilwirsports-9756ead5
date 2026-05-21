# ILWIR SPORTS — Product Implementation Plan
## Android Native (Kotlin + Jetpack Compose)

**Companion to:** `prd-kotlin-compose.md` and `instant-generation-prompt-kotlin-compose.md`  
**Duration:** 13 weeks (1 week per phase, P0–P13 plus buffer)  
**Team assumption:** 2 Android engineers + 1 designer + 1 QA + shared backend (Lovable Cloud already live).

---

## 1. High-Level Roadmap

```
Week  1  2  3  4  5  6  7  8  9 10 11 12 13
      P0 P1 P2 P3 P4 P5 P6 P7 P8 P9 P10 P11–12 P13
      └──Alpha────┘ └────Beta─────┘ └─RC─┘ GA
```

---

## 2. Phase-by-Phase Breakdown

### P0 — Foundation (Week 1)
**Goal:** Empty app boots, themed, deep-linkable, CI green.

| Task | Owner | Deliverable |
|---|---|---|
| Gradle version catalog + `build-logic/` convention plugins | Eng A | `libs.versions.toml`, `AndroidApplicationConventionPlugin`, `ComposeConventionPlugin`, `HiltConventionPlugin` |
| Module skeleton (`core:*`, `feature:*`) | Eng A | Empty modules wired in `settings.gradle.kts` |
| `core:designsystem` — IlwirTheme, color tokens, typography, motion specs | Eng B + Designer | `IlwirTheme.kt`, `Color.kt`, `Type.kt`, `Motion.kt` |
| Navigation shell with typed routes + bottom nav scaffold | Eng A | `MainActivity.kt`, `IlwirNavHost.kt`, 7 empty tab stubs |
| Splash (Android 12+ API) + edge-to-edge | Eng B | `SplashScreen` ≤ 600ms |
| Deep-link manifest + `assetlinks.json` verification | Eng A | App Link verification ✅ |
| Hilt setup + Supabase client provider (dev flavor) | Eng B | `@HiltAndroidApp`, `SupabaseModule` |
| CI: GitHub Actions — ktlint, detekt, lint, unit tests | Eng A | `android-ci.yml` green |

**Exit criteria:** Cold install boots to empty Home tab; deep link `ilwir.app/` opens app.

---

### P1 — Auth & Onboarding (Week 2)
**Goal:** Users can sign in, verify email, complete onboarding.

| Task | Deliverable |
|---|---|
| `feature:auth` — Login, ForgotPassword, ResetPassword screens | Compose screens + VMs |
| Google Sign-In via Credential Manager | One-tap working |
| Email verification gate + resend flow | UI + Supabase `auth.verifyOtp` |
| Auth state hoisted to app-level `AuthBoot` (cached snapshot in DataStore) | `AuthBoot.kt` w/ `StateFlow<SessionStatus>` |
| `feature:onboarding` multi-step (welcome → sports → geo → notifications → adhan method) | 5 screens |
| Settings tree skeleton (`feature:settings`) — all routes navigable | 30+ stub screens |
| Auth-attacher Ktor plugin for server-fn calls | Authorization header on every outbound |

**Exit criteria:** Fresh user can sign up → verify → onboard → land on Home with profile created.

---

### P2 — Sessions (Week 3) — **biggest single phase**
**Goal:** Full sessions pillar live, including payments.

| Task | Deliverable |
|---|---|
| Sessions list (filters, skeleton, infinite scroll) | `SessionsScreen` + VM + repo + Room cache |
| Session detail (hero, participants realtime, CTAs) | `SessionDetailScreen` + `RealtimeChannelManager` integration |
| Host wizard (6 steps, draft auto-save in DataStore) | `HostWizardScreen` + step state machine |
| HitPay flow: Custom Tab launcher → `ilwir://payment/return` deep link → poll loop | `PaymentLauncher.kt`, `PaymentPoller.kt` |
| QR generation (ZXing) + QR scan (camera permission, ZXing-Android-Embedded) | `QrScreen`, `ScanScreen` |
| Session chat (realtime messages) | `SessionChatScreen` |
| Session map (osmdroid) | `SessionsMapScreen` w/ clustering |
| Recap screen + XP award via RPC | `RecapScreen` |
| Invite via slug + WhatsApp share intent | `Intent.ACTION_SEND` |

**Exit criteria:** Internal team hosts, joins, pays, checks in for a real test session.

---

### P3 — Home / Discovery (Week 4)
**Goal:** Energetic landing feed.

- Discovery feed rails (live near you, your sports, clubs you might like)
- Personal motivation card (hook into `use-personal-motivation` server fn)
- Sponsor dock
- Pull-to-refresh + staggered skeleton

**Alpha release at end of week 4** → internal testing track.

---

### P4 — Chats (Week 5)
- Unified inbox (DMs + club rooms) sorted by last message
- Thread screen with realtime messages, typing indicator, read receipts
- Message composer with sport emoji shortcuts
- Push notification deep-link → thread

---

### P5 — Clubs (Week 6)
- Browse + search clubs (debounced)
- Club detail (members, sessions, room)
- Create club wizard
- Club room (group chat scoped to club)

---

### P6 — Tournaments (Week 7)
- Tournament list + create
- Detail with bracket / round-robin display
- Match screen with live score entry
- Realtime score updates

---

### P7 — Deen (Week 8) — **spiritually critical**
| Task | Deliverable |
|---|---|
| Adhan2 integration + 7 calculation methods picker | `PrayerTimesEngine.kt` |
| Prayer times screen (today + 7-day) | `DeenIndexScreen` |
| Qibla compass with `Sensor.TYPE_ROTATION_VECTOR` + calibration | `QiblaCompass.kt` |
| Daily Quran + Hadith card (from Supabase `quran_daily`, `hadith_daily`) | `DailyCards.kt` |
| Dua library with categories + bookmarks | `DuaScreen` |
| Weekly plan tracker | `WeeklyPlanScreen` |
| WorkManager prayer notification scheduler (nightly precompute) | `PrayerNotificationWorker.kt` |

**Beta release at end of week 8** → closed testing 500 users.

---

### P8 — Brotherhood / Social (Week 9)
- Public profile `u/{handle}` (galleries, achievements, sessions hosted)
- Follow / unfollow
- Referral flow + share card
- Galleries + albums
- Elite tier badge display

---

### P9 — Store (Week 10)
- Catalog + collections + product detail
- Cart (server-backed via `cart_items`)
- Checkout: address form + shipping rate + HitPay
- Orders list + detail timeline

---

### P10 — Rewards (Week 11, first half)
- XP feed + level progress
- Achievements grid + share
- Weekly missions

### P11 — Notifications & FCM (Week 11, second half)
- FCM token registration + channel setup
- In-app inbox bound to `notifications` table
- Per-channel toggles in settings
- Deep-link routing from notification tap

**RC release at end of week 11** → open testing 5k.

---

### P12 — Admin (Week 12, first half)
- Role gate (`has_role` RPC)
- Read-only dashboards (analytics, payments, orders, reports, support)
- Permissions test screen

### P13 — Play Store Readiness (Week 12, second half + Week 13)
| Task | Deliverable |
|---|---|
| Adaptive icon (full + monochrome) | `mipmap-anydpi-v26/ic_launcher.xml` |
| R8 full mode + baseline profile via `androidx.benchmark` | `baseline-prof.txt` |
| Play App Signing setup + `keystore.properties` | Signing config |
| Data Safety form values | `play/data-safety.md` |
| Privacy policy linked, ToS linked | URLs verified |
| Screenshots (phone + 7" + 10") generated via Paparazzi | `play/listing/` |
| Pre-launch report passes | Firebase Test Lab green |
| ProGuard rules for Supabase, Ktor, kotlinx-serialization | `proguard-rules.pro` |
| Crashlytics + Performance Monitoring (prod flavor only) | Wired |

**GA release end of week 13.**

---

## 3. Cross-Cutting Workstreams

### 3.1 Testing Pyramid
- **Unit (JUnit5 + MockK + Turbine):** Every VM, repo, use-case. Target 70% line coverage on `core:*` and `feature:*/presentation`.
- **Compose UI (createComposeRule):** Critical screens (Login, SessionDetail, HostWizard, Checkout, DeenIndex).
- **e2e (Maestro):** Happy paths for Auth, Host Session, Pay, Check-in, Buy Product.
- **Manual QA:** Per-phase test plan checklist by QA owner.

### 3.2 Observability
- Crashlytics + ANR watchdog (prod only)
- Custom `IlwirAnalytics` wrapper — no-op in dev, real in prod
- Realtime channel telemetry (count active, leaks → log warning)
- Network timing via Ktor monitoring

### 3.3 Design QA Gate
Every phase end: designer reviews on Pixel 6 + Pixel 7 Pro + a cheap device (Galaxy A14). Tokens, motion, accent per tab, AMOLED black verified.

### 3.4 Backend Coordination
Backend (Lovable Cloud) is already live. Android team **consumes** schema — never mutates. New columns or RPCs go through web team's migration tool. Document expected RPC contracts in `core:data/contracts/`.

---

## 4. Risk Register & Burn-Down

| Risk | Owner | Mitigation Phase |
|---|---|---|
| HitPay deep-link race condition | Eng A | P2 — implement poll + webhook reconciliation |
| Realtime memory leaks | Eng B | P0 — build `RealtimeChannelManager` first |
| FCM on Chinese OEMs | Eng A | P11 — foreground service fallback |
| Adhan2 timezone bugs | Eng B | P7 — 20 city test matrix |
| Play Store Data Safety rejection | Eng A + PM | P13 — pre-submission review |
| Build time blow-up | Eng A | P0 — modularize aggressively from day 1 |

---

## 5. Definition of Done (per phase)

A phase ships only when **all** are true:
1. ✅ All listed features implemented and merged to `main`
2. ✅ Unit tests added, CI green
3. ✅ Designer sign-off on Pixel 6 + cheap device
4. ✅ Manual QA checklist for the phase passed
5. ✅ No regressions in earlier phases (smoke run)
6. ✅ Internal demo recorded (Loom) and shared
7. ✅ Performance budget respected (cold start, frame drops)

---

## 6. Post-Launch (v1.1+) Backlog
- Bahasa Melayu + Arabic localization
- Offline-first writes (chats, session join)
- Wear OS companion (prayer + heart-rate to session)
- Tablet-optimized layouts
- In-app AI coach (via Lovable AI Gateway)
- Live session video (LiveKit)
- Apple Watch / iOS parity (handed to RN/iOS team)

---

**Ship cadence:** weekly internal demo, bi-weekly beta drop, monthly Play Store release post-GA.

**"No Ego. Just ILWIR."**
