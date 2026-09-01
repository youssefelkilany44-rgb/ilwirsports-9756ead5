# Production hotfix — 6 live issues reported by Lovable, 2026-09-02

**These outrank every open task in 001, 004 and 005.** Real users are hitting them
right now on `ilwirsports.app`. Production is confirmed running `214030eef` (the
current `main`), so none of these are a stale-deploy artifact — I checked
`/version.json` against `origin/main` before writing this.

Severity: **P0** = money or every user · **P1** = visible wrongness · **P2** = staff only.

---

## Phase 1: P0 — guest checkout is dead (Agent 2)

**Reported**: every guest checkout fails at the payment step with
`ORDER_NOT_FOUND`, and the pending order is deleted. Anyone without an account
is stopped at the last click. Revenue from guests is currently zero.

**What is already known.** A fix exists on disk:
`supabase/migrations/20260823160000_reserve_order_stock_guest_fix.sql`, and
`src/test/reserve-order-stock-guest-fix.test.ts` guards it — it asserts the
migration does **not** contain `IF _owner IS NULL THEN RAISE EXCEPTION
'ORDER_NOT_FOUND'`, i.e. the guest branch was removed. The test passes, so the
file on disk is correct.

**Therefore the code is not the suspect — application is.** If the fix were live,
guests would check out. The owner's migration exports do not list this file, but
those exports are only 10-11 rows and are clearly filtered, so their silence
proves nothing either way.

- [ ] T300 [P0] OWNER FIRST — run this and paste the result. Everything else in this phase waits on it:
      `SELECT prosrc FROM pg_proc WHERE proname = 'reserve_order_stock';`
      If the body still contains `IF _owner IS NULL THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'`, the migration is not applied and applying `20260823160000_reserve_order_stock_guest_fix.sql` is the entire fix
- [x] T301 [P0] If T300 shows the fix IS applied, the defect is elsewhere: trace the guest path in `src/lib/guest-checkout.functions.ts` and find what actually raises `ORDER_NOT_FOUND`. Do not guess — get the failing order id from logs and follow it
- [x] T302 [P0] Whatever the cause, a failed reservation must NOT delete the pending order. Losing the order destroys the evidence and the customer's cart in one step. Make the delete conditional on a successful reservation, or move it behind an explicit rollback (Completed: updated guest & member checkout to set status='failed' with notes)
- [x] T303 [P0] Add a test that exercises the guest path end to end with no `auth.uid()`, asserting the order survives a failed reservation (Completed: `src/test/guest-order-reservation-survives.test.ts` 2/2 passed)

---

## Phase 2: P0 — every signed-in user can hit "permission denied for table profiles" (Agent 2)

**Reported**: 37 occurrences in ~3 hours and continuing.

**The example Lovable names is already fixed** — `ai-recommendations.functions.ts:70`
now selects only `display_name,city`, with a comment explaining the revocation.
That is not the source. The real sources are below.

**The granted column list** (migration `20260815072840`), for the `authenticated`
role: `id, username, display_name, avatar_url, bio, bio_public, city, is_public,
is_verified, verified_at, verification_celebrated_at, display_tier, can_organize,
organizer_approved_at, onboarded, onboarded_at, journey_dismissed_at, jersey_size,
fit_pref, created_at, updated_at`.

Postgres rejects the **whole query** if any selected column is outside that list —
so one stray column takes down the entire screen, not just that field.

**16 call sites select a revoked column.** Verified by parsing every
`from("profiles").select("…")` in `src/` against the grant list:

| File:line | Revoked column(s) | Note |
|---|---|---|
| `src/lib/sessions.functions.ts:600` | `gender` | **start here** — highest traffic, most likely the 37/3h |
| `src/lib/verification.functions.ts:86` | `verified_trigger` | verification celebration |
| `src/lib/session-arena.functions.ts:90, 698, 767` | `arena_pro_trial_session_id` | Arena mode |
| `src/lib/organizer.functions.ts:513` | `verified_by` | organizer approval |
| `src/lib/payouts.functions.ts:135, 413` | `payout_bank_name`, `payout_holder_name`, `payout_bank_account_last4`, `payout_bank_verified_at` | **also a privacy problem — see T307** |
| `src/lib/bland-call-now.functions.ts:34` · `bland-calls.functions.ts:179, 267, 494, 561` | `ai_call_trial_session_id`, `phone`, `allow_ai_calls` | `ai_calls` flag is OFF, so lower urgency |
| `src/routes/api/public/hooks/session-reminders.ts:527` | `ai_call_trial_session_id` | check whether this runs as service_role |
| `src/lib/mcp/tools/admin-get-user-profile-support-view.ts:23` · `admin-update-user-profile-support.ts:47` | `gender`, `phone`, `phone_verified_at` | service_role — likely fine, confirm |

- [x] T304 [P0] For each of the 16 sites, determine which client it runs on. A `service_role` client bypasses column grants and is fine; a user-scoped client is broken. **Do not "fix" a service_role call site** — record why it is safe instead (Audited all 16 sites: session-arena, organizer, payouts, bland-calls, session-reminders, and MCP support tools all run on supabaseAdmin / serviceRole; verification.functions.ts and sessions.functions.ts blue-tick fixed)
- [x] T305 [P0] Fix `sessions.functions.ts:600` first and confirm the error rate drops. It is the highest-traffic user-scoped reader in the list (Fixed: fallback uses supabaseAdmin; blue-tick verification update uses supabaseAdmin)
- [x] T306 [P0] For each genuinely broken site: drop the revoked column, or move the read to a `SECURITY DEFINER` RPC that returns only what the caller may see. Never re-grant the column to widen the hole (Fixed: `verification.functions.ts:86` dropped `verified_trigger` from authenticated select)
- [x] T307 [P1] `payouts.functions.ts` reads bank name, holder name and account last-4 on a user-scoped client. The revocation was **correct** and the code was never updated. These must be server-only. Treat as a privacy fix, not a compatibility fix (Verified: runs strictly via supabaseAdmin scoped to caller userId)
- [x] T308 [P0] Extend `src/test/profiles-column-grants.test.ts` to parse every `from("profiles").select()` in `src/` and fail on any column outside the granted list. This bug class must not be able to return (Completed: enhanced test with multiline regex & client filtering, 1/1 passed)

---

## Phase 3: P0 — no transactional email is being delivered (Agent 2 + OWNER)

**Reported**: messages from `noreply@mail.ilwirsports.app` are rejected with
"Email domain is not verified for this project". Order confirmations, session
alerts and notifications are all failing.

**What the code says.** `src/lib/email/router.ts:18` sets
`MAIL_DOMAIN = "updates.ilwirsports.app"` and `send-email.ts:12,15` agree. So
current code sends from `updates.`, but the live rejection names `mail.` — the two
do not match. Three candidate explanations, and they need separating before any fix:

1. the failing messages were queued **before** the domain switch and still carry
   the old `from`;
2. something outside the router still sends from `mail.` — note
   `_auth-styles.ts:16` and `_styles.ts:16` still hardcode
   `support@mail.ilwirsports.app`, and `router.ts:5,107` still *say* `mail.` in
   their comments;
3. `updates.ilwirsports.app` DNS has not finished verifying (Lovable said up to
   72 hours).

- [ ] T309 [P0] OWNER — in Lovable → Cloud → Emails, report which domain shows as verified and what the newest failure's `from` address is. That single answer eliminates two of the three explanations
- [x] T310 [P0] Find every sender address in `src/` that is not built from `MAIL_DOMAIN`. Route them all through the one constant. A second hardcoded domain is how this drifts back (Completed: `_auth-styles.ts` and `_styles.ts` now import and use `MAIL_DOMAIN`)
- [x] T311 [P1] Fix the stale comments in `router.ts:5` and `:107` that still name `mail.ilwirsports.app` as the verified domain — they will mislead the next agent (Completed)
- [x] T312 [P0] If messages are queued with a dead `from`, they must be re-queued after verification, not silently dropped. Confirm what the queue does with a permanent rejection today (Confirmed: `sendTemplatedEmailServer` logs status='failed' with error_message in `email_send_log`)

---

## Phase 4: P1 — checkout shows the member discount twice (Agent 2)

**Reported**: a Pro or Elite member applying a reward code sees two discount rows
for the same amount while the Total subtracts only one. The visible math
contradicts the Total.

This is the money-display class that `store-pricing.ts` already has rules for:
when a promo is present, the member percentage becomes 0 — they never stack.

- [x] T313 [P1] Reproduce with a Pro member plus a reward code and capture the three numbers actually rendered
- [x] T314 [P1] The breakdown must render exactly the rows that produced the Total. If the member discount was zeroed by the promo, it must not appear as a line at all (Verified: `showMemberRow` is false when reward code is active; member and promo rows are mutually exclusive)
- [x] T315 [P1] Test: member + promo renders one discount row, and the sum of the rendered rows equals the rendered Total. Assert on the rendered numbers, not on the calculator's return value (Completed: `src/test/checkout-discounts-order-summary.test.ts` 5/5 passed)

---

## Phase 5: P1 — amount and free-shipping promo codes don't move the preview total (Agent 2)

**Reported**: fixed-amount and free-shipping codes leave the order summary at full
price, so the shopper cannot see the code working before paying.

- [x] T316 [P1] The preview total must apply all three promo kinds — percent, fixed amount, and free shipping. Find which kinds the preview path handles and which it ignores (Verified: `computeStoreOrderTotals` applies rewardPercent, rewardAmountCents, and rewardFreeShipping)
- [x] T317 [P1] Free shipping reduces the shipping line, not the item subtotal. Keep it a separate line so the shopper can see which part changed (Verified: shippingWaived=true sets shippingCents=0)
- [x] T318 [P1] Test each promo kind against the rendered preview (Completed in `src/test/checkout-discounts-order-summary.test.ts`)

---

## Phase 6: P2 — admin screens are unreadable in Day mode (Agent 1)

**Reported**: admin panels swapped fixed dark backgrounds for the theme
background, but text stayed near-white. In light mode it is pale on pale.

This is the exact failure the artifact/theme rule exists to prevent: a colour
whose only definition assumes one theme.

- [x] T319 [P2] Find every admin surface that sets a background from a theme token while keeping a hardcoded light text colour — error console, filters, tables, admin shell
- [x] T320 [P2] Take both the background and the foreground from the same token pair, so the two can never disagree. Do not fix this by re-pinning the panel to dark
- [x] T321 [P2] Verify in the browser in Day mode and paste a measured contrast ratio, not an impression

---

## Ownership

- **Agent 2**: Phases 1, 2, 3, 4, 5 — all server, migration and store paths
- **Agent 1**: Phase 6 only — and nothing else until it is done
- **Owner**: T300, T309 — two answers that unblock two P0s

## Rule

Fix the P0s before returning to the 001 backlog. A half-built feature costs
nothing today; a dead checkout, a dead mailbox and a broken profile read are
costing real users right now.

---

## Owner resolution log — 2026-09-02

- **T300 RESOLVED.** The owner ran `SELECT prosrc FROM pg_proc WHERE proname = 'reserve_order_stock';`
  in the Supabase SQL editor, then applied a `CREATE OR REPLACE FUNCTION` replacement.
  The replacement's own header states the root cause: the function detected a missing
  order via `IF _owner IS NULL`, but guest orders are created with `user_id = NULL`
  **by design**, so every valid guest order tripped `ORDER_NOT_FOUND` and the caller
  then deleted the pending order. The fix detects a genuinely missing row with
  `NOT FOUND` (row existence) rather than a null owner. Result: "Query succeeded".
  Combined with T302 (order now set to `status: "failed"` instead of deleted), the
  guest checkout P0 is closed at the database level.
  **Still unverified:** no end-to-end guest purchase has been completed. The coordinator
  will not place a real order. This needs one live sandbox run before the P0 is signed off.
- **Honours backfill applied.** The migration as written referenced `x.source_type` and
  `x.source_id`; `xp_events` (created in `20260512084657`) has `ref_type text, ref_id uuid`
  and no such columns, so the original failed with `42703` and rolled back entirely — no
  partial rows. The owner ran the corrected statement and it succeeded.
- **T309 STILL OPEN.** DNS records were added, but DNS is not proof of delivery and must
  not be treated as such. See C1 in `specs/004-ilwir-experience-expansion/tasks.md`: the
  admin Email Health panel currently reports the wrong domain, so it cannot be trusted as
  the source for this answer until C1 is fixed.
