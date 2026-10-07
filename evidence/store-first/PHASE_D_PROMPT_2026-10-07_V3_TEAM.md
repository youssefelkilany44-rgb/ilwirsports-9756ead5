# PHASE D v3 — Team live acceptance of ILWIR SPORTS (Spec 015 + 016 + 017)

Paste into a lead agent (gstack-lead). It creates a team, runs the lanes in parallel, and writes ONE report:
`evidence/store-first/PHASE_D_REPORT_2026-10-0X_V3.md`.

Hard rules are the same as v2:
- HitPay stays sandbox.
- Never message the Lovable agent.
- QA accounts only.
- SQL is SELECT only. Writes need an explicit BEGIN/COMMIT and are owner-approved.
- Negative control before any "absent" claim.
- Every lane reports `DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / self-score`.
- **Usage:** run at most 4 lanes at a time (v2 tripped the 429 limit with 10). Use `model: "lite"` for read-only lanes.

## Step 0 preflight (lead)
1. `/version.json` build ≥ `4dd131aea`. If older, stop and ask the owner to Publish.
2. Live checks:
   - `select count(*) from user_roles where role='admin'` = 2 (owner + qa-admin)
   - `pg_policy` for `flex_match_results` SELECT is "readable in season"
   - `has_function_privilege('authenticated','public.flex_void_match_effects(uuid)','execute')` = false
3. Webhooks: the last 2 h of `webhook_events` has no "Invalid signature (tried 1 salt, header delivery" rows. If present → OI-1 is not done; mark S6 BLOCKED (owner).

## NEW — real-phone emulation (Lane M)

**Android — real Google Play image, installed on this PC (2026-10-07):**
- SDK: `D:\codex-toolchain\android-sdk`
- AVD: `ilwir_pixel` (Pixel 7, Android 15, `google_apis_playstore`, x86_64), AVD home `D:\codex-toolchain\avd`
- JDK: `D:\codex-toolchain\jdk17\current`

```bash
export ANDROID_SDK_ROOT='D:\codex-toolchain\android-sdk' ANDROID_AVD_HOME='D:\codex-toolchain\avd'
/d/codex-toolchain/android-sdk/emulator/emulator.exe -avd ilwir_pixel -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect -no-snapshot -memory 3072 &
ADB=/d/codex-toolchain/android-sdk/platform-tools/adb.exe
$ADB wait-for-device; until [ "$($ADB shell getprop sys.boot_completed | tr -d '\r')" = 1 ]; do sleep 5; done
$ADB shell am start -a android.intent.action.VIEW -d https://ilwirsports.app/ com.android.chrome
$ADB forward tcp:9333 localabstract:chrome_devtools_remote   # then Playwright: chromium.connectOverCDP("http://127.0.0.1:9333")
$ADB exec-out screencap -p > shot.png                          # evidence screenshots
```

Use `export MSYS_NO_PATHCONV=1` before `adb shell` commands in Git Bash. Chrome's first run needs "Use without an account" → "No thanks".

**Android cases:**
- **M1** Install the PWA: Chrome menu → Add to Home screen, then launch from the home screen. `display-mode: standalone` must be true.
- **M2** Push permission:
  - Settings → Notifications → allow.
  - `fcm_tokens` row with platform `android-pwa`.
  - Send test → `push_dispatch_attempts` ok.
  - **Lock screen:** `$ADB shell input keyevent 26` (screen off), send a test push, wake, screenshot the lock screen. Then `$ADB shell dumpsys notification --noredact | grep -i ilwir` must show the notification.
- **M3** Joiner flow on the phone:
  - Join a QA session.
  - The session page shows "Your check-in QR unlocks 30 min before kickoff" with a countdown (FR-017-26).
  - Inside the window, a real QR plus a 6-char backup code render and rotate.
- **M4** Host scan: a second context (desktop) as host opens `/sessions/<id>/scan`, types the backup code → the attendee flips to attended.

**iOS — what is possible:**
- There is no iOS Simulator on Windows (Apple only ships it with Xcode on macOS). The Windows "iOS emulators" (ipasim etc.) cannot run Safari web push.
- Use **Playwright WebKit with an iPhone device profile** (`devices["iPhone 15"]`) for layout and flows → evidence: screenshots.
- Real iOS web push needs an iPhone on iOS 16.4+:
  - Safari → Share → Add to Home Screen → open from the icon → Settings → Notifications → Allow.
  - `fcm_tokens` platform `ios-pwa`.
  - Lock the phone, send a test push, screenshot.
- Mark these **BLOCKED (owner device)** if no iPhone is available. A macOS runner with Xcode 14+ `xcrun simctl` can be used if available.

## Lanes (each case is PASS / FAIL / BLOCKED with evidence)

**L1 Security:**
- S1–S6 from v2
- `admin_insert` / `admin_update` / `admin_delete` on `sessions`, `session_participants`, `participant_payments`, `flex_matches` → `session_guard_required`
- `flex_void_match_effects` not executable by authenticated
- Flex results not readable by a signed-in non-member

**L2 Store shopper:**
- v2 B1–B11
- B4/B5/B6/B7 digital journeys are now unblocked: publish a QA digital product with an image (D-037 fixed)
- B12: forged receipt link shows "Receipt not found"

**L3 Admin store + MCP:**
- Cold hard reload of `/admin/store` → never stuck (error with retry within 8 s at worst)
- Duplicate SKU via `store_create_product_from_json` → refused, no orphan product
- `import_product_url_as_draft` with a real Shopee / AliExpress / Amazon URL works
- `store_manage_product_media`: add / remove / reorder / alt / make_primary on a LIVE QA product; removing the last photo is refused
- `store_manage_promo_code`: draft, then live with confirm, then pause
- `store_manage_marketing`: overview, then a banner (live with confirm), a bundle, a tier, then deactivate everything

**L4 Payments:**
- M3 sandbox refund via Admin → Orders → Refund. Expect: a HitPay refund id, `refund_requests` row, order refunded, digital entitlement revoked.
- M1 / M2 / M5 from v2
- Webhook header deliveries `signature_valid=true` once OI-1 is done

**L5 Flex:**
- F1 doubles join in Selangor Padel CHALLENGER (D-042) and smart placement
- Void a QA match → ratings, standings and Honours reversed
- Outsider cannot read results
- `/leagues/<id>/console` renders the organizer console (D-006)

**L7 MCP sessions — test in ChatGPT AND Gemini with the ILWIR connector. Record the transcript.**
- **C1:** say *"make a futsal session tonight 9–10pm at Seri Riana Residence, 16 players, include me, give me the link"*. Expect:
  - the assistant asks the missing questions with choices: free or paid, men/women/mixed, format 4v4/5v5/6v6, match style, level, visibility, indoor/outdoor
  - venue searched, with "Is this the location?"
  - a summary card, then create only after "yes"
  - `host_on_roster=true` and the share link
  - FAIL if `admin_insert` is used or any choice is filled without asking.
- **C2:** paid session → asks for the DuitNow QR → `host_upload_payment_qr` shows the merchant name → created with `payment_qr_verified=true`. A fake or non-MY QR is refused with a reason.
- **C3:** *"show me the roster and check-in details"* → `host_get_roster` (host marked `is_host`) + `host_get_checkin_code`. FAIL if `join_session_with_confirmation` is called.
- **C4:** a player says *"join it"* → join preview → confirm → session link + check-in guidance (+ payment step if paid).
- **C5:** edit time/venue → share link still works and the OG card shows the new title/time (MY time).
- **C6:** cancel, lock joins, message players, payment console approve/reject.

**L8 Push / email:** v2 P1–P6 plus Lane M (M2 lock screen). Native APK/iOS app push = BLOCKED until OI-2.

**L9 Design / a11y / perf:** v2 D1–D6, plus the check-in countdown pass at 375px.

**L10 SEO:** v2 O1–O6.

## Report
- GO / NO-GO for the HitPay live flip. GO requires:
  - 0 open P0/P1 in L1–L4
  - M3 refund PASS
  - webhook header deliveries verify
  - C1–C4 PASS in at least one assistant
- Defect ledger with file:line
- SKILLS TABLE per lane
