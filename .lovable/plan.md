# Firebase Web Push — Registration Status Report (read-only inspection)

## Direct answer

**The `API key not valid` error is still occurring — right now.** No fresh registration has succeeded.

Evidence pulled from the connected production database and the live config endpoint:

- `client_errors` where `source = 'fcm-registration'`: most recent occurrence
  **2026-08-17 17:07:56 UTC** (minutes before this check), with
  `errorCode: installations/request-failed` and server payload:
  `400 INVALID_ARGUMENT — "API key not valid. Please pass a valid API key."`
  (`requestName: Create Installation`, permission state `granted`, platform `desktop`,
  route `/product/ilwir-home-kit`).
- `fcm_registration_failure_metrics` (7-day view): failures bucketed at
  15:00, 16:00 and 17:00 UTC **today**, 2,600+ total occurrences, all
  `installations/request-failed`.
- `fcm_tokens`: **0 rows, ever**. No device has ever completed registration.
- `fcm_sw_failures`: 0 rows (service-worker stage is not the blocker; the
  failure happens earlier, at Firebase Installations).

## Important date discrepancy

The request refers to secrets updated on **Aug 18, 2026**, but the current
server time is **Aug 17, 2026 17:08 UTC** — that date has not happened yet.
So one of these is true and must be resolved before drawing conclusions:

1. The intended update date was Aug 17 (today) — in which case the update is
   already in effect and **still failing** (errors at 16:29, 17:07 today).
2. The update has not actually been applied yet — in which case these logs
   simply pre-date it and prove nothing about the new key.

`FIREBASE_API_KEY` and `FIREBASE_VAPID_PUBLIC_KEY` both exist in project
secrets (values are encrypted and not readable by me).

## What the config endpoint currently serves

`/api/public/firebase-config` returns identical values on preview and on
`https://ilwirsports.app`: a 39-char `apiKey` (correct length/prefix shape),
`ilwirsports*` auth domain and project id, sender id, app id, and an 87-char
VAPID key. So the key is being delivered to the client — Google is rejecting
it, which points at the key itself, not at plumbing.

Given a well-formed key that Google calls invalid, the realistic causes are:

- The key has **API restrictions** that exclude the **Firebase Installations API**
  (and/or **FCM Registration API**) — the single most common cause of this exact
  400 with a valid-looking key.
- The key has **HTTP referrer restrictions** not covering
  `ilwirsports.app`, `www.ilwirsports.app`, and the `*.lovable.app` preview host.
- The key belongs to a different Google Cloud project than `projectId`, or was
  deleted/regenerated in Cloud Console without the secret being updated.
- The Firebase Installations API is not enabled on the project.

## Exact next verification needed (logs are conclusive for "still failing", inconclusive for "is the new key good")

Run these in order; each is decisive on its own.

1. **Direct key probe (no app involvement).** Call the same endpoint the SDK
   calls, with the key the site currently serves:
   `POST https://firebaseinstallations.googleapis.com/v1/projects/<projectId>/installations?key=<apiKey>`
   with body `{"appId":"<appId>","sdkVersion":"w:0.6.4","fid":"<22-char fid>","authVersion":"FIS_v2"}`.
   - `200` → the key is good; the browser errors are stale/cached SDK state.
   - `400 API key not valid` → the key in secrets is still bad; stop and fix in
     Google Cloud Console before any code work.
2. **Cloud Console check** (requires the project owner, I cannot do this):
   Google Cloud Console → APIs & Services → Credentials → the Browser key used
   for `FIREBASE_API_KEY` → confirm *Application restrictions* include
   `ilwirsports.app`, `www.ilwirsports.app`, `*.lovable.app`, and *API restrictions*
   include **Firebase Installations API**, **FCM Registration API**, and
   **Firebase Cloud Messaging API**. Also confirm the key lives in project
   `ilwirsports*`.
3. **Confirm the new secret is actually deployed.** After any secret change the
   app must be re-published; then re-fetch `/api/public/firebase-config` on the
   production domain and compare the `apiKey` value against the one in Console.
4. **Fresh-device retry.** On a signed-in device, clear site data (the Firebase
   Installations FID is cached in IndexedDB `firebase-installations-database`,
   so a bad FID keeps retrying), reload, grant permission, then check:
   - `select count(*) from fcm_tokens;` → must become > 0.
   - `select max(last_seen_at) from client_errors where source='fcm-registration';`
     → must stop advancing.
5. **End-to-end delivery proof.** Once a token exists, use Settings →
   Notifications → *Send test push* (`sendTestPushToSelf`) and confirm
   `pushed > 0` plus an actual tray notification with the tab closed.

## Remaining unverified

- Whether the Aug 18 secret update exists at all (date is in the future).
- The actual secret values (encrypted; not inspectable from here).
- Google Cloud key restrictions (no Console access from this environment).
- Android PWA / iOS behaviour — all logged failures so far are `platform: desktop`.

No files were changed and no code was edited during this inspection.
