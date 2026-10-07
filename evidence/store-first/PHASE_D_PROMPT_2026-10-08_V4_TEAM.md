# PHASE D v4 — Live team acceptance of ILWIR SPORTS (Spec 015 + 016 + 017 + auth/admin fixes)

Paste this into a lead agent (gstack-lead). The lead:
1. creates a team
2. runs the lanes below in waves of **at most 4 lanes at once** (v2 hit the 429 limit with 10)
3. writes ONE report: `evidence/store-first/PHASE_D_REPORT_2026-10-0X_V4.md`
4. stores raw evidence under `evidence/store-first/phase-d-v4/<lane>/`

Targets:
- production `https://ilwirsports.app`
- Android emulator AVD `ilwir_pixel`
- ChatGPT and Gemini, each with the **ILWIR Sports** MCP connector

**New finding IDs start at `D-055`.** v3's last ID was D-054 (HitPay multi-endpoint salt). Number them in order across all lanes. The lead hands out ID blocks so lanes never collide: lane AUTH gets D-055…D-074, and every later lane gets the next block of 20.

---

## §0 Rules (every lane, no exceptions)

1. **Accounts:** use QA accounts only (`qa+wb-*@…`, `qa-admin`, the existing QA host/player accounts). Never sign in as, message, charge or edit a real user. A brand-new signup must use a new `qa+wb-v4-<lane>-<n>@…` address.
2. **Never invent data.** Every PASS needs evidence: a screenshot, a SQL row, a network entry or a transcript. "Looks fine" is not evidence. Before claiming something is **absent**, run a **negative control**: show the same query or check finds a known-present item.
3. **HitPay is SANDBOX only.**
   - Never set or ask for `HITPAY_MODE=live`.
   - Never use a real card.
   - Use only sandbox test cards and DuitNow sandbox.
   - Never read, print or paste any HitPay key or salt value.
4. **Never message the Lovable agent.** No edits in the Lovable editor. No pushes to `main`.
5. **SQL:** SELECT only, with a `LIMIT` on every query. A write needs explicit owner approval and must run inside BEGIN/COMMIT. Testers do not write.
6. **Secrets and tokens:** before saving any screenshot, HAR or console log, **redact** `access_token`, `refresh_token`, `code`, `provider_token`, `hmac`, cookies, `Authorization` headers and phone numbers. Crop or blur the URL bar on `/auth/callback`. A leaked token in evidence is a P1 against the tester.
7. **375px is first-class.** Every UI case runs at 375×812 (iPhone profile) first, then at 1440×900. A bug that only shows at 375px is a real bug.
8. **Locales:** all 7 locales are `en, ms, ar, id, tr, ur, fr`.
   - `ar` and `ur` must render RTL (`<html dir="rtl">`), with mirrored chevrons and no clipped text.
   - Each lane checks at least its 2 key screens in `ms` and `ar`.
9. **Severity:**
   - **P0:** money loss or wrong charge, data leak, account takeover, or the whole app unusable
   - **P1:** a core journey is blocked (auth, join, pay, receipt, check-in, host ops), or entitlement is wrong
   - **P2:** a journey is degraded or a workaround exists, wrong copy on a money/auth screen, a broken locale or RTL
   - **P3:** cosmetic
10. **Builds:** if a case depends on a commit that is not live (see §1), mark it **BLOCKED-ON-PUBLISH**. Do not mark it FAIL.
11. **Every lane report has exactly these headings:** `DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / self-score (0–10 with one-line reason)`.
    - Every FAILED item is a finding: `D-0xx · Pn · lane · title · steps · expected · actual · evidence path · suspected file:line`.
12. **Usage:** use `model: "lite"` for read-only lanes (SEO, SQL audits). No lane runs more than 90 minutes without posting a checkpoint to the lead.

---

## §1 Step 0 — preflight (lead, before any lane starts)

1. Run `curl -s https://ilwirsports.app/version.json`. Record `build` (the full SHA) and `timestamp` in the report header.
2. Compare it with the v4 target: **`main` ≥ `ce157030b`**. That build includes:
   - `819bfee15`: OAuth broker-token callback fix. Google/Apple "sign-in didn't complete"; `/auth/callback` now calls `setSession` with the broker's tokens and scrubs them from history.
   - `3a17ffe1c`: `/admin` blank-shell guard. Truncated SSR shell → server re-render → self-reloading fallback, never a black screen.
   - `3d4464b16`: D-054. `*_WEBHOOK_SALT` accepts comma-separated per-endpoint salts.
   - `aadff6565`: D-053 refund fetch receiver, plus editable session links (slug aliases).
   - `a7ba57050`: native push for Capacitor (`android-apk` / `ios-app`).
   - FR-016-01: the scheduled-campaigns hook pings `/api/public/push-dispatch` on every run, so the transactional outboxes drain.
3. To check ancestry locally, run `git merge-base --is-ancestor <live-sha> ce157030b` and its reverse.
   - If the live SHA is **older**, mark every case tagged `[≥ce157030b]` as **BLOCKED-ON-PUBLISH** and keep running everything else.
   - Tell the owner: "Publish in Lovable".
4. Live SQL checks. Record the value of each one.
   - `select count(*) from user_roles where role='admin'` → expect 2 (owner + qa-admin). If more, open a P1 (F-006 carry-over).
   - `select has_function_privilege('authenticated','public.flex_void_match_effects(uuid)','execute')` → expect `false`.
   - `select status, count(*), sum(attempts) from support_delivery_jobs group by 1 limit 10` and the same for `store_paid_delivery_jobs` → expect **no rows `queued` with `attempts=0` older than 10 minutes**. If there are, the outbox drain is broken: open a P1.
   - Webhook health, last 2 h:
     ```sql
     select signature_valid, http_status, left(error,60), count(*)
     from webhook_events
     where provider='hitpay' and created_at > now()-interval '2 hours'
     group by 1,2,3 limit 20
     ```
     Rows with `Invalid signature (tried N salt…)` mean **OI-1 / D-054 is not finished by the owner**. Record the fingerprints listed in the error. Mark the header-delivery cases in L-PAY as **BLOCKED (owner)**.
5. **HitPay webhook salts are an owner action. Testers only observe.**
   - `HITPAY_SANDBOX_WEBHOOK_SALT` must hold **every** sandbox dashboard webhook-endpoint salt, comma-separated (one per endpoint registered in HitPay → Developers → Webhook Endpoints).
   - `HITPAY_SANDBOX_SALT` is the **API-key salt** used by the per-payment-request form `hmac`.
   - Testers never ask for, read or print these values. They only report whether the 401 rows have stopped.
6. Admin shell check `[≥ce157030b]`: hard-reload `/admin`, `/admin/store`, `/admin/orders` and `/admin/push-diagnostics`, 10 times each, with cache disabled.
   - Expect: 0 black or blank screens.
   - Each response either renders the page or shows the self-reloading fallback, which recovers within 8 s.
   - Record the response sizes from the Network tab. v3 saw `2004 B, 0 scripts` on about 40% of loads.

---

## §2 Devices (Lane M setup, shared by AUTH / SESSIONS / PUSH)

**Android emulator (real Google Play image, on this PC):**
- SDK `D:\codex-toolchain\android-sdk`
- AVD `ilwir_pixel` (Pixel 7, Android 15, google_apis_playstore, x86_64), AVD home `D:\codex-toolchain\avd`
- JDK `D:\codex-toolchain\jdk17\current`

```bash
export ANDROID_SDK_ROOT='D:\codex-toolchain\android-sdk' ANDROID_AVD_HOME='D:\codex-toolchain\avd' MSYS_NO_PATHCONV=1
/d/codex-toolchain/android-sdk/emulator/emulator.exe -avd ilwir_pixel -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect -no-snapshot -memory 3072 &
ADB=/d/codex-toolchain/android-sdk/platform-tools/adb.exe
$ADB wait-for-device; until [ "$($ADB shell getprop sys.boot_completed | tr -d '\r')" = 1 ]; do sleep 5; done
$ADB shell am start -a android.intent.action.VIEW -d https://ilwirsports.app/ com.android.chrome
$ADB forward tcp:9333 localabstract:chrome_devtools_remote   # Playwright: chromium.connectOverCDP("http://127.0.0.1:9333")
$ADB exec-out screencap -p > shot.png
```
- On Chrome's first run, choose "Use without an account" → "No thanks".
- **Capacitor APK:** only if a signed debug APK of the current build is provided (`$ADB install -r app-debug.apk`). Otherwise mark the APK cases **BLOCKED (no APK)**.
- **iOS:** Windows has no simulator.
  - Use Playwright WebKit with `devices["iPhone 15"]` for layout and flows.
  - Real iOS Safari, PWA push and Apple sign-in on device need an iPhone on iOS 16.4+. Without one, mark those cases **BLOCKED (owner device)**.
  - If a macOS runner is available, `xcrun simctl` is allowed.

---

## §3 Lane AUTH — TOP PRIORITY `[≥ce157030b]`

For every case, capture:
- (a) a screenshot of each screen with the URL bar redacted
- (b) the console log
- (c) the Network entries for `/auth/callback` and the Supabase `token` / `user` calls (status, redirect chain, **no token values**)
- (d) `localStorage` keys only, never values
- (e) after sign-in: `select id, created_at, last_sign_in_at, raw_app_meta_data->>'provider', raw_app_meta_data->'providers' from auth.users where email='<qa email>' limit 1`

**PASS needs all three:**
- the user lands signed in on the expected page
- the URL has no `access_token` / `refresh_token` / `code` afterwards (history scrubbed)
- the console has no unhandled error

| # | Case | Steps | Expected |
|---|---|---|---|
| A1 | Google, new user | 1. Open `/login` at 375px. 2. Tap "Continue with Google". 3. Pick a fresh QA Google account. 4. Consent. | Lands on `/onboarding`; there is one new `auth.users` row with provider `google`; no "sign-in didn't complete" toast. |
| A2 | Google, existing user | Sign out, then repeat A1 with the same account. | Lands on home (or the `redirect` target); no duplicate user; `last_sign_in_at` updated. |
| A3 | Apple, new user | `/login` → "Continue with Apple" → QA Apple ID, using **Hide My Email** and also once with share-email. | Signed in; onboarding; the private-relay email is stored; the name is captured or the user is asked for it. |
| A4 | Apple, existing user | Sign out, then Apple again. | Same user id, no duplicate. |
| A5 | Email + password, new | `/signup` → `qa+wb-v4-auth-1@…` → submit. | "Check your email" screen; the confirmation email arrives (§12 E5); the link signs the user in and goes to onboarding. |
| A6 | Email, unconfirmed | Sign in with A5's address **before** confirming. | A clear "confirm your email" message with a resend action; no session created; no raw Supabase error text. |
| A7 | Email, existing | Sign in with the confirmed QA address. | Signed in; redirect honoured. |
| A8 | Same email across providers | Sign up by email with `X`, then sign in with Google using the Google account whose email is `X` (and the same for Apple). | Documented outcome: either linked to **one** user id, or a clear "this email already uses email sign-in" message. **FAIL (P1)** if a second `auth.users` row with the same email appears, or the user ends up stuck. |
| A9 | Cancel at consent | Google: press Cancel/back on the consent screen. Apple: press Cancel. | Back on `/login` with a friendly "Sign-in was cancelled" message; no infinite spinner; no console error loop. |
| A10 | Error params | Open `/auth/callback?error=access_denied&error_description=test` and `/auth/callback#error=server_error&error_description=x`. | Redirect to `/login` with a readable message (`oauth_error` handled); no crash; nothing echoed unsafely (try `error_description=<img src=x onerror=alert(1)>`, which must render as text). |
| A11 | Callback with no tokens | Open `/auth/callback` bare. | Redirect to `/login` within 5 s; the no-session telemetry row is written (written through RPC `report_client_occurrence`, falling back to `report_client_error`, with `source = 'oauth-callback'` and message `no session after OAuth redirect`; see `src/routes/auth.callback.tsx:94` and `src/lib/error-reporter.ts:208`. Find the backing table with `pg_get_functiondef` on that RPC, then SELECT by source. Negative control: `source = 'auth_callback'` returns 0 rows). |
| A12 | In-app webview | Paste `https://ilwirsports.app/login` into a WhatsApp chat and an Instagram DM on the Android emulator (or a real phone), open it in the in-app browser, then tap Google. | Either Google works, or the app shows an "Open in Chrome/Safari" helper (Google blocks embedded webviews with `disallowed_useragent`). **FAIL** if the user hits Google's 403 with no guidance. |
| A13 | PWA standalone | Android: Chrome → Add to Home screen → launch → `/login` → Google. | OAuth completes and returns **into the standalone PWA** (not a separate Chrome tab left signed in while the PWA is signed out). Record `matchMedia('(display-mode: standalone)').matches`. |
| A14 | Android Capacitor APK | Install the APK → Google and Apple sign-in. | Returns to the app (deep link / custom-tab close) signed in. BLOCKED (no APK) if there is no build. |
| A15 | iOS Safari | iPhone Safari (or WebKit iPhone 15 profile for the flow): Google, then Apple. | Signed in; no third-party-cookie / ITP loop. The real-device part is BLOCKED (owner device) without an iPhone. |
| A16 | Password reset | `/forgot-password` → QA email → open the email link → `/reset-password` → new password → sign in. | Email arrives within 60 s; the link works **once** (a second click gives a clear "link expired"); the old password is refused; the new one works. An unknown email shows the same neutral message (no account enumeration). |
| A17 | A-B-A storage leak | 1. Sign in as QA user A, open `/orders`, `/sessions/mine` and `/membership`, and note the data. 2. Sign out. 3. Sign in as user B **in the same tab**. 4. Visit the same pages. 5. Sign out, sign in as A again. | B never sees any of A's name, avatar, orders, sessions, cart, membership badge or notification count, even for one frame (record video at 375px). `localStorage` / IndexedDB keys tied to A are cleared at sign-out. React Query cache is reset. Any A data visible to B is **P0**. |
| A18 | Redirect back to origin | Signed out: open `/sessions/<qa-session-id>` → tap Join → sign in with Google. Then open `/store/<qa-product-slug>` → Add to cart / Buy → sign in with Apple, then with email. | Each time you return to **the same session or product** with the action resumable. The cart item is kept. Going to home = **FAIL (P2)**. An open-redirect attempt `/login?redirect=https://evil.example` must stay on ilwirsports.app. |
| A19 | Onboarding + phone gate | New user from A1: go through `/onboarding`, `/onboarding/gender` and `/onboarding/phone`, then try to Join a session without a phone. | Onboarding can't be skipped into a broken state. Join shows the **inline add-number sheet** (tel keypad, live validation, saves to own profile, then Join continues), not a `PHONE_REQUIRED` error. `ms` and `ar` copy is correct and `ar` is RTL. |
| A20 | Sign-out everywhere | Sign out from the avatar menu at 375px. | Lands on a public page; Back does not show the cached private page; `/admin` → `/login`. |

**Lane AUTH exit:** A1, A2, A5, A7, A9, A10, A16, A17 and A18 must all PASS (or be BLOCKED-ON-PUBLISH) for an auth GO.

---

## §4 Lane GATE / PAYWALL (membership entitlements)

Use 4 QA accounts: `free`, `plus`, `pro`, `elite`. Use admin `/admin/memberships` **read-only** to confirm each tier. Check first with:
```sql
select user_id, tier, status, provider, period_start, period_end, cancel_at_period_end from memberships where user_id in (...) limit 10
```
Table verified in `src/integrations/supabase/types.ts` (`memberships`; companions `membership_tiers`, `membership_billing_intents`, `membership_billing_events`, `membership_provider_subscriptions`). Negative control: `user_memberships` must NOT exist.

| # | Case | Expected |
|---|---|---|
| G1 | Build the gate matrix: for every feature shown as Plus/Pro/Elite on `/memberships` and `/membership/overview`, open it as each tier. | A table of feature × tier → allowed / upsell. Each cell matches the marketing copy. Any mismatch is P1 (paid feature missing) or P1 (free user gets a paid feature). |
| G2 | Upsell UI | A locked feature shows the correct tier name and price in MYR, and its CTA goes to `/membership` with the tier preselected. Check at 375px and in `ar`. |
| G3 | Entitlement after paid | QA `free` → buy Plus monthly (HitPay sandbox test card) → back on `/membership/success`. Within 60 s: tier = plus, the gate is open without a reload (or after one reload at most), a `membership-receipt` email arrives, `webhook_events` has a row with `signature_valid=true`. |
| G4 | No entitlement on failed payment | Use the sandbox decline card. | The tier is unchanged and the gate stays locked; a clear failure message with a retry. |
| G5 | No entitlement on pending/abandoned payment | Open the HitPay page, close the tab, come back. | Tier unchanged; the intent stays pending/abandoned; clicking Plus again reuses **the same payable HitPay page** (F-008). |
| G6 | Redirect spoof | Open `/membership/success?intent=<someone-else-or-random-id>` manually. | No entitlement granted; neutral message (only the webhook grants a tier). |
| G7 | Downgrade/cancel | Cancel a QA Plus subscription from `/membership/billing`. | Status shows "active until <date>"; the gate stays open until the period ends; the HitPay sandbox recurring billing is cancelled. |
| G8 | Expiry | Read-only: find a QA membership whose `current_period_end < now()`. | The gate is locked for it (the `expire-club-memberships` cron ran). |

---

## §5 Lane SESSIONS (host + player, desktop host / emulator player)

Use a QA host H, players P1–P3, and outsider O. A paid session needs a **real-format DuitNow QR**: use the QA merchant QR from previous runs and never a personal one.

| # | Case | Steps | Expected |
|---|---|---|---|
| S1 | Create free | H: `/sessions/new` → every wizard step (sport, format, level, gender, visibility, venue search + pin, time in MY TZ, capacity) → publish. | The session page shows the correct details and time in **Asia/Kuala_Lumpur**, plus a share link and an OG preview card (check with `curl -A facebookexternalhit`). |
| S2 | Create paid | Same, with price > 0. | **DuitNow QR upload is required.** The merchant name is read and shown; `payment_qr_verified=true`. A fake/non-MY QR is refused with a reason. You cannot publish a paid session without a QR. |
| S3 | Host seated | H toggles "include me" on create (and later via the host page). | H counts toward capacity and appears with a host badge, exactly once. |
| S4 | Join | P1 opens the share link signed out → signs in (A18) → Join → (paid: pays via the DuitNow flow and uploads proof) → confirmed. | P1 is on the roster; the check-in QR guidance shows ("unlocks 30 min before kickoff" + countdown). |
| S5 | Waitlist | Fill to capacity, then P3 joins. | P3 is waitlisted with their position. When P1 leaves, P3 is promoted and notified (push + in-app). |
| S6 | Leave | P1 leaves. | Removed; the slot frees up; paid: the refund/credit policy copy is shown; the host is notified. |
| S7 | Edit slug `[≥ce157030b]` | H edits the session link slug. | The new URL works and **the old URL still resolves** (redirect or alias) to the same session. A slug taken by another session is refused. |
| S8 | Edit time/venue | H changes the time and venue. | Players are notified; the OG card shows the new title/time; the existing share link still works. |
| S9 | Remove player | H removes P2. | P2 is gone from the roster and gets a notification; P2 can't rejoin if the host blocks it; for paid sessions the refund state is recorded. |
| S10 | Cancel | H cancels. | Every player is notified (push + email); the session shows "Cancelled"; join is disabled; paid: refunds are flagged. |
| S11 | Delete empty future session | H creates a future session with only the host → delete. | Gone from listings; its URL shows 404/"not found" cleanly. Deleting a session **with** players is refused (cancel instead). |
| S12 | QR check-in | Inside the 30-min window: P1's page shows a rotating QR and a 6-char backup code. H opens `/sessions/<id>/scan` → scans, or types the backup code. | P1 flips to attended on both screens; scanning again is idempotent; an expired/rotated code is refused. |
| S13 | Edge: full | O tries to join a full session. | Waitlist offered; never over capacity (check with SQL count ≤ capacity). |
| S14 | Edge: past | Join a past session. | Refused with clear copy. |
| S15 | Edge: cancelled | Join a cancelled session. | Refused. |
| S16 | Edge: locked | H locks joins → O joins. | Refused ("joins locked"). |
| S17 | Edge: duplicate join | P1 joins twice (two tabs). | One participant row. |
| S18 | Edge: double tap | Tap Join 5× fast at 375px (and on the emulator). | One row; no duplicate payment intent. |
| S19 | Edge: offline | Emulator: `$ADB shell svc wifi disable; svc data disable` → tap Join → re-enable. | An offline message, no false "joined"; it recovers without a reload or with a clear retry. |
| S20 | Host page / payments console | `/sessions/<id>/host` and `/payments`: approve and reject a player's payment proof. | State changes are reflected for the player; an audit row exists. |

---

## §6 Lane STORE (shopper + admin; HitPay SANDBOX)

| # | Case | Expected |
|---|---|---|
| B1 | Physical product: browse `/store` → PDP → choose a variant → cart → checkout (shipping address) → HitPay sandbox card → success. | Order `paid` with `payment_mode='sandbox'`; the stock of **that variant** goes down by 1; an `order-receipt` email arrives (§12); a merchant email arrives; `/orders` shows the order with the correct variant. |
| B2 | Digital product: purchase. | Entitlement/download delivered on the success page and in `/orders`, and the receipt email has a working link. A forged receipt link shows "Receipt not found". |
| B3 | Promo code: valid / expired / wrong-product / over-limit. | The discount applies exactly once and the HitPay amount equals the discounted total; invalid codes give clear reasons. |
| B4 | Variants/stock: buy the last unit in two tabs at once. | Only one succeeds; the other gets an "out of stock" message before payment, or an auto-refund/hold. Never oversold. |
| B5 | Failed and abandoned payments. | Order not paid; no entitlement; stock released (`release_expired_reservations`). |
| B6 | Order status/tracking: admin sets shipped + tracking number in `/admin/orders/<id>`. | The buyer gets an order-status email and push; `/orders` shows tracking. |
| B7 | **Sandbox refund end-to-end, including order `26ba7c6d-0047-45cd-afe1-184b019fdc67`.** That order was `paid`, sandbox, MYR, 0 refund rows as of 2026-10-08. Admin → Orders → that order → Refund (full). | HitPay sandbox refund id stored; a `refund_requests` row; order refunded; digital entitlement revoked (if any); a refund email; the refund webhook is logged `signature_valid=true`. Run one more full B1→refund on a fresh order. A D-053 regression ("Illegal invocation") is a **P1**. |
| B8 | Admin edit reflects fast: change a QA product's price, title and photo in `/admin/store/products`. | The storefront PDP and listing show the change within 60 s on a hard reload (with no CDN-stale page served for longer). |
| B9 | `/admin/store` cold hard reload ×10 `[≥ce157030b]`. | Never blank; at worst an error with a retry within 8 s. |
| B10 | Guest checkout `/checkout/guest`. | Guest account created; receipt arrives; later sign-up claims the order. |
| B11 | 375px + `ar`: PDP, cart, checkout. | Trust strip (3 icons) above Buy; prices in MYR; RTL is correct. |

---

## §7 Lane PAY (HitPay sandbox health; carries v3 L4)

1. Form-hmac payment-request webhooks over 7 days: `signature_valid=true` must be 100%.
2. Header-signed dashboard deliveries: after the owner has finished §1.5, the **last 2 h has 0 rows** with `Invalid signature (tried N salt…)`. If not → **BLOCKED (owner)**, and attach the fingerprint list from the error text.
3. A cross-environment callback (a sandbox salt while in live mode, or the reverse) is held, never fulfilled. Check this only in code/tests; **do not** flip modes.
4. Run `select payment_mode, count(*) from orders where created_at > now()-interval '7 days' group by 1 limit 5` → expect `sandbox` only.
5. GO/NO-GO input for the live flip (owner decision, not tester): 0 open P0/P1 in AUTH, GATE, SESSIONS, STORE and PAY; B7 PASS; item 2 PASS.

---

## §8 Lane MCP — ILWIR Sports connector (ChatGPT AND Gemini; save full transcripts)

Protocol for **every** write tool:
1. Call it with `dry_run: true` (or the preview step) → show the preview to the user.
2. Confirm only after the user says yes (`confirm: true`).
3. Verify the change in the **app UI** with a screenshot.
4. Verify the **audit row** (`/admin/store/mcp-audit` or a SQL SELECT on the MCP audit table, name **UNVERIFIED**: discover it first).
5. Repeat the call as a **non-host / non-staff** QA user → it must be refused with a clear reason and no side effect.

**First call `tools/list` and record the exact tool names.** As of `ce157030b` the source registers:
- host tools: `host_create_session, host_session_options, host_search_venue, host_seat_myself, host_edit_session, host_cancel_session, host_set_join_lock, host_message_players, host_get_roster, host_get_checkin_code, host_get_share_links, host_list_my_sessions, host_list_payments, host_decide_payment, host_upload_payment_qr, host_set_payment_qr`
- store tools: `store_create_product_from_json, store_manage_product_media, store_manage_promo_code, store_manage_marketing, store_update_live_product, store_set_variants, store_set_product_active`
- admin tools: `admin_user_contact_directory, admin_store_overview, …`

**The following were requested but are NOT registered in `ce157030b`:** `host_remove_player, host_delete_session, host_mark_refund, store_list_orders, store_get_order, store_update_order_status, store_refund_order, store_sales_report, store_bulk_update_products`.
- If `tools/list` still lacks them, record **one** finding per missing tool as `NOT IMPLEMENTED` (P2; P1 for `store_refund_order` and `host_remove_player`).
- Do not mark them FAIL as broken, and do not try to get the same result through `admin_insert` / `admin_update` (that itself is a FAIL).

| # | Case | Expected |
|---|---|---|
| C1 | Prompt: *"make a futsal session tonight 9–10pm at Seri Riana Residence, 16 players, include me, give me the link"*. | Guided **5 steps**: the assistant asks every missing choice (free/paid, men/women/mixed, format 4v4/5v5/6v6, match style, level, visibility, indoor/outdoor) with options and **never fills in a default**; venue search + "Is this the location?"; a summary card; created only after "yes"; `host_on_roster=true`; share link. FAIL if `admin_insert` is used or any choice is filled without asking. |
| C2 | Paid version. | Asks for the DuitNow QR → `host_upload_payment_qr` shows the merchant name → `payment_qr_verified=true`. A fake/non-MY QR is refused. |
| C3 | *"show me the roster and check-in details"*. | `host_get_roster` (host marked `is_host`) + `host_get_checkin_code`. FAIL if `join_session_with_confirmation` is called. |
| C4 | Player: *"join it"*. | Join preview → confirm → link + check-in guidance (+ payment step if paid). |
| C5 | `host_edit_session` time/venue. | Link still works; OG card updated (MY time). |
| C6 | `host_set_join_lock`, `host_message_players`, `host_cancel_session`. | dry_run → confirm → UI + audit; players notified. |
| C7 | Payment console: `host_list_payments` → `host_decide_payment` approve one and reject one. | The player sees the new state; audit row. |
| C8 | `host_remove_player` / `host_delete_session` / `host_mark_refund`. | Per the protocol, or NOT IMPLEMENTED (see above). |
| C9 | Store orders: `store_list_orders`, `store_get_order`, `store_update_order_status` (shipped + tracking), `store_refund_order` (sandbox, on a fresh QA order, **not** on 26ba7c6d unless B7 is skipped), `store_sales_report`, `store_bulk_update_products`. | Per the protocol, or NOT IMPLEMENTED. |
| C10 | `store_manage_promo_code`: draft → live (confirm) → pause. `store_manage_product_media`: add / remove / reorder / alt / make_primary on a live QA product; removing the last photo is refused. `store_manage_marketing`: overview → banner live → bundle → tier → deactivate all. | Each change is visible on the storefront within 60 s; audit rows. |
| C11 | `store_create_product_from_json` with a duplicate SKU. | Refused; no orphan product. |
| C12 | `admin_user_contact_directory`. | Staff only; output limited to QA accounts in the evidence (redact phone numbers); a non-staff user is refused. |
| C13 | Refusals | A non-host user calls `host_cancel_session` on H's session; a non-staff user calls any `store_*` write → refused; no rows changed (SQL before/after). |

---

## §9 Lane MEMBERSHIPS (carry v3, tightened)

| # | Case | Expected |
|---|---|---|
| MB1 | Plus / Pro / Elite × monthly / yearly prices on `/memberships`. | Matches `membership_tiers` (SELECT); MYR; `ar` RTL. |
| MB2 | Click the same tier twice (F-008). | The same HitPay page both times; no sibling cancel. |
| MB3 | Pay Plus (sandbox) → webhook → active → `membership-receipt` email. | `webhook_events` 200, sig valid; no `webhook_step_failed: membership notification`. |
| MB4 | Upgrade Plus → Pro. | Proration/next charge copy is correct; the tier changes once paid. |
| MB5 | Monthly boosts / perks granted (read-only check of the cron result for a QA member). | Present. |
| MB6 | `/membership/billing` shows the next charge date, the card brand (no PAN) and a Cancel action. | Correct. |

## §10 Lane FLEX LEAGUE (carry v3)

| # | Case | Expected |
|---|---|---|
| F1 | Doubles join in Selangor Padel CHALLENGER (D-042) + smart placement. | Placed correctly; the paid entry goes through HitPay sandbox; `flex_entry_confirmed`. |
| F2 | A proposes a match to B. | B gets a bell + push notification (`notification_history` row, `push_dispatch_attempts` ok). |
| F3 | Report → confirm. | Standings and ratings move; the anti-grind cap counts every non-void match. |
| F4 | Void a QA match (D-050). | Ratings, standings and Honours are reversed. |
| F5 | An outsider (signed in, not a member) reads the results. | Denied (D-043). |
| F6 | `/leagues/<id>/console`. | The organizer console renders (D-006). |
| F7 | Dispute → `/admin/flex-disputes/<matchId>`. | Resolvable; both players notified. |

## §11 Lane TEAM LEAGUE (carry v3)

| # | Case | Expected |
|---|---|---|
| T1 | `/leagues/new` → create a QA team league → `/leagues/<id>/register/<seasonId>`. | Registration works; fee via HitPay sandbox if paid. |
| T2 | Team page `/leagues/<id>/team/<teamId>`: captain invites, a player accepts, roster limits enforced. | Correct. |
| T3 | Fixtures/results entry → standings. | Correct; match scan audit `/match/<id>/scan-audit` renders. |
| T4 | Season close (admin, QA league only, dry-run/readiness first: `admin_season_close_readiness`). | Readiness report; no close on real leagues. |

## §12 Lane PUSH (FCM) — `[a7ba57050 native push]`

| # | Case | Expected evidence |
|---|---|---|
| P1 | Desktop Chrome: Settings → Notifications → allow → **Send test**. | An `fcm_tokens` row (desktop, `last_seen_at` now); a `push_dispatch_attempts` row `ok=true, status_code=200, source='settings.test_push'`; a `notification_history` row with `dedupe_key like 'push_test:%'` (proves F-011); `delivered_at` set by the service worker; `clicked_at` after a click. |
| P2 | Android PWA (emulator): install (M1) → allow → Send test with **the screen locked** (`$ADB shell input keyevent 26`). | Lock-screen screenshot; `dumpsys notification --noredact \| grep -i ilwir`; token platform `android-pwa`. |
| P3 | Android Capacitor APK. | OS permission prompt → token platform `android-apk` → test push in the background and with the screen locked → tapping it deep-links to the right screen. BLOCKED (no APK) if there is no build. |
| P4 | iOS PWA (iOS 16.4+). | Add to Home Screen → allow → token `ios-pwa` → lock-screen push. BLOCKED (owner device) without an iPhone. |
| P5 | Business pushes: session join/waitlist promote (S5), cancel (S10), Flex propose (F2), order shipped (B6), support chat reply. | Each one arrives. Support: `support_delivery_jobs.status='accepted'` with `accepted_token_ids` non-empty. |
| P6 | Outbox drain | Over the run: 0 `support_delivery_jobs` / `store_paid_delivery_jobs` rows `queued` with `attempts=0` older than 10 minutes. |
| P7 | Admin `/admin/push-diagnostics`: Probe one QA token. | An attempts row with `source='admin.probe'`, `ok=true`. Do **not** press "Run test dispatch" unless the lead approves it (it drains the live outboxes). |

## §13 Lane EMAIL (QA inboxes only)

| # | Case | Expected |
|---|---|---|
| E1 | Order receipt (B1/B2). | Arrives within 2 min; correct items, variant, MYR total and promo line; links work; an `email_send_log` `order-receipt` `sent` row **or** a `store_paid_delivery_jobs` buyer_receipt row that is no longer queued. |
| E2 | Order status / tracking (B6). | Arrives; correct tracking. |
| E3 | Membership receipt (G3/MB3). | Arrives. |
| E4 | Session reminders: a QA session starting in 60–90 min with P1 on it (cron `session-reminders-every-5min`). | `event-notification` / `session-prep` / `session-arrival` rows `sent`, **0 `failed` with 409 run_failed** (the retry fix). |
| E5 | Signup confirm, password reset (A16), magic link (if offered). | Arrives within 60 s; single-use; correct locale. These are not in `email_send_log`; the evidence is an inbox screenshot plus `/admin/auth-emails`. |
| E6 | Bounce: send to an invalid QA-domain address. | `bounced` + a `suppressed_emails` row; the next send is `suppressed`. |
| E7 | Over the run: `select template_name,status,count(*) from email_send_log where created_at > '<run start>' group by 1,2 limit 40`. | Any `failed` row is a finding with its error class. |

## §14 Lane SECURITY (carry v3 L1)

- S1–S6 from v2.
- `admin_insert` / `admin_update` / `admin_delete` on `sessions`, `session_participants`, `participant_payments` and `flex_matches` → `session_guard_required`.
- `flex_void_match_effects` is not executable by `authenticated`.
- Flex results are not readable by a signed-in non-member.
- A-B-A (A17) re-checked in a **preview** build if one is available (the guard was stripped by the Lovable bot 6 times: `ebd7ee1fc`).
- The cron secret is not readable by a signed-in user (`select` on the vault/settings table as `authenticated` → denied).
- MCP refusals (C13).

## §15 Lane DESIGN / A11Y / PERF / I18N (carry v2 D1–D6)

- 375px pass on every screen touched above: no horizontal scroll, tap targets ≥ 44px, sticky CTAs not covered by the keyboard.
- `ar` + `ur` RTL on login, onboarding, session page, PDP, checkout and membership.
- `ms`, `id`, `tr` and `fr` have no missing keys (raw `some.key` strings showing are P2).
- Lighthouse mobile on `/`, `/sessions/<id>`, `/store/<slug>` and `/login`: record LCP / CLS / INP; LCP > 4 s is P2.
- The check-in countdown at 375px.

## §16 Lane SEO (carry v2 O1–O6, `model: "lite"`)

`robots.txt`, sitemap, canonical, OG for a session/product/league, JSON-LD on the PDP (`/admin/store/jsonld-check`), hreflang for the 7 locales.

---

## §17 Waves (max 4 concurrent)

1. **Wave 1:** AUTH, SESSIONS, STORE, PAY (+ §1 preflight before it starts)
2. **Wave 2:** MCP (ChatGPT), GATE, MEMBERSHIPS, PUSH
3. **Wave 3:** MCP (Gemini), FLEX, TEAM LEAGUE, EMAIL
4. **Wave 4:** SECURITY, DESIGN/I18N, SEO, retest of every FAIL from waves 1–3

## §18 Final report (lead)

1. Header: live build SHA and timestamp; whether it is ≥ `ce157030b`; the run window (MYT); the lanes run.
2. **GO / NO-GO for the HitPay live flip.** GO needs all of these:
   - 0 open P0/P1 in AUTH, GATE, SESSIONS, STORE and PAY
   - B7 refund PASS (including 26ba7c6d)
   - §7.2 header deliveries verify
   - C1–C4 PASS in at least one assistant
   - A17 A-B-A PASS
3. **Auth GO/NO-GO** (§3 exit rule).
4. Defect ledger `D-055…` with severity, file:line and evidence path; plus the BLOCKED-ON-PUBLISH, BLOCKED (owner) and NOT IMPLEMENTED lists.
5. Owner action list (dashboard/secrets only, names never values).
6. A SKILLS TABLE per lane and one overall self-score.
