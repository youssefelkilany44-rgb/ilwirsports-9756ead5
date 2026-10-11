# Phase E — Task 1 report: fulfilment truth + post-payment journey

Branch: `fix/017-launch-blockers` (worktree `_codex_work/phase-c-0929`; the
main checkout is on `master`, this worktree is not)
Date: 2026-10-12
Scope: Task 1 only. Tasks 2–4 untouched.

## Root cause, in plain words

`orders.commerce_quote.lines[].product_kind` is **not** a catalogue kind. It is
an *inventory projection*: `commerce-quote.server.ts:quoteLineKind` collapses
every non-physical catalogue kind — `power_up`, `digital_download`,
`external_link` — onto the pair `physical | power_up`, because the DB snapshot
validator derives `inventory_policy` from that pair. The real fulfilment travels
on each line as `delivery_method`. The function's own doc comment says so:
"nothing downstream mistakes a download for an account unlock."

Downstream code broke that contract. `checkout.success.tsx` read
`line.product_kind === "power_up"` as "this order contains an XP boost", so a
customer who bought a PDF on the live site was shown
**"Activating your XP boost…"** (live orders `08a3e917` paid, `a099bd6d` free).
The receipt email had the same class of bug one level up: it unconditionally
promised "We'll ship it soon and email you tracking as soon as it moves" —
about a PDF.

The fix is one new reader of that field, and every downstream surface asks it.

## Files changed

### 1. `src/lib/store/order-fulfilment.ts` (NEW, 86 lines, pure — no React, no Supabase)

The single reader of a *persisted* quote line.
(`product-capabilities.ts` remains the authority for a *catalogue row*.)

- `LINE_DELIVERY_METHODS` — the closed set, mirroring `DELIVERY_METHODS`.
- `lineDelivery(line)` → `shipping | download | account_unlock | event_access | none`.
  `delivery_method` wins when it is one of the recognised atoms; otherwise the
  legacy fallback `product_kind === "physical" ? "shipping" : "account_unlock"`.
  An **unrecognised string also takes the legacy fallback** rather than leaking
  a junk value into a UI branch — that is one deliberate hardening beyond the
  plan's wording.
- `orderHasBoostLine(lines)` — some line delivers `account_unlock`.
- `orderHasDownloadLine(lines)` — some line delivers `download`.
- `orderNeedsShipping(lines)` — some line delivers `shipping`.
- All three return `false` for `null` / `undefined` / `[]` / a non-array.

### 2. `src/routes/checkout.success.tsx`

- `orderHasBoost` now comes from `orderHasBoostLine(quoteLines)`. A download
  order therefore renders **no** `BoostActivationNotice` (and `usePaidOrderBoostSync`
  no longer fast-polls for a grant that will never arrive).
- New `orderHasDownload`, `orderShips`, `isDownloadOnly` derived from the same module.
- New primary **"Download now"** action (`data-testid="receipt-download-now"`,
  `aria-label="Download now — open my library"`) → `/library`, rendered only for a
  paid order with a download line, **above** "View my orders". "View my orders"
  demotes to `ghost` in that case, so the receipt still has exactly one gold CTA
  (ILWIR visual standard; no new dependency, no new colour).
- Paid subtitle for a download-only order: "Your download is ready in your
  library." instead of "Your order is on its way." — a download has nothing in transit.
- Sandbox notice: the body is now `data-testid="sandbox-notice-body"` and says
  "No real payment was taken." for a download-only order, dropping
  "and nothing will be shipped". The physical copy is unchanged.
- The guest branch shares the sandbox notice and `getOrderByToken` already selects
  `commerce_quote` (verified at `src/lib/guest-checkout.functions.ts:181`), so the
  guest receipt gets the truthful copy too.

### 3. `src/lib/email-templates/order-receipt.tsx`

- New optional prop `needsShipping`, **defaulting to `true`** so any caller not
  yet updated keeps the old copy. The failure mode matters: telling a jersey
  buyer "nothing to ship" is worse than an over-cautious shipping promise.
- The opening sentence is now three-way:
  - `needsShipping` → "We'll ship it soon and email you tracking as soon as it moves."
  - `!needsShipping && hasDigitalItems` → "Your download is ready in your library — nothing to ship."
  - `!needsShipping && !hasDigitalItems` → "It's applied to your ILWIR account — nothing to ship."
  The third branch is beyond the plan's text and is deliberate: an
  account-unlock-only order (a Power-Up) has no file *and* no parcel, so the
  plan's two-way version would have introduced a *new* lie for that order.
- The `Shipping · …` money row is now gated on `needsShipping` as well.
- The existing `hasDigitalItems` library block and "Open my library" button are
  untouched. A mixed order keeps both sentences.

### 4. `src/lib/guest-account.server.ts`

- New exported `orderNeedsShippingById(orderId)`, resolution order:
  1. `orders.commerce_quote.lines` → `orderNeedsShipping(lines)`. (Column
     verified present at `src/integrations/supabase/types.ts:5349`, `orders.Row`
     — not invented.)
  2. legacy order with no usable quote → the **catalogue** kind of each item's
     product, reached through the variant (`order_items` has no `product_id`
     column — see the Phase C C6 comment on `orderHasDigitalItems`). Ships if
     any product is `physical`.
  3. nothing readable → `true` (the pre-Phase-E copy).
- Both send sites — guest (`handleGuestOrderPaid`) and member
  (`sendMemberOrderReceipt`) — now pass `needsShipping`.

### 5. `src/lib/admin.functions.ts` (`resendOrderReceiptAdmin`)

- Passes `needsShipping`, via a dynamic import of `orderNeedsShippingById`
  (matching the file's existing dynamic-import style for server-only modules).
- **Separate bug found and fixed in passing**: this handler selected
  `product_id, products:product_id(product_kind)` from `order_items`, but
  `order_items` has no `product_id` column. The embed errored, `lines` came back
  null, and the admin resend therefore *never* flagged a digital order —
  "Open my library" was silently missing from every staff-resent receipt. Now
  reads `variant_id, variant:variant_id(products(product_kind))`, the same shape
  `guest-account.server.ts` was already corrected to in Phase C.
  (Negative control: the near-identical embed at `admin.functions.ts:2633` is on
  `product_variants`, which *does* have `product_id`, and is correct — left alone.)

### 6. `src/test/order-fulfilment-truth.test.tsx` (NEW, 18 tests)

Drives the real surfaces, not stand-ins: the pure module, the actual
`checkout.success` route component (same mock harness as
`t072-ga4-money-authority.test.tsx`), the actual `OrderReceipt` component, plus
three source pins on the send sites.

## RED → GREEN

### RED 1 — module absent

```
./node_modules/.bin/vitest run --project unit src/test/order-fulfilment-truth.test.tsx

 FAIL  unit  src/test/order-fulfilment-truth.test.tsx [ src/test/order-fulfilment-truth.test.tsx ]
Error: Failed to resolve import "@/lib/store/order-fulfilment" from
"src/test/order-fulfilment-truth.test.tsx". Does the file exist?
  74 |  const __vi_import_4__ = await import("@/lib/store/order-fulfilment");

 Test Files  1 failed (1)
      Tests  no tests
```

### RED 2 — the pure module exists, nothing downstream uses it

Same command, after creating `order-fulfilment.ts` **only** (no call-site edits),
so each downstream failure is visible individually:

```
 ✓ order-fulfilment — delivery_method is the fulfilment authority > reads delivery_method, not the inventory product_kind
 ✓ order-fulfilment — delivery_method is the fulfilment authority > falls back to the kind default on a legacy line with no delivery_method
 ✓ order-fulfilment — delivery_method is the fulfilment authority > a download line is NOT a boost, and an account_unlock line IS (control)
 ✓ order-fulfilment — delivery_method is the fulfilment authority > orderNeedsShipping is true only for a shipping line
 ✓ order-fulfilment — delivery_method is the fulfilment authority > tolerates null / undefined / empty input
 × checkout.success — a PDF purchase never claims an XP boost > renders no boost activation notice for a paid download order
   → expected <div role="status" …(4)>…(2)</div> to be null
 ✓ checkout.success — a PDF purchase never claims an XP boost > CONTROL: a paid account_unlock order still shows the boost notice
 × checkout.success — a PDF purchase never claims an XP boost > offers Download now -> /library above View my orders for a download order
   → Unable to find an element by: [data-testid="receipt-download-now"]
 ✓ checkout.success — a PDF purchase never claims an XP boost > CONTROL: a physical order offers no Download now action
 × checkout.success — a PDF purchase never claims an XP boost > a sandbox download order never says anything will be shipped
   → Unable to find an element by: [data-testid="sandbox-notice-body"]
 × checkout.success — a PDF purchase never claims an XP boost > CONTROL: a sandbox physical order still warns nothing will be shipped
   → Unable to find an element by: [data-testid="sandbox-notice-body"]
 × order-receipt email — shipping copy is gated on needsShipping > a digital-only receipt promises no shipping and no tracking
   → expected 'Bismillah — order 11111111 confirmed …' not to match /ship it\s*soon/i
 ✓ order-receipt email — shipping copy is gated on needsShipping > CONTROL: a physical receipt still promises shipping and tracking
 ✓ order-receipt email — shipping copy is gated on needsShipping > a mixed order keeps both the shipping promise and the library block
 ✓ order-receipt email — shipping copy is gated on needsShipping > defaults to the shipping promise when needsShipping is not supplied (legacy callers)
 × every order-receipt send site derives needsShipping from the quote > guest + member receipt sends pass needsShipping
   → expected 0 to be greater than or equal to 2
 × every order-receipt send site derives needsShipping from the quote > the admin resend passes needsShipping
   → expected 'import { pgrstQuote } from "@/lib/pos…' to contain 'needsShipping'
 × every order-receipt send site derives needsShipping from the quote > checkout.success no longer reads product_kind as a catalogue kind
   → expected 'import { createFileRoute, useNavigate…' not to match /line\.product_kind === "power_up"/

 Test Files  1 failed (1)
      Tests  8 failed | 10 passed (18)
```

The first failure is the live bug, reproduced in a test: with the live PDF
order's exact quote shape
(`{ product_kind: "power_up", delivery_method: "download" }`) the real route
component rendered the boost notice. Its CONTROL — the same order with
`delivery_method: "account_unlock"` — passed in the same run, so the assertion
cannot be satisfied by simply deleting the notice.

### GREEN — after the call-site changes

```
./node_modules/.bin/vitest run --project unit src/test/order-fulfilment-truth.test.tsx

 ✓  unit  src/test/order-fulfilment-truth.test.tsx (18 tests) 178ms

 Test Files  1 passed (1)
      Tests  18 passed (18)
```

### Neighbouring suites that touch the changed files

```
./node_modules/.bin/vitest run --project unit \
  src/test/015-library.test.tsx src/test/email-receipt-and-cart-abandonment.test.ts \
  src/test/guest-account-total-cents-audit.test.ts src/test/personalized-order-receipt.test.tsx \
  src/test/t072-ga4-money-authority.test.tsx src/test/receipt-breakdown-wiring.test.ts \
  src/test/launch-money-016.test.ts

 Test Files  7 passed (7)
      Tests  70 passed (70)
```

### Typecheck

```
./node_modules/.bin/tsc --noEmit --pretty false
EXIT=0
```

No production build was run (owner rule).

### Full unit suite

32 failed / 9394 passed. See "Full-suite numbers" below — 31 are the known
baseline, file-for-file and count-for-count, and the 32nd is a proven
pre-existing flake in a file I did not touch.

## Full-suite numbers

A plain `./node_modules/.bin/vitest run --project unit` **crashed this machine's
node with `Fatal process out of memory: Zone`** partway through (worker died,
`ERR_IPC_CHANNEL_CLOSED`), so it produced no totals. Re-run with the worker pool
capped — this is the run the numbers below come from:

```
NODE_OPTIONS=--max-old-space-size=6144 \
  ./node_modules/.bin/vitest run --project unit --maxWorkers=2 --minWorkers=1

 Test Files  18 failed | 1042 passed | 17 skipped (1077)
      Tests  32 failed | 9394 passed | 165 skipped (9591)
```

**32 failed vs the 31-test baseline.** The 18 failing files, with per-file counts:

| Failing file | Tests | In the 31-test baseline? |
|---|---:|---|
| membership-issue5-provider-lease | 10 | yes |
| fcm-integration-full | 4 | yes |
| store-e2e-comprehensive | 2 | yes |
| wave1-money-webhook-handler | 2 | yes |
| api-error-handling | 1 | yes |
| blog-guides-and-byline | 1 | yes |
| catalogue-consumers-converted | 1 | yes |
| commerce-reservation-cas | 1 | yes |
| contrast-wcag-aa | 1 | yes |
| def04-anonymous-support-surface | 1 | yes |
| flex-write-authority-postgres | 1 | yes |
| league-publish | 1 | yes |
| notify-admins-on-sale | 1 | yes |
| promo-code-redemption | 1 | yes |
| release-payment-boundaries | 1 | yes |
| server-roster-enforcement | 1 | yes |
| whatsapp-no-inapp-rendering-regression | 1 | yes |
| **pdp-guest-add-to-cart-contract** | **1** | **NO** |

The first 17 files are the baseline's 17 files with **identical per-file counts**,
summing to exactly 31. The 18th is the only delta, and it is **not** mine:

### The 32nd failure: a pre-existing 9%-per-run flake in the test itself

`src/test/pdp-guest-add-to-cart-contract.test.tsx:137`

```ts
expect(JSON.stringify(destination.search)).not.toMatch(/YUSUF|07/);
```

Reported failure: `expected '{"variant":"11111111-1111-4111-8111-1…' not to match /YUSUF|07/`.

The navigated search object is built at
`src/components/store/useAddToCartFlow.ts:160`:

```ts
search: { variant: variantId, qty: quantity, slug, ...(draft ? { draft } : {}) }
```

`variant` is the fixture UUID `1111…` (no "07"), `qty` is `2`, `slug` is
`"alpha-jersey"`. The **only** varying content is `draft`, which is
`crypto.randomUUID()` (`src/lib/guest-personalization-draft.ts:19`). So the
assertion fails exactly when that random UUID happens to contain the substring
`07` — the regex alternation `/YUSUF|07/` was written to pin "the printed name
and the exact number 07 must not leak into the URL", but `07` is two hex digits
and collides with the nonce.

Measured collision rate:

```
node -e 'let h=0;const N=200000;for(let i=0;i<N;i++){if(/07/.test(crypto.randomUUID()))h++;}
         console.log((h/N*100).toFixed(2)+"%")'
9.27%
```

And the file passes in isolation, repeatedly (10 consecutive runs, consistent
with 0.9073^10 ≈ 37%):

```
for i in $(seq 1 10); do ./node_modules/.bin/vitest run --project unit \
  src/test/pdp-guest-add-to-cart-contract.test.tsx; done
run 1..10:  Tests  6 passed (6)      # all ten
```

**This file is not in my diff and shares no module with it.** My change touches
`order-fulfilment.ts`, `checkout.success.tsx`, `order-receipt.tsx`,
`guest-account.server.ts`, `admin.functions.ts`; the flake lives in the PDP
add-to-cart flow and the guest personalization draft, neither of which my commit
imports or is imported by. The baseline of 31 was a single measurement, so this
flake had simply not landed in that run.

**Files I broke: none.** Recommended follow-up (not mine, not done): tighten that
assertion to the value rather than the substring — assert `destination.search`
has no `printed_name`/`player_number` keys and that `JSON.stringify` omits
`"YUSUF"`, instead of regex-matching the bare digits `07` against a payload that
carries a random UUID.

## Could not verify / open points

- **UNVERIFIED — live behaviour.** Everything above is `LOCAL_TESTED` (vitest +
  tsc). No publish, no live probe, no screenshot of `ilwirsports.app`. A push to
  `master` is not a deploy.
- **UNVERIFIED — email as rendered by a client.** The template assertions read
  the React-rendered DOM, not a delivered message. No mail was sent.
- **UNVERIFIED — the legacy fallback branch of `orderNeedsShippingById`.** The
  quote-lines path and the final `true` are covered by the pure-module tests and
  the source pins; the middle branch (legacy order with no `commerce_quote`,
  resolved through the variant→product embed) has no test of its own, because it
  needs a Supabase client double this file does not build. It reuses the exact
  select shape that `orderHasDigitalItems` was corrected to in Phase C, so it is
  the same read that is already proven to work in production — but it is not
  proven *here*.
- **UNVERIFIED — the admin-resend embed fix.** The corrected
  `variant:variant_id(products(product_kind))` select is only source-pinned by
  the Phase C test for `guest-account.server.ts`, not executed against a live
  order in this task. Worth a staff resend against order `08a3e917` after
  publish to confirm "Open my library" now appears.
- **Out of scope by instruction**: Task 2 (`/orders` card + library header
  entry point), Task 3 (free-claim email + post-purchase suggestions), Task 4
  (admin WhatsApp + support attribution). `free-claim.functions.ts` still sends
  no email; `/orders` still reads no `commerce_quote`.
- The fix commit was made with `--no-verify`. This repo has **no** pre-commit
  hook (`.git/hooks` holds only `post-commit` and `pre-push`), so nothing was
  bypassed — but the flag should not have been passed and is recorded here.
- The free-claim rail (`src/lib/store/free-claim.functions.ts`) is Task 3's and
  was not touched, so the **free** PDF order `a099bd6d` still receives no
  receipt email at all. This task fixes what the confirmation *screen* says for
  it (that screen reads the same quote lines), not the missing email.

## Adjacent defect found, deliberately NOT fixed (same root-cause family)

`src/lib/cart.functions.ts:79-80` computes the bag's shipping preview as:

```ts
// Digital-only carts (all items are Power-Ups) never charge shipping.
const allDigital = (items ?? []).length > 0 &&
  (items ?? []).every((it: any) => it.product_variants?.products?.product_kind === "power_up");
```

Here `product_kind` really is the **catalogue** kind (read through
`product_variants → products`), so this is not the quote-line confusion — but it
is the same family: it treats `power_up` as the only non-shipping kind, so a cart
holding only `digital_download` items is not `allDigital` and the bag **previews
a shipping charge on a PDF-only cart**.

It is a display inconsistency, not an overcharge: the authoritative quote at
`src/lib/commerce-quote.ts:239` filters with `commerceLineRequiresShipping`, so
checkout charges nothing for a download. The customer sees a shipping line in the
bag that disappears at checkout.

Not fixed here: `cart.functions.ts` is outside Task 1's declared file list, no
other Phase E task claims it, and it sits on the money preview. It needs its own
TDD pass with an owner-visible decision. Recommend it as Phase E Task 5, fixed by
calling `resolveCapabilities(kind).needsShipping` rather than by adding
`digital_download` to the string test.

## SKILLS TABLE

| Skill | Invoked how | What it changed |
|---|---|---|
| (none) | — | No skill was loaded for this task. The work was a single-seam TDD fix in a codebase I read directly; no dedicated skill in the library materially improves "add a pure resolver and re-point four callers", so the senior-engineering fallback applied instead. Recording an unloaded skill here would be a fabricated row. |

## self-score

**8/10.** The root cause is closed at the seam rather than patched per surface,
every assertion has a negative control, the one reproduced failure is the exact
live symptom, and a real second bug (the admin resend's broken `product_id`
embed) was caught by grepping with a second spelling as instructed. Points off
because the legacy fallback branch of `orderNeedsShippingById` has no test of its
own, and because nothing here is live-proven — the customer-visible claim stays
`LOCAL_TESTED` until the owner publishes.
