# QR + Proximity Attendance — Research & Architecture (2026-10-03)

Scope: research only. Repo inspected read-only: `D:/app/ilwirsports2/_codex_work/phase-c-0929`.
Principle kept: **a host alone never validates a session**. Every accepted attendance needs ≥2 independent signals.

## 0. What exists today (verified)

| Surface | Fact | Risk |
|---|---|---|
| Player pass | `mint_attendance_challenge` (`20260923091000_attendance_challenge_p1_repair.sql:59`): 256-bit random, hash stored, 60 s TTL, 6/min; `consume_attendance_challenge` single-use (`20260918090000_...sql:180`). Host scans with `html5-qrcode` (`src/routes/sessions_.$sessionId.scan.tsx:3`). | Good core. A 60 s pass can still be forwarded (WhatsApp) to a friend at the venue, and the host scans the friend's phone. **No device-location or device-binding signal.** |
| Self check-in | `checkin_with_qr_self(uuid,text)` (`20260918090000_...sql:314-398`) matches static `sessions.qr_token`, window = start−30 min…end (or +6 h), granted to `authenticated`. The migration comment (l.312-313) admits secrecy rests on a *pending* RLS revoke. | **Critical remote fraud:** the token never rotates, so a screenshot works for the whole window from anywhere. |
| Flex match QR | UUID, `qr_token_expires_at = now()+24h` (`src/lib/flex-leagues.functions.ts:892,982`), reusable; `record_flex_scan` checks only token/expiry/participant; client rate limit of 5 invalid tokens per 10 min (l.1866). | Reusable for 24 h, no proximity. |
| "200 m radius" | **Does not exist.** No geolocation/geofence code in `src/lib/attendance*`, `src/lib/sessions/*` or the scan route. The "200" hits are `preferred_distance_km BETWEEN 1 AND 200` and the `get_nearby_venues_with_sessions` radius clamp (1–200 **km**, `20260824210000_spatial_nearby_venues.sql:64`). `distance_m` in `analytics-registry.ts:58` is for the nearest-mosque feature. | We need to build it. |
| Geo infra | `sessions.lat/lng` and `venues.lat/lng` exist with btree indexes. Haversine is already used in SQL. **No PostGIS.** | Can reuse it. |

## 1. Rotating, short-lived, single-use tokens (industry patterns)

- **Ticketmaster SafeTix**: the barcode refreshes every 15 s inside the app, so screenshots stop working ([ticketmaster.com/safetix](https://www.ticketmaster.com/safetix)). A reverse-engineering write-up showed it is TOTP-style and generated on the client from secrets held by the app, which can be extracted to clone tickets ([conduition.io](https://www.conduition.io/coding/ticketmaster/)). **Lesson:** mint on the server (as ILWIR already does) and never ship long-lived seeds to the client. The rotation interval only limits how long a replay works. It does not prove anyone is present.
- **Rotating-barcode tickets generally**: any single code is valid for seconds, and scanners check it against server time ([barcodeticket.com guide](https://barcodeticket.com/guides/rotating-barcode-tickets/)).
- **Dynamic-QR attendance systems (2025-26)** combine a rotating server-signed QR, a GPS geofence and a device fingerprint, because rotation alone loses to a live relay (a friend in the room re-sending the code in real time) ([QRotation](https://github.com/Saket8538/QRotation), [QRCodeAttend](https://github.com/rajayush6200/QRCodeAttend), [czapp dynamic QR docs](https://docs.czappstudio.com/modules/attendance/dynamic-qr-attendance/)).
- **Takeaways for ILWIR:**
  - Use server time only. Accept the current time step plus one previous step (±1).
  - Keep the step at 10–15 s and the TTL at 30 s or less.
  - Make tokens single-use per (subject, session).
  - Store only a hash of each token.
  - Always pair the token with a **device-side presence signal**. A token proves possession, not location.

## 2. Geolocation proximity

**Accuracy.** `coords.accuracy` is a 95%-confidence radius in metres ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/GeolocationCoordinates/accuracy), [W3C Geolocation](https://w3c.github.io/geolocation/)). Indoor courts and futsal halls often give 30–150 m (Wi-Fi/cell positioning). Outdoor GPS with `enableHighAccuracy:true` usually gives 5–20 m. Use `maximumAge: 0` and `timeout: 10000`. Take the best of 2–3 fixes within 8 s.

**Spoofing.**
- **Web/PWA:** there is no mock-location flag. DevTools sensor overrides, browser extensions and OS mock apps all pass through, so treat web location as a **soft** signal.
- **Native (Capacitor):**
  - Android exposes `Location.isMock()` (API 31+) or `isFromMockProvider()`.
  - iOS 15+ exposes `CLLocation.sourceInformation.isSimulatedBySoftware` ([Apple](https://developer.apple.com/documentation/corelocation/cllocationsourceinformation/issimulatedbysoftware)).
  - Both are wrapped by `capacitor-location-plugin`, which includes a "last-known" check that still catches a planted fix after the mock app is switched off ([npm](https://www.npmjs.com/package/capacitor-location-plugin)).
  - Add device attestation: Play Integrity standard requests with a server nonce ([Android](https://developer.android.com/google/play/integrity/standard)) and Apple App Attest ([Cap-go plugin](https://github.com/Cap-go/capacitor-app-attest), "always verify server-side").
  - Official location plugin: [@capacitor/geolocation](https://capacitorjs.com/docs/apis/geolocation).

**Compare three points, not one:**
1. Player device vs venue (`sessions.lat/lng`, falling back to `venues`).
2. Host/scanner device vs venue (shows the host is actually there).
3. Player device vs host device at the same moment. This is the strongest geo signal against a relayed screenshot, because a remote player's own phone is far from the host.

**Distance math.**
- Haversine in SQL is sufficient for comparing one point with another (and already exists in the codebase).
- `ST_DWithin(geography, geography, metres)` is only worth adding for index-backed searches over many rows ([PostGIS](https://postgis.net/docs/ST_DWithin.html), [Supabase PostGIS](https://supabase.com/docs/guides/database/extensions/postgis)).
- **Recommendation:** add an immutable `public.geo_distance_m(lat1,lng1,lat2,lng2)` haversine function now, and adopt PostGIS later only if venue search needs it.

**PDPA Malaysia.** Location tied to a user ID is personal data. The PDPA 2010 Retention Principle says data must not be kept longer than necessary for its purpose. The 2024 amendment (Act A1727) adds breach notification, a DPO, data portability and processor obligations ([PDP gov.my](https://www.pdp.gov.my/ppdpv1/en/akta/personal-data-protection-amendment-act-2024/), [Act A1727 PDF](https://www.pdp.gov.my/ppdpv1/wp-content/uploads/2024/11/Act-A1727.pdf), [PwC summary](https://www.pwc.com/my/en/assets/publications/2024/pwc-my-pdpa-bills-key-consideration.pdf)).

Design:
- Raw lat/lng go into the RPC and **are never inserted**.
- Persist only `distance_m`, `accuracy_m`, a `geo_result` enum and pass/fail.
- Impossible-travel checks use **venue** coordinates of earlier accepted proofs, so they need no user coordinates.
- Purge proof signals after 180 days. Purge presence pings after 24 h.
- Add a privacy-notice line: "location is used once to confirm you're at the venue; we keep only distance."

## 3. Other proximity signals: browser support matrix (Oct 2026)

| Signal | Android Chrome PWA | iOS Safari / iOS PWA | Capacitor native | Verdict |
|---|---|---|---|---|
| Geolocation | Yes (no mock flag) | Yes (no mock flag) | Yes, plus mock flag and attestation | **Primary signal** |
| Web Bluetooth | Yes (Chrome/Edge/Samsung) | **No.** Apple has not shipped it in 2026 ([beacio](https://beacio.com/docs-md/is-web-bluetooth-supported-in-safari.md), [instantpwa](https://instantpwa.com/answers/pwa-bluetooth-access)) | Yes via [@capacitor-community/bluetooth-le](https://github.com/capacitor-community/bluetooth-le) | Phase 3, native only (host phone advertises a rotating BLE beacon) |
| Web NFC (`NDEFReader`) | Yes, Chrome Android 89+ only ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/NDEFReader), [openpwa](https://openpwa.net/reference/capabilities/web-nfc/)) | No | Yes via NFC plugins | Optional venue tag. Skip for MVP. |
| Audio/ultrasonic | Possible with getUserMedia, but noisy | Mic prompt, unreliable | Vendor SDKs (e.g. LISNR) | **Avoid.** Google dropped ultrasonic from Nearby; Nearby Messages has been shut down ([google/nearby#2280](https://github.com/google/nearby/issues/2280), [Nearby](https://developers.google.com/nearby)). Noisy courts and privacy optics make it worse. |
| `BarcodeDetector` | Yes (Chromium) | Not baseline; experimental per [MDN](https://developer.mozilla.org/en-US/docs/Web/API/BarcodeDetector) / [caniuse](https://caniuse.com/mdn-api_barcodedetector) | Use [ML Kit barcode plugin](https://capawesome.io/docs/sdks/capacitor/mlkit/barcode-scanning/) | Use when present, otherwise keep `html5-qrcode` |
| Wi-Fi SSID/BSSID | Not exposed to web | No | Android partial, iOS entitlement needed | Skip |

## 4. Confidence scoring and automated "agent" checks

Hard gates (fail → `reject`, with reason):
- valid token hash
- not expired by server time
- not already consumed
- inside the session window
- caller is a participant
- scanner is host or co-host (host-scan path)

Additive score, clamped to 0–100:

| Signal | Points |
|---|---|
| Rotating token verified (gate passed) | +35 |
| Host/co-host physically scanned the player's pass, or the player scanned the host's rotating code | +15 |
| Player device geo `in` (d − min(acc,100) ≤ R) | +30 |
| Player geo `near` (≤ 2R) | +10 |
| Player geo `far` (d − acc > 2R, acc ≤ 150) | −60 |
| Player geo `low_accuracy` (acc > 150) or `denied` | 0 |
| Scanner/host geo `in` | +5 |
| Player↔host distance ≤ 100 + acc_p + acc_h | +10 |
| Player presence ping from bound device within 30 s of scan | +10 |
| Native platform, mock = false, attestation ok | +10 |
| Mock = true or attestation failed | −100 |
| Host confirms in the review UI (only allowed if there are no anomaly flags) | +25 |
| Anomaly: device hash used by another account in this session | −50 |
| Anomaly: impossible travel (>150 km/h from previous accepted venue) | −40 |
| Anomaly: scanner throughput above 1 per 2 s sustained, or a pass scanned on a device from a different "bound" account | −20 |

Thresholds:
- **≥ 80** → auto-accept (stamp `attended`).
- **50–79** → `review`. The participant shows as "pending verification". The host can confirm (+25). Records with an anomaly flag go to the ops queue instead.
- **< 50** → reject. The user can appeal.

Example outcomes:
- Host scans the pass, player's location is denied, a ping exists: 35+15+10 = 60 → review → host confirm → 85 accept. This satisfies "host + device", not "host alone".
- Same as above but the player is 30 km away: 60−60 → reject.
- Ranked or Flex points count only for `accept`.

Automated agent:
- `pg_cron` job `attendance_anomaly_sweep()` every 5 min ([Supabase Cron](https://supabase.com/docs/guides/cron)). It writes `attendance_anomalies`.
- Rules:
  - one device hash across N≥2 accounts within 24 h
  - impossible travel
  - proofs outside the window, from clock skew or late consumes
  - a host whose sessions accept a share far above baseline with zero geo `in`
  - Flex matches where both sides' proofs are geo `denied`
  - bursty invalid-token attempts per user or IP
- Inline checks inside the RPCs make the decision. The sweep only flags, notifies admins and can downgrade a proof to `review` before points settle.

## 5. UX

- In-app camera scan: prefer native ML Kit in Capacitor; on web use BarcodeDetector, falling back to html5-qrcode. Show the pass at full brightness with a visible countdown ring (≈15 s) and an animated element, so a static screenshot is obviously stale to the host.
- Permission priming: show one sentence ("Confirm you're at the court — we keep only distance, not your location") *before* the OS prompt. Ask for location only when the pass is opened, never at app start.
- If location is denied, check-in still works but ends at `review` with the copy "Host will confirm". Offer a "Retry location" button and OS-settings deep link (`@capacitor/app` / `NativeSettings`).
- Accessibility:
  - countdown announced via `aria-live="polite"`
  - QR at least 240 px with a high-contrast quiet zone
  - a 6-character rotating backup code the host can type in, for screen-reader users or broken cameras, with the same server checks
  - haptic and sound on success/failure
  - no time pressure on the player: the pass auto-refreshes
- The host scanner shows decision chips (Accepted / Needs review / Rejected) with reasons in plain words ("Player's phone is 12 km away").

## 6. Architecture for this stack

**Tables (new):**
```sql
attendance_proofs(id uuid pk, session_id uuid null, flex_match_id uuid null, user_id uuid not null,
  participant_id uuid null, kind text check (kind in ('host_scan_pass','self_rotating_code','flex_scan','manual_review')),
  token_hash bytea, scanner_id uuid, decision text check (decision in ('accept','review','reject')),
  confidence smallint check (confidence between 0 and 100),
  distance_m int, accuracy_m int, scanner_distance_m int, pair_distance_m int,
  geo_result text check (geo_result in ('in','near','far','low_accuracy','denied','unavailable')),
  platform text, device_hash text, signals jsonb not null default '{}', reasons text[] not null default '{}',
  reviewed_by uuid, reviewed_at timestamptz, review_note text, created_at timestamptz default now());
-- unique (session_id,user_id) where decision='accept'; RLS: user sees own; host sees session's; no client INSERT.
attendance_presence(session_id uuid, user_id uuid, device_hash text, distance_m int, accuracy_m int,
  mock boolean, platform text, created_at timestamptz default now());  -- purge > 24h
user_devices(user_id uuid, device_hash text, platform text, attested boolean, first_seen, last_seen, pk(user_id,device_hash));
session_checkin_secrets(session_id uuid pk, secret bytea not null, created_at) -- REVOKE ALL from anon/authenticated
attendance_anomalies(id, kind text, severity smallint, user_id, session_id, flex_match_id, device_hash, details jsonb, created_at, resolved_at, resolved_by);
ALTER TABLE sessions ADD COLUMN geofence_m int NOT NULL DEFAULT 150 CHECK (geofence_m BETWEEN 50 AND 500);
```
`device_hash = encode(hmac(client_device_id, server_pepper,'sha256'),'hex')`. The client ID is a random UUID in IndexedDB (web) or `Device.getId()` (native). It can be reset, so treat it as a signal only.

**RPCs** (all `SECURITY DEFINER`, `search_path=''`, server `now()` only):
- `post_attendance_presence(_session_id uuid, _lat float8, _lng float8, _accuracy_m float8, _platform text, _device_id text, _mock boolean default null, _integrity jsonb default null) → jsonb {geo_result, distance_m}`. Computes distance, stores no coordinates, rate-limited to 12/min.
- `mint_attendance_challenge(_session_id uuid)`: unchanged contract, TTL reduced 60→30 s, client re-mints every 12 s. The 6/min limit must rise to about 8/min, or rotation slows to 15 s. Records `device_hash` of the minting device.
- `consume_attendance_challenge(_session_id uuid, _token text, _scanner_geo jsonb default null) → jsonb {decision, confidence, reasons, participant_id}`. Scores using the latest presence from the **pass owner's** bound device (≤30 s), plus scanner geo and anomalies, and writes `attendance_proofs`. Stamps `attended` only on `accept`; `review` sets `attendance_pending`.
- `get_session_checkin_code(_session_id uuid) → jsonb {code, step_ends_at}`, host/co-host only. Code = first 16 bytes, base32, of `hmac(secret, session_id||floor(epoch/15))`.
- `checkin_with_rotating_code(_session_id uuid, _code text, _geo jsonb) → jsonb {decision, confidence, reasons}`. Accepts steps t and t−1, one proof per user per session. Without geo the result is at most `review`.
- `resolve_attendance_review(_proof_id uuid, _approve boolean, _note text)`: host/co-host for non-anomalous proofs, admin otherwise. Writes `attendance_audit_log`.
- `attendance_anomaly_sweep()`: pg_cron, every 5 min.
- Shared helper: `geo_distance_m(lat1,lng1,lat2,lng2) returns double precision IMMUTABLE` (haversine, R=6371008.8).

**Client flow (player pass):**
1. Open pass and prime permission.
2. `getCurrentPosition` (best of 3 within 8 s; native adds the mock flag and an integrity token with a server nonce).
3. `post_attendance_presence`.
4. Mint and display the QR, then loop: re-mint every 12 s and post presence every 10 s while visible (`visibilitychange` pauses it).
5. The host scans, then calls `consume_attendance_challenge` with host geo, which returns a decision chip.

**Retiring static `sessions.qr_token`:**
- **P0 (now):** revoke `get_session_qr_token` from participants (host/co-host only), and make `checkin_with_qr_self` return at most `review` plus write an anomaly. This removes remote auto-accept.
- **P1:** ship `checkin_with_rotating_code` with a host display screen. The client stops calling `checkin_with_qr_self`, and a telemetry counter tracks remaining calls.
- **P2:** once there have been zero calls for 14 days, `REVOKE EXECUTE` and then `DROP FUNCTION checkin_with_qr_self`, and null and drop `sessions.qr_token` along with its uses in `sessions.new.tsx`, `play-page.functions.ts`, `staff-surfaces.functions.ts` and `admin.functions.ts`. Update contract tests such as `qr-projection-contract.test.ts` and `session-core-contract.test.ts`.

**Flex hardening:**
- Keep `qr_token_expires_at` as the *match window*, not as token validity.
- Replace the displayed UUID with an HMAC 15 s-step code from a server-only `flex_match_secrets`.
- `record_flex_scan(_match_id, _code, _geo jsonb)` accepts steps t and t−1, records an `attendance_proofs(kind='flex_scan')` and consumes once per (match, scanning side) (unique index).
- Require `pair_distance_m` (issuer ping vs scanner) or both sides geo `in` for `accept`. Otherwise use `review` with opponent confirmation plus a dispute route.
- Move the invalid-token rate limit from the server function into SQL.

## 7. Test plan (pglite/postgres + vitest + Playwright mobile emulation)

Positive:
1. Pass scanned at the venue (geo `in`, acc 20) → accept ≥ 80.
2. Indoor fix with acc 120 that is `in` → review, then host confirm → accept.
3. Native Android with mock = false and integrity ok → accept.

Negatives (each asserts decision, reasons and **no `attended` stamp**):
1. **Screenshot replay:** consume the same token twice → second call is `already_consumed`. Replaying after 31 s → `expired`.
2. **Relay within TTL:** pass owner's presence is 25 km away while the host is at the venue → reject (`pair_far`).
3. **Expired token:** advance the clock (`SET LOCAL` a mocked `now()` via test helper) by 31 s → reject.
4. **Rotating code step t−2** → reject. Step t−1 → accepted path.
5. **Location denied:** no presence → review only, never auto-accept. Host confirm with an anomaly flag present → denied (admin-only).
6. **Far mock location:** coordinates 40 km away with acc 10 → reject. Native `mock=true` → reject regardless of distance.
7. **Same device, multiple accounts:** two users with the same `device_hash` in one session → second is review plus a `shared_device` anomaly.
8. **Impossible travel:** accepted at KL, then Penang 20 min later → review plus anomaly.
9. **Outside the window:** start−31 min or after end → `checkin_window_closed`.
10. **Non-host scanner or self-scan of own pass** → `42501`.
11. **Legacy path:** `checkin_with_qr_self` after P0 → review only. After P2 the function no longer exists (privilege baseline JSON updated).
12. **Flex:** the same code used twice by the same side → second is rejected. Static UUID after migration → `invalid_qr_token`. Both sides denied → review.
13. **Privacy:** assert no column in any new table stores lat/lng (an information_schema check). Presence rows older than 24 h are purged by the cron function.
14. **RLS:** a player cannot read another player's proofs. `session_checkin_secrets` cannot be selected by `authenticated`.

## 8. Rollout order

1. P0 legacy-token lockdown.
2. Presence and proofs tables plus scoring inside `consume_attendance_challenge`, with web geo as a soft signal.
3. Rotating self-check-in code and Flex HMAC codes.
4. Anomaly cron and review UI.
5. Capacitor: ML Kit scanning, mock flag, Play Integrity / App Attest.
6. Optional BLE beacon (native only).

Residual risk: on web, a determined spoofer can still fake GPS and relay codes live. Native attestation, the player↔host pair check and the anomaly agent shrink that risk, and host review covers the rest.
