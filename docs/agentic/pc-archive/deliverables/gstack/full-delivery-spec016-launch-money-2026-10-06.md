# Spec 016 — launch money paths, store speed, host MCP and public growth

**Date:** 2026-10-06  
**Type:** Full delivery (audit → specify/plan/tasks/analyze → implement → gates → push)  
**Who took part:**

- Investigator ×2 (ledger)
- QA Lead ×2 (FCM / email / HitPay)
- Designer ×2 (UI / i18n)
- Store-MCP scout and SEO-UX scout (research)
- growth-dev and mcp-dev (implementation; both were cut off by rate limits and finished and verified by the lead)

Security Officer and Product Reviewer were rate-limited (429) before they produced any output.

---

## TL;DR

- **Result: 🟡 conditional GO.** The code is ready and pushed to `main` = `e5771bab8`. Production still serves `a4888e3c2`, and Lovable has synced only up to `39fb0330c`. **Nothing from Spec 016 reaches customers until the owner presses Publish.**
- **Blockers before the HitPay live flip: 4, all owner actions.**
  1. Publish.
  2. Rotate the cron secret.
  3. Remove the 2 QA admin accounts.
  4. Run one sandbox refund (no refund has ever been made).
- **Next:** Publish, then run the Phase D v2 team prompt, then follow the HitPay runbook.

## Core conclusion

| Item                   | Detail                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| Go / No-Go             | 🟡 Conditional GO (code); 🔴 No-Go for live HitPay until the 4 owner steps above are done  |
| Severity found → fixed | 🔴 1 (receipts never sent) → fixed · 🟠 6 → fixed · 🟡 8 → fixed · 6 open (owner or later) |
| Action items           | 8                                                                                          |
| Owners                 | Owner (Publish, secrets, refund), Phase D team                                             |

## 1. What each member found

- **Investigator:** 0 regressions. Both protection test files pass (34/34). The 10-05 fixes are confirmed live in the deployed code. Top open item: in-app Flex confirm gave no Honours XP. Fixed (T004).
- **QA Lead:** a **new P1**. The receipt and notification queues had never been drained (24 jobs stuck since 2 Oct), so paid orders sent no receipt. Fixed (T001). Dashboard webhooks failed 340/340; root cause is the per-endpoint salt. Fixed (T007). FCM is ~35% proven and email ~65%.
- **Designer:** the product page crashed whenever the trust-settings fetch failed. Fixed (T002). Signed-out checkout was a dead end. Fixed (T003). i18n: 0 placeholder bugs and 0 visible mojibake. 12 membership strings and about 90 checkout strings are still English (open).
- **Scouts:** store staleness came only from client caching. Fixed (T010/T011). MCP had no host tools. 11 added (T012/T020). The `/join` preview was generic. Fixed (T021). SEO gaps and Settings discoverability were mapped. Fixed (T030–T040).

## Delivery checklist

- **Commits:** `689bb6ae0` · `a10d44717` · `39fb0330c` · `da50e3528` · `b79e18f5b` · `df9c86430` · `233fc1710` · `e5771bab8`
- **Gates:**
  - `tsc` exit 0.
  - Pre-push guard OK.
  - Test sweep: 414 files, 3622 passed / 4 failed. All 4 failures are pre-existing and identical on base `a4888e3c2`, proven in a detached worktree.
- **Spec package:** `phase-c-0929/specs/016-launch-money-and-growth/` contains:
  - `spec.md`
  - `tasks.md` (plan, analyze and ledger)
  - `HITPAY_LIVE_FLIP_RUNBOOK.md`
- **Phase D v2 prompt:** `phase-c-0929/evidence/store-first/PHASE_D_PROMPT_2026-10-06_V2_TEAM.md` (10 lanes).
- **Rollback:** every change is a code revert (no migrations). For HitPay, set `HITPAY_MODE=sandbox`, keep `HITPAY_LIVE_SALT`, and Publish.

## 2. Combined findings

| #  | Sev | Area     | Location                                              | Issue                                                                      | Status                                             |
| -- | --- | -------- | ----------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------- |
| 1  | 🔴  | Money    | `api.public.hooks.dispatch-scheduled-campaigns.ts:39` | Outbox drain gated on `promoted>0`, so no receipts and no merchant emails  | Fixed T001                                         |
| 2  | 🟠  | Payments | `api.public.webhooks.hitpay.ts` / `hitpay-mode.ts`    | Event webhooks were verified with the wrong salt (0/340)                   | Fixed T007; owner must set `HITPAY_*_WEBHOOK_SALT` |
| 3  | 🟠  | Store    | `TrustRow.tsx:26`                                     | Settings fetch error crashed the whole PDP                                 | Fixed T002                                         |
| 4  | 🟠  | Store    | `Checkout.tsx:416`                                    | Signed-out checkout was a dead end                                         | Fixed T003                                         |
| 5  | 🟠  | Flex     | `flex-leagues.functions.ts:1247`                      | Confirm skipped Honours XP                                                 | Fixed T004                                         |
| 6  | 🟠  | Admin    | `useStorefrontData.ts`, `admin.store.products.tsx`    | A save could take up to 30 min to show; the toast wrongly said "invisible" | Fixed T010/T011                                    |
| 7  | 🟠  | MCP      | `src/lib/mcp/tools`                                   | No host tools; live edits had no validation                                | Fixed T012/T020                                    |
| 8  | 🟡  | Sessions | `join.$slug.tsx`                                      | Share preview was generic and stale                                        | Fixed T021                                         |
| 9  | 🟡  | SEO      | `__root.tsx:287`                                      | hreflang pointed to 404 pages                                              | Fixed T032                                         |
| 10 | 🟡  | SEO/Deen | `_tabs.deen.tsx:54`                                   | Page was noindex and login-only                                            | Fixed T033 (worship data stays private)            |
| 11 | 🟡  | UX       | `_tabs.profile.tsx`                                   | Settings hidden; Membership row did nothing                                | Fixed T040                                         |
| 12 | 🟡  | Push     | `push_dispatch_attempts`                              | No FCM message id stored                                                   | Open: migration (T006)                             |
| 13 | 🟡  | Push     | Capacitor                                             | No native Android push                                                     | Open: product decision                             |
| 14 | 🟡  | Clubs    | `listClubs` requires auth                             | Guests see an empty hub                                                    | Open                                               |

## ✅ Action items

| # | Action                                                                                                               | Owner        | Urgency |
| - | -------------------------------------------------------------------------------------------------------------------- | ------------ | ------- |
| 1 | Press **Publish** in Lovable, then confirm `/version.json` = `e5771bab8`                                             | Owner        | P0      |
| 2 | Rotate the cron secret; remove admin from "QA Admin" and "E2E Accept Peer User"                                      | Owner        | P0      |
| 3 | After publish, check that the 24 stale QA queue jobs drain (QA inboxes only) and `queued > 5 min` = 0                | Phase D L8   | P0      |
| 4 | Sandbox: set `HITPAY_SANDBOX_WEBHOOK_SALT` and do **one sandbox refund**                                             | Owner + L4   | P0      |
| 5 | Run the Phase D v2 team prompt (10 lanes)                                                                            | Phase D lead | P1      |
| 6 | HitPay live flip using the runbook: keys, Recurring Billing ON, endpoint salt, `HITPAY_MODE=live`, RM 1 buy + refund | Owner        | P1      |
| 7 | Real-device push test (desktop Chrome + Android PWA) via Settings → Send test                                        | Owner + L8   | P1      |
| 8 | Approve 1 organizer (Team League has 0)                                                                              | Owner        | P1      |

## ⚠️ Known limits

- **UNVERIFIED:** nothing from Spec 016 has been exercised on the live site or in a browser. It only passes source and unit gates.
- Security Officer and Product Reviewer did not run (rate limit). Phase D lane L1 covers the security re-check.
- Not addressed:
  - F-005 LCP (4.7–5.7 s)
  - F-001 admin cold-load blank
  - hub FAQ i18n
  - Shopify import
  - public clubs listing

## 📚 Member output index

`deliverables/gstack/raw-1005/` contains:

- `investigator-ledger.md`
- `qa-fcm-email-hitpay.md`
- `design-i18n-audit.md`
- `store-mcp-sessions-scout.md`
- `seo-ux-scout.md`

---



> Generated by the Software Workshop AI team. An engineering lead should review key decisions.
