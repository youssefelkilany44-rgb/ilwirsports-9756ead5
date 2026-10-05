# ILWIR SPORTS — Pre-launch hardening & launch readiness — 2026-10-05

Inputs: `PHASE_D_REPORT_2026-10-05_WORKBUDDY.md` (WorkBuddy, NO-GO) and the Antigravity Phase D report
(CONDITIONAL GO, blocked on D-01..D-03). Specs: `specs/015-omni-store-competition-hardening` (Phase A = spec/plan,
Phase B = tasks T001–T094).
Branch: `fix/prelaunch-hardening-1005` (worktree `_codex_work/phase-c-0929`, base `main` 7fb4ebb2a).

## 0. Was Phase B fully done? → Yes. Targeted fixes, not a redo of A–D.

- Spec 015 `tasks.md`: **48/48 tasks `[x]`**, 0 open. Every 015 migration is live (applied 10-04, history verified).
- Every Phase D defect traced to **one specific place**: two live-DB drifts or bugs that predate 015 (the ACL grants,
  and the rating guard from 2026-08-20), one partial-index mismatch, a handful of UI error-handling gaps, and
  one 015 fallout (the anon power-up PDP).
  None of them is a missing 015 requirement. Redoing A–D would re-plan finished work and would not have found
  these. Each fix below now has a pinned test, so a later merge cannot silently undo it.

## 1. What I fixed

| ID | Sev | Fix | Where | Live? |
|---|---|---|---|---|
| F-010 | **P0** | Revoked client EXECUTE (PUBLIC/anon/authenticated) on 29 internal SECURITY DEFINER fns, incl. `get_cron_secret`, `award_golden_session_tier_bonus`, `post_order_support_message`, `create_order_refund_reversal`, `record_honours`, `refresh_leaderboards`. Kept `service_role`. Default privileges no longer grant new functions to PUBLIC. All app call sites were checked first: they use the service client. | migration `20261005120000` | **Applied + verified**: 0 no-check writer fns left for anon or authenticated |
| F-009 | P1 | Rating guard now lets the rating system through via a transaction-local flag set only around `flex_apply_confirmed_result`. A player's own rating edit is still refused. | same | **Applied** |
| F-009b | P1 | **Found while proving F-009:** `confirm_flex_match_result` had a broken Honours subquery (`column "s" does not exist`) on every confirm. Rewritten (sums from a real `jsonb_array_elements`). | same | **Applied** |
| F-011 | P1 | Notification dedupe index made non-partial (EXPLAIN now resolves the arbiter). Notify failure logger used a non-existent `metadata` column → `context`. FCM token-failure logger used a non-existent `url` column → `route`. | migration + `notify.server.ts`, `fcm.ts` | Index **applied**; code in branch |
| F-008 | P1 | Clicking the same membership tier again reuses the customer's own unpaid checkout instead of cancelling it at HitPay. | migration | **Applied** |
| F-014 | P2 | Anti-grind cap counts every non-void match, not just confirmed ones. | migration | **Applied** |
| F-012 | P1 | Signed-out visitors on a power-up page now see the price and a **"Sign in to buy"** button, then return to the same page after login. Quote refusals no longer hit the error page or show a raw code toast. | `ProductDetail.tsx`, `useCommerceQuote.ts` | branch |
| D-01 | HIGH | Blank SKU → `null` (client and server). A duplicate SKU shows a friendly toast. | admin editor + `admin.functions.ts`, `product-authority.server.ts` | branch |
| D-02 | HIGH | Alt-text input per image. Uploads and imports default to "Title — image N". | admin editor | branch |
| D-03 | HIGH | A refused save keeps the form open and toasts the reason. **Root cause, app-wide:** the QueryClient sent every failed mutation to the error page. Turned off globally (the toast and the report still run). | `query-client.ts`, admin editor | branch |
| F-007 | P2 | New unpublished products are saved as `status='draft'`. | product authority | branch |
| D-04 | MED | `/checkout/success?order_id=` with no token and no session → "Sign in to view this order" screen, no 401 call. `receipt_reference.slice` guarded. | `checkout.success.tsx`, `ReceiptStatusIndicator.tsx` | branch |
| F-004 | P2 | Signed-out `/library` no longer fires the 401 call; it shows the sign-in empty state. | `library.tsx` | branch |
| F-003 | P2 | `/sessions` hydration error #418: the session card read `Date.now()` during render. Now the clock starts after mount. | `PremiumSessionCard.tsx` | branch |
| Email | P1 | 15 `event-notification` sends failed with provider **409 run_failed** (an idempotency key reused after a failed run). One retry with a derived key; this cannot double-send because the failed run delivered nothing. | `email/send.server.ts` | branch |
| UI | — | Admin product dialog had 57 lines of garbled text (`Savingâ€¦`); fixed. Buttons stay disabled while a save is pending. | admin editor | branch |
| **Conversion** | owner | **3 trust icons above Buy** are back, matched to the product kind. Physical: Secure checkout · Tracked delivery · 14-day help. Digital: Secure checkout · Instant download · Kept in your Library. Power-up: Secure checkout · Activates after payment · Tied to your account. Desktop: above the CTA. Mobile: in the page flow above the buy bar, plus in the sticky bar on phones 420px and wider. All 7 languages. | `BuyTrustStrip.tsx`, `ProductDetail.tsx`, `i18n.tsx` | branch |

## 2. What I verified live (DB truth, QA accounts only)

- **Flex confirm works end to end.** As `qa+wb-flexB`, `confirm_flex_match_result` → `200 {"ok":true,"status":"confirmed"}`.
  Ratings moved 1500→**1662 / 1338**, 2 `flex_rating_history` rows, 2 standings rows, 2 Honours XP events, and a
  "confirmed" notification. These are the first ever on the live DB. The same player trying to set their own
  rating → `400 Only organizers or the rating system…` (guard intact). Log: `phase-d/wb-20261005/s-flex-confirm-verify.log`.
- **ACL:** `get_cron_secret` authenticated=false. `award_golden_session_tier_bonus` anon=false. Every server caller still has service_role.
- **Notifications:** `ON CONFLICT (user_id, dedupe_key)` → arbiter `notification_history_user_dedupe_full_uidx` (was a hard error).
- **Gates:** `tsc --noEmit` exit 0. New pin test `src/test/prelaunch-hardening-1005.test.tsx` (24 tests) passes, plus 15+
  related suites (sticky-bar budget, store states, trust row, UX defects, quote robustness, PDP audit, admin editor 19 tests).
  The full-suite result is recorded in §6.

## 3. Readiness by area

| Area | Status | Notes |
|---|---|---|
| **HitPay flip** | **Ready after publish + 3 owner steps** | Payments, memberships and webhooks all passed in sandbox (Phase D). The three blockers (F-010, F-008, and admin crashes D-01..03) are fixed. Before the flip: (1) **rotate the cron secret**, since it was readable by any signed-in user until today; (2) remove the admin role or rotate passwords for `qa-admin` and `e2e-accept-…user2` (F-006); (3) publish, then do one live RM 1 purchase and refund. |
| **FCM push** | Code path fixed; **not proven delivered** | 14 tokens from 6 users (web, desktop, android-pwa). Every dedupe-keyed push was dropped before today (F-011), so `push_dispatch_attempts` = 0 ever. After publish, check that a Flex propose produces a `notification_history` row and a push on a real device. `/admin/push-diagnostics` shows whether `FIREBASE_SERVICE_ACCOUNT_JSON` is set; it is not readable from SQL. |
| **Email** | Working, with the 409 bug fixed | Order receipts (5), membership receipts (6) and event notifications (19) were sent in the last 14 days. The 17 failures were all 409 run_failed (fixed). Bounces are QA addresses. |
| **Store** | Ready | PDP, cart, guest checkout and receipts passed in Antigravity's run with DB proof. Fixed: anon power-up PDP, guest receipt, library, and the admin editor crashes. |
| **Memberships** | Ready | Plus/Pro/Elite were paid in sandbox. The tier re-click bug is fixed in the DB. |
| **Flex League** | **Ready** (was broken since 2026-08-20) | Propose, accept, QR check-in, report and **confirm** all work, and ratings, standings and Honours move. |
| **Team League** | Verified by inspection only | Antigravity: hub tabs, the captain-transfer guard and the team-sheet sign-off gate are fine. Live has **0 organizers**, so nobody can create a team league yet. Approve at least one organizer before launch. |

## 4. Remaining risks (honest)

1. **Code fixes are on a branch, not yet live.** The DB fixes are live now. The UI/TS fixes go live when the branch is merged
   to `main` (pre-push guard) and the owner presses **Publish** in Lovable.
2. **Cron secret rotation** (owner): until it's rotated, assume the old value is known.
3. **F-001** admin pages sometimes return head-only HTML on a cold load (hosting). A reload fixes it. Not fixed here.
4. **F-005** cold LCP of 4.7–5.7 s on home and 3.4–4.0 s on the PDP (target < 2.5 s). Not addressed in this pass.
5. **Not re-run end to end after the fixes:** a full browser purchase of each product type, Team League creation (no
   organizer exists), and a real-device push. These belong in the post-publish smoke list below.
6. `confirmFlexResult` (TS path) updates the result row directly instead of calling the RPC, so Honours XP is only
   awarded on the RPC path. Ratings and standings move on both paths (trigger). Follow-up: switch to the RPC.

## 5. Post-publish smoke list (20 min)
1. `/version.json` = the new main SHA. 10× `/ /store /sessions /about`, all 200 with a body.
2. Signed out: open `/product/momentum-2x-xp-24h` → price + "Sign in to buy", no error card.
3. Phone 375px: PDP shows the 3 trust icons above Buy. Arabic locale renders right-to-left.
4. Admin: create a product with 2 blank-SKU variants, upload an image, type alt text, toggle Active → friendly toast, no crash.
5. Flex: A proposes to B → B receives a notification (bell + push) → report → confirm → standings move.
6. Membership: click Plus twice → the same payable HitPay page both times.
7. Flip HitPay to live → RM 1 real order → webhook paid → refund.

## 6. Full-suite result (vitest, Windows, managed node 22)
- Full run on the fix branch: **8,747 passed / 47 failed / 258 skipped** (1,033 files; 24 failing files).
- Of the 24 failing files, **20 are the documented T094 baseline** in `specs/015-…/evidence/015/gates.md`: 14 known, 5 environment
  (`spawnSync EBUSY` under load), and `pr15-closure-postgres` (Docker `EBUSY`, all 22 tests skipped).
- **4 were caused by or exposed by this pass and are now fixed:**
  - `015-library` and `015-states-store`: their mocks lacked a signed-in user after F-004.
  - `notification-enqueue-rpc-failure`: it asserted the non-existent `metadata` column, i.e. it pinned the F-011 bug.
  - `t072-ga4-money-authority`: this one also failed on main because of Phase C's guest-download import; its mock is now complete.

  Re-run: 8 files / 84 tests pass.
- `tsc --noEmit` exit 0. Pre-push guard OK. Pushed `main` = **399e08f97** (fast-forward from 7fb4ebb2a).
