# Task 3 — fix round 1 package (review of `24a2d4e6c`: REQUEST CHANGES)

Plan: `evidence/store-first/PHASE_E_DIGITAL_FLOW_PLAN.md` · Ledger: `.superpowers/sdd/phase-e/progress.md`
Previous package: `.superpowers/sdd/phase-e/task-3-finish-package.md` (all its constraints still apply).

Fix EXACTLY the items below. Each needs a failing test first (watch it fail for the right reason),
then the fix, then a negative control. Items marked PARKED are not yours.

## I1 (Important, controller-verified) — guest free-claim email says something false
`sendFreeClaimReceipt` (`src/lib/guest-account.server.ts`) passes `isGuest: true`, a live `magicLink`
and `hasDigitalItems`. Template `src/lib/email-templates/order-receipt.tsx`:
- line ~123 renders an **Open my library** button (`/library`) when `hasDigitalItems`;
- line ~128-134 renders "**We've set up an ILWIR account for you** so you can track this order…" when `isGuest && magicLink`.
Both are false for a free guest claim: the `claim_free_product` RPC creates NO auth user, and
`listMyLibrary` filters `.eq("user_id", userId)` while the guest entitlement's `user_id` is NULL.
Only the token receipt link actually works (its page renders `GuestDownloads`).

**Controller ruling: do NOT create accounts** for unverified free-claim addresses (product decision,
not ours). Instead add an explicit template prop (e.g. `accountCreated?: boolean`, default preserving
today's paid-guest behaviour exactly) so that for a free guest claim:
- the "We've set up an ILWIR account" sentence is NOT rendered;
- the `/library` button is NOT rendered for that guest;
- the `magicLink` becomes the primary action, labelled for what it does (e.g. "Open your receipt to download").
Member free claims (signed in) keep "Open my library" — their entitlement IS linked to the user.
The paid guest path (`handleGuestOrderPaid`, which really creates/links an account) must render
byte-identically to today — add a regression assertion for it.
Test: render the template (or assert the exact templateData) for guest free claim, member free claim,
and paid guest. Current `src/test/free-claim-receipt-email.test.ts:147-167` never checks this copy.

## M1 — rail excludes owned items by title only
`src/lib/payment-debug.functions.ts:62` and `src/lib/guest-checkout.functions.ts:181` select
`order_items(...)` WITHOUT `variant_id`, so `PostPurchaseRail` always builds `variantIds: []`.
Wrong output: a paid PDF renamed after purchase is suggested back to its buyer.
Fix: add `variant_id` to both selects (`order_items.variant_id` is NOT NULL, FK, safe). Make the
journey-test fixture match what the server really returns (it currently includes a `variant_id`
the server never sent, so the test exercised a path production never ran).

## M2 — guest replay can mail a receipt to an address that does not own the order
`free-claim.functions.ts` (~213-218) sends to the posted `email`; the RPC's replay branch returns an
existing order for a reused `idempotency_key` without checking identity.
Fix inside `sendFreeClaimReceipt`: read `user_id, guest_email` with the order row; send to the
ORDER's own address (`row.guest_email` for guests, auth email for members) and send nothing unless
the caller identity matches the order (`row.user_id === args.userId`, or both null and
`row.guest_email` equals the claimed address). Negative-control test: replayed key + different
email → no send.

## M3 — the claim response waits on the mailer
`await sendFreeClaimReceipt(...)` is on the click path with no timeout; a hanging mailer can make the
client time out AFTER the claim committed, and a retry hits `FREE_CLAIM_LIMIT`.
Fix: bound it (e.g. `Promise.race` with a ~3 s timeout that logs and continues). The claim result
must return regardless. Test with a never-resolving mailer fake + fake timers.

## M5 — rail hides PDFs the cart would sell
`src/components/store/PostPurchaseSuggestions.tsx:90` drops anything `isProductSoldOut(variants)`,
but `cart-stock-gate.ts:100` skips stock for kinds that don't track inventory (`digital_download`
→ `inventory: "none"`). A paid PDF whose variant has stock 0/NULL is never suggested.
Fix: apply the sold-out filter only when `resolveCapabilities(kind, atoms).needsStockGate` is true
(use the resolver's real field name — grep it, do not invent it). Test: digital with stock 0 IS
suggested; physical with stock 0 is NOT.

## M7 — the "paid only" gate on the rail is untested
The reviewer removed `isPaid &&` / `isGuestPaid &&` from both `enabled` props and the suite stayed
green (50/50). Add a pending/unpaid download-order case for BOTH views asserting no rail and no
`listProducts` call. Confirm by the same mutation that it now goes red, then restore.

## M8 — layout shift at 375px
Member view: the rail mounts between "Continue shopping" and the "Message support" link
(`checkout.success.tsx` ~492) after `listProducts` returns, so the support link jumps after first
paint. Fix: place the rail BELOW the support link in both views (preferred — no reserved empty box
for an optional upsell). Assert DOM order in a test.

## PARKED (controller rulings — do not touch)
- M4 email vs page fulfilment source (`orderNeedsShippingById`/`orderHasDigitalItems` read kind only,
  page also honours `delivery_method`): cannot occur live — controller verified all 7 published
  products declare no `delivery_method`. Parked with Task 1's `refusal()` item for the final review.
- M6 duplicate `commerce_quote` read per 6 s poll: perf-only, deferred to final review.
- Nit on the 015-library key-order scan: accepted with its >=3 floor.

## Constraints (unchanged, non-negotiable)
NO builds. Tests only via
`NODE_OPTIONS=--max-old-space-size=4096 ./node_modules/.bin/vitest run --project unit --pool=forks --poolOptions.forks.singleFork=true --maxWorkers=1 <files>`.
Do not run the full suite (controller runs it). Stage explicit paths; never `git add -A`; never stage
`src/routeTree.gen.ts`, `public/*.json`, `reports/*`. Commit on `fix/017-launch-blockers`; do not push.
No `git reset/checkout/restore/clean/stash`. Keep LF line endings. HitPay sandbox only; no secrets.
Report: DID / EVIDENCE (real output) / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / self-score.
