# QA — FCM push / Email / HitPay live flip: how far each is proven (read-only)

Agent: qa-lead-2 · team gstack-phase-cd-audit-1005 · 2026-10-05 ~23:50–00:05 +08
Worktree `D:/app/ilwirsports2/_codex_work/phase-c-0929` @ `a4888e3c2` (the same commit production serves).
DB: Lovable project 30f83fcd…, SELECT only. DB `now()` was 2026-10-05 15:47 UTC = 23:47 +08.
"20:58 +08" in this report = 12:58 UTC. **UNVERIFIED** marks anything I did not observe directly.

## Executive summary

| Area | Proven | Main blocker |
|---|---|---|
| FCM push | **~35%** | Push has never been logged as sent: `push_dispatch_attempts` has 0 rows ever. **NEW P1:** the support push outbox has never been drained (16 jobs, 0 attempts). No notification has fired since the fix was published, so F-011 is unproven in production. Native Android (Capacitor) push is **not implemented**. |
| Email | **~65%** | Template sends work in production: order receipts 5, membership receipts 6, event notifications 19 in 14 days. **NEW P1:** 8 paid-order emails (6 to the merchant, 2 buyer receipts) have been stuck since 10-02, for the same reason as the push outbox. The 409 retry has no production evidence (0 sends since 20:58), and its test only covers the error classifier. Password-reset and magic-link emails have no log rows since June. |
| HitPay live | **sandbox ~80%, live 0%** | The payment-request webhook path verifies 100% (33 out of 33 ever). Every dashboard JSON event webhook was rejected (340 out of 340, 401 "tried 1 salt"). No refund has ever been recorded, even in sandbox. There have been 0 live orders. No plan IDs are needed (every tier's `hitpay_plan_*_id` is NULL). |

### NEW finding (P1, affects launch): nothing schedules the transactional outbox drain
- The drainer is `src/routes/api.public.push-dispatch.ts:50-76`. It runs `dispatchSupportDeliveries()` and `dispatchStorePaidDeliveries()`, then the FCM campaigns.
- No pg_cron job calls `/api/public/push-dispatch`. I checked all 40 `cron.job` rows. Migration `20260702054500` retired `ilwir-fcm-dispatch` on the assumption that `dispatch-scheduled-campaigns` pings the dispatcher every minute.
- That assumption is wrong. `src/routes/api.public.hooks.dispatch-scheduled-campaigns.ts:39` only pings when `promoted > 0 && status.serviceAccount`. The cron ran 1440 times in 24h, and all 359 responses in the last 6h say `"promoted":0`, so it never pings.
- Live result:
  - `support_delivery_jobs`: 16 × push, `queued`, `attempts=0` (newest 10-04 22:00 UTC).
  - `store_paid_delivery_jobs`: 8 × `queued`, `attempts=0` (6 `merchant_email` + 2 `buyer_receipt`, oldest due 10-02 15:48 UTC).
- Impact: the HitPay webhook skips the inline buyer receipt when the outbox owns it (`api.public.webhooks.hitpay.ts` ~line 420, `if (outboxOwnership.buyerReceiptOwned) return;`). So paid store orders never send their buyer receipt or merchant email, and support-chat push never goes out.
- Things that drain it today, only when someone triggers them by hand:
  - the admin button **/admin/push-diagnostics → "Run test dispatch"** (`testPushDispatch`, `push-diagnostics.functions.ts:380`)
  - campaign send-now (`campaigns.functions.ts:237`)
- Minimal fix (not implemented). Pick one:
  - (a) Remove the `promoted > 0 && status.serviceAccount` guard so the dispatcher is pinged on every run. The email lanes do not need FCM.
  - (b) Add a pg_cron job that POSTs to `https://ilwirsports.app/api/public/push-dispatch` every minute with `Authorization: Bearer <cron secret from vault>`. Do this **after** the cron-secret rotation.
- Before switching it on, the owner should decide whether to send the 24 stale queued jobs or mark them suppressed. They are QA data from 10-02 to 10-04.

---

## A) FCM push

### Code path (file:line)
1. **Getting permission and a token (web/PWA):**
   - `src/lib/fcm.ts:445 getDeviceToken()` requires `isPushSupported()` (`:61`: Notification + serviceWorker + PushManager). It is blocked on Lovable preview/iframes (`:69`).
   - It registers `/firebase-messaging-sw.js` (`:207`) and calls Firebase `getToken(messaging,{vapidKey})` (`:491`).
2. **Token table:** `persistToken` upserts into `fcm_tokens` (`:571`, `onConflict: token`, with `platform`, `last_seen_at`). Platform comes from `detectFcmPlatform()` (`:88`): `android-apk | ios-pwa | android-pwa | desktop | web`. Failures go to `client_errors` with `route` (`:601-606`), which is the 10-05 fix.
3. **Server fan-out (three senders, only one is logged):**
   - `notifyUsers()` (`src/lib/notify.server.ts:366`):
     - inserts `notification_history` with `upsert(onConflict:'user_id,dedupe_key', ignoreDuplicates)` (`:439-449`), which is the F-011 fix
     - reads `fcm_tokens` (`:480`) and calls `sendFcmMessage` (`:566`)
     - **writes `push_dispatch_attempts`** (`:594-611`), marks failed history rows (`:621`) and deletes invalid tokens (`:631`)
     - logs failures to `client_errors.context` (`:321-326`), which is the 10-05 fix
   - `enqueueNotification()` (`:60`) calls RPC `enqueue_notification` and then FCM directly (`:165-201`). It does **not** write `push_dispatch_attempts`.
   - The `push-dispatch` campaigns and support/store lanes do not write `push_dispatch_attempts` either. So `push_dispatch_attempts = 0` **undercounts** by design.
4. **FCM v1:** `src/lib/fcm.server.ts:283 sendFcmMessage`
   - POSTs to `https://fcm.googleapis.com/v1/projects/{id}/messages:send` (`:295`)
   - returns `messageId: data.name` (`:307`); `invalidToken` comes from UNREGISTERED/INVALID_ARGUMENT (`:314`)
   - the payload carries webpush, android and apns blocks (`buildFcmPayload :221-275`)
5. **Receipt on the device (web):**
   - `public/firebase-messaging-sw.js:213 onBackgroundMessage` calls `showNotification` and `track()`, which POSTs to `/api/public/push-track`.
   - `src/routes/api.public.push-track.ts:60-90` sets `notification_history.delivered_at/status='delivered'`, `opened_at` and `clicked_at`.
   - **This is the only evidence that comes from the device itself.**
6. **Capacitor Android: not implemented.**
   - `@capacitor/push-notifications` and `@capacitor-firebase/messaging` are not in `package.json`.
   - There is no `android/` directory in the worktree.
   - Android WebView has no PushManager, so `isPushSupported()` is false inside the APK. The `android-apk` platform can never register.
   - `MOBILE_DEPLOYMENT.md:80` lists push as "optional, later". The DB has 0 `android-apk` tokens.

### Live SELECT evidence (23:47 +08)
| Check | Result |
|---|---|
| `fcm_tokens` by platform | desktop 9 (2 users, last 10-05 07:02 UTC) · android-pwa 3 (3 users, last 10-03 10:21) · web 2 (2 users, last 09-15) · android-apk 0 · ios-pwa 0 |
| FCM service account configured | **Yes**: `fcmConfigured:true` in all 359 `dispatch-scheduled-campaigns` responses in `net._http_response` over the last 6h. No secret was read. |
| `push_dispatch_attempts` | **0 rows ever**, so 0 since 20:58 as well |
| `notification_history` since 12:00 +08 | **0 rows**. Newest row ever is 10-04 22:00 UTC. 19 rows total: 16 `messages` with `support_msg:` dedupe keys, all `queued`, plus 3 old June rows `delivered`. |
| Dedupe index | `notification_history_user_dedupe_full_uidx` = UNIQUE (user_id, dedupe_key), non-partial ✔ |
| `client_errors` since 20:58 | 0 in total (so 0 about fcm/notify/push). The newest row in the table is 10-05 07:57 +08. 0 fcm/notify-related rows in 7 days. |
| `fcm_sw_failures` 7 days | 0 |
| `push_campaigns` | 1 row, `sent` (June) |

**What this means:** the index fix is in place, but no notification has fired since it was published. **UNVERIFIED** that dedupe-keyed `notifyUsers` rows now land. Separately, the 16 support pushes have sat in `queued` because of the drain bug above. That is not F-011.

### /admin/push-diagnostics (`src/routes/admin.push-diagnostics.tsx`, fns in `src/lib/push-diagnostics.functions.ts`)
- **Shows:** tokens per user (`listUserFcmTokens :63`), recent `push_dispatch_attempts` (`:144`), CSV export, and FCM config status.
- **Actions:**
  - bulk delete tokens (`:185`)
  - **Probe** selected tokens (`probeFcmTokens :206`): sends a real "ILWIR diagnostics" push and logs `push_dispatch_attempts` with `source='admin.probe'`
  - retry failed attempts (`:285`)
  - **"Run test dispatch"** (`testPushDispatch :380`): POSTs to `/api/public/push-dispatch` with the cron secret. This also drains the stuck outboxes, so it has side effects.
- **There is also a user self-test:** `sendTestPushToSelf` (`src/lib/push-test.functions.ts:24`), used from Settings → Notifications (`settings.notifications.tsx:871`). It goes through `notifyUser` with dedupeKey `push_test:{uid}:{ts}`, so one press checks both F-011 and the attempts logging.

### FCM TEST PROTOCOL
**(1) Automated (done here):** fcm-integration-full, fcm-registration, fcm-service-account-validation, enqueue-push-delivery, notify-helper, push-audience-fail-closed, support-delivery, store-paid-dispatch-cron and prelaunch-hardening-1005 were in the 15-file run. All passed (see D).

**(2) Server-side dispatch to a QA token:**
- Sign in on desktop Chrome at https://ilwirsports.app as a QA user and allow notifications.
- Run this SQL: `select platform,last_seen_at from fcm_tokens where user_id='<qa uid>'`. Expect a `desktop` row with `last_seen_at` within the last minute.
- Press Settings → Notifications → **Send test**. Expect the UI to show `pushed ≥1`.
- Run this SQL: `select ok,status_code,error,source,notification_id from push_dispatch_attempts where user_id='<qa uid>' order by created_at desc limit 3`. Expect `ok=true, status_code=200, source='settings.test_push'`.
- Run this SQL: `select status,dedupe_key,delivered_at from notification_history where id=<notification_id>`. Expect the row to exist with `dedupe_key like 'push_test:%'`. **That proves F-011 in production.**
- Gap: **FCM message id is not stored anywhere.** `sendFcmMessage` returns `messageId` (`fcm.server.ts:307`), but `push_dispatch_attempts` has no column for it.
  - Minimal code (not implemented): add a nullable `provider_message_id text` column to `push_dispatch_attempts`.
  - Set it from `rr.messageId` in `notify.server.ts` around `:594` and in `probeFcmTokens`/`retryDispatchAttempts`.
  - Return it from `sendTestPushToSelf`.
- Then: an admin uses **Probe** on the same token. Expect a new attempts row with `source='admin.probe'` and `ok=true`.

**(3) Real devices.** For each, expect a visible notification, then `notification_history.delivered_at` set by the SW (web only), then `clicked_at` after tapping. The deep link should open `/settings/notifications`.

| Device | Steps | Expected evidence |
|---|---|---|
| Desktop Chrome (web push) | Run (2) with the tab in the background, then with Chrome minimised | OS toast; `delivered_at` set; `clicked_at` after clicking |
| Android Chrome installed PWA | Install to home screen, allow, Send test, lock the screen | Token platform `android-pwa`; heads-up notification; `delivered_at` set |
| iOS 16.4+ Safari, added to Home Screen | Open from the Home Screen icon, allow, Send test | Token platform `ios-pwa`. **UNVERIFIED:** there are 0 ios-pwa tokens, so this has never been seen. |
| Android Capacitor APK | **Blocked: not implemented** | Needs `@capacitor/push-notifications` (or `@capacitor-firebase/messaging`), `google-services.json`, native token registration calling `persistToken` with platform `android-apk`, and handling of a notification tapped in the background. The payload's `android` block already exists (`fcm.server.ts` ~`:266`). |
| Business flow | Flex: A proposes to B | `notification_history` row for B; attempts row ok; push on B's device |
| Support chat lane | Only after the drain fix | `support_delivery_jobs.status='accepted'`, `accepted_token_ids` non-empty |

---

## B) Email

### Code
- `src/lib/email/send.server.ts`:
  - idempotency key = caller key or a random messageId (`:168`)
  - on a provider 409 `run_failed`, it retries **once** with the derived key `${key}:r${base36 ts}` (`:177-187`)
  - any other error is re-thrown and logged `failed` (`:205-220`)
  - classifier: `isRunFailedConflict` (`:226-229`)
- The logic is correct. A failed run delivered nothing, so a second send does not risk a duplicate.
- **Test gap:** `src/test/prelaunch-hardening-1005.test.tsx:140-145` only tests the classifier (three asserts). There is **no test of the retry flow itself**.
  - Suggested test: mock `sendTemplateEmail` to throw the 409 the first time and resolve the second.
  - Assert 2 calls, that the second key matches `/^k:r[0-9a-z]+$/`, and that `logSend` gets `status:'sent'`.
  - Also assert that a 500 error is not retried.
- Auth emails (recovery, magic link) go through `src/routes/lovable/email/auth/webhook.ts`. That route has no `logSend`, so they are **not visible in `email_send_log`** from current code.

### Live SELECT (`email_send_log`, last 14 days)
| template | sent | failed | suppressed | bounced |
|---|---|---|---|---|
| event-notification | 19 | 15 (all 409 run_failed, last 10-04 21:51 UTC) | 17 | – |
| membership-receipt | 6 | – | 2 | – |
| order-receipt | 5 | – | 4 | – |
| session-arrival | 4 | 1 (409) | 1 | – |
| session-prep | – | 1 (409) | 1 | – |
| system | – | – | – | 9 |

- **409 run_failed:** 17 in 14 days. **None after 20:58 +08.** In fact there have been 0 `email_send_log` rows of any kind since 10-04 21:51 UTC. So the retry has **no production evidence: UNVERIFIED in production**, and the code is deployed.
- **Bounces:**
  - 13 to @ilwirsports.app QA addresses (last 10-04 20:58 UTC) and 2 to gmail (09-09)
  - `suppressed_emails`: 11 ilwirsports.app and 2 gmail, all reason `bounce`
  - Nothing points to a real customer.
- **Auth emails:** the last `recovery` rows are from June (30 failed, 31 pending, 1 sent). Current reset and magic-link delivery is **UNVERIFIED**.
- **Stuck:** 8 `store_paid_delivery_jobs` (see the NEW finding).

### Email proof protocol (use QA inboxes; the qa_inbox_guard is in send.server)
1. **Order receipt:**
   - Sandbox store purchase as a QA buyer.
   - Expect `email_send_log` template `order-receipt` status `sent` (inline path), **or** the `store_paid_delivery_jobs` `buyer_receipt` row becoming `accepted`/`sent` after the drain fix.
   - Expect the email to arrive in the inbox and the merchant to receive `merchant_email`.
2. **Membership receipt:** sandbox Plus monthly, then webhook paid. Expect `membership-receipt` `sent` and the email in the inbox.
3. **Event notification:**
   - Trigger a session edit or reminder for a QA attendee.
   - Expect `event-notification` `sent`.
   - To check the 409 retry, re-trigger with the same idempotency key after a forced failure. Expect one `sent` row and no `failed` row. Today this is realistically only provable with the unit test, unless the provider failure happens again naturally.
4. **Password reset / magic link:**
   - Request each one at /auth for a QA address.
   - Expect the email to arrive within 60s and the link to sign the user in once and fail the second time.
   - Evidence: an inbox screenshot plus the Lovable email dashboard/`/admin/auth-emails`. `email_send_log` does not cover these emails.
5. **Bounce handling:** send to an invalid address on the QA domain. Expect `bounced` plus a `suppressed_emails` row, and the next send to come back `suppressed`.

---

## C) HitPay live flip

### Code facts
- `src/lib/hitpay-mode.ts` decides the mode:
  - `resolveHitpayMode` (`:20`): only `HITPAY_MODE=live` means live
  - API base: `api.hit-pay.com` for live, `api.sandbox.hit-pay.com` otherwise (`:24-25`)
  - credentials per mode (`:75-82`): live = `HITPAY_LIVE_API_KEY`→`HITPAY_API_KEY`, `HITPAY_LIVE_SALT`→`HITPAY_SALT`
  - webhook salt candidates (`:158-165`): live = `HITPAY_LIVE_SALT, HITPAY_SALT, HITPAY_SANDBOX_SALT`
  - `webhookDeliveryMode` (`:298`): a callback signed with the other environment's salt is held, not fulfilled
- Webhook: `src/routes/api.public.webhooks.hitpay.ts`
  - form HMAC over sorted keys (`:24`), header HMAC over the raw body (`:47`, headers `hitpay-signature|x-hitpay-signature|x-signature` `:529`)
  - rejected events are logged with only the body sha256 (`:641`)
- Membership (`src/lib/membership-billing.functions.ts`):
  - POST `/v1/recurring-billing`
  - `plan_id` comes from `membership_tiers.hitpay_plan_{monthly,yearly}_id` (`:362-365`); when that is NULL it sends `amount` + `cycle` (`:508-513`)
  - the per-request `webhook` is `${origin}/api/public/webhooks/hitpay` (`:502`), currency is `tierRow.currency ?? "MYR"`
- Refund: `src/lib/refund/adapters/hitpay-online.ts`
  - `${hitpayApiBase(mode)}/v1/refund` (`:37`)
  - fails closed if there is no API key for that mode (`:58`)
- Other env names found: `HITPAY_DEBUG` (must be unset or not `"true"` in live because it logs payloads) and `HITPAY_SANDBOX_API_KEY`/`HITPAY_SANDBOX_SALT`.

### Live SELECT
- **Orders, 14 days:** all `payment_mode='sandbox'`, MYR: paid 9 · delivered 2 · abandoned 13. **Live orders ever: 0.** Orders with a refund status, ever: 0. Refund webhooks, ever: 0.
- **`membership_tiers`:** free/plus/pro/elite all have `hitpay_plan_monthly_id` and `hitpay_plan_yearly_id` **NULL**. So there are no sandbox plan IDs to move to live, and the live flip uses the amount+cycle path.
- **`webhook_events` (provider hitpay), all time, money events:**

| path | count | result |
|---|---|---|
| form post with `hmac` field (per-request `webhook` param) | 33 | **200, signature valid: 100%** |
| verified, no payload (membership succeeded) | 11 | 200 |
| JSON header-signed deliveries (dashboard Webhook Events: `succeeded`, `completed`, `recurring_billing.*`) | 340 (207 since 10-02, last 10-05 08:01 UTC) | **401 "Invalid signature (tried 1 salt)": 0%** |
| `webhook_step_failed: membership notification` | 5 (10-02 → 10-04 20:58 UTC) | payment ok, notification step failed (probably the pre-F-011 notify bug; **UNVERIFIED**) |

- 14-day raw verified rate: 19 out of 251 money deliveries (7.6%). This number is misleading: the business path, form webhooks, is 100%. The dashboard event-webhook subscription fails every time.
- "tried 1 salt" means only one sandbox salt variable is set. Either the dashboard event webhooks are signed with a different secret than the salt we hold, or header verification does not match HitPay's scheme. **UNVERIFIED which one.** Fix this, or do not register a dashboard event endpoint in live. Otherwise live produces 401 noise and possibly HitPay retry or disable behaviour.

### Flip runbook (names only, never values)
**Before the flip, from LAUNCH_READINESS:** rotate the cron secret; resolve F-006 admin roles; publish. **Also do the outbox-drain fix**, otherwise live store buyers get no receipt and the merchant gets no paid-order email.

1. In the HitPay **live** dashboard:
   - finish business verification
   - enable rails: card, DuitNow/FPX as intended, MYR
   - **enable Recurring Billing** (membership needs `/v1/recurring-billing`)
2. Live dashboard → API Keys: generate a key and store it as secret **`HITPAY_LIVE_API_KEY`** (Lovable Cloud secrets).
3. Copy the live salt into **`HITPAY_LIVE_SALT`**. Leave `HITPAY_SANDBOX_API_KEY`/`HITPAY_SANDBOX_SALT` in place for rollback. Make sure the shared `HITPAY_API_KEY`/`HITPAY_SALT` cannot be mistaken for live: keep the live pair explicit.
4. Webhook:
   - the code already sends a per-request `webhook=https://ilwirsports.app/api/public/webhooks/hitpay`, and that path is proven
   - **only** register the same URL under Developers → Webhook Endpoints after the event signature works in sandbox (0 out of 340 today)
   - if you do register it, subscribe only to charge, payment_request and recurring_billing events
5. Plan IDs: none needed (all NULL). If the owner wants HitPay-side plans, create them in live and write the live IDs into `membership_tiers.hitpay_plan_*_id` **in the same change window** as the flip. Never copy sandbox IDs.
6. Make sure `HITPAY_DEBUG` is not `true`.
7. Set **`HITPAY_MODE=live`** and redeploy/publish if Lovable env changes need it (**UNVERIFIED** whether a rebuild is required).
8. No-money check:
   - `/admin/payments-health` shows mode live and credentials present (names only)
   - a checkout page creates a HitPay URL on `securecheckout.hit-pay.com`, not sandbox
   - cancel it
9. Owner-authorized **RM 1** live store purchase. Expect:
   - `orders.payment_mode='live'`, `status='paid'`
   - a `webhook_events` row with `signature_valid=true`, `http_status=200`, verified with salt **`HITPAY_LIVE_SALT`**
   - `order-receipt` email sent
10. **Refund** the RM 1 through the admin refund action (adapter `/v1/refund`, live key). Expect:
    - HitPay refund id
    - order or payment refund state
    - the refund webhook processed
    - **this has never been exercised, even in sandbox. Do one sandbox refund first.**
11. Membership: one owner-paid Plus monthly live. Expect `recurring_billing_id` stored, membership active and `membership-receipt` sent. Then cancel the subscription in the live dashboard or the app.

**Rollback to sandbox:**
- Set `HITPAY_MODE=sandbox` (or unset it) and publish.
- **Keep `HITPAY_LIVE_SALT` set.** Late live webhooks will then still verify; they are held as cross-environment for manual reconciliation, not lost.
- Live recurring subscriptions keep charging at HitPay. Cancel them in the live dashboard or keep reconciling.
- List live orders with: `select id,status from orders where payment_mode='live'`.

---

## D) Local tests
- Command: `node node_modules/vitest/vitest.mjs run <15 files>` with managed Node 22.22.2 on PATH.
- `npx vitest` resolved the **parent** repo's vitest (`D:\app\ilwirsports2\node_modules`), which cannot find `happy-dom`. All 15 files errored that way. Use the worktree's local binary instead.
- Files: fcm-integration-full, fcm-registration, fcm-service-account-validation, enqueue-push-delivery, notify-helper, push-audience-fail-closed, support-delivery, store-paid-delivery, store-paid-dispatch-cron, prelaunch-hardening-1005, email-receipt-and-cart-abandonment, hitpay-mode, hitpay-cutover-salt, hitpay-live-preflight, hitpay-webhook-contract.
- **Result: 15 out of 15 files, 188 out of 188 tests passed** (9.3s).
- 49 relevant test files exist in total; 34 were not run.
- Note: `store-paid-dispatch-cron.test.ts` only tests the handler. Nothing asserts that a scheduler calls it. That is the gap that let the drain bug ship.

## Action items (by severity)
1. **P1:** Schedule the `/api/public/push-dispatch` drain (option a or b). Decide what happens to the 24 stale jobs. Re-check `attempts>0`.
2. **P1:** Prove F-011 and FCM in production with protocol (2), using a QA desktop token.
3. **P1, before the live flip:** do one sandbox refund; resolve the dashboard event-webhook 401s or skip registering it in live.
4. **P2:** add `provider_message_id` to `push_dispatch_attempts`; add a retry-flow unit test for the email 409.
5. **P2:** check password-reset and magic-link delivery by hand. Consider logging auth-hook sends.
6. **Product decision:** native Android push needs a Capacitor plugin. Until then, the APK gets no push.
