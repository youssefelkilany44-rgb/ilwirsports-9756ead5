# lane-EMAIL-v4 — Phase D v4 live acceptance (EMAIL)

- **Lane:** EMAIL (E1–E7) · **Owner of findings:** D-275 … D-294
- **Target:** https://ilwirsports.app (live build `a809e5c745ee7916d994d8192f22c66374d08f0d`, ≥ `ce157030b`)
- **DB:** Lovable `query_database`, `project_id=30f83fcd-12f5-4c50-9ee3-df47d5332543`, **SELECT-only with LIMIT**
- **Run window:** 2026-10-08 MYT (DB `now()` ≈ 2026-10-08 12:05 UTC / 20:05 MYT)
- **Evidence root:** `evidence/store-first/phase-d-v4/email/`
- **Report to:** `team-lead` only (§0)

## Verdict summary

| Case | Verdict | Note |
|------|---------|------|
| E1 Order receipt (B1/B2) | **FAILED (content) / BLOCKED (fresh delivery)** | D-275 content defect proven live; fresh buyer receipt impossible (D-096) and existing one suppressed by QA-address bounce |
| E2 Order status / tracking (B6) | **PASS** | `order_shipped` notification + audit hop + template render all verified |
| E3 Membership receipt (G3/MB3) | **BLOCKED (D-096)** | history-only; last `sent` 2026-10-04 |
| E4 Session reminders | **PASS (live cron)** | `session-arrival` `sent` at 12:00:04; **0 failed / 0× 409 `run_failed`** |
| E5 Signup confirm / reset / magic link | **BLOCKED (no readable QA mailbox)** | trigger proven (HTTP 200 + `auth.one_time_tokens`); not in `email_send_log`; `/admin/auth-emails` = 0 rows |
| E6 Bounce → suppress | **PASS** | 2 fresh in-window bounces + `suppressed_emails` rows; next send suppressed |
| E7 Aggregate `failed` sweep | **PASS** | 0 `failed` / `dlq` / 409 `run_failed` in window (negative control `[]`) |

---

## DID

1. **E1 — content defect (live, not static):**
   - Ran `scripts/probe-rest.mjs` against the live PostgREST endpoint replicating the exact receipt-breakdown select `subtotal_cents,shipping_cents,discount_cents` → `HTTP 400 42703 column orders.discount_cents does not exist`. Negative control `subtotal_cents,shipping_cents` → `HTTP 401 42501 permission denied` (a *different* error ⇒ the column is validated before RLS), and an anon-readable control (`products`) → `HTTP 200`. → `raw/rest-probe-discount-column.log`.
   - Confirmed live schema via `information_schema.columns`: `orders` has **no** `discount_cents`; it has `member_discount_cents`, `bundle_discount_cents`, `signup_discount_cents`, `volume_discount_cents`.
   - Extracted the **live** `order-receipt.tsx` + `_styles.ts` + `event-notification.tsx` from the deployed build, re-rendered locally with `@react-email/render` (tsx) under two data variants: **A = live behaviour** (no breakdown) vs **B = correct data**. → `render/order-receipt-9383d36c-A-live.html`, `-B-correct.html`, `raw/render-receipt.log` (`HAS 'Subtotal': false | HAS 'Discount': false` vs `true | true`).
2. **E1 — delivery/jobs for existing order `9383d36c`:** queried `store_paid_delivery_jobs` + `email_send_log` + `payments` + `suppressed_emails`. → buyer_receipt job `4cfd5e2c…` = `suppressed` (was queued); `order-receipt` send to the buyer `qa-member@…` = `suppressed` (buyer address on bounce-suppression since 2026-08-18); merchant_email job `accepted`. Order has exactly **1** `payments` row, `status='succeeded'`, MYR 71.10.
3. **E2:** queried `notification_history` (`order_shipped:9383d36c`), `store_audit_log`, order `tracking_number`/`carrier`; rendered the live `event-notification` shipped template locally. → `raw/render-shipped.log`, `render/event-notification-order-shipped-9383d36c.html`.
4. **E3:** queried `email_send_log` history for `membership-receipt` (last `sent` 2026-10-04 20:58).
5. **E4:** created QA session `9220dec4-a269-444b-ba61-d6214556dd07` (slug `qa-v4-email-reminder-3h`, start 15:05 UTC) and joined a player via `scripts/join-player.mjs` (reused lane-SESSIONS harness); let the real 5-min cron fire; then verified `session_email_dispatches` + `email_send_log`.
6. **E5:** `scripts/probe-auth-settings.mjs` (`GET /auth/v1/settings`, `POST /auth/v1/otp`), `scripts/trigger-recovery.mjs` (`POST /auth/v1/recover` for a QA address), `scripts/admin-auth-emails.mjs` (375px → 1440px of `/admin/auth-emails`); verified `auth.one_time_tokens`.
7. **E6:** queried `suppressed_emails` + `email_send_log` for fresh `bounced`/`system` rows in-window from QA-domain addresses.
8. **E7:** ran the required aggregate `select template_name,status,count(*) … group by 1,2` plus an explicit `status='failed'` negative control.
9. **D-276:** enumerated all `store_paid_delivery_jobs` with `status='failed'` and their `last_error`.

## EVIDENCE

**E1 — D-275 (content), live:**
- `raw/rest-probe-discount-column.log` → `HTTP 400 {"code":"42703","message":"column orders.discount_cents does not exist"}`.
- Live schema (`information_schema.columns`, table `orders`) → columns are `member_discount_cents / bundle_discount_cents / signup_discount_cents / volume_discount_cents`; **no `discount_cents`**.
- `raw/render-receipt.log` → A-live: `HAS 'Subtotal': false | HAS 'Discount': false`; B-correct: `true | true`.
- `render/order-receipt-9383d36c-A-live.html` vs `render/order-receipt-9383d36c-B-correct.html`.
- Order snapshot: `raw/order-9383d36c.json` (`subtotal_cents 7900`, `member_discount_cents 790`, `total_cents 7110`).

**E1 — delivery (existing order `9383d36c`, buyer = `qa-member@…`, user `0f6d0391…`):**
- `store_paid_delivery_jobs` order `9383d36c` (created 2026-10-06 12:22:43): `4cfd5e2c…` `buyer_receipt` **suppressed** (`last_error='suppressed'`); `8043f1f5…` `merchant_email` **accepted**; `9e189eec…`, `dd0e92c1…` `merchant_email` suppressed. → buyer_receipt **no longer queued**.
- `email_send_log`: `order-receipt` **suppressed** → `qa-member@…` 2026-10-06 12:23:03.
- `suppressed_emails`: `qa-member@…` reason `bounce`, since 2026-08-18 13:15:09 → explains the suppression (QA-address artefact, not a fresh product regression).
- `payments` order `9383d36c`: exactly 1 row, `status='succeeded'`, MYR 71.10, hitpay, 2026-10-06 12:22:14 (⇒ `resolvePaidOrder` would *not* throw for this order).

**E2 — PASS:**
- `notification_history` `78138bdf-3e05-4488-85aa-9344c8b67f81`, `dedupe_key='order_shipped:9383d36c…'`, `body='Tracking number: QATEST-TRK-V4-0808'`, `status='delivered'`, `delivered_at = created_at = 2026-10-08 09:27:14.632181+00`.
- Companion `3b0fd026…` `order_status_packed:9383d36c` (09:27:06), `29709c61…` `order_paid:9383d36c` (10-06 12:22:48), 3× `admin_store_sale:9383d36c`.
- Order row: `tracking_number='QATEST-TRK-V4-0808'`, `carrier='J&T Express'`, `status='shipped'`.
- Template render `raw/render-shipped.log`: `SUBJECT: 🚚 Your order has shipped`; `LINKS: ["https://ilwirsports.app/orders","https://ilwirsports.app"]`; body contains the tracking number.

**E3 — BLOCKED (history only):**
- Last `membership-receipt` `sent` = 2026-10-04 20:58:06–07 → `qa+wb-pro2@…`, `qa+wb-plus2@…`, `qa+wb-elite@…` (×2 each). **None in run window.**
- 2026-10-06 attempts for `qa-member@…`: `suppressed` ×3 + `failed` ×2 (409 class, pre-window).

**E4 — PASS (live cron):**
- `session_email_dispatches` session `9220dec4…`: `4128f66e…` `session-arrival` window `3h` **sent** (source `cron`, `is_test=false`, recipient `qa+wb-v4-sessions-1@…`, 12:00:04.977) and `c35b0a14…` `session-arrival` `skipped` (recipient `qa-admin@…`, reason `suppressed`).
- Matching `email_send_log`: `aa1fa54f-f8da-4e44-8496-ee9b7dae3768` `session-arrival` **sent** 12:00:04.955; `19fc8d7a…` `session-arrival` suppressed for `qa-admin@…`.
- **0 failed / 0× 409 `run_failed`** among reminder rows in-window.

**E5 — BLOCKED (no readable QA mailbox):**
- `raw/e5-recovery-trigger.log`: `POST /auth/v1/recover` → `HTTP 200 (1178 ms)`; `auth.one_time_tokens` `17067b00-9f86-4f62-bc78-38b0bcc0678d` (`recovery_token`, 11:52:20.341742) for user `75872271…`.
- `raw/e5-auth-settings-magiclink.log`: `GET /auth/v1/settings` → 200 (`mailer_autoconfirm=true`); `POST /auth/v1/otp` → `HTTP 200 (851 ms)` + token `6cdfa3dd-1988-42e4-a967-7f86a2084ad0`.
- **Negative control:** `select count(*) from email_send_log where template_name in ('recovery','signup','otp') and created_at > '2026-06-03'` = **0** ⇒ auth emails genuinely never enter `email_send_log`.
- `/admin/auth-emails` (375px + 1440px): `raw/e5-admin-auth-emails.log`, `shots/e5-admin-auth-emails-375.png`, `shots/e5-admin-auth-emails-1440.png` → **0 / 0 / 0 / 0**, "No auth email entries in this window".

**E6 — PASS:**
- `suppressed_emails` in-window (all QA-domain): `qa+wb-v4-sessions-1@…` 12:00:13 (bounce), `qa+wb-v4-sessions-2@…` 11:53:36 (bounce), `qa+wb-v4-sessions-4@…` 10:29:16 (bounce), `qa+wb-v4-auth-1@…` 08:57:22 (bounce).
- Corresponding `email_send_log` `system` **bounced** rows: `e943120b…` (12:00:14, sessions-1), + 11:53:37 (sessions-2), + 10:29:16 (sessions-4). Next send to those addresses → `suppressed` (e.g. sessions-1 `system` bounce is immediately followed by suppression).

**E7 — PASS:**
- Aggregate (since 2026-10-07 16:00 UTC): `event-notification` sent 1 / suppressed 6; `session-arrival` sent 1 / suppressed 1; `session-cancelled` suppressed 1; `session-rescheduled` suppressed 2; `system` bounced 4; `venue-update` suppressed 1.
- **Negative control:** `… where status='failed' … group by 1,2` → `[]` ⇒ **zero `failed`** (and none `dlq`/409 `run_failed`) in window.

**D-276 — failed delivery jobs:**
- 8 rows `status='failed'`, `attempts=5`, `last_error='store_paid_payment_unavailable'`: order `fcbcbedc…` (buyer_receipt ×1 + merchant_email ×3) and order `26624c92…` (buyer_receipt ×1 + merchant_email ×3).
- Both orders' only `payments` row is `status='pending'` (8900 each) while the order is in a paid status.

## FAILED

### D-275 · P1 · EMAIL · Order/membership receipt breakdown selects a non-existent `orders.discount_cents` → every receipt silently loses Subtotal / Discount / Shipping
- **Steps:** (1) On the live build, submit the receipt-breakdown select `subtotal_cents,shipping_cents,discount_cents` to PostgREST. (2) Inspect `orders` columns in `information_schema`. (3) Re-render the live `order-receipt.tsx` locally with live data (variant A) vs correct data (variant B).
- **Expected:** the receipt shows Subtotal, Discount and Shipping lines (the template supports them).
- **Actual:** select → `HTTP 400 42703 column orders.discount_cents does not exist` → `fetchOrderBreakdownWith` gets `{data:null}` → `return {}` → the template renders **without** Subtotal/Discount/Shipping. Variant A `HAS 'Subtotal': false | HAS 'Discount': false`; variant B `true | true`. Affects all six order/membership receipt paths that share this helper.
- **Evidence:** `raw/rest-probe-discount-column.log`, `raw/render-receipt.log`, `render/order-receipt-9383d36c-A-live.html`, `render/order-receipt-9383d36c-B-correct.html`, live schema query.
- **Suspected:** `src/lib/guest-account.server.ts` — `fetchOrderBreakdownWith()` (the `.select("subtotal_cents, shipping_cents, discount_cents")`, ≈ line 101). Fix: select the real columns (`member_discount_cents`, `bundle_discount_cents`, `signup_discount_cents`, `volume_discount_cents`) and sum them, or add a generated `discount_cents` column.

### D-276 · P1 · EMAIL · Orders in a paid status whose only payment is `pending` permanently fail every store delivery job (`store_paid_payment_unavailable`)
- **Steps:** (1) Query `store_paid_delivery_jobs where status='failed'`. (2) Query `payments` for those `order_id`s.
- **Expected:** a paid-status order delivers buyer + merchant emails, or the failure is retried/reconciled.
- **Actual:** 8 jobs stuck at `attempts=5 status='failed' last_error='store_paid_payment_unavailable'` for `fcbcbedc-c8e1-465e-8e1f-150d84e9e78c` (buyer_receipt ×1 + merchant_email ×3) and `26624c92-6e5e-4830-8a70-25b552bfb54f` (buyer_receipt ×1 + merchant_email ×3). Both orders' only `payments` row is `status='pending'` (MYR 89.00) while the order is in a paid status → `resolvePaidOrder` throws because payments ≠ exactly 1 `succeeded`.
- **Evidence:** `store_paid_delivery_jobs` rows (ids above; `created_at` 2026-10-04 19:32:56 / 2026-10-02 15:48:09); `payments` `status='pending'` rows.
- **Suspected:** `src/lib/store-paid-delivery.server.ts` — `resolvePaidOrder()` (throws `store_paid_payment_unavailable` when `payments ≠ exactly 1`). Needs a reconcile/`pending`-payment branch or an admin re-drive.

### D-277 · P2 · EMAIL · Production emails delivered to real owner Gmail addresses (not QA inboxes)
- **Steps:** aggregate `email_send_log` by `recipient_email` for non-QA domains.
- **Expected:** only QA-domain / owner-controlled mailboxes receive test traffic (§0 rule 1).
- **Actual:** `event-notification` **`sent`** to a non-QA owner Gmail (`y***@gmail.com`, redacted §0.6) at 2026-10-06 12:23:04; `session-arrival` `sent` to two non-QA owner Gmail addresses on 2026-10-07 09:55–10:00 UTC; `membership-receipt` `sent` to an owner Gmail on 09-16/09-17. The product's own scheduler — not just testers — routes mail to real inboxes.
- **Evidence:** `email_send_log` rows (re-queryable by `created_at`; addresses redacted per §0.6).
- **Suspected:** seed/admin recipient config (organizer + admin recipients) in `src/lib/store-paid-delivery.server.ts` / `notification-events.ts` recipient resolution.

## BLOCKED

- **E1 (fresh buyer receipt) — owner, D-096.** P0 outage: `HITPAY_SANDBOX_SALT` missing ⇒ no new paid order can be created ⇒ no fresh `order-receipt`/`buyer_receipt` can be exercised end-to-end. Used existing order `9383d36c` + history instead. The one existing buyer receipt was `suppressed` because the QA buyer address `qa-member@…` is on bounce-suppression (2026-08-18) — so fresh delivery is unobservable, not merely absent.
- **E3 (new membership receipt) — owner, D-096.** No new paid membership purchase possible. History only (last `sent` 2026-10-04 20:58).
- **E5 (inbox screenshot) — no readable QA mailbox.** QA-domain addresses hard-bounce (see E6), and there is no QA mailbox the lane may read. Replaced by `auth.one_time_tokens` proofs + `/admin/auth-emails` screenshots. Auth sends bypass `email_send_log` entirely (proven: 0 rows), so the Lovable-side 409-retry fix remains **unproven for auth mail in production**.
- **E4 `session-prep` (24h window) — out of scope.** Would require seeding a session dated 2026-10-09 ~12:00 UTC into the shared QA DB; `session-prep` has 0 rows in-window. `session-arrival` (3h) covered live instead.

## NOT DONE

- **E1/E2/E3 "arrives ≤2 min" latency assertion** — cannot be measured for a *new* paid order (D-096). Historical rows only carry accept time, not delivery time.
- **E2 production SMS/push parity** — out of EMAIL scope (owned by lane-PUSH-v4).
- **E5 magic-link single-use + locale** — could not be asserted without a readable mailbox; only the trigger (HTTP 200) and token creation are proven. `POST /auth/v1/otp` with `create_user:false` for an existing user created a `recovery_token`, not a magiclink token (observed; recorded as an anomaly, not filed as a finding without a mailbox).
- **`email_send_state`** — table exists but has no `created_at` column (hint: `updated_at`); not queried further (not needed for E7, which was already proven).

## NEXT

1. **D-275 fix + retest:** patch `fetchOrderBreakdownWith` to read the four real discount columns (or add a generated `discount_cents`); then re-run `scripts/probe-rest.mjs` and the local render — expect `HAS 'Subtotal': true | HAS 'Discount': true`.
2. **D-276 fix + retest:** add a `pending`/reconcile branch to `resolvePaidOrder`; re-drive the 8 stuck jobs; expect 0 `failed`.
3. **D-096 (owner):** restore `HITPAY_SANDBOX_SALT` → then run a *fresh* paid order end-to-end for E1/E2/E3 with ≤2-min delivery measurement.
4. **D-277 (owner):** move seed/admin recipients off real Gmail addresses.
5. **E5:** provision a readable QA mailbox (or a test-mode redirect) so auth-mail delivery + single-use + locale can be asserted.

## SKILLS TABLE

| Skill / tool | Applied? | Use |
|--------------|----------|-----|
| `qa` (gstack QA lead) | yes | QA-only mode: structured findings, no fixes applied (§0 rule 5) |
| `browser` / Playwright harness (chromium-1243, reused from lane-SESSIONS-v4) | yes | `/admin/auth-emails` 375px→1440px; QA session join |
| React Email `@react-email/render` + `tsx` | yes | Local re-render of live `order-receipt` / `event-notification` templates |
| Lovable `query_database` (MCP) | yes | SELECT-only evidence (orders, payments, `email_send_log`, `store_paid_delivery_jobs`, `suppressed_emails`, `session_email_dispatches`, `notification_history`, `information_schema`) |
| PostgREST direct probe (`probe-rest.mjs`) | yes | Live column-error proof + negative controls |
| Supabase Auth REST (`/auth/v1/recover`, `/auth/v1/otp`, `/auth/v1/settings`) | yes | E5 trigger proof |

## self-score

**7 / 10** — All 7 cases driven to a defensible verdict with live evidence and negative controls (E2/E4/E6/E7 PASS; E1/E3/E5 correctly scoped as BLOCKED by D-096 / no-mailbox, with two genuine P1 defects D-275/D-276 proven live rather than statically). Docked because E1/E3 could not be closed end-to-end (external P0 outage) and E5 lacks the required inbox screenshot (no readable QA mailbox) — both are environment/owner constraints, not lane gaps.
