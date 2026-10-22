# HitPay → LIVE flip runbook (owner steps) — ILWIR SPORTS

Sources:
- the code: `src/lib/hitpay-mode.ts`, `src/routes/api.public.webhooks.hitpay.ts`, `src/lib/membership-billing.functions.ts`, `src/lib/entry-checkout.server.ts`, `src/lib/refund/adapters/hitpay-online.ts`
- HitPay docs: docs.hitpayapp.com/apis/guide/online-payments, fetched 2026-10-06
- the `hitpay` skill
- QA audit `qa-fcm-email-hitpay.md`

**CANONICAL DOCUMENT.** This runbook is the single source of truth for the live flip.
`docs/HITPAY_GO_LIVE.md`, `docs/ai/HITPAY_PRODUCTION_CUTOVER.md` and
`docs/hitpay-live-checklist.md` are entry points that link here; if they disagree, this file wins.

**Never paste a key or salt into chat, a commit, or a screenshot.** Names only below.

---

## 0. Gate: do NOT start until all are true

| # | Gate | How to check |
|---|---|---|
| G1 | Spec-016 fixes are published (outbox drain, TrustRow, guest path, Flex RPC) | `https://ilwirsports.app/version.json` → `build` = the merged main SHA |
| G2 | The outbox drain works: no stuck receipts | Admin → Push diagnostics, or SQL: `select count(*) from store_paid_delivery_jobs where status='queued' and created_at < now()-interval '5 min'` → **0** |
| G3 | **Cron secret rotated** (it was readable by any signed-in user until 10-05) | Owner, in Lovable Cloud → Secrets / Vault |
| G4 | QA admin roles removed: "QA Admin", "E2E Accept Peer User" (F-006) | Admin → Users, or SQL on `user_roles` |
| G5 | **One sandbox refund done end to end** (0 refunds ever recorded, sandbox included) | Admin → Orders → a sandbox paid order → Refund → order shows refunded |
| G6 | One sandbox purchase each: physical, digital, membership | Phase D v2 lanes L2/L3 |

## 1. HitPay dashboard (https://dashboard.hit-pay.com, the LIVE one, not sandbox)

1. **Business verification complete.** The dashboard shows no "Complete verification" banner and payouts are enabled to your Malaysian bank account.
2. **Payment methods.** Settings → Payment Methods: enable **Card**, **FPX** (MY online banking) and **DuitNow QR**. Grab/Touch 'n Go are optional. Currency **MYR**.
   - Memberships charge card only (`membership-billing.functions.ts:704 payment_methods:["card"]`).
   - Store and Flex entries pass NO `payment_methods[]` on purpose (`entry-checkout.server.ts:148`), so HitPay offers every method the merchant has enabled.
3. **Recurring Billing ON.** Memberships call `/v1/recurring-billing`. If it's off, Plus/Pro/Elite checkout fails in live.
   - You do NOT need to create HitPay "plans". All tiers use amount+cycle; every `hitpay_plan_*_id` is NULL.
4. **API key.** Settings → **API Keys** → copy the **API Key** and the **Salt**. Keep them in a password manager for the next step.
5. **Webhook endpoint (Developers → Webhooks).**
   - The app already sends its webhook URL with every payment (per-request form webhook). That path is **33/33 verified**.
   - The dashboard event webhooks failed **340/340** in sandbox. **Root cause (fixed in commit `a10d44717`):** HitPay signs dashboard events with a **salt that belongs to that webhook endpoint**, not the API-key salt (docs.hitpayapp.com/apis/guide/events, "Per-webhook salt"). We were only trying the API-key salt.
   - To set it up:
     1. In the LIVE dashboard, open Developers → Webhooks.
     2. Click **New webhook**. URL: `https://ilwirsports.app/api/public/webhooks/hitpay`.
     3. Events: `payment_request.completed`, `payment_request.failed`, `charge.updated` (refunds), `recurring_billing.subscription_updated`, `recurring_billing.method_attached`.
     4. Save, then **open the endpoint and copy ITS salt**. Store it as `HITPAY_LIVE_WEBHOOK_SALT` (step 2).
   - **Sandbox first:** do the same in the sandbox dashboard. Put that endpoint's salt in `HITPAY_SANDBOX_WEBHOOK_SALT`, publish, and check that new `webhook_events` rows show `http_status=200` with no "Invalid signature".

## 2. Put the keys into the app: you do this yourself in Lovable, not by chatting

Lovable project → **Cloud → Secrets** (or Settings → Secrets). Add or update:

| Secret name | Value | Note |
|---|---|---|
| `HITPAY_LIVE_API_KEY` | live API key | new |
| `HITPAY_LIVE_SALT` | live salt | new; keep it forever, even after a rollback |
| `HITPAY_LIVE_WEBHOOK_SALT` | the salt shown on the live **webhook endpoint** detail page | new (Spec 016); dashboard event webhooks |
| `HITPAY_SANDBOX_WEBHOOK_SALT` | the same, from the **sandbox** endpoint | add first, to prove the fix in sandbox |
| `HITPAY_DEBUG` | delete it, or set to `false` | `true` logs payloads |
| `HITPAY_MODE` | **leave as `sandbox` for now** | flipped in step 4 |

Keep `HITPAY_SANDBOX_API_KEY` / `HITPAY_SANDBOX_SALT` (rollback).
- If only the shared `HITPAY_API_KEY` / `HITPAY_SALT` exist today, **don't overwrite them with live values**.
- The live pair must be explicit (`hitpay-mode.ts:75-82` prefers `HITPAY_LIVE_*`).

> You may type the instructions to the Lovable chat if you prefer. That is *your* action and spends credits.
> Agents in this repo will never message the Lovable agent for you (AGENTS.md).

## 3. Dry check (no money)

1. Admin → **/admin/payments-health**. It shows the mode (still sandbox) and "live credentials present: yes" (names only).
2. Nothing else changes yet.

## 4. Flip

1. Set **`HITPAY_MODE` = `live`** in Lovable Secrets.
2. Press **Publish** in Lovable. UNVERIFIED whether a secrets change alone reaches the running server; publishing guarantees it.
3. Check `/version.json` (SHA unchanged is fine) and **/admin/payments-health → mode: live**.
4. Open any store product → Buy → you land on **`securecheckout.hit-pay.com`**. There must be **no `sandbox`** in the URL. Close the tab without paying.

## 5. First real money: RM 1 (you pay yourself)

1. Admin → Store → create `[TEST] RM1 check`: price **RM 1.00**, digital, active. Or use the cheapest existing product.
2. Buy it with your own card or FPX.
3. Expect, within 1 minute:
   - `/checkout/success` shows **Payment confirmed**
   - receipt email in your inbox (needs the G2 outbox fix)
   - merchant "new sale" email
   - Admin → Orders shows the order **paid**, mode **live**
4. SQL proof (read-only): `select status,payment_mode from orders order by created_at desc limit 1` → `paid / live`.
   Webhook: `select http_status,signature_valid from webhook_events order by created_at desc limit 1` → `200 / true`.
5. **Refund it**: Admin → Orders → Refund.
   - Expect: refunded state; the digital download is revoked; RM 1 back on your card in 5–10 working days.
   - HitPay dashboard → Transactions shows the refund.
6. Membership: buy **Plus monthly** once on your own account. Check that the tier ring shows and the membership receipt arrives. Then cancel it (app → Membership → Cancel, or HitPay dashboard → Recurring Billing → cancel).

## 6. Announce

Only after step 5 passes: invite people, push the Flex League link, turn on promos.

## 7. Rollback (any time, ~2 minutes)

1. Lovable Secrets → `HITPAY_MODE` = `sandbox` → Publish.
2. **Keep `HITPAY_LIVE_SALT`.** Late live webhooks still verify and are held as cross-environment for manual reconciliation (`hitpay-mode.ts:298`), not lost.
3. Live recurring memberships keep billing at HitPay. Cancel them in HitPay → Recurring Billing, or keep honouring them.
4. List live orders: `select id,status,total_cents from orders where payment_mode='live' order by created_at desc`.

## Risks

- **R-1:** HitPay marks the per-request `webhook` param deprecated. If they remove it, payments still succeed but orders stay pending.
  - Mitigation: register the dashboard endpoint and set its salt (step 1.5), so both paths deliver.
  - Also check Admin → Orders daily for "pending > 30 min".
- **R-2:** Recurring billing off in live → membership checkout errors. Check step 1.3.
- **R-3:** Refund has never run in either environment → G5 is mandatory.
- **R-4:** Native Android app has no push. Receipts are email-only on APK users.
