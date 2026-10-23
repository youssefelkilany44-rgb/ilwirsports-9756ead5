# HitPay live checklist — the owner's numbered path

**Canonical source:** `specs/016-launch-money-and-growth/HITPAY_LIVE_FLIP_RUNBOOK.md`.
This page is the same procedure as a tick-list. If the two ever disagree, the runbook wins.

**Current mode: SANDBOX.** Nothing here happens automatically, and no agent may flip the mode.
Every step marked **[OWNER]** is your hand on a dashboard, a secret, or the Publish button.

**Never paste a key, salt or webhook secret into chat, a commit, or a screenshot.** Names only.

---

## Part A — the six gates (all must be true before you touch the live dashboard)

| # | Gate | How you check it |
|---|---|---|
| G1 | The spec-016 fixes are published | `https://ilwirsports.app/version.json` → `build` equals the merged main SHA |
| G2 | No stuck receipts | Admin → Push diagnostics, or `select count(*) from store_paid_delivery_jobs where status='queued' and created_at < now()-interval '5 min'` → **0** |
| G3 | Cron secret rotated (it was readable by any signed-in user until 05 Oct) | [OWNER] Lovable Cloud → Secrets / Vault |
| G4 | QA admin roles removed ("QA Admin", "E2E Accept Peer User") | Admin → Users, or `user_roles` |
| G5 | One sandbox refund completed end to end | Admin → Orders → a sandbox paid order → Refund → the order shows refunded |
| G6 | One sandbox purchase each: physical, digital, membership | Phase D lanes L2 / L3 |

If any gate is red, stop. A live flip on top of an unproven sandbox is how money goes missing.

## Part B — HitPay dashboard (the LIVE dashboard, not sandbox)

1. [OWNER] **Business verification complete.** No "Complete verification" banner; payouts enabled to your Malaysian bank account.
2. [OWNER] **Payment methods** → Settings → Payment Methods: enable **Card**, **FPX**, **DuitNow QR**. Currency **MYR**. (Grab / Touch 'n Go optional.)
   - Memberships charge **card only** (`membership-billing.functions.ts:704`).
   - Store and Flex send **no** `payment_methods[]` on purpose (`entry-checkout.server.ts:151`), so HitPay offers everything you enabled.
3. [OWNER] **Recurring Billing ON.** Memberships call `/v1/recurring-billing`; with it off, Plus/Pro/Elite checkout fails in live.
4. [OWNER] **Webhook**: one live endpoint, the five events the runbook lists, signing secret saved to the vault.
5. [OWNER] **Three live secrets** pasted into Lovable Cloud → Secrets: `HITPAY_LIVE_API_KEY`, `HITPAY_LIVE_SALT`, and the live webhook secret. Names only — never their values.

## Part C — the flip

6. [OWNER] Admin → `/admin/payments-health`: confirm it reports **sandbox** and which credentials are present (names, never values). This page is read-only by design; there is **no mode toggle button** and there must not be one.
7. [OWNER] Set `HITPAY_MODE=live` using the canonical **lowercase** spelling. The resolver trims and normalizes case; unrecognized values resolve to sandbox.
8. [OWNER] Press **Publish** in Lovable. Then verify `https://ilwirsports.app/version.json` shows the new SHA before testing.
9. [OWNER] **RM 1 real card test.** Expected: the order reaches a paid state, the receipt shows the provider reference, and `/admin/payments-health` shows a live-mode payment.
10. [OWNER] **Refund that RM 1.** Expected: the order becomes refunded and the refund ledger records it. The ceiling guard (`assert_refund_allowed`) refuses anything above the captured amount — a refusal here means the guard worked, not that the refund failed.
11. [OWNER] **Membership test**: one monthly purchase, then confirm `/membership/billing` shows the live provider row and the tier is active.

## Part D — rollback (if anything is wrong)

12. [OWNER] Set `HITPAY_MODE=sandbox`, Publish, and re-verify `/version.json`.
13. Record what broke in `OWNER_REQUEST_LEDGER.md` before touching anything else. Do not delete payments or orders to "clean up".

---

## What is NOT verified in this document

- The exact dashboard labels above are written from the runbook, not from a screenshot taken today.
  If HitPay has renamed a menu item, follow the runbook's intent and record the new label here.
- Official material was re-read on 2026-10-22 for T114: see [the source-linked findings](hitpay-latest.md).
  Provider behavior, dashboard settings and installed CLI/connector functionality remain **UNVERIFIED**.
