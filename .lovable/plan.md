# Firebase Cloud Messaging — production rollout

Single provider across Android APK (Capacitor FCM plugin path), Android PWA, iOS Home-Screen PWA, and desktop web. Replaces the queued-only push UI with a real end-to-end pipeline. No VAPID_PRIVATE_KEY; Firebase manages the web-push subscription using the VAPID **public** key only.

## 1. Secrets & config

Stored via Lovable Cloud secrets (runtime), exposed to the client through a tiny public server route. VAPID public key shipped in source (it's already public).

| Secret | Purpose |
|---|---|
| `FIREBASE_PROJECT_ID` | server + client |
| `FIREBASE_API_KEY` | client SDK init |
| `FIREBASE_AUTH_DOMAIN` | client SDK init |
| `FIREBASE_MESSAGING_SENDER_ID` | client + SW |
| `FIREBASE_APP_ID` | client SDK init |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | server-only — OAuth2 token for FCM HTTP v1 |
| `FIREBASE_VAPID_PUBLIC_KEY` | already provided: `BCkCgOChVJcgJnJ3N41cRJZnUxpCphLW2_H887EeNLX3K2UclgZqQPuQ6qvEtrvl88rk1TQ9Jwzsjr5LDZDk_bo` |

Admin warning banner stays visible until **all** server-side secrets resolve (`/admin/notifications` reads `getFcmConfigStatus()`).

## 2. Database (one migration)

Replace the legacy `push_subscriptions` (web-push shape) with FCM-native tables.

- `fcm_tokens` — `(user_id, token unique, platform: web|android-pwa|ios-pwa|android-apk|desktop, ua, last_seen_at)`. Multiple devices per user; unique token across users (rotate on conflict).
- `notification_preferences` — `(user_id pk, push_enabled, categories jsonb, quiet_hours, updated_at)`. Defaults to all-on after first permission grant.
- `push_campaigns` — extend existing with `audience jsonb { type, role, city, club_id, session_id }`, `delivery_stats jsonb`, `dispatched_at`, `provider_message_ids text[]`.
- `push_deliveries` — `(campaign_id, user_id, token, status: sent|delivered|opened|clicked|failed, error, ts)`.

RLS: users CRUD their own `fcm_tokens` + `notification_preferences`; only admins read `push_campaigns` / `push_deliveries`. GRANTs included.

## 3. Service worker

`public/firebase-messaging-sw.js` — Firebase compat SDK loaded via `importScripts`, initialized with the same config served by `/api/public/firebase-config`. Handles:
- `onBackgroundMessage` → `showNotification` with ILWIR branding (emerald badge, icon from active branding_assets).
- `notificationclick` → focus existing tab or open `data.url`, then POST `/api/public/push/track?type=clicked&id=...`.

SW is registered only in production / installed contexts (same guard already in `use-pwa-install`). Never in Lovable preview or iframes.

## 4. Client SDK (`src/lib/fcm.ts`)

- `initFcm()` — initializeApp once, returns `Messaging` instance. Lazy-loaded.
- `requestPushPermission()` — called **only** after user interaction (settings toggle or post-onboarding CTA). Handles `denied` gracefully with copy explaining how to re-enable.
- `getDeviceToken()` — `getToken(messaging, { vapidKey, serviceWorkerRegistration })`. Upserts into `fcm_tokens` via server fn `registerFcmToken`. Detects platform (Capacitor → `android-apk`, `display-mode: standalone` + UA → pwa variants, else `desktop`/`web`).
- `onMessage` foreground handler → toast + optional in-app badge bump.
- Token refresh: re-call `getToken` on auth state change + every 7 days; dedupe via unique constraint.

## 5. Server functions (`src/lib/fcm.functions.ts`)

- `registerFcmToken({ token, platform, ua })` — upsert under `auth.uid()`.
- `unregisterFcmToken({ token })` — delete + cascade-mark prefs.
- `getNotificationPreferences()` / `updateNotificationPreferences(...)`.
- `getFcmConfigStatus()` — admin-only, returns which secrets resolve (no values).

## 6. Server route — dispatcher

`src/routes/api/public/push.dispatch.ts` (`POST`, signature: shared secret or admin bearer).
- Drains `push_campaigns` where `status = queued AND scheduled_at <= now()`.
- Resolves audience: `all | role:<x> | city:<x> | club:<uuid> | session:<uuid>` → user_id set → join `fcm_tokens`.
- Mints OAuth2 access token from `FIREBASE_SERVICE_ACCOUNT_JSON` (JWT signed with service-account private key, exchanged at `oauth2.googleapis.com/token`, scope `firebase.messaging`). Cached in-memory ~50 min.
- POSTs to `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send` per token (batched, 25 parallel). Records each result in `push_deliveries`.
- Updates campaign `delivery_stats` + `status = sent | partial | failed`.

Cron: existing pg_cron pattern, hits this route every minute.

## 7. Tracking route

`src/routes/api/public/push.track.ts` — accepts `{ campaignId, type: opened|clicked }` from SW; increments `push_deliveries` + aggregate counters.

## 8. Admin UI (`/admin/notifications` rewrite)

- Subscriber count split by platform.
- Compose form: title, body, URL, image, audience selector with sub-pickers (role dropdown, city autocomplete from profiles, club search, session search).
- "Send now" / "Schedule" / "Save draft".
- Campaign history with delivery breakdown (sent / delivered / opened / clicked / failed).
- Warning banner: "Firebase configuration incomplete — campaigns will queue but not dispatch" until `getFcmConfigStatus` returns all-green.

## 9. User preferences UI

`/settings/notifications` — master toggle + per-category toggles (sessions, clubs, social, marketing, system) + quiet hours. Subscribing flips browser permission flow; unsubscribing removes all `fcm_tokens` for that device.

## 10. Install detection (already exists, audit only)

`use-pwa-install` already detects Capacitor, standalone display-mode, iOS home-screen, in-iframe. I'll add `isInstalled()` export used by both the install prompt **and** the FCM permission CTA so we never ask permission inside an iframe / Lovable preview.

## Technical notes
- `firebase` v10 modular SDK; `firebase/messaging` + `firebase/app`. SW uses 10.x compat build via `importScripts`.
- JWT signing for OAuth2 uses Node `crypto` (available in the Worker runtime).
- All public-facing endpoints under `/api/public/*`, signature-verified.
- Reduced-motion respected on prompt micro-animations; static elsewhere per saved motion policy.

## Files (new)
- `public/firebase-messaging-sw.js`
- `src/lib/fcm.ts`, `src/lib/fcm.functions.ts`, `src/lib/fcm.server.ts`
- `src/routes/api/public/firebase-config.ts`
- `src/routes/api/public/push.dispatch.ts`
- `src/routes/api/public/push.track.ts`
- `src/routes/settings.notifications.tsx`
- Migration: fcm_tokens, notification_preferences, push_deliveries, extend push_campaigns

## Files (edited)
- `src/routes/admin.notifications.tsx` (full rewrite)
- `src/hooks/use-pwa-install.ts` (export `isInstalled`)
- `src/routes/__root.tsx` (register SW in production only)
