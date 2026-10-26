# Native acceptance readiness — SB-18

Task: SB-18 / 007 T064 / 022 T305 (FR-031). Status: **owner-gated**. This document records acceptance **criteria** only. Every runtime outcome below is `UNVERIFIED` — no physical device, emulator, simulator, signed build or store account was available to this worker, and none was used.

Scope of inspection (per lane instruction, nothing else): `capacitor.config.ts`, `android/`, `ios/`, `package.json`. Supporting source read only to name what each criterion must exercise (`src/lib/native-bridge.ts`, `src/lib/native-push.ts`, `src/lib/native-share.ts`, `src/lib/camera-permission.ts`, `src/routes/sessions_.$sessionId.scan.tsx`, `src/routes/[.]well-known.*`, `MOBILE_DEPLOYMENT.md`). No secret, `.env`, keystore or credential was read.

## 0. Project state found on disk

| Fact | Evidence |
|---|---|
| Capacitor config exists | `capacitor.config.ts:1-45`; `appId: "com.ilwirsports.app"` (`:4`), `appName: "ILWIR SPORTS"` (`:5`), `webDir: "dist/client"` (`:6`). |
| 13 Capacitor packages are declared runtime dependencies | `package.json:64-76` (`@capacitor/android`, `app`, `cli`, `core`, `filesystem`, `haptics`, `ios`, `keyboard`, `network`, `push-notifications`, `share`, `splash-screen`, `status-bar`). Verified with `node -e` over `package.json`: 13 in `dependencies`, 0 in `devDependencies`. |
| **`android/` is ABSENT** | `ls -d android` → no such directory. Confirmed by directory test. |
| **`ios/` is ABSENT** | `ls -d ios` → no such directory. Confirmed by directory test. |
| `dist/client` (the configured `webDir`) is ABSENT | Directory test on `dist/client`. |
| No `cap`/`capacitor` npm scripts | `grep -c '"cap' package.json` → 0; the full `scripts` block (`package.json:6-62`) has no `cap add`, `cap sync` or `cap open` entry. |
| Native projects are generated, not committed | `MOBILE_DEPLOYMENT.md:9-19` instructs `npx cap add ios` / `npx cap add android` / `npx cap sync` as one-time local setup. |

**Consequence:** this repository cannot produce a native binary today. Every criterion below is therefore blocked on the same precondition — `npm run build` (to create `dist/client`) followed by `npx cap add ios|android` and `npx cap sync` on a machine with Xcode / Android Studio. That precondition is an owner action; it was **not** performed here (it needs a build and an install, both outside this lane).

## 1. Acceptance criteria

### A. Verified push delivery

| # | Criterion | How it is proven | Current status |
|---|---|---|---|
| A1 | On a real Android 13+ device, a signed-in user is prompted for `POST_NOTIFICATIONS` and granting it registers an FCM token. | Device: fresh install → sign in → trigger the push prompt from a user gesture. Then read the user's `fcm_tokens` row. | UNVERIFIED — needs a device. Token row is written by `src/lib/native-push.ts` (`claimFcmToken` import at `:18`, platform values `android-apk`/`ios-app` at `:26-31`). Table shape confirmed at `src/integrations/supabase/types.ts:2799-2816` (`platform`, `token`, `user_id`, `last_seen_at`). |
| A2 | On iOS, the APNs→FCM path registers a token. | Device: iOS alert/sound/badge prompt, then `fcm_tokens.platform = 'ios-app'`. | UNVERIFIED — needs a device **and** the AppDelegate messaging bridge that `src/lib/native-push.ts:11-12` says is documented in `MOBILE_DEPLOYMENT.md`; that file's push section (`:80-86`) does **not** contain AppDelegate code. Gap noted below. |
| A3 | A push delivered while the app is closed shows on the lock screen and tapping it opens the correct in-app deep link. | Device: force-quit, send a campaign, observe lock screen, tap, confirm the destination route. | UNVERIFIED — needs a device. Server-side notification block behaviour is asserted only in the docblock at `src/lib/native-push.ts:13-15`; not verified by this audit. |
| A4 | The web build is unaffected (push is a no-op without the native shell). | `isNativeApp()` returns false when `window.Capacitor` is absent (`src/lib/native-push.ts:22-25`). | LOCAL_SOURCE_ONLY — read, not executed on a device or browser. |
| A5 | The undeclared-dependency build break cannot recur. | `src/test/push-gate-017.test.ts` pins the pre-push guard. | NOT RUN in this task (out of SB-A scope); file exists at `src/test/push-gate-017.test.ts:1-26`. |

### B. Deep linking

| # | Criterion | How it is proven | Current status |
|---|---|---|---|
| B1 | An `https://ilwirsports.app/...` Universal Link on iOS opens the app, not Safari. | Device: tap a link in Messages/Mail, app opens to the route. Requires a signed build with the Associated Domains entitlement. | UNVERIFIED — needs a device + signed build. Route handler exists at `src/routes/[.]well-known.apple-app-site-association.ts:47-58`. |
| B2 | An `https://ilwirsports.app/...` App Link on Android opens the app. | Device: tap a link, app opens. Requires a signed build with the intent filter and a matching `assetlinks.json`. | UNVERIFIED — needs a device + signed build. Route handler exists at `src/routes/[.]well-known.assetlinks[.]json.ts:27-38`. |
| B3 | The custom scheme opens the app and routes internally. | Device: `adb shell am start -a android.intent.action.VIEW -d "com.ilwirsports.app://session/x"`. | UNVERIFIED — needs a device. Scheme parsing exists at `src/lib/native-bridge.ts:117-129` (`urlToInternalPath`) and is wired at `:201-209`. |
| B4 | A deep link preserves SPA state (router navigation, not a hard reload). | Device: from a scrolled/modal state, open a deep link, confirm state handling. | UNVERIFIED — needs a device. `router.navigate` with a `window.location.assign` fallback at `src/lib/native-bridge.ts:205-208`. |
| B5 | **The published AASA and assetlinks values match the app identity.** | Compare the live endpoints against the built app's bundle id / package and signing fingerprint. | **MISMATCH FOUND IN SOURCE — will fail on a real device.** `capacitor.config.ts:4` sets `appId: "com.ilwirsports.app"`, but `src/routes/[.]well-known.apple-app-site-association.ts:17` ships `appID: "TEAMID.app.ilwirsports"` (placeholder `TEAMID`, wrong bundle order) and `src/routes/[.]well-known.assetlinks[.]json.ts:18` ships `package_name: "app.ilwirsports"` (not `com.ilwirsports.app`) with a placeholder fingerprint `AA:BB:…:99` (`:20-22`). Both files carry "replace when provisioned" comments (`AASA:5-6`, assetlinks `:4-6`). `MOBILE_DEPLOYMENT.md:37` also states the bundle id is `com.ilwirsports.app`. See Gap G1. |
| B6 | Every path advertised in AASA resolves to a real route. | Cross-check the `paths` list against `src/routes/`. | **PARTIAL.** `AASA:18-35` lists `/u/*`, `/session/*`, `/join/*`, `/club/*`, `/clubs/*`, `/invite/*`, `/ref/*`, `/deen/*`, `/store/*`, `/host`, `/elite`, `/verify/*`, `/discover`, `/saved`. Routes exist for `u.$handle.tsx`, `session.$slug.tsx`, `join.$slug.tsx`, `club.$clubId.tsx`, `clubs.$clubId.tsx`, `invite.$code.tsx`, `ref.$handle.tsx`, `_tabs.deen.tsx`, `_tabs.store.tsx`, `host.tsx`, `elite.tsx`, `verify.$tier.tsx`, `discover.tsx`. **No `/saved` route exists** (`ls src/routes | grep -i saved` → none). See Gap G2. |
| B7 | Android hardware back pops history, then exits at root. | Device: navigate three levels deep, press back repeatedly. | UNVERIFIED — needs a device. `src/lib/native-bridge.ts:212-220`. |
| B8 | Resume after a long background refreshes auth and query cache. | Device: background 30+ min, foreground, confirm no silent logout and fresh data. | UNVERIFIED — needs a device. `src/lib/native-bridge.ts:222-245`. |

### C. Camera and QR

| # | Criterion | How it is proven | Current status |
|---|---|---|---|
| C1 | The scan route opens the rear camera and decodes a real session QR. | Device: open `/sessions/:id/scan`, grant camera, scan a QR generated by the app. | UNVERIFIED — needs a device. Scanner uses `Html5Qrcode` with `facingMode: "environment"` at `src/routes/sessions_.$sessionId.scan.tsx:464-470`. |
| C2 | Denying camera permission shows the classified error and falls back to manual entry. | Device: deny the OS prompt; confirm the message and that manual code entry is reachable. | UNVERIFIED — needs a device. `classifyCameraError` path at `scan.tsx:475-479`; `setManualOpen(true)` at `:478`. Helper `src/lib/camera-permission.ts:6-30`. |
| C3 | Camera works inside the native WebView (not just Safari/Chrome). | Device: repeat C1 inside the Capacitor shell. Requires `NSCameraUsageDescription` (iOS) and `android.permission.CAMERA` in the generated projects. | UNVERIFIED — needs a device **and** the native projects, which are absent (section 0). Neither usage string exists in this repo because there is no `ios/` or `android/` directory to hold it. See Gap G3. |
| C4 | Image-based QR upload still verifies (non-camera path). | Device or desktop: upload a QR screenshot, confirm `jsQR` decode and validation. | UNVERIFIED — needs a device/browser run. Source: `src/lib/qr-validator.ts:11,149`, `src/lib/payment-image-utils.ts:5,89`. |
| C5 | A cancelled or ended session blocks scanning. | Device: cancel the session, then open the scan route. | UNVERIFIED — needs a device. Guard at `scan.tsx:450-462`. |
| C6 | Attendance validation still requires a QR-backed record (a host alone cannot validate). | Device: attempt host-mark without a scan; confirm the documented behaviour. | UNVERIFIED — needs a device. Copy at `src/components/sessions/ParticipantActionSheet.tsx:111,126` describes host-marked as "not verified", which is consistent with the rule but is **not** proof of enforcement. |

## 2. Gaps found (source-level, actionable without a device)

| ID | Gap | Evidence | Owner action |
|---|---|---|---|
| **G1** | AASA `appID` and assetlinks `package_name`/fingerprint do not match `capacitor.config.ts` `appId`. Deep links will fail even on a correctly built app. | `capacitor.config.ts:4` vs `src/routes/[.]well-known.apple-app-site-association.ts:17` and `src/routes/[.]well-known.assetlinks[.]json.ts:18-22`. | Replace with the real TEAMID + `com.ilwirsports.app` and real SHA-256 fingerprints **before** device testing. This is a production change, outside SB-A. |
| **G2** | `/saved` is advertised in AASA paths but no such route exists. | `AASA:32` vs `ls src/routes | grep -i saved` → none. | Remove the path or add the route. Production change, outside SB-A. |
| **G3** | No `ios/` or `android/` project exists, so no camera/push usage descriptions or entitlements exist yet. | Section 0 directory tests. | Run `npx cap add ios|android` after `npm run build`; then add `NSCameraUsageDescription`, `NSUserNotificationsUsageDescription`, Associated Domains, `android.permission.CAMERA`, `POST_NOTIFICATIONS` and the App Links intent filter. |
| **G4** | `MOBILE_DEPLOYMENT.md` push section is stale: it says push is "optional, later" and tells you to `npm i @capacitor/push-notifications`, but the package is already a dependency (`package.json:73`) and the code path exists (`src/lib/native-push.ts`). It also references an AppDelegate messaging bridge "documented in MOBILE_DEPLOYMENT.md" that the file does not contain. | `MOBILE_DEPLOYMENT.md:80-86` vs `package.json:73` and `src/lib/native-push.ts:11-12`. | Correct the doc when the device lane starts. Doc-only, outside SB-A's allow-list. |

## 3. Device test matrix the owner must run

Each row is one manual run. Record device model, OS version, app build, and the observed result. Do not mark a row PASS from a simulator if the criterion names a camera or lock screen.

| # | Device | Action | Expected | Result |
|---|---|---|---|---|
| 1 | Android 13+ physical | Install signed AAB from internal testing, sign in, accept push | `fcm_tokens` row with `platform='android-apk'` | UNVERIFIED |
| 2 | Android 13+ physical | Force-quit, send campaign, tap lock-screen notification | App opens to the deep link | UNVERIFIED |
| 3 | Android physical | Tap an `https://ilwirsports.app/session/...` link in Chrome | App opens, not browser | UNVERIFIED |
| 4 | Android physical | `adb` custom-scheme intent | App opens to the route | UNVERIFIED |
| 5 | Android physical | Hardware back ×3 then back at root | History pops, then app exits | UNVERIFIED |
| 6 | iOS physical | Install via TestFlight, sign in, accept push | `fcm_tokens` row with `platform='ios-app'` | UNVERIFIED |
| 7 | iOS physical | Tap a Universal Link in Messages | App opens, not Safari | UNVERIFIED |
| 8 | iOS physical | Deny camera, open scan route | Classified denial copy + manual entry reachable | UNVERIFIED |
| 9 | iOS + Android physical | Scan a real session QR | Attendance recorded as QR-verified | UNVERIFIED |
| 10 | iOS + Android physical | Background 30+ min, foreground | Session still valid, data refreshed | UNVERIFIED |

## 4. What this document does not claim

- No build was produced, no `cap sync` was run, no binary was installed, and no device or emulator was touched. Every `UNVERIFIED` above is unproven, not "probably fine".
- Store readiness (privacy policy URL, screenshots, age rating, Data Safety form) is listed in `MOBILE_DEPLOYMENT.md:50-74` and is entirely outside this audit; nothing there was verified.
- G1–G4 are source observations. They are not device failures, because no device run happened.
