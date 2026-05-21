# ILWIR SPORTS — Product Implementation Plan
## Cross-Platform Mobile (React Native + Expo SDK 51+)

**Companion to:** `prd-react-native-expo.md` and `instant-generation-prompt-react-native-expo.md`  
**Duration:** 13 weeks  
**Team assumption:** 2 RN engineers (1 iOS-leaning, 1 Android-leaning) + 1 designer + 1 QA + shared backend.

---

## 1. High-Level Roadmap

```
Week  1  2  3  4  5  6  7  8  9 10 11 12 13
      P0 P1 P2 P3 P4 P5 P6 P7 P8 P9 P10 P11–12 P13
      └──Alpha────┘ └────Beta─────┘ └─RC─┘ GA
                    TestFlight + Play Closed
```

---

## 2. Phase-by-Phase Breakdown

### P0 — Foundation (Week 1)
**Goal:** Expo app boots on both stores' internal channels with theme + nav + deep links.

| Task | Deliverable |
|---|---|
| `npx create-expo-app` (TypeScript, Expo Router v3) | Repo scaffold |
| EAS init + 3 profiles (`development`, `preview`, `production`) | `eas.json` |
| `app.config.ts` per-env (bundle IDs, schemes, plist/manifest) | Dev/staging/prod variants |
| NativeWind v4 + design tokens (mirror web `src/styles.css`) | `tailwind.config.js`, `global.css` |
| Reanimated v3 + Moti + `react-native-gesture-handler` wired | Babel + plugin config |
| Expo Router file structure (`app/(tabs)/_layout.tsx`) | 7 tab stubs |
| Splash screen + adaptive icon (Expo splash API) | `expo-splash-screen` |
| Universal Links + App Links (assetlinks.json + AASA verified) | iOS + Android deep links opening app |
| Supabase client (`@supabase/supabase-js`) singleton w/ SecureStore adapter | `lib/supabase.ts` |
| GitHub Actions: lint, typecheck, EAS preview build on PR | CI green |

**Exit:** Internal TestFlight + Play Internal builds installable from CI.

---

### P1 — Auth & Onboarding (Week 2)

| Task | Deliverable |
|---|---|
| `feature/auth` — Login, Forgot, Reset screens (Expo Router) | Working flows |
| Google Sign-In via `expo-auth-session` (PKCE) | One-tap on both OS |
| **Apple Sign-In** via `expo-apple-authentication` (iOS only) | Required for App Store |
| Email verification gate + resend | UI + Supabase `verifyOtp` |
| `AuthProvider` w/ SecureStore-cached session snapshot | `contexts/auth.tsx` |
| Onboarding stack (welcome → sports → geo → notifications → adhan) | 5 screens |
| Settings route tree skeleton (all routes navigable) | 30+ stub screens |

**Exit:** Fresh user signs up → verifies → onboards on both iOS and Android.

---

### P2 — Sessions (Week 3) — **biggest phase**

| Task | Deliverable |
|---|---|
| Sessions list with Flash-List + filters + skeleton | `app/(tabs)/sessions/index.tsx` |
| Session detail (realtime participants + dynamic CTA) | Realtime via `supabase.channel()` w/ cleanup |
| Host wizard (6 steps, SecureStore-persisted draft) | State machine |
| HitPay: `expo-web-browser.openAuthSessionAsync` → `ilwir://payment/return` → poll | `lib/payments.ts` |
| QR display (`react-native-qrcode-svg`) + scan (`expo-camera`) | Two screens |
| Session chat (realtime, optimistic send w/ rollback) | `SessionChatScreen` |
| Map (`react-native-maps` + clustering) | Platform-specific provider |
| Recap (photo upload via `expo-image-picker` → Supabase Storage) | `RecapScreen` |
| Invite share via `expo-sharing` (WhatsApp scheme) | Share sheet |

**Exit:** Real end-to-end test session on both OS by internal team.

---

### P3 — Home / Discovery (Week 4)
- Discovery feed rails (`FlashList` horizontal)
- Personal motivation card
- Sponsor dock
- Pull-to-refresh + staggered skeleton

**Alpha → TestFlight internal + Play Internal.**

---

### P4 — Chats (Week 5)
- Inbox (sorted by last message)
- Thread w/ realtime, typing, read receipts
- Composer w/ Reanimated keyboard avoidance
- Push deep-link → thread

---

### P5 — Clubs (Week 6)
- Browse + debounced search
- Detail, members, sessions, room
- Create wizard
- Club room (group chat)

---

### P6 — Tournaments (Week 7)
- List + create
- Detail with bracket / round-robin
- Match scoring (realtime)

---

### P7 — Deen (Week 8) — **spiritually critical**

| Task | Deliverable |
|---|---|
| `adhan-js` integration + 7 method picker | `lib/prayer.ts` |
| Today + 7-day prayer screen | `DeenIndex` |
| Qibla compass via `expo-sensors` Magnetometer + Location heading | `QiblaCompass.tsx` |
| Daily Quran + Hadith cards | `DailyCards.tsx` |
| Dua library + bookmarks | `DuaScreen` |
| Weekly plan tracker | `WeeklyPlanScreen` |
| Local prayer notifications via `expo-notifications` (nightly schedule) | `usePrayerNotificationScheduler` |

**Beta → TestFlight external (500) + Play Closed (500).**

---

### P8 — Brotherhood / Social (Week 9)
- Public profile `u/{handle}`
- Follow / referral / gallery / elite badge
- Galleries via `expo-image` + Reanimated transitions

---

### P9 — Store (Week 10)
- Catalog + collections + product detail
- Cart server-backed
- Checkout: address + shipping + HitPay
- Orders timeline
- **iOS:** clearly classify as physical goods to avoid IAP rule

---

### P10 — Rewards (Week 11, first half)
- XP feed + level progress
- Achievements + share via `expo-sharing`
- Weekly missions

### P11 — Notifications (Week 11, second half)
- Push token registration (Expo Push → FCM/APNs proxy or direct)
- Channels + categories + toggles
- Contextual permission prompt (post-onboarding, not on launch)
- In-app inbox

**RC → Play Open (5k) + wider TestFlight.**

---

### P12 — Admin (Week 12, first half)
- Role gate via `has_role` RPC
- Read-only dashboards (analytics, payments, orders, reports, support)

### P13 — Store Readiness (Week 12, second half + Week 13)

| Task | Deliverable |
|---|---|
| App Store Connect listing (screenshots iPhone 6.7" + 5.5", iPad opt) | Listing complete |
| Play Console listing (phone + 7" + 10" + feature graphic) | Listing complete |
| App Privacy (App Store) + Data Safety (Play) | Both complete |
| Privacy policy + ToS URLs | Verified live |
| EAS Submit setup (`eas submit -p ios`, `eas submit -p android`) | Submission scripts |
| ATT (App Tracking Transparency) prompt if any analytics SDK | iOS compliance |
| Hermes enabled, ProGuard rules tuned for Android | Bundle < 35MB |
| Sentry + Crashlytics wired (prod only) | Observability live |
| EAS Update channels: `production`, `staging` | OTA pipeline tested |
| App Review notes (HitPay = physical goods only; demo account) | Reduces rejection risk |

**GA → App Store + Play production.**

---

## 3. Cross-Cutting Workstreams

### 3.1 Testing
- **Unit (Jest + React Native Testing Library):** Hooks, reducers, utils. 70% coverage on `lib/` and `features/*/hooks`.
- **Component (RNTL):** Critical screens.
- **e2e (Maestro):** Auth, Host Session, Pay, Check-in, Buy Product — runs on real device via EAS workflows.
- **Manual QA:** Per-phase checklist; device matrix = iPhone 12, iPhone 15 Pro, Pixel 6, Galaxy A14.

### 3.2 Observability
- Sentry (JS errors + native crashes via `sentry-expo`)
- Crashlytics for Android native
- Custom `analytics` wrapper — no-op in dev
- Reanimated worklet error boundary

### 3.3 Design QA
End of each phase: designer reviews on iPhone 12, iPhone 15 Pro, Pixel 6, Galaxy A14. AMOLED black, per-tab accents, haptics on iOS, ripples on Android verified.

### 3.4 OTA Strategy
- **JS-only changes:** EAS Update on `production` channel — < 5 min to rollout.
- **Native dep changes:** Full EAS Build + store resubmit (~1–3 day Apple review).
- **Runtime version** bumped on every native change so old binaries don't pull incompatible JS.

### 3.5 Backend Coordination
Backend (Lovable Cloud) is already live. RN team consumes the same schema as the web client. New columns / RPCs go through the web team. Document contracts in `lib/api/contracts.ts`.

---

## 4. Risk Register

| Risk | Owner | Mitigation Phase |
|---|---|---|
| Apple rejection (Apple Sign-In missing) | Eng iOS | P1 — ship with `expo-apple-authentication` |
| Apple rejection (digital goods via HitPay) | Eng iOS + PM | P9 — classify SKUs as physical only; App Review notes |
| EAS Update / native version drift | Eng A | P0 — pin runtime version policy |
| Reanimated v3 worklet crashes | Eng B | P0 — device matrix CI |
| Push permission denial | Eng A | P11 — contextual prompt + soft re-ask |
| Bundle size creep | Eng B | P13 — Hermes + asset audit |
| Map perf w/ many markers | Eng B | P2 — clustering library |
| Universal Link verification fails | Eng A | P0 — verify AASA + assetlinks before any beta |

---

## 5. Definition of Done (per phase)

1. ✅ All features implemented and merged to `main`
2. ✅ Tests added, CI green (lint, typecheck, unit)
3. ✅ Designer sign-off on iPhone 12 + Pixel 6 (minimum)
4. ✅ QA checklist passed on both OS
5. ✅ No regressions in earlier phases (Maestro smoke)
6. ✅ EAS preview build deployed and tested by team
7. ✅ Performance budget respected (cold start, FPS)

---

## 6. Post-Launch (v1.1+) Backlog
- Bahasa Melayu + Arabic + RTL polish
- Offline-first writes (chats, session join)
- Apple Watch + Wear OS companion (heart-rate to session)
- iPad / tablet adaptive layouts
- In-app AI coach (Lovable AI Gateway proxy)
- Live session video (LiveKit RN SDK)
- Widgets (iOS WidgetKit + Android App Widgets) for next prayer time

---

**Ship cadence:** weekly internal demo, bi-weekly EAS Update on beta, monthly store release post-GA.

**"No Ego. Just ILWIR."**
