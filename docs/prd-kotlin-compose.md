# ILWIR SPORTS — Product Requirements Document (PRD)
## Android Native (Kotlin + Jetpack Compose)

**Version:** 1.0  
**Platform:** Android (minSdk 26, targetSdk 35)  
**Tagline:** *"No Ego. Just ILWIR."*

---

## 1. Vision & Purpose

ILWIR SPORTS is a **faith-first, premium Islamic sports super-app** that unifies sports sessions, brotherhood, prayer, and commerce in one AMOLED-luxury Android experience. The native Android client must feel **mainstream-grade**: as polished as Nike Run Club, as spiritual as Muslim Pro, as social as Strava.

### 1.1 Mission
Empower Muslim athletes to play, pray, and grow together — without ego, without friction, without compromise on faith.

### 1.2 Target Users
- **Primary:** Muslim men 18–45 in Malaysia/SEA who play recreational sports (football, futsal, padel, basketball, badminton, cycling, running).
- **Secondary:** Club organizers, tournament hosts, sponsors, and Islamic content consumers.
- **Tertiary:** Admins and moderators managing the platform.

### 1.3 Success Metrics (North Star)
| Metric | Target (90 days post-launch) |
|---|---|
| D30 retention | ≥ 35% |
| Sessions hosted / WAU | ≥ 0.4 |
| Prayer logs / WAU | ≥ 8 |
| Crash-free sessions | ≥ 99.7% |
| Cold-start to interactive | < 1.5s on Pixel 6 |
| Play Store rating | ≥ 4.6 |

---

## 2. Scope (Android v1.0)

### 2.1 In-Scope (MVP — must ship)
- **Auth:** Email/password + Google Sign-In (Credential Manager), email verification, password reset.
- **Onboarding:** Multi-step with sports prefs, geo, notification permission, Adhan setup.
- **Sessions pillar:** Browse, host, join, pay (HitPay), QR check-in, scan, chat, recap, map.
- **Chats pillar:** Unified inbox, DM threads, club rooms, realtime.
- **Clubs pillar:** Browse, create, detail, club room.
- **Tournaments:** List, create, detail, match score entry.
- **Deen pillar:** Prayer times (offline), Qibla compass, daily Quran/Hadith, dua bookmarks, weekly plan.
- **Store pillar:** Catalog, product, cart, checkout (HitPay), orders.
- **Rewards:** XP feed, achievements.
- **Profile:** Own profile editor, public `u/{handle}`, referrals.
- **Settings:** Full tree (account, sports, privacy, barakah, data, notifications, support).
- **Notifications:** FCM push + in-app inbox.
- **Deep links:** `ilwir.app/join/{slug}`, `ilwir.app/invite/{code}`, payment return.
- **Admin (role-gated):** Read-only dashboards for analytics, orders, payments, reports, support.

### 2.2 Out-of-Scope (v1.0)
- Live video streaming of sessions.
- In-app AI coach (delegated to web server functions).
- Wearable (Wear OS) companion app.
- Tablet-optimized layouts (phone-first; tablet renders gracefully but not optimized).
- Offline-first writes for sessions/chats (read cache only).

---

## 3. Functional Requirements

### 3.1 Authentication
| ID | Requirement |
|---|---|
| AUTH-1 | Email/password sign-up with mandatory email verification before sign-in. |
| AUTH-2 | Google Sign-In via Credential Manager API; one-tap on devices with Google account. |
| AUTH-3 | Forgot/reset password via emailed magic link → deep link to `/reset-password`. |
| AUTH-4 | Session persists across app kills via DataStore-cached snapshot; "auth lapse" recovery silently re-hydrates. |
| AUTH-5 | NO anonymous sign-in, NO auto-confirm. |
| AUTH-6 | Sign-out clears all caches, FCM token unregistered. |

### 3.2 Sessions (core pillar)
| ID | Requirement |
|---|---|
| SES-1 | List view: filterable by sport, distance, date, gender, play-format. Skeleton → success → empty/error states. |
| SES-2 | Detail view: hero, host, participants (realtime), CTA (Join/Pay/Check-in/Host), info, chat, recap. |
| SES-3 | Host wizard: 6-step (sport → format → venue → datetime → pricing → review). Draft auto-saved. |
| SES-4 | HitPay payment: launch Chrome Custom Tab → `ilwir://payment/return` → poll `session_payments` until paid/failed. Webhook is source of truth. |
| SES-5 | QR check-in: host scans participant QR via ZXing camera; participant displays rotating QR. |
| SES-6 | Realtime: participants list + chat update via Supabase Realtime; lifecycle-safe disposal. |
| SES-7 | Map view: osmdroid with clustered pins; tap → bottom sheet preview. |
| SES-8 | Recap: post-session photos, XP awarded, MVP vote. |
| SES-9 | Invite via QR / shareable slug / WhatsApp share intent. |

### 3.3 Deen (faith pillar)
| ID | Requirement |
|---|---|
| DEEN-1 | Prayer times computed **offline** via `adhan2` using device geo + selected calculation method. |
| DEEN-2 | Qibla compass via `Sensor.TYPE_ROTATION_VECTOR` with calibration prompt. |
| DEEN-3 | Daily Quran ayah + Hadith card; bookmark to favorites. |
| DEEN-4 | Dua library with categories, search, bookmarks. |
| DEEN-5 | Weekly spiritual plan: 5 prayers/day tracker, Quran pages, fasting days. |
| DEEN-6 | Prayer notifications via WorkManager pre-computed schedule (no server push needed). |

### 3.4 Store
| ID | Requirement |
|---|---|
| STORE-1 | Catalog browse with collections, search, filters. |
| STORE-2 | Product detail with variant picker (size/color), stock indicator. |
| STORE-3 | Cart persisted server-side via `cart_items`. |
| STORE-4 | Checkout: address, shipping rate (MY default), HitPay payment. |
| STORE-5 | Orders list + detail with status timeline. |

### 3.5 Notifications
| ID | Requirement |
|---|---|
| NOTIF-1 | FCM token registered to `push_subscriptions` on sign-in. |
| NOTIF-2 | Channels: Sessions, Chats, Deen, Marketing — user-toggleable. |
| NOTIF-3 | Deep-link payload routes to correct destination via NavController. |
| NOTIF-4 | In-app inbox mirrors `notifications` table. |

### 3.6 Admin (role-gated, `has_role(user, 'admin')`)
Read-only dashboards: analytics, funnel, perf, errors, email health, payments, orders, shipping, sponsors, store admin, reports, support, roles, features, announcements, invite tokens, MVP, QR, PWA telemetry.

---

## 4. Non-Functional Requirements

| Category | Requirement |
|---|---|
| **Performance** | Cold start < 1.5s (Pixel 6), TTI < 2.5s; 60fps scrolling on all lists; baseline profile shipped. |
| **Stability** | Crash-free ≥ 99.7%; ANR rate < 0.5%; no leaked realtime channels. |
| **Accessibility** | TalkBack labels on all interactive elements; min tap target 48dp; dynamic font scale up to 200%. |
| **Localization** | English v1.0; Bahasa Melayu + Arabic strings stubbed for v1.1. |
| **Security** | No service-role key on device; certificate pinning to `*.supabase.co`; encrypted DataStore for tokens. |
| **Privacy** | Data Safety form complete; GDPR/PDPA delete + export flows wired to backend. |
| **Battery** | < 2% drain/hour active; background WorkManager batches batched. |
| **Network** | Works on 3G; graceful offline (cached reads, queued writes for chat only in v1.1). |

---

## 5. Design Principles

1. **AMOLED Luxury:** True black `#000000`, deep surfaces, energetic per-tab accent gradients.
2. **No Generic AI Look:** Custom display font (Sora) + Inter body; no Material defaults.
3. **Motion = Confidence:** Spring `damping=0.8, stiffness=380` everywhere; skeletons over spinners.
4. **Edge-to-Edge:** Transparent system bars, `WindowInsets` respected.
5. **Premium Components:** `PremiumSheet`, `PremiumCard`, `PremiumButton` with haptics.
6. **Per-Tab Identity:** Each pillar has its own accent (Sessions=orange, Deen=emerald, Store=gold, etc.).

---

## 6. Integrations

| Service | Purpose | Mechanism |
|---|---|---|
| Lovable Cloud (Supabase) | Backend, auth, realtime, storage | `supabase-kt` SDK |
| HitPay | Payments | Custom Tab + deep-link return + server webhook |
| FCM | Push notifications | Firebase SDK |
| OpenStreetMap | Maps | `osmdroid-compose` (no API key) |
| Google Sign-In | Auth | Credential Manager |
| Lovable AI Gateway | AI features (proxied) | Call web server fn |
| Adhan2 | Prayer times | On-device |

---

## 7. Release Plan

| Milestone | Scope | Channel |
|---|---|---|
| **Alpha (Week 4)** | P0–P2 (Foundation, Auth, Sessions) | Internal testing track |
| **Beta (Week 8)** | P3–P9 (Home, Chats, Clubs, Tournaments, Deen, Store) | Closed testing (500 users) |
| **RC (Week 11)** | P10–P12 (Rewards, Notifications, Admin) + perf pass | Open testing (5k) |
| **GA (Week 13)** | P13 (Play Store readiness) | Production |

---

## 8. Risks & Mitigations

| Risk | Severity | Mitigation |
|---|---|---|
| HitPay deep-link race | High | Server webhook is source of truth; client polls with 30s timeout. |
| Realtime channel leaks → battery drain | High | `RealtimeChannelManager` with ref-counting + `DisposableEffect`. |
| Qibla compass inaccuracy on cheap devices | Medium | Calibration UI + accuracy badge; fallback to manual heading. |
| FCM delivery on Chinese OEMs (Xiaomi/Huawei) | Medium | Foreground service for session-start reminders. |
| Play Store rejection (Data Safety) | High | Pre-fill Data Safety from `play/data-safety.md` reviewed before submit. |
| `supabase-kt` realtime stability | Medium | Wrap with retry + backoff; fallback to polling on 3 consecutive failures. |

---

## 9. Acceptance Criteria (Definition of Done)

- [ ] `./gradlew :app:installProdRelease` boots in < 1.5s on Pixel 6.
- [ ] All 7 bottom-nav tabs render live data from Lovable Cloud.
- [ ] Session host → pay → check-in flow works end-to-end on a real device.
- [ ] Prayer times accurate within ±1 minute vs Muslim Pro for 5 test cities.
- [ ] Qibla compass within ±5° of true bearing.
- [ ] HitPay payment completes and reflects in app within 10s of webhook.
- [ ] `./gradlew check connectedCheck` green; Maestro e2e green.
- [ ] Crash-free ≥ 99.5% over 7-day beta.
- [ ] Play Store pre-launch report: 0 critical issues.
- [ ] App feels: **premium, sporty, energetic, luxury, stable, responsive, world-class.**

---

**"No Ego. Just ILWIR."**
