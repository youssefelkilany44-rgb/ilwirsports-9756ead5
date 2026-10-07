# Spec 017 — Launch blockers (Phase D v2) + premium ILWIR MCP connector

**Status:** implemented on `main` (`4dd131aea`). Waiting for owner Publish, then Phase D v3.
**Inputs:**
- Phase D v2 reports (2026-10-06)
- live incident 2026-10-07: Gemini created "Seri Riana Residence Futsal" with `admin_insert`, so the host was never seated, and the joiner's QR stuck on "Refreshing credential"
- owner requests 2026-10-06/07

## Requirements → status

| ID | Requirement | Status | Commit |
|---|---|---|---|
| FR-017-01 | Refunds work: filter only real `payment_status` labels; resolve the HitPay charge id from the payment request | ✅ source + unit tests; runtime refund = Phase D v3 M3 | 5f4764adf |
| FR-017-03 | Flex division codes per league (padel / badminton / pickleball joinable); smart placement fallback | ✅ | 5f4764adf |
| FR-017-05 | Voiding a Flex match reverses ratings, standings and Honours (`flex_void_match_effects`, service-only) | ✅ applied live; QA pollution cleaned | 5f4764adf |
| FR-017-06 | Flex results readable only by season members, organizer or admin | ✅ applied live | 5f4764adf |
| FR-017-07 | League console and season registration reachable (Outlet) | ✅ | 5f4764adf |
| FR-017-08 | Forged / expired guest receipt link → "not found", no endless spinner | ✅ | 92504671b |
| FR-017-10 | SSRF guard resolves DNS via DoH on Workers (unblocks import, media, digital assets) | ✅ | 92504671b |
| FR-017-11 | Image persist is fail-open (plain upload kept); photon fetches the wasm by absolute URL | ✅ (branding on Workers = OI-4) | 92504671b |
| FR-017-12 | Admin boot time-boxed (no endless "Loading admin") | ✅ | 92504671b |
| FR-017-13 | MCP create-from-json: SKU precheck + rollback | ✅ | 92504671b |
| FR-017-20 | Guided session creation from chat, same `createSessionCore` as the app | ✅ | 702fbcc71, fde1ea7fc |
| FR-017-21 | Venue search: Mapbox via Lovable connector, OSM fallback; "Is this the location?" | ✅ (Mapbox active once the connection is linked to the project) | 702fbcc71 |
| FR-017-22 | DuitNow QR verified server-side: EMVCo TLV + CRC-16 + MY, or a known MY payment link; stored in private `manual-payments` | ✅ | 702fbcc71 |
| FR-017-23 | Host payment console: list, approve / reject / re-upload, set fee + QR | ✅ | 702fbcc71 |
| FR-017-24 | Host on roster: generic admin writes to sessions / rosters / payments / Flex blocked; `host_seat_myself`; roster shows host | ✅ + live backfill (2 sessions) | fde1ea7fc |
| FR-017-25 | Asks every step of the 5-step wizard with the app's choices; never defaults (`host_session_options`) | ✅ | fde1ea7fc |
| FR-017-26 | Joiner QR: shows a check-in-window countdown (opens 30 min before kickoff) instead of an empty credential | ✅ | fde1ea7fc |
| FR-017-27 | Join tool returns session link, payment step and check-in guidance; never used for roster lookups | ✅ | fde1ea7fc |
| FR-017-28 | Connector playbook (server `instructions`) for ChatGPT / Gemini / Claude | ✅ | fde1ea7fc |
| FR-017-30 | Promo codes via MCP (draft by default; live only with confirm) | ✅ | 702fbcc71 |
| FR-017-31 | Full product-photo control on live products (never removes the last live photo) | ✅ | 702fbcc71 |
| FR-017-32 | Marketing: banners, bundles, volume tiers, deactivate, real 30-day overview | ✅ | 4dd131aea |
| FR-017-40 | Native push (Capacitor): OS prompt → FCM / APNs token → `fcm_tokens`; lock-screen payload (Android channel `ilwir_default`, APNs alert) | ✅ code; native shells must be generated (OI-2) | a7ba57050 |

## Open items (owner / later)
- **OI-1:** `HITPAY_SANDBOX_WEBHOOK_SALT` and `HITPAY_LIVE_WEBHOOK_SALT`. Create the endpoint under Developers → Webhooks, copy its salt, then add it to Lovable Secrets.
- **OI-2:** Native apps.
  - Run `npx cap add android` / `npx cap add ios`.
  - Install `@capacitor/push-notifications`.
  - Android: add `google-services.json`.
  - iOS: add `GoogleService-Info.plist`, upload the APNs key to Firebase, enable the Push Notifications and Background Modes capabilities, and add the AppDelegate Messaging bridge (`MOBILE_DEPLOYMENT.md`).
  - iOS builds need a Mac with Xcode.
- **OI-3:** Link the "ilwirsports" Mapbox connection to this project (Lovable → Connectors). Until then venue search uses OpenStreetMap.
- **OI-4:** Photon branding on Workers needs a build-time CompiledWasm import. The plain image is always saved.
- **OI-5:** Pre-existing failing tests (CERT-2, notify-admins-on-sale, store-e2e ×2, league-publish legacy organizer, release-payment-boundaries idempotency key) are unchanged from base.
