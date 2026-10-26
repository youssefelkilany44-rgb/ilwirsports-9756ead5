# Lane L8 — FCM push + Email (Phase D v2 live acceptance)

Target: https://ilwirsports.app · live build SHA `57b536b9c` (Spec 016 tip) · DB Lovable `30f83fcd-…` (SELECT only)
Agent: lane-L8-push · QA-Free-1 = `qa-member@ilwirsports.app` (uid `0f6d0391-5789-4d28-9bfc-c103480721ef`), QA-Admin `428c162c-ecb1-44e0-98f2-a71fb6274410`.
DB `now()` at start = 2026-10-06 10:48 UTC (18:48 +08). All times below are UTC unless noted.
Protocol followed: `deliverables/gstack/raw-1005/qa-fcm-email-hitpay.md` §A–B.

## Executive summary

| Case | Verdict | One-line |
|---|---|---|
| P1 Desktop Chrome web push | **PASS (core)** | Real FCM push sent & accepted; `push_dispatch_attempts ok=true source=settings.test_push`; `notification_history push_test:%` row (F-011 live PROVEN). OS toast + `clicked_at` not obtainable in this harness. |
| P2 Android Chrome installed PWA | **BLOCKED (no device)** | No real Android device. |
| P3 iOS 16.4+ Home-Screen PWA | **BLOCKED (no device)** | No real iOS device. |
| P4 Android APK | **BLOCKED (product decision)** | Native push not implemented. |
| P5a Flex propose → push to B | **NOT PROVEN / BLOCKED** | No `flex_match_proposed:%` row has ever existed; needs L5 to trigger. |
| P5b Support-chat → push (outbox) | **PASS (live, observed)** | `support_delivery_jobs` accepted + `support_msg` row SW-delivered. |
| P6 Email | **PARTIAL PASS** | order-receipt + event-notification `sent` today; membership-receipt not exercised; reset/magic-link delivery unverifiable; 0 new 409. |

**Biggest correction:** the workspace tree (`integration/root-glm-canonical-0909 @ 8bc6043f`) is **STALE vs production `57b536b9c`**. Production's `api.public.push-track.ts` requires a server-signed `trackToken` and is write-once guarded — none of that is in the workspace copy. Read code from `git show 57b536b9c:…`, not the working tree.

---

## DID
- Loaded skills `unified-notifications-ops`, `email-ops`.
- Drove real Chromium (Playwright 1.60, chromium-1243, headed) as QA-Free-1: signed in, granted notifications, registered a device, and fired Settings → Notifications → **Send test notification** (4 independent runs).
- Captured FCM registration + token persistence from network (`fcmregistrations.googleapis.com … 201`, `supabase/rest/v1/fcm_tokens?on_conflict=token 201`).
- Verified DB after each run: `fcm_tokens`, `push_dispatch_attempts`, `notification_history`, `email_send_log`, `support_delivery_jobs`, `store_paid_delivery_jobs`, `auth_event_log`, `suppressed_emails`.
- Ran negative controls: direct `push-track` POSTs without a token (correctly no-op) and with bad payload (400); compared prod vs live SW (`trackToken` refs 7 = 7 → `57b536b9c` is live).
- Attempted OS-toast capture (blocked) and a synthetic SW `notificationclick` (ran, but stamping is token-gated).

## EVIDENCE

### P1 — desktop Chrome (PASS, core)
- **Device registered:** `fcm_tokens` for uid `0f6d0391…` → **6 `desktop`** rows, `last_seen_at` 2026-10-06 11:03:36Z. Network: `POST https://fcmregistrations.googleapis.com/v1/projects/ilwirsports-ea213/registrations → 201`; `POST …/rest/v1/fcm_tokens?on_conflict=token → 201`. SW active: `firebase-messaging-sw.js`, `PushManager` present, page controlled. Screenshot `p1-05-registered.png` ("Enabled on this device").
- **Send test → server accepted (ok=true):** `push_dispatch_attempts` `source='settings.test_push'`, `ok=true`, `status_code=200`, `platform='desktop'`. Row ids:
  `d7c70959-6002-4307-adfd-a31011c45e24`, `4a2eb27f-1f73-4780-9a66-1dfe0d9bb461`, `03418769-c557-4de7-b812-5d572c74b365`, `5519f7cd-7244-4255-9f16-00a443b7621c`, `9ddc262e-d71a-4060-b0cc-197791d7217c`, `6bf40846-c64f-446f-961a-4d99227fc676`, `6bdb08b4-64d3-4af3-a198-e2f28a8bd1de`, `989e9391-47a5-4818-bb1b-80ab78d96a4a`, `7f5796fd-f536-44ad-b2b9-95db65f7fcad`. (One token was stale: `006de0ce-e149-4595-8d93-7b8129194fea` `ok=false status_code=404`, `invalid_token=false` — token not pruned.)
- **F-011 live PROVEN:** `notification_history` rows with `dedupe_key LIKE 'push_test:%'`:
  `df650a60-ecfc-42b0-8c21-8d35bc50de29`, `932a4632-6b29-438c-a84a-4d7147723117`, `6f75081c-957c-4957-98fe-7bd1281a9740`, `30ba7c5d-377f-4d02-9a0c-00f75bfd1ebc`, `392a5f93-5277-4f9d-8be3-ab14fe57ff95`, `19b33a8b-48cc-4e43-8ce2-c8eb919a3e1a`, `61c7e397-1664-4be7-a7c1-8545d02323aa`, `eca55739-7018-4e37-9782-387fac7c8033`, `aaee6b32-5445-43fa-bfc9-43def05f714b`. Unique `(user_id,dedupe_key)` upsert works; repeated presses create one row each.
- **UI toast:** in-app sonner toast "Test push delivered to 2 devices" / "…6 devices" (`p1-06-after-send.png`).
- **SW background delivery PROVEN once (different event):** `notification_history` `de873745-4ed7-4bce-ac91-3947c80ee020` (`support_msg:2283ce1c…`) had `delivered_at` stamped **+36.5 s after insert** by the service worker. This is the ONLY row in 50 with `delivered_at > created_at`.

### P5b — support-chat push (PASS, live)
- `support_delivery_jobs` `42e290a0-e25c-4a7a-b71c-8dacb41f6688` — channel `push`, status **accepted**, attempts 1, `accepted_token_ids` = 5 tokens (created 11:02:26Z). The matching `notification_history` row `de873745…` was SW-delivered. The stale 10-02→10-04 outbox (16 jobs) is now `suppressed`; 8 `store_paid_delivery_jobs` are `failed attempts=5 last_error=store_paid_payment_unavailable`. → the drain ran during the window.

### P6 — email (PARTIAL PASS)
- **order-receipt `sent`:** `email_send_log` 11:02:34Z → `qa-member@ilwirsports.app`; 11:06:09Z; 11:07:50Z → `e2e_tester_0924@example.com`.
- **event-notification `sent`:** 11:06:05Z. **No new 409 `run_failed`** anywhere today (last 409 was 2026-10-04 21:51Z).
- **membership-receipt:** last send 2026-10-04 20:58Z; **none today** → not exercised.
- **password reset:** `POST /forgot-password` → button "SEND RESET LINK" → request accepted (≈6.1 s); screenshots `p6-01-forgot.png`, `p6-02-forgot-submitted.png`. No DB trail (`auth_event_log` is EMPTY; auth emails are not in `email_send_log`).
- **Bounces:** `system` email to `qa-member@ilwirsports.app` bounced 11:02:39Z ("Permanent bounce — email address is invalid or rejected"); `qa-member` is on `suppressed_emails` (reason bounce, 2026-08-18). QA-domain inboxes are not deliverable.

## FAILED
- None of the in-scope cases failed outright. The core P1 acceptance rows all exist and are correct.

## BLOCKED
- **P2 Android Chrome PWA** — no Android device. Reason: device/owner.
- **P3 iOS 16.4+ Home-Screen PWA** — no iOS device. Reason: device/owner. (`fcm_tokens` still has 0 `ios-pwa`.)
- **P4 Android APK** — native push not implemented (product decision). Reason: product.
- **P1 OS toast screenshot** — the harness blocks desktop capture (`Add-Type` refused by security policy; `spawnSync cmd.exe` EBUSY). Reason: tooling.
- **P1 `clicked_at`** — a real OS-toast tap cannot be performed from Playwright; the synthetic SW `notificationclick` + direct `push-track` POSTs are correctly rejected by the server-signed-token gate (no `trackToken`). `clicked_at` is **0 of 50 rows, ever**.
- **P5a Flex propose** — no `flex_match_proposed:%` notification has ever existed; requires L5 to create a propose. Reason: lane dependency.
- **P6 inbox arrival / password-reset / magic-link delivery** — no mailbox access; QA-domain addresses bounce; `auth_event_log` empty; magic-link is guest-only. Reason: no mailbox.
- **P6 membership-receipt** — no sandbox membership purchase in the window. Reason: needs L4 flow.

## NOT DONE
- No real Android/iOS device runs (P2/P3/P4).
- No membership-receipt trigger.
- No inbox screenshots.
- Native APK push path not exercised (not implemented).

## NEXT
1. **P2 defect (push analytics):** the SW `delivered` stamp is unreachable for standard notifications. `api.public.push-track.ts` stamps with `.is("delivered_at", null)`, but `notify.server` inserts omit `delivered_at` and the column is `DEFAULT now()`, so the guard never matches. Today: 27 rows `delivered_at = created_at`, 3 `support_msg` rows `delivered_at IS NULL` (one later stamped). Only support-lane rows can ever be marked delivered. Fix: insert `delivered_at: null` from `notify.server` (and campaign inserts), or drop the guard for `delivered`.
2. **P2 defect (clicks):** `clicked_at` is 0/50 — either no one has ever tapped a notification or the SW `notificationclick` → token path is broken. Confirm with a real device tap.
3. **P2 finding:** foreground pushes render only an in-app sonner toast (`fcm.ts onMessage`), never an OS notification — expected for foreground, but means "app open" never produces an OS toast.
4. **P3 finding:** `push_dispatch_attempts` 404 for a stale token with `invalid_token=false` → the prune path did not fire; investigate `invalidToken` classification.
5. **Info:** pin QA code-reading to `git show 57b536b9c:…`; the working tree is stale.

## SKILLS TABLE

| Skill | Loaded | Applied |
|---|---|---|
| unified-notifications-ops | yes | Classified the push lane (source/gate/channel/action), separated "server accepted" vs "device delivered", flagged the delivered-stamp gap |
| email-ops | yes | Verified email at the real surface (`email_send_log`); refused to claim inbox delivery without a Sent-folder/mailbox; reported exact states (sent/suppressed/bounced) |

## self-score /10
**7/10.** P1 core acceptance (attempts row + `push_test` history + token registration) is fully proven live; P5b and P6 order/event email are proven. Deductions: no real device (P2/P3/P4 BLOCKED), OS toast and `clicked_at` unprovable in this harness, no inbox proof, P5a untouched. The stale-workspace trap and the delivered-stamp defect were caught and are high-value.

## Artifacts
Screenshots in `evidence/store-first/lane-L8/`: `p1-01…p1-07`, `p1b-01-registered.png`, `p6-01-forgot.png`, `p6-02-forgot-submitted.png`. Diags: `p1-diag.json`, `p1b-diag.json`, `p6-diag.json`, `p1c-run.log`. Scripts: `p1-desktop-push.mjs`, `p1b/p1c`, `p6-email-and-click.mjs`, probes.
