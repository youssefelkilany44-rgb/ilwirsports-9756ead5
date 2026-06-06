# ILWIR Penetration Test Checklist (v2 — 2026-06-06)

Scope: PWA surface, QR/session tokens, push notifications, storage buckets, Supabase Data API.

## 1. Authentication & Session
- [ ] Anonymous user cannot reach `/_authenticated/*` routes (302 → `/auth`).
- [ ] Expired JWT → server fns return 401, no silent fallback to admin reads.
- [ ] `supabase.auth.getUser()` revalidates server-side (no trust of `getSession()` claims).
- [ ] OAuth callback rejects open-redirect `redirect_uri` outside allowlist.
- [ ] Password reset link cannot be reused after consumption.

## 2. RLS & Data API
- [ ] `anon` cannot SELECT: `profiles_private`, `user_roles`, `admin_audit_log`, `auth_event_log`, `payment_*`, `participant_payments`, `fcm_tokens`, `push_subscriptions`.
- [ ] `authenticated` cannot SELECT another user's `profiles_private`, `notifications`, `xp_events`, `dm_messages`, `session_dm_messages`.
- [ ] `authenticated` cannot INSERT into `user_roles`, `admin_audit_log`, `xp_events` (server-only).
- [ ] `authenticated` cannot UPDATE `sessions.qr_token`, `sessions.host_id`, payment status fields.
- [ ] Column-level grant on `sessions.qr_token` blocks raw SELECT — only RPC `get_session_qr_token` returns it for unlocked users.

## 3. QR / Session Tokens
- [ ] QR nonce is single-use (`session_qr_nonces.consumed_at` flips, second scan rejected).
- [ ] Nonce TTL ≤ 60s; expired nonce → 410.
- [ ] Scan attempt logged in `session_qr_scan_attempts` with rate-limit (≥5 fails/min → block).
- [ ] `invite_short_codes` cannot be brute-forced (code entropy ≥ 48 bits, rate-limited).
- [ ] Revoked invite (`revoked_at` set) cannot join.

## 4. Push Notifications
- [ ] FCM token rows are user-scoped (RLS: `user_id = auth.uid()`).
- [ ] User cannot insert an FCM token bound to a different `user_id`.
- [ ] `notification_history` realtime subscription filtered by `user_id` (no cross-tenant leak).
- [ ] Service worker only accepts payloads signed/issued by our server (no arbitrary push origin).

## 5. Storage Buckets
- [ ] Public buckets (`club-media`, `gallery-media`, `store-assets`): broad list policy removed; objects served via signed public URL only.
- [ ] `chat-media`: SELECT restricted to session participants/host.
- [ ] Upload size/type enforced server-side, not just in UI.
- [ ] Path traversal attempts (`..`, leading `/`) rejected by upload server fn.

## 6. Server Functions / API Routes
- [ ] Every `createServerFn` that mutates user data uses `requireSupabaseAuth`.
- [ ] `/api/public/*` routes verify HMAC signature or shared secret before write.
- [ ] No server fn echoes raw `process.env` or repo metadata to clients (`getRepoInfo` finding).
- [ ] Input validated with Zod (length, charset, range).

## 7. Realtime Channels
- [ ] `realtime.messages` has RLS policy scoping subscriptions by `topic` and `auth.uid()`.
- [ ] Subscribing to another user's notification channel yields no events.

## 8. PWA / Client
- [ ] CSP blocks inline scripts except hashed/nonce'd ones.
- [ ] Service worker scope matches origin; no `importScripts` from third parties beyond Firebase.
- [ ] LocalStorage contains no service-role keys or PII beyond session token.
- [ ] `Permissions-Policy`, `X-Frame-Options`, `Referrer-Policy` headers set on app shell.

## 9. Abuse / Rate Limiting
- [ ] Session-create, invite-create, push-send rate-limited per user.
- [ ] XP/mission completion server-validates against `weekly_plans` (current open finding).

## 10. Observability
- [ ] Failed auth, RLS denials, and admin actions appear in `auth_event_log` / `admin_audit_log` dashboards within 1 min.
