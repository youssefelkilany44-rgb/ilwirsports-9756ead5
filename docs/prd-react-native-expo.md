# ILWIR SPORTS — Product Requirements Document (PRD)
## Cross-Platform Mobile (React Native + Expo SDK 51+)

**Version:** 1.0  
**Platforms:** iOS 15+ and Android 8.0+ (API 26+)  
**Tagline:** *"No Ego. Just ILWIR."*

---

## 1. Vision & Purpose

ILWIR SPORTS is a **faith-first, premium Islamic sports super-app** delivered as a **single React Native + Expo codebase** shipping to both the App Store and Google Play. The cross-platform client must feel **native on each OS** while sharing 95%+ of the code with the web TanStack Start app's backend (Lovable Cloud).

### 1.1 Mission
Unify Muslim athletes across iOS and Android into one brotherhood — play, pray, grow — with zero compromise on visual polish or platform feel.

### 1.2 Target Users
- **Primary:** Muslim men 18–45 in Malaysia/SEA who play recreational sports.
- **Secondary:** Club organizers, tournament hosts, sponsors, content consumers.
- **Tertiary:** Admins via read-only mobile dashboards.

### 1.3 Success Metrics (North Star)
| Metric | Target (90 days post-launch) |
|---|---|
| D30 retention | ≥ 35% |
| Sessions hosted / WAU | ≥ 0.4 |
| Prayer logs / WAU | ≥ 8 |
| Crash-free sessions | ≥ 99.5% (both OS) |
| iOS cold start | < 2.0s on iPhone 12 |
| Android cold start | < 2.2s on Pixel 6 |
| OTA adoption (EAS Update) | ≥ 90% within 7 days |
| App Store / Play rating | ≥ 4.5 |

---

## 2. Scope (v1.0)

### 2.1 In-Scope (MVP — must ship)
Feature parity with the web app's mobile-relevant surface:
- **Auth:** Email/password + Google Sign-In (`expo-auth-session` PKCE) + Apple Sign-In (iOS), email verification, password reset.
- **Onboarding:** Multi-step (sports, geo, notifications, adhan method).
- **Sessions:** Browse, host, join, pay (HitPay via in-app browser), QR check-in, scan (`expo-camera`), chat, recap, map (`react-native-maps`).
- **Chats:** Inbox, threads, club rooms, realtime.
- **Clubs:** Browse, create, detail, room.
- **Tournaments:** List, create, detail, match scoring.
- **Deen:** Prayer times (`adhan-js`), Qibla (`expo-sensors`), daily Quran/Hadith, duas, weekly plan.
- **Store:** Catalog, product, cart, checkout (HitPay), orders.
- **Rewards:** XP, achievements, missions.
- **Profile:** Editor, public profile, referrals, gallery.
- **Settings:** Full tree.
- **Notifications:** `expo-notifications` (FCM on Android, APNs on iOS).
- **Deep links:** Universal Links (iOS) + App Links (Android) for `ilwir.app/join/{slug}`, `/invite/{code}`, payment return.
- **Admin:** Role-gated read-only dashboards.

### 2.2 Out-of-Scope (v1.0)
- Live video streaming.
- In-app AI coach (proxy to web server fns only).
- iPad / tablet adaptive layouts beyond auto-resize.
- Wearable companion apps.
- Offline-first writes (read cache only).

---

## 3. Functional Requirements

### 3.1 Authentication
| ID | Requirement |
|---|---|
| AUTH-1 | Email/password sign-up with mandatory email verification. |
| AUTH-2 | Google Sign-In via `expo-auth-session` (PKCE). |
| AUTH-3 | Apple Sign-In on iOS (required by App Store guideline 4.8). |
| AUTH-4 | Forgot/reset password via Universal Link → `/reset-password`. |
| AUTH-5 | Session persisted via `expo-secure-store` (NOT AsyncStorage for tokens). |
| AUTH-6 | NO anonymous, NO auto-confirm. |
| AUTH-7 | Sign-out clears SecureStore + unregisters push token. |

### 3.2 Sessions (core pillar)
| ID | Requirement |
|---|---|
| SES-1 | List view with filters; Flash-List virtualization; skeleton → success → empty/error. |
| SES-2 | Detail with realtime participants + dynamic CTA. |
| SES-3 | Host wizard (6 steps, draft auto-saved to SecureStore). |
| SES-4 | HitPay: `expo-web-browser` → `ilwir://payment/return` → poll `session_payments`. |
| SES-5 | QR display + scan via `expo-camera`. |
| SES-6 | Realtime cleanup on unmount via `useEffect` return. |
| SES-7 | Map via `react-native-maps` (Google on Android, Apple on iOS). |
| SES-8 | Recap with photo upload via `expo-image-picker` + Supabase Storage. |
| SES-9 | Share via `expo-sharing` (WhatsApp deep link). |

### 3.3 Deen (faith pillar)
| ID | Requirement |
|---|---|
| DEEN-1 | Prayer times via `adhan-js` offline. |
| DEEN-2 | Qibla compass via `expo-sensors` Magnetometer + Location heading. |
| DEEN-3 | Daily Quran + Hadith cards. |
| DEEN-4 | Dua library with categories, search, bookmarks. |
| DEEN-5 | Weekly plan tracker. |
| DEEN-6 | Prayer notifications via `expo-notifications` scheduled locally (nightly recompute). |

### 3.4 Store
| ID | Requirement |
|---|---|
| STORE-1 | Catalog with collections, search, filters. |
| STORE-2 | Product detail with variants. |
| STORE-3 | Cart server-backed. |
| STORE-4 | Checkout via HitPay in-app browser. |
| STORE-5 | Orders list + timeline. |
| STORE-6 | **iOS guideline:** physical goods only — no digital goods through HitPay (would violate Apple IAP rules). |

### 3.5 Notifications
| ID | Requirement |
|---|---|
| NOTIF-1 | Push token registered on sign-in (FCM Android, APNs iOS) → `push_subscriptions`. |
| NOTIF-2 | Categories: Sessions, Chats, Deen, Marketing — toggleable. |
| NOTIF-3 | Deep-link payload routes via Expo Router. |
| NOTIF-4 | In-app inbox. |
| NOTIF-5 | iOS: request permission contextually after onboarding, not on launch. |

### 3.6 Admin (role-gated)
Read-only dashboards mirroring web; same `has_role` RPC.

---

## 4. Non-Functional Requirements

| Category | Requirement |
|---|---|
| **Performance** | iOS cold start < 2.0s, Android < 2.2s; 60fps on Flash-List; bundle < 35MB |
| **Stability** | Crash-free ≥ 99.5% on each OS; zero JS bridge starvation |
| **Accessibility** | VoiceOver / TalkBack labels; min tap 44pt (iOS) / 48dp (Android); Dynamic Type support |
| **Localization** | English v1.0; BM + Arabic strings stubbed for v1.1; RTL-ready layout |
| **Security** | Tokens in `expo-secure-store`; certificate pinning to `*.supabase.co`; no service-role key on device |
| **Privacy** | App Store Privacy + Play Data Safety completed; PDPA/GDPR delete + export |
| **Battery** | < 2% drain/hour active |
| **Network** | 3G-tolerant; graceful offline reads |
| **OTA Updates** | EAS Update for JS-only changes; native builds via EAS Build |

---

## 5. Design Principles

1. **AMOLED Luxury** — true black, deep surfaces, energetic accents.
2. **Native Feel Per OS** — iOS uses haptics + sheet gestures; Android uses Material ripples + back gesture.
3. **NativeWind v4** — same token system as web, via Tailwind classes.
4. **Reanimated v3 + Moti** — spring motion everywhere, skeletons over spinners.
5. **Per-tab accent** — Sessions=orange, Deen=emerald, Store=gold, etc.
6. **Premium components** — `PremiumSheet` (`@gorhom/bottom-sheet`), `PremiumCard`, `PremiumButton` with `expo-haptics`.

---

## 6. Integrations

| Service | Purpose | Mechanism |
|---|---|---|
| Lovable Cloud (Supabase) | Backend | `@supabase/supabase-js` v2 |
| HitPay | Payments | `expo-web-browser` + deep-link return |
| Expo Notifications | Push | FCM / APNs unified |
| react-native-maps | Maps | Google (Android) + Apple (iOS) |
| expo-auth-session | OAuth | PKCE for Google |
| expo-apple-authentication | Apple Sign-In | iOS only |
| adhan-js | Prayer times | On-device |
| Lovable AI Gateway | AI features | Proxied via web server fn |

---

## 7. Release Plan

| Milestone | Scope | Channel |
|---|---|---|
| **Alpha (Wk 4)** | P0–P2 | TestFlight internal + Play internal |
| **Beta (Wk 8)** | P3–P9 | TestFlight external (500) + Play closed (500) |
| **RC (Wk 11)** | P10–P12 + perf | Play open (5k) + TestFlight wide |
| **GA (Wk 13)** | P13 | App Store + Play production |

---

## 8. Risks & Mitigations

| Risk | Severity | Mitigation |
|---|---|---|
| Apple rejection — payments | **Critical** | HitPay only for physical goods/event tickets, NOT digital; clear in App Review notes |
| Apple rejection — missing Apple Sign-In | High | Implement `expo-apple-authentication` from P1 |
| EAS Update breaking native incompatibility | High | Pin runtime version per release channel |
| Reanimated worklet crashes | Medium | Pin Reanimated v3.x; CI test on physical device matrix |
| iOS push permission denial | Medium | Contextual prompt + soft re-ask after key event |
| Bundle size > 50MB | Medium | Hermes + asset compression + lazy-load heavy screens |
| `react-native-maps` perf with many markers | Medium | Cluster via `react-native-map-clustering` |
| Universal Link verification (apple-app-site-association) | High | Ship + verify before submit |

---

## 9. Acceptance Criteria

- [ ] `eas build --profile production` produces signed IPA + AAB.
- [ ] All 7 tabs render live data on iOS 15+ and Android 8+.
- [ ] Session host → pay → check-in works on both OS.
- [ ] Prayer times accurate within ±1 min vs Muslim Pro (5 cities).
- [ ] Qibla within ±5°.
- [ ] HitPay completes and reflects in app within 10s.
- [ ] OTA update via `eas update` reaches device on next launch.
- [ ] App Store Connect: 0 metadata rejections; Play Console pre-launch: 0 critical.
- [ ] Crash-free ≥ 99.5% over 7-day beta on both stores.
- [ ] App feels: **premium, sporty, luxury, stable, world-class — and native on each platform.**

---

**"No Ego. Just ILWIR."**
