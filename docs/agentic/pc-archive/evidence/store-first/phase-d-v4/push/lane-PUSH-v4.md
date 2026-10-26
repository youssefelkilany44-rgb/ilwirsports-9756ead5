# Lane PUSH (FCM) — Phase D v4 live acceptance · lane-PUSH-v4

Target: https://ilwirsports.app · live build `a809e5c745ee7916d994d8192f22c66374d08f0d` (live SW `fcm-sw@2026.09.09-4`, asset `index-C-f5wUeK.js`; live `fcm` chunk contains Capacitor/native push refs → `a7ba57050` present) · DB Lovable `30f83fcd-…` via MCP `query_database` (SELECT-only, LIMIT).
QA accounts only: `qa-member@ilwirsports.app` (uid `0f6d0391-5789-4d28-9bfc-c103480721ef`), `qa-admin@ilwirsports.app` (`428c162c-…`). DB `now()` start = 2026-10-08 10:08 UTC. All times UTC.
Devices: desktop Chromium 1243 headed (Playwright persistent profile) + Android emulator `ilwir_pixel` (Pixel 7, Android 15, 1080×2400, Chrome WebAPK). Raw evidence → `evidence/store-first/phase-d-v4/push/`.
**Note on §0.7**: 375px settings screenshots taken first (`p1-01`, `p1-02`), then 1440px (`p1-03`+). Android is 412dp-class phone width natively.

## DID

- **P1 (desktop)**: 2 full runs (10:17, 11:02). Signed in as QA member, granted notifications, `POST fcmregistrations.googleapis.com/…/registrations → 200/201`, `POST …/rest/v1/fcm_tokens?on_conflict=token`, Settings → Notifications → **Send test notification** (2 sends/run). Backgrounded the tab to exercise the SW path; captured foreground `onMessage` toast too.
- **P2 (Android PWA)**: booted emulator, installed the site as a **WebAPK** ("Install app" dialog → `WebappActivity`, `display-mode: standalone` = true), signed in inside the PWA, allowed the native prompt via ADB, registered the device, sent a test with the **screen locked**, captured lock-screen + `dumpsys notification --noredact`, then **tapped the notification** in the shade.
- **P5**: verified business-push sources live (order shipped, support reply, session payment decision, achievements) from `push_dispatch_attempts` + `notification_history` + `support_delivery_jobs`.
- **P6**: verified 0 stale queued outbox rows (2 tables) at 11:03 UTC.
- **P7**: admin `push-diagnostics` → filtered QA member → selected **one QA token** → **"Re-run diagnostics" (probe)**. Did NOT press "Run test dispatch".
- SQL negative controls: counted `flex_match_proposed:%` (2 rows exist — L8's "never existed" is outdated), counted stale queued jobs (0), compared platform values before/after each persist.

## EVIDENCE

### P1 — desktop Chrome: **PASS (core)** (delivered-stamp sub-expectation FAILED → D-196)
- `fcm_tokens` `9dc34087-b4a0-4724-bc2d-5e4c16e9d566` platform=`desktop`, created 11:02:05, `last_seen_at` 11:02:20 (2nd run). 1st run: `67fc9c9e-…` created 10:17:08 (later vanished → D-197).
- `push_dispatch_attempts` `source='settings.test_push'`, `ok=true`, `status_code=200`, `invalid_token=false`, platform=`desktop`: 2×8 rows @11:02:12.676 / 11:02:21.450 (and 2×7 @10:17:14.496 / 10:17:28.633). Network: `firebase-config → 200`, FCM registration `→ 200`, `fcm_tokens` upsert 201 (`p1-diag.json` net[]).
- `notification_history` `dedupe_key LIKE 'push_test:%'` (F-011 live-proven): `6e8fe4a0-4c02-4f0b-9363-6391ec21cf33` (11:02:11), `e75683a5-c096-4d3a-8453-7ff5fbf384b2` (11:02:20); 10:17 pair `8deb6154…`/`b71183c4…`; plus 10:45/10:57 rows.
- UI: sonner "**Test push delivered to 8 devices**"; foreground FCM toast "ILWIR test notification / No Ego. Just ILWIR — this push confirms delivery on this device. [Open]" captured in `p1-diag.json.toast2`.
- `delivered_at` **== `created_at` exactly** on every standard row (default now() at insert; SW stamp did not apply) → D-196. Screenshots `p1-01…p1-06`, `p1b-hidden-page.png`; diag `p1-diag.json`, `p1b-diag.json`.

### P2 — Android PWA (emulator): **PASS** (with 2 defects D-195/D-198)
- Install: WebAPK dialog "Install app / ILWIR SPORTS"; activity `com.android.chrome/org.chromium.chrome.browser.webapps.WebappActivity`; CDP: `matchMedia('(display-mode: standalone)').matches === true` for `…/?source=pwa`.
- Sign-in in PWA OK (`POST /auth/v1/token?grant_type=password → 200`, `sb-mvsmlwgemeyhdeaecimf-auth-token` present). Native prompt "ilwirsports.app wants to send you notifications" → tapped **Allow** (ADB, bounds `[779,1260][1010,1386]`); page then showed "**Enabled on this device**".
- `fcm_tokens` `1272292b-0623-43a4-b1d5-34daf1076005` platform=`android-pwa` created 10:43:03, `last_seen_at` 10:57:02 (UA Android).
- `push_dispatch_attempts` @10:57:07.440: batch of 7 incl. token `…2GTGx6lcZheU` **platform=`android-pwa`, ok=true, 200, source='settings.test_push'**.
- **Locked-screen delivery**: app backgrounded (HOME), send fired via CDP, `input keyevent 26` lock, wake → `dumpsys notification --noredact` shows **2 active NotificationRecords** `pkg=com.android.chrome`, channel `web:https://ilwirsports.app`, `tickerText=ILWIR test notification`, `android.text=No Ego. Just ILWIR — this push confirms delivery on this device.` (`p2-dumpsys-ilwir.txt`; lock screen `p2-10-lockscreen.png`; shade dump `ui-shade.xml`).
- **CLICK PROVEN**: tapped the notification (10:58:45) → `notification_history` `8c212197-7296-43b3-a7d7-711cce57f1c5` (push_test row) `clicked_at = opened_at = 2026-10-08 10:58:47.487` — **first-ever `clicked_at` on a `push_test` row** (L8: 0/50 ever).
- `delivered_at` on that row still == `created_at` → D-196 (device delivery proven by dumpsys, DB stamp absent).

### P5 — business pushes: **PARTIAL PASS**
- **Order shipped: PASS.** `admin.updateOrderStatus` 12 attempts @09:27:06.844 / 09:27:15.166, ok=true 200, platform=desktop; history `order_shipped:9383d36c-…` (QA member, 09:27:14) + `order_status_packed:9383d36c` (09:27:06); second user `order_shipped:071a0ffa-…` @10:16:13.
- **Support reply: PASS.** `support_delivery_jobs` `fff9c58a-…`, `a848e4fc-…`, `69d02ab9-…` status=**accepted**, `attempts=1`, `accepted_token_ids` = 6 token ids (09:27:13/14) with matching `support_msg:*` history rows; the 10:16 `suppressed` trio belongs to user `37d05402-…` who has **no** fcm_tokens → suppression correct, not a defect.
- Bonus live sources: `mcp.host_decide_payment` 6 attempts ok=true 200 @10:29:06 (+`participant_payment:…:approved` history); `achievements.detection` 6 attempts ok=true 200 @09:23:23 (+`ach:…:rank_top_100`).
- Session join / waitlist-promote / cancel: **no events in window**; no such dedupe keys exist in history at all → not exercised (see NOT DONE). Flex propose: last fired 2026-10-06 12:21:56 (`flex_match_proposed:%` = 2 rows) → not exercised today.

### P6 — outbox drain: **PASS**
- At 11:03 UTC: `support_delivery_jobs` queued&attempts=0 older than 10 min = **0**; `store_paid_delivery_jobs` same = **0**. Today's support jobs are all `accepted`/`suppressed` with attempts≥1; no backlog since 10-04 (8 `store_paid` `failed attempts=5 last_error=store_paid_payment_unavailable` are pre-window legacy).

### P7 — admin probe: **PASS**
- `/admin/push-diagnostics` as QA admin (filter "qa-member", 117-row table), selected 1 QA token, clicked "Re-run diagnostics" → `push_dispatch_attempts` @11:00:26.817 `source='admin.probe'`, `ok=true`, `status_code=200`, `invalid_token=false`, tail `…2GTGx6lcZheU`. Screenshots `p7-01…p7-04`, `p7-diag.json`. "Run test dispatch" NOT pressed.

## FAILED

- **D-195 · P3 · lane-PUSH-v4 · Same device token flip-flops `platform` (`android-pwa` ↔ `web`)** · Steps: install PWA → register (standalone) → open the same site in a normal Chrome tab / tap notification (opens tab) → observe `fcm_tokens.platform`. · Expected: an installed Android PWA keeps `platform='android-pwa'` (or a documented precedence rule). · Actual: row `1272292b-…` was `android-pwa` @10:43:03 and @10:57:02, then a non-standalone tab re-persisted the same token @10:58:48 → `platform='web'`; admin diagnostics then shows `WEB` for an Android PWA device; the 11:02 batch and admin probe rows recorded platform=`web` for that device. · Evidence: `p7-02-filtered.png` ("QA Member … WEB … 2GTGx6lcZheU"), SQL rows above, `p2c/p2f-diag.json`. · Suspected: `src/lib/fcm.ts` `persistToken()` writes `platform: detectFcmPlatform()` on every upsert (last-writer-wins, no "most specific wins"); `src/lib/push-diagnostics.functions.ts` listUserFcmTokens reads it verbatim.
- **D-196 · P2 · lane-PUSH-v4 · `delivered_at` is never set by the service worker for standard notifications** · Steps: deliver a real push to a locked Android device (dumpsys proves the notification), compare `delivered_at` vs `created_at`. · Expected (brief P1): `delivered_at` set by the service worker on delivery. · Actual: 100% of standard rows have `delivered_at == created_at` (DB `DEFAULT now()` at insert), incl. rows whose OS notification was proven delivered (`8c212197` 10:45, `e2ee4732` 10:57); the SW `type:'delivered'` track is a no-op because the endpoint only stamps when `delivered_at IS NULL`. Only rows inserted with explicit NULL can ever be stamped (the single historical late stamp: `de873745…` support_msg +36.5 s, 10-06). Clicks DO work (`8c212197.clicked_at` 10:58:47) → endpoint/token gate healthy. · Evidence: SQL above, `p2-dumpsys-ilwir.txt`, `p1-diag.json`, `p2f-diag.json`. · Suspected: `src/lib/notify.server.ts` history insert omits `delivered_at` (rows get `now()`), while `src/routes/api.public.push-track.ts` stamps delivered only under a NULL guard (live build adds a signed `trackToken`; guard behavior unchanged).
- **D-197 · P3 · lane-PUSH-v4 · `fcm_tokens` row disappeared with no trace / no audit trail on token deletion** · Steps: create fresh desktop token @10:17:08, observe table again @10:29:07. · Expected: a deleted token has a cause (prune on FCM UNREGISTERED, admin delete) that is observable. · Actual: `67fc9c9e-…` (created 10:17:08.525, last_seen 10:17:25.748) is gone by 10:29:07 (the 10:29:07 `mcp.host_decide_payment` batch covers only the other 6 tokens); no `push_dispatch_attempts` row for that token after 10:17:28, no `admin.probe`/`admin.retry` rows, no client_error. Cannot attribute: my session's own P1b re-register attempts did not delete it; another concurrent lane's admin diagnostics "Delete tokens" test is a plausible source. Root gap: token deletion paths (`bulkDeleteFcmTokens`, `unregisterDevice`, dispatcher prune) write no audit record. · Evidence: SQL 10:17 vs 10:29 attempt lists; `p1-diag.json`. · Suspected: `src/lib/push-diagnostics.functions.ts` `bulkDeleteFcmTokens` (~L185-199, no log) + `src/lib/fcm.ts` `unregisterDevice` (~L650-673).
- **D-198 · P2 · lane-PUSH-v4 · False-success toast "Push enabled · device registered" when the persist is silently skipped (no auth session)** · Steps: fresh PWA install, grant notification permission, open Settings→Notifications, tap the register button while the session is absent/stale. · Expected: either a real `fcm_tokens` row, or an error state (the code already has "Sign-in not ready — device will register once you're signed in"). · Actual: toast "**Push enabled · device registered**" at 10:36:45, yet **no `fcm_tokens` row** was created (verified 10:36–10:40); the device only registered after explicit sign-in (10:43:03). The no-uid branch of `persistToken` returns without throwing, so the caller toasts success on token truthiness. A user can believe push works while the server has no device — silent push failure. · Evidence: `p2a-diag.json` (toast + `fcmregistrations … → 200`, zero rows), `p2b-diag.json` (sign-in needed later), SQL before/after. · Suspected: `src/lib/fcm.ts` `persistToken()` no-session early-return (~L553-570) + `src/routes/settings.notifications.tsx` `enableAndRegister()` toasting on `tok` truthiness (~L873-904).

## BLOCKED

- **P3 Android Capacitor APK** — no APK exists: no `android/` native project, `find -name '*.apk'` = 0 hits; `capacitor.config.ts` present but never built/signed. Reason: build artifact absent (owner/toolchain), cannot `adb install`.
- **P4 iOS PWA (iOS 16.4+)** — no iPhone/iPad available. Reason: device/owner. (`fcm_tokens` has 0 `ios-pwa`.)
- **P1 desktop `clicked_at` via real OS toast** — Playwright/CDP cannot click a Windows toast; the SW `notificationclick` path is instead proven end-to-end on Android (P2). Reason: harness.
- **P5 session join / waitlist promote / cancel** — no such events occurred in the window and no historical dedupe keys exist; needs another lane to trigger a join/promotion/cancel against a QA device. Reason: lane dependency.
- **P5 Flex propose** — `flex_match_proposed:%` last fired 2026-10-06 (2 rows); no propose in the v4 window (needs L5). Reason: lane dependency.

## NOT DONE

- No OS-toast screenshot on desktop; no desktop `clicked_at` (see BLOCKED).
- P3/P4 not run (no artifact/device).
- No membership-receipt / campaign push exercised (out of scope for this lane's cases).
- `delivered_at` SW stamp: not fixable from QA side; documented as D-196.
- Did not press "Run test dispatch" in `/admin/push-diagnostics` (per §0.5) — so live outbox drain via that button remains unverified (P6 verified via tables instead).
- `dumpsys notification` after the tap was not re-captured (shade was consumed); the click proof is the DB stamp + shade dump before tap.

## NEXT

1. **Fix D-196 (highest value):** insert `delivered_at: null` in `notify.server` history rows (or drop the NULL guard in `push-track` for `delivered`) so the SW stamp becomes observable; then `delivered_at` becomes a real delivery metric for all categories, not just support.
2. **Fix D-195:** make `persistToken` platform precedence deterministic (e.g., never downgrade `android-pwa`/`ios-pwa` → `web`/`desktop` for the same token; or key tokens per display-mode). Admin diagnostics + any platform-segmented logic currently mislabels installed PWAs.
3. **Fix D-198:** surface the no-session persist skip as an error/`setupIncomplete` state (the internal state already exists) instead of a success toast.
4. **Add audit logging (D-197):** log token deletions with actor + reason (admin bulk delete, unregister, dispatcher prune); re-check whether any lane pressed "Delete tokens" during the run window.
5. Correct the L8 record: `flex_match_proposed:%` HAS fired (2 rows, 2026-10-06 11:58/12:21) — flex propose push path is historically proven; only today's window lacks a propose.
6. Re-test P3/P4 when a signed debug APK / an iPhone exists; P3 also needs `npx cap add android` + build.

## SKILLS TABLE

| Skill | Loaded | Applied |
|---|---|---|
| unified-notifications-ops | yes | Classified the lane by source/gate/channel/action; separated "server accepted" (attempts ok=true) from "device delivered" (dumpsys) and from "DB stamped" (delivered_at/clicked_at); flagged the silent-failure cases (D-196 delivered stamp, D-198 false-success toast, D-195 mislabel) per "silent failure cases where important things are not being surfaced" |

## self-score /10

**8/10.** P1+P2 acceptance fully proven live on real desktop and a real Android WebAPK (token rows, 200 attempts, `push_test` history, lock-screen OS notification via dumpsys, and the **first-ever `clicked_at`**), P5 order/support/payment sources verified, P6 clean, P7 probe PASS; deductions: P3/P4 BLOCKED (no APK/iOS), desktop `clicked_at` not directly clickable in-harness, and 4 real defects found (D-195…D-198) that the build still needs to fix.
