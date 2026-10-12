# Phase E — Task 2 report: customer order card + library reachability

Branch `fix/017-launch-blockers`, worktree `D:\app\ilwirsports2\_codex_work\phase-c-0929`.
Built on Task 1 (`9212f6a69`): every fulfilment decision in this task goes through
`src/lib/store/order-fulfilment.ts`. No file in this change tests
`product_kind === "power_up"`.

---

## DID — per file

### New: `src/lib/store/order-contact.ts`

Pure (no React, no Supabase). Three exports:

| Export | What it does |
|---|---|
| `formatOrderRef(id)` | `a099bd6d-…` → `#A099BD6D`. The card printed `o.id.slice(0, 8)` bare, which reads as debug output, not as "this is your order number". |
| `whatsappOrderInquiryUrl(number, orderId)` | Returns a WhatsApp deep link addressed to the store number and prefilled with the order ref, or **`null`** when no number is configured (fewer than 8 digits after stripping non-digits — `setStoreWhatsappNumber` validates `^\+[0-9]{8,16}$`, so anything shorter is not a real number). `null` means the caller renders nothing, never a control that opens WhatsApp with no recipient. |
| `supportHrefForOrder(orderId, topic?)` | `/settings/support/contact?order=<uuid>[&topic=refund]`. |

**DEVIATION FROM THE PLAN — `wa.me` is forbidden in this repository.**
The plan specifies `https://wa.me/<digits>?text=<…>`. That cannot ship here:
`src/test/whatsapp-no-inapp-rendering-regression.test.ts` fails any tracked file under
`src/` that mentions `wa.me`, because wa.me 302s to `api.whatsapp.com`, which sends
`X-Frame-Options: DENY` and dies with `ERR_BLOCKED_BY_RESPONSE` inside the Lovable
preview iframe and in-app webviews. `src/lib/external-open.ts` already encodes the house
rule ("Use `whatsapp://send` for every platform; never load web/api WhatsApp hosts
in-app"). The `whatsapp://send` scheme takes `phone=` as well as `text=`, so the
customer-facing behaviour the plan asked for is intact and nothing is lost. Repository
contract beat the plan sketch; this is called out in the module's own doc comment.

Verified consequence: that regression test still reports exactly its one pre-existing
offender (`src/lib/mcp/index.ts`) after my change — I added no new offender.

### New: `src/components/orders/OrderStatusTrack.tsx`

Horizontal step line, `role="list"` with `aria-label="Order #A099BD6D progress"`; each
step is a `role="listitem"` carrying `aria-label="Paid — current step"` /
`"Placed — done"` / `"Shipped — upcoming"`. Completed steps emerald, current step
emerald + `ring-2`, future steps `text-mist/55` + `bg-border`.

**Three tracks, not two** (one more than the plan):

| Track | Steps |
|---|---|
| `shipping` | Placed → Paid → Packed → Shipped → Delivered |
| `download` | Placed → Paid → Ready to download |
| `unlock` | Placed → Paid → Unlocked |

The third is the mirror image of the Task 1 defect. Task 1 fixed "a PDF was called an XP
boost"; with only two tracks, a real XP boost order would have been shown
"Packed / Shipped / Delivered" — the identical lie, pointed the other way. Nothing about
an account unlock moves. Test: *"an XP boost order is never shown a parcel journey
either"*.

A paid digital order jumps straight to the last step: payment confirmation **is** the
delivery for a file or an unlock, so "Paid" is never the resting state of a digital order.
`pending` / `pending_review` sit at "Placed" — the order exists, the money has not
cleared. An unrecognised status returns index 0 rather than guessing further down the
line.

Terminal statuses render one chip (`data-testid="order-status-terminal"`) and **no**
track. The plan names three (`cancelled`, `refunded`, `abandoned`); I added `failed`
("Payment failed") and `refund_requested` ("Refund requested") for the plan's own stated
reason — neither is a position on the fulfilment line, so a progress line would
misrepresent them. `isTerminalOrderStatus` is exported so the card prints the status
once (the chip states it) instead of rendering "CANCELLED" twice.

375px: steps share the row with `flex-1 min-w-0`, labels are `text-[9px]` centred with
`leading-tight` and are allowed to wrap; the connectors are `flex-1` hairlines, not fixed
widths. Nothing can overflow and there is no horizontal scroll.

Contrast: the "upcoming" label is `text-mist/80`, the dimmest mist alpha the project's
WCAG AA floor permits on obsidian. My first attempt used a fainter fade and
`src/test/contrast-wcag-aa.test.ts` caught it — see RED 6. The emerald "completed"
meaning is carried by the dot and the connector rather than by fading a label below
legibility: done labels are `text-mist`, the current label is `text-emerald-glow`, and
the dots are `bg-emerald-glow/70` (done), `bg-emerald-glow` + `ring-2` (current),
`bg-border` (upcoming).

### New: `src/components/orders/OrderActions.tsx`

Only applicable actions render. No greyed-out promises.

| Control | Shown when | Target |
|---|---|---|
| **Download now** | `orderHasDownloadLine(lines)` **and** status ∈ {paid, packed, shipped, delivered} | `<Link to="/library">` |
| **Inquire on WhatsApp** | `whatsappOrderInquiryUrl(...)` is non-null | `whatsapp://send?phone=…&text=…`, `target="_blank" rel="noopener noreferrer"` |
| **Ask about this order** | always | `/settings/support/contact?order=<id>` |
| **Request a refund** | status ∈ {paid, packed, shipped, delivered} | `/settings/support/contact?order=<id>&topic=refund` |

No customer-triggered refund mutation was added. There is no customer-facing refund
server fn in this codebase and inventing one touches money, so the button says exactly
what it does and lands in support.

Every control carries an accessible name that names the order
(`"Request a refund — order #A099BD6D"`), so a screen reader moving down a list of orders
can tell them apart. The support controls are deliberately **not** called "Message
support": the page header already has a link with that name and
`t058-customer-order-states.test.tsx:224` does `getByRole("link", { name: /message
support/i })` — a second match would have broken it.

The support controls are plain `<a href>`, matching the existing precedent in
`src/components/ReceiptStatusIndicator.tsx:134` (`<a href="/settings/support/contact">`),
rather than `<Link search={…}>`.

### `src/routes/orders.tsx`

- Imports `orderHasBoostLine` / `orderHasDownloadLine` / `orderNeedsShipping` from Task 1's
  module and `formatOrderRef` from the new one. Derives `orderTrack` inline:
  ships → `shipping`; else download → `download`; else boost → `unlock`; else `shipping`.
  A **mixed** order follows the parcel (the box is the long pole) and still gets the
  Download action.
- An order with **no** `commerce_quote` at all falls back to the shipping track. Those are
  pre-quote orders, which predate digital products in this store, and it is also exactly
  what they rendered before Phase E, so there is no behaviour change for them. Pinned by
  its own test.
- Card header: `#A099BD6D` in monospace; the status word is suppressed for terminal
  statuses (the chip states it).
- Fetches the store WhatsApp number **once** for the page
  (`queryKey: ["store-whatsapp-number"]`, `staleTime: 10 min`) and hands it down through
  `OrdersVirtualList` → `OrderActions`. Not once per card.
- `summariseShipment`'s track link now uses `orderRef` in its `aria-label` for
  consistency (`"Track shipment for order #A099BD6D"`). t058's `/track shipment for
  order/i` still matches.
- Virtualizer `estimateSize` 180 → 260 px and `containIntrinsicSize` 180 → 260 px: the
  card now carries a status track plus an action row, and a stale estimate makes the
  first paint jump.

`getStoreWhatsappNumber` existed in `src/lib/store-settings.functions.ts`, was already
editable at `/admin/store/settings`, and until this change **nothing outside that editor
read it** — the owner could set a number no customer could ever see. No second settings
surface was built.

### `src/lib/orders.functions.ts`

Added `commerce_quote` to the `getMyOrders` projection. Verified it exists before naming
it: `orders.commerce_quote` is `Json | null` in `src/integrations/supabase/types.ts`
(line 5349 / 5401 / 5453) and is already selected by name in
`src/lib/guest-checkout.functions.ts:181` and `src/lib/payment-debug.functions.ts:62`. It
went into the main projection, not the tolerant second pass, precisely because it is
confirmed present — the second pass exists for `carrier` / `tracking_url`, which arrive
with a later migration.

### `src/components/store/Storefront.tsx`

Added a "My library" control to the store header icon row (the row the plan called
`StoreHeader.tsx` — there is no such file; the header lives in `Storefront.tsx` around
line 270, next to "My orders", wishlist and cart). `Library` icon from lucide, `h-11 w-11`
to match its neighbours, `aria-label="My library"` plus an `sr-only` label, gated on the
`user` the component already reads at line 88 — a guest has no library and an empty gated
page is worse than no link.

375px guard: the row is now four 44px controls. I tightened the icon-row gap to
`gap-1.5`, added `shrink-0` to the icon row and `min-w-0` to the heading block, so the
heading wraps instead of pushing a control off-screen. `4 × 44 + 3 × 6 = 194px` of the
`375 − 40 = 335px` content width.

Hardcoded English, matching the adjacent `aria-label="My orders"` link, rather than adding
an i18n key to four locale blocks.

### `src/routes/settings.support.contact.tsx`

The order card's two support controls deep-link here with the order attached. Without
reading it those buttons drop the customer into a blank thread and the reference they
clicked is lost — a control that half-works. So:

- `validateSearch` now reads `order` (string) and `topic` (`"refund"` only, anything else
  discarded).
- A context line renders above the chat
  (`data-testid="support-order-context"`): *"Refund request for order #A099BD6D. Tell us
  why and our team will review it — refunds are issued by a human, not automatically."* or
  *"About order #A099BD6D. Your first message carries this reference so we know which
  order you mean."*
- `order` is passed to `SupportChat` as the existing `contextOrderId` prop, which already
  prefixes it onto the first message of a fresh thread. That prop and its "hints, never
  ownership proof" contract already existed (T-014-041/042); I did not invent a path.
- Removed three imports the file carried and never used (`Link`, `ArrowLeft`, `supabase`).

Two notes on this file:

1. The typing needed `& SearchSchemaInput`. Without it TanStack infers a **required**
   `search` prop and three existing call sites stop compiling
   (`SupportPinnedRow.tsx:73`, `checkout.success.tsx:401`, `orders.tsx` header). I hit
   exactly that and the typecheck named all three — see the RED/GREEN log below. Fixing it
   on the route kept me out of `checkout.success.tsx`, which another Phase E task owns.
2. **I did not touch `src/components/support/SupportChat.tsx`** — Task 4 owns it. The
   consequence is honest but imperfect: `contextOrderId` only prefixes the **first**
   message of an **empty** thread, and this app enforces one thread per user, so a
   returning customer's thread is not empty and the context line does not reach the
   message body. The visible banner on the page covers the customer; the admin sees the
   reference only for a first-ever thread. Recorded under NOT DONE.

### `src/test/orders-card-digital-actions.test.tsx` (new, 18 tests)

See RED/GREEN below.

### Three existing test files: `t058-customer-order-states.test.tsx`,
### `d055-orders-signed-out-guest.test.tsx`, `orders-no-answer-not-empty-1012.test.tsx`

One `vi.mock("@/lib/store-settings.functions", …)` line each, plus a comment saying why.
Importing the real module into `/orders` drags `createMiddleware` into happy-dom and the
suite fails at **collection**, which is exactly why all three already mock
`@/lib/orders.functions`. I broke these three files and I fixed them; no assertion in any
of them was weakened or removed. Full RED text below.

---

## EVIDENCE — RED then GREEN, in order

### RED 1 — the component does not exist yet

```
$ ./node_modules/.bin/vitest run --project unit src/test/orders-card-digital-actions.test.tsx

 FAIL  unit  src/test/orders-card-digital-actions.test.tsx
Error: Failed to resolve import "@/components/orders/OrderStatusTrack" from
"src/test/orders-card-digital-actions.test.tsx". Does the file exist?
  Plugin: vite:import-analysis
  56 |  const __vi_import_5__ = await import("@/components/orders/OrderStatusTrack");
     |                                       ^

 Test Files  1 failed (1)
      Tests  no tests
```

### RED 2 — components exist, the route is not wired (10 failed / 6 passed)

```
$ ./node_modules/.bin/vitest run --project unit src/test/orders-card-digital-actions.test.tsx

 ❯ unit src/test/orders-card-digital-actions.test.tsx (16 tests | 10 failed)
   → Unable to find an element with the text: #A099BD6D
   → Unable to find an accessible element with the role "link" and name `/download now/i`
   → Unable to find an element by: [data-testid="order-status-track"]
   → Unable to find an element by: [data-testid="order-status-track"]
   → Unable to find an element by: [data-testid="order-status-terminal"]
   → Unable to find an accessible element with the role "link" and name `/inquire on whatsapp/i`
   → Unable to find an accessible element with the role "link" and name `/request a refund/i`
   → expected '// Single source of truth for the sto…' to match /to="\/library"/
   → expected '// Single source of truth for the sto…' to match /My library/
   → expected '// Single source of truth for the sto…' to match /user\s*&&[\s\S]{0,400}to="\/library"/

 Test Files  1 failed (1)
      Tests  10 failed | 6 passed (16)
```

The DOM dump on the first failure showed the old card verbatim — `<p
class="font-mono text-xs text-mist">a099bd6d</p>` and `<p …>paid</p>`, and nothing else.
That is the whole defect in one snapshot.

Note which 6 passed: the five direct `OrderStatusTrack` cases, plus
*"NEGATIVE CONTROL: no configured number → no WhatsApp control"*, which passed **vacuously**
(there was no WhatsApp control at all yet). That is why the positive WhatsApp assertion
exists alongside it — the negative control alone proves nothing.

### RED 3 — the XP-boost track (1 failed / 17 passed)

After adding *"an XP boost order is never shown a parcel journey either"* and
*"an order with NO commerce_quote keeps the parcel journey"*:

```
 → expected <span …(1)></span> to be null
 Test Files  1 failed (1)
      Tests  1 failed | 17 passed (18)
```

The failing assertion is `track.queryByText("Shipped")` in the boost test: with two
tracks, an unlock-only order was rendered the full parcel journey. Fixed by generalising
the component to three tracks.

### RED 4 — I broke three existing suites

```
$ ./node_modules/.bin/vitest run --project unit src/test/t058-customer-order-states.test.tsx …

 FAIL  unit  src/test/d055-orders-signed-out-guest.test.tsx  [ collection ]
 FAIL  unit  src/test/orders-no-answer-not-empty-1012.test.tsx  [ collection ]
 FAIL  unit  src/test/t058-customer-order-states.test.tsx  [ collection ]

Error: [vitest] No "createMiddleware" export is defined on the "@tanstack/react-start" mock.
 ❯ src/integrations/supabase/auth-middleware.ts:7:36
 ❯ src/lib/store-settings.functions.ts:3:1

 Test Files  4 failed | 6 passed (10)
      Tests  1 failed | 42 passed | 2 skipped (45)
```

(The one *test* failure in that run is the pre-existing `wa.me` baseline failure, whose
single offender is `src/lib/mcp/index.ts`, not my code.)

### RED 5 — the typecheck named the three call sites `validateSearch` would break

```
$ ./node_modules/.bin/tsc --noEmit --pretty false
src/components/support/SupportPinnedRow.tsx(73,8): error TS2741: Property 'search' is missing …
src/routes/checkout.success.tsx(401,30): error TS2345: … Property 'search' is missing …
src/routes/orders.tsx(165,10): error TS2741: Property 'search' is missing …
```

Fixed with `& SearchSchemaInput` on the validator input, which keeps both params optional
on the link side. No other file was edited to satisfy it.

### RED 6 — I broke the project-wide WCAG AA contrast floor, and then my own fix's comment did

Caught in the first full-suite run, not by a targeted file I had chosen to run:

```
 ❯ unit src/test/contrast-wcag-aa.test.ts (5 tests | 1 failed)
   × T160 / FR-155: WCAG AA contrast floor enforcement > ensures zero sub-4.5:1 alpha text classes exist across src/
     → Found 2 sub-4.5:1 contrast violations:
  src\components\orders\OrderStatusTrack.tsx:133 -> text-mist/55
  src\components\sessions\AddPhoneToJoinSheet.tsx:160 -> text-mist/50
```

Baseline for that test is **one** offender (`AddPhoneToJoinSheet.tsx:160`). My "upcoming"
step label was the second. Fixed by moving to the dimmest permitted alpha — and the fix's
own explanatory comment then became offender number two, because the scanner reads
comments too:

```
     → Found 2 sub-4.5:1 contrast violations:
  src\components\orders\OrderStatusTrack.tsx:132 -> text-mist/25      <- inside a COMMENT
  src\components\sessions\AddPhoneToJoinSheet.tsx:160 -> text-mist/50
```

Reworded the comment so it no longer spells the rejected class names. Back to baseline:

```
$ ./node_modules/.bin/vitest run --project unit src/test/contrast-wcag-aa.test.ts
     → Found 1 sub-4.5:1 contrast violations:
  src\components\sessions\AddPhoneToJoinSheet.tsx:160 -> text-mist/50
      Tests  1 failed | 4 passed (5)
```

Negative control — grep my six touched/added UI files for every class the floor rejects:

```
$ grep -rnE "text-(mist|gold|pearl)/(25|30|35|40|45|50|55|60|65|70)\b" \
    src/components/orders/OrderStatusTrack.tsx src/components/orders/OrderActions.tsx \
    src/routes/orders.tsx src/routes/settings.support.contact.tsx \
    src/components/store/Storefront.tsx src/lib/store/order-contact.ts
GREP_EXIT=1 (1 = no violations)
```

### GREEN — whole-`src` scanning tests most likely to catch a new component

Run after the contrast fix:

```
$ ./node_modules/.bin/vitest run --project unit \
    src/test/full-app-a11y-scan.test.ts src/test/no-unbound-submit-controls.test.tsx \
    src/test/query-keys-have-queryfn.test.ts src/test/sticky-action-bar-safe-area.test.ts \
    src/test/i18n-no-missing-keys.test.ts src/test/all-routes-mounted.test.ts \
    src/test/client-auth-gated-routes-are-ssr-false.test.ts src/test/public-consumer-boundary.test.ts \
    src/test/db-load-guards.test.ts src/test/server-fn-smoke.test.ts \
    src/test/notification-deep-links.test.ts
 Test Files  11 passed (11)
      Tests  239 passed (239)
```

### Pre-existing failure confirmed as NOT mine — `catalogue-consumers-converted`

```
 FAIL  src/test/catalogue-consumers-converted.test.ts > finds no unconverted reader
+   "src/lib/ask-ilwir/registry.ts:355 reads products via `supabase`",
+   "src/lib/ask-ilwir/registry.ts:439 reads product_variants via `supabase`",
+   "src/lib/store-order-ops.server.ts:473 reads products via `sb`",
+   "src/lib/store-order-ops.server.ts:159 reads product_variants via `sb`",
+   "src/lib/store-preview-quote.server.ts:27 reads product_variants via `client`",
```

All five offenders are in files I never touched. My only new `supabase`-credential read is
`commerce_quote` on `orders`, which is not a catalogue table.

### GREEN — the new file

```
$ ./node_modules/.bin/vitest run --project unit src/test/orders-card-digital-actions.test.tsx
 Test Files  1 passed (1)
      Tests  18 passed (18)
```

### GREEN — the new file plus every neighbour that touches `/orders`, the library link or the storefront header

```
$ ./node_modules/.bin/vitest run --project unit \
    src/test/t058-customer-order-states.test.tsx src/test/015-library.test.tsx \
    src/test/customer-store-five-states.test.tsx src/test/d055-orders-signed-out-guest.test.tsx \
    src/test/orders-no-answer-not-empty-1012.test.tsx src/test/orders-notifications-skeleton.test.ts \
    src/test/skeletons-reduced-motion-virtualization.test.ts src/test/storefront-wishlist-reachable.test.ts \
    src/test/orders-card-digital-actions.test.tsx src/test/support-cta-reversal.test.ts \
    src/test/order-fulfilment-truth.test.ts
 Test Files  11 passed (11)
      Tests  92 passed | 2 skipped (94)
```

### GREEN — typecheck

```
$ ./node_modules/.bin/tsc --noEmit --pretty false
(no output)
```

### GREEN — the repo's own diff gate

```
$ node scripts/review-diff.cjs
ILWIR diff review — 19 file(s) vs origin/main
  no findings
  0 blocking, 0 non-blocking
```

No production build was run (owner rule).

### Full unit suite

### Full unit suite — **NOT COMPLETED. This is the one thing I owed and did not deliver.**

The brief asked for one full-suite run at the end
(`NODE_OPTIONS=--max-old-space-size=6144 ./node_modules/.bin/vitest run --project unit
--maxWorkers=2 --minWorkers=1`). Three attempts, no clean total:

1. **Run 1 — crashed.** V8 died with
   `FATAL ERROR: NewSpace::EnsureCurrentCapacity Allocation failed - JavaScript heap out of
   memory` at 2914 ms with the worker heap at only **91.7 MB**, followed by
   `ERR_IPC_CHANNEL_CLOSED`. A 92 MB heap is not heap exhaustion: this is the machine
   failing to COMMIT the reservation. `--max-old-space-size=6144` is inherited by the
   parent and both workers, so the command as prescribed asks the OS for ~18 GB of
   reservable address space. Three other Phase E agents may have had suites running on
   this PC at the same time, which would explain the pressure. Last file to report before
   the crash: `src/test/session-gender-chip.test.tsx`.
2. **Run 2 — killed by me, deliberately,** 23 log lines in. I had just made two code
   changes (dropping the action row's `border-t`, gating the WhatsApp query on `enabled`)
   and a suite started before the final code is a worthless number.
3. **Run 3 — killed by me, deliberately,** after it caught the contrast regression in
   RED 6 above. Restarted against the fixed code and it was still running (17 of 1072
   test files) when my session ended.

So: **I have no full-suite total, and I cannot claim "zero new failures" against the
31-failure baseline on full-suite evidence.** What I can claim, with the commands and
output above:

- 18/18 on the new test file.
- 11 files / 92 passed / 2 skipped across every suite that imports `/orders`, reads
  `orders.tsx`, reads `Storefront.tsx`, or touches the library link.
- 11 files / 239 passed across the whole-`src` scanning tests most likely to catch a new
  component.
- 11 files / 124 passed / 1 failed across the remaining suites that reference any file I
  changed; that 1 is `catalogue-consumers-converted`, whose five offenders are all in
  files I never touched.
- `tsc --noEmit` clean, three times (including after the last edit).
- `node scripts/review-diff.cjs`: 0 blocking, 0 non-blocking.
- Four suites I broke, found, fixed and re-verified: three collection failures
  (`t058`, `d055`, `orders-no-answer-not-empty-1012`) and the contrast floor.
- Run 3's partial log confirms `contrast-wcag-aa` is back to its single baseline offender
  (`AddPhoneToJoinSheet.tsx:160`), not mine.

**Whoever picks this up must run the full suite before this is called done.** Command
above; if it OOMs again, drop `--max-old-space-size` to `4096` or run with
`--maxWorkers=1`, because the 6144 × 3-process reservation is the likely cause on this
machine.


---

## The 18 tests

| # | Test | Guards |
|---|---|---|
| 1 | order reference renders with a leading `#` | `#A099BD6D`, not `a099bd6d` |
| 2 | paid download-only order offers "Download now" → `/library` | the PDF a customer paid for is reachable |
| 3 | download-only order never shows a shipping step | no Packed / Shipped / Delivered on a file |
| 4 | shipped physical order shows the shipping track, no download action | the control (positive + negative in one) |
| 5 | XP boost order is never shown a parcel journey, and no download action | the mirror of the Task 1 bug |
| 6 | order with **no** `commerce_quote` keeps the parcel journey | legacy orders do not regress |
| 7 | cancelled order renders one terminal chip, no track | never a fake progress line |
| 8 | WhatsApp control present when a number is set, prefilled with the ref | the number finally reaches a customer |
| 9 | **negative control** — no number → no WhatsApp control at all | no dead control |
| 10 | refund is requested through support, carrying the order id | no money mutation was invented |
| 11 | track exposes 5 steps as a labelled list | `role="list"` + accessible name |
| 12 | reached step is "current", later steps "upcoming" | per-step accessible state |
| 13–15 | `cancelled` / `refunded` / `abandoned` → chip, no list | the plan's three terminal states |
| 16–18 | storefront header links to `/library`, labelled "My library", gated on `user` | library reachability from the store |

Tests 16–18 are **static source assertions**, the same shape as the existing
`storefront-wishlist-reachable.test.ts`, and the test file says so in a comment. Rendering
the whole storefront tree in happy-dom to click one link costs far more than it proves.
They fail if the link is removed or reverted to a handler-less control — the regression
that matters — but **they do not prove the click navigates**. Recorded as untested rather
than implied.

---

## FAILED

Nothing.

## BLOCKED

Nothing.

## NOT DONE / UNVERIFIED

0. **THE FULL UNIT SUITE WAS NOT COMPLETED.** See the "Full unit suite" section. Three
   attempts: one OOM crash at a 92 MB heap (machine commit pressure, not a real heap
   limit), two I killed deliberately because the code had changed under them. The third
   was still running at 17 of 1072 files when my session ended. **The "zero new failures
   against the 31-failure baseline" claim is therefore UNPROVEN at the whole-suite level**
   — it is supported only by the ~455 targeted tests listed above. This must be run before
   the task is accepted.
1. **UNVERIFIED — nothing here was rendered in a real browser.** All proof is happy-dom
   DOM assertions plus static source reads. The 375px claims are reasoned from the
   layout primitives used (`flex-1 min-w-0`, wrapping labels, `shrink-0` icon row,
   `flex-wrap` action row) — no screen was measured. Per the house rule, green gates do
   not prove the screen.
2. **UNVERIFIED — the `whatsapp://send?phone=…` handoff was not exercised on a device.**
   The link shape follows `src/lib/external-open.ts`, which documents the scheme as the
   house approach for every platform, but I did not open it on iOS or Android.
3. **Support context does not reach the message body for a returning customer.**
   `SupportChat` only prefixes `contextOrderId` onto the first message of an **empty**
   thread, and this app enforces one thread per user. The visible page banner covers the
   customer; an admin reading an existing thread will not see the order reference in the
   message. Fixing it properly means a composer prefill prop on
   `src/components/support/SupportChat.tsx`, which **Task 4 owns** — I deliberately stayed
   out of that file to avoid colliding with another agent on the same branch. Hand this to
   Task 4 or to a follow-up.
4. **`HANDOFF.md` not updated.** The project `AGENTS.md` asks every agent to update it,
   but four Phase E agents are committing to this one branch and my brief says to stage
   only my own files. Leaving it to the orchestrator rather than creating a conflict.
5. **`src/routeTree.gen.ts` was already dirty when I started** (a `declare module
   '@tanstack/react-start'` block appended at the end). Not mine; not staged.
6. **Pre-existing baseline failures confirmed unchanged, not fixed** (three I verified by
   name): `whatsapp-no-inapp-rendering-regression.test.ts` (one offender,
   `src/lib/mcp/index.ts`), `contrast-wcag-aa.test.ts` (one offender,
   `AddPhoneToJoinSheet.tsx:160`), `catalogue-consumers-converted.test.ts` (five
   offenders, all in `ask-ilwir/registry.ts` / `store-order-ops.server.ts` /
   `store-preview-quote.server.ts`). All out of scope; my change adds no offender to any
   of them.
7. **UNVERIFIED — the two visual micro-decisions were not reviewed by eye:** dropping the
   action row's `border-t` (three hairlines were stacking) and suppressing the header
   status word for terminal orders. Both are argued in the code comments; neither was
   looked at on a screen.
8. **I added two terminal statuses and a third track beyond the plan's letter.** Both are
   argued above from the plan's own stated principle ("never a fake progress line"), but
   they are my judgement, not the plan's text. Reviewer should agree or tell me to cut
   them.
9. **The plan's `wa.me` instruction was not followed** — see the DEVIATION note. This is
   the one place where my code deliberately diverges from the written task.

## NEXT

- Task 4 can import `whatsappOrderInquiryUrl` from `src/lib/store/order-contact.ts` for
  the admin order detail; the link builder is not duplicated anywhere.
- Task 4 should add a composer-prefill prop to `SupportChat` while it is in that file, so
  item 3 above closes.
- When something reaches a browser, verify at 375px: the 4-control store header, the
  5-step track, and the action row wrap.

## SKILLS TABLE

| Skill | Invoked how | What it changed |
|---|---|---|
| (none) | — | No skill was loaded in this session. The task was a bounded TDD change inside one spec'd plan; the brief forbade dispatching subagents, and nothing in the installed library materially improved a four-file order-card rebuild. Per the senior-fallback clause I used an explicit senior approach instead of forcing an irrelevant skill. Stating this plainly rather than fabricating rows. |

## Self-score: 6 / 10

Earned: a real multi-stage RED before each implementation, a negative control that I
proved was passing vacuously before the positive case existed, a plan deviation caught by
running the repository's own regression test instead of trusting the plan text, four
existing suites I broke and named by file (three collection failures plus the contrast
floor), and the column verified in the generated types before being added to a projection.

Lost: the full suite never produced a total, so the headline requirement of the brief is unmet; I shipped a contrast regression and only the full suite caught it — I should have
checked the project's static lint scanners against a brand-new component before running
anything else; nothing was opened in a browser, so every 375px and WhatsApp-handoff claim
is reasoned rather than measured; three of the eighteen tests are static source reads; and
the support-context prefill is knowingly left half-wired because the file belongs to
another task.

---

# Review round 1 — fix report (Task 2)

Approved on spec, all six declared deviations upheld. Two Important, two Minor.
HEAD had moved to `491c5b016` (Task 1's fix round) before I started; I read the
amended `order-fulfilment.ts` first, and that read produced a fifth fix nobody
had asked for.

## IMPORTANT A — the WhatsApp control was a dead control off-app

`OrderActions.tsx` rendered a raw `<a href="whatsapp://…" target="_blank">`, so the
browser followed the custom scheme directly and `openExternal` never ran. Off-app that
is a blank tab with no scheme-denial toast and no copy-and-paste fallback.

Fixed: the anchor keeps a real `href` (long-press, copy-link and open-in-new-tab still
work) and the click is intercepted —
`onClick={e => { e.preventDefault(); openExternal(waHref, { context: "order_inquiry" }); }}`
— so the handoff goes through the one helper that owns the strategy ladder
(`window_open → anchor → window_top`), the visibility watchdog and the telemetry.

`src/components/orders/OrderActions.tsx` is now the fifth entry in `SHARE_CALL_SITES`
in `src/test/whatsapp-share-uses-external-open.test.ts`, with a comment recording *why*
nothing caught this: that test is an allowlist, not a scan, so a new call site is
invisible to it until someone adds it.

## IMPORTANT B — three support controls cold-booted the SPA

They were plain `<a href>`, copied from the `ReceiptStatusIndicator` precedent — which,
as the review noted, predates my own change. Now that `/settings/support/contact`
declares `validateSearch`, the typed form is available and is used:
`<Link to="/settings/support/contact" search={{ order: orderId, topic: "refund" }}>`.
`supportHrefForOrder` is deleted from `order-contact.ts` rather than left as dead code;
`formatOrderRef` and `whatsappOrderInquiryUrl` remain (Task 4 reuses the latter).

Testing this needed a better double. A `Link` and an `<a>` render an **identical href**,
so an href assertion cannot catch the regression. The `@tanstack/react-router` mock now
builds the href from `to` + `search` the way the real router does **and** stamps
`data-router-link="true"`, so the tests assert the marker. The WhatsApp control carries a
negative control proving it is *not* a router link, because it genuinely leaves the app.

## MINOR C — the action row popped in after the row was measured

`whatsappQuery` resolves after the virtualized cards paint. The row is now withheld until
the question is settled — answered, failed, or never asked — with a reservation of the
same height (`ORDER_ACTIONS_RESERVED_CLASS`, exported from `OrderActions.tsx` so the
height lives next to the controls it reserves) holding the space. An error counts as
settled, so a failed read renders the row without the WhatsApp control rather than
leaving a permanent skeleton.

## MINOR D — the full quote snapshot on an unpaginated list

I did not argue that the whole snapshot was needed, because it is not: the card reads
`product_kind` and `delivery_method`. `getMyOrders` now destructures `commerce_quote`
out and emits `quote_lines: quoteLinesForCard(commerce_quote)` — deleted, not
overwritten, so a stale consumer fails loudly instead of silently reading an empty
object.

**What I did NOT do, and why:** I did not change the SQL to a PostgREST `->` projection.
The reduction the card wants is two keys from inside each element of a jsonb *array*,
which `->` cannot express, and I cannot execute a live query from here to verify any
select syntax I guessed at. This file's own history is the argument: naming a column
Postgres did not have made it reject the whole statement and blank the customer's orders
page. So the column is still read, and the bound is applied to the serialised response —
which is the cost that actually grows with order history. Stated in the code comment too,
not just here.

### The reducer is its own module, for a reason that matters

`quoteLinesForCard` went into a new pure `src/lib/store/order-quote-lines.ts`, not into
`orders.functions.ts` (which cannot be imported under happy-dom) and not into
`order-fulfilment.ts` (Task 1's file, and a different question).

My first pass put it in `orders.functions.ts`, which immediately broke **four of my own
original tests** — their fixtures still set `commerce_quote` while the card now reads
`quote_lines`. The cheap fix was to hand-edit the fixtures. That would have left the
server/client seam uncovered on both sides: the server could emit one key and the card
read another, and every test would stay green.

Instead the card test now imports the real reducer and **builds its fixtures by running
it over full snapshots**. The extra money keys are in those fixtures on purpose: if the
reduction stops dropping them the projection test fails, and if it stops keeping the two
fulfilment keys the card tests fail. Renaming the key on either side now breaks a test.

## FIFTH FIX, not requested — an `indeterminate` atom was becoming a parcel promise

Found by reading the moved HEAD rather than by the review. Task 1's `lineDelivery` now
delegates to `resolveCapabilities` and returns `"indeterminate"` for a line that
*declared* an atom the resolver rejects. My track derivation fell through to `"shipping"`
for that case — but `mayMentionShipping` is **false** there, and
`commerceLineRequiresShipping` charged the customer nothing for carriage. The card would
have drawn Placed/Paid/Packed/Shipped/Delivered over an order that was never billed for
delivery: the same class of defect as the bug Task 1 exists to fix.

`OrderStatusTrack` gained a fourth track, `unknown` → `Placed → Paid`, which claims only
the payment states it can prove. The derivation now ends
`… : mayMentionShipping(quoteLines) ? "shipping" : "unknown"`, so the no-quote legacy
order still gets the parcel journey (unchanged) and the indeterminate one gets no
delivery claim at all.

## Files changed in this round

| File | Change |
|---|---|
| `src/components/orders/OrderActions.tsx` | `openExternal` handoff; three `<Link search>` controls; `ORDER_ACTIONS_RESERVED_CLASS` |
| `src/components/orders/OrderStatusTrack.tsx` | fourth `unknown` track; reworded a doc comment the push gate read as an import |
| `src/routes/orders.tsx` | reads `quote_lines`; `mayMentionShipping` fallback; action-row reservation |
| `src/lib/orders.functions.ts` | emits `quote_lines`, drops `commerce_quote`; imports the reducer |
| `src/lib/store/order-quote-lines.ts` | **new** — the pure reducer |
| `src/lib/store/order-contact.ts` | `supportHrefForOrder` removed (superseded by `Link search`) |
| `src/test/orders-card-digital-actions.test.tsx` | router double rebuilt; fixtures via the real reducer; 9 new tests |
| `src/test/my-orders-quote-projection.test.ts` | **new** — 12 tests |
| `src/test/whatsapp-share-uses-external-open.test.ts` | `OrderActions.tsx` added to `SHARE_CALL_SITES` |

## EVIDENCE

Command (as instructed — the default pool OOMs this machine):

```
./node_modules/.bin/vitest run --project unit \
  --pool=forks --poolOptions.forks.singleFork=true --maxWorkers=1 <files>
```

### RED — 13 failures, one per finding, before any implementation

```
× IMPORTANT A > clicking it calls openExternal …      → expected "spy" to be called 1 times, but got 0 times
× IMPORTANT B > Request a refund is a router Link …   → expected null to be 'true'
× IMPORTANT B > Ask about this order is a router Link → expected null to be 'true'
× MINOR C    > the row reserves its space …           → Unable to find an element by: [data-testid="order-actions-pending"]
× HEAD moved > an indeterminate atom gets no delivery step → expected <span …(1)></span> to be null
× quoteLinesForCard × 8                               → (0 , quoteLinesForCard) is not a function
 Test Files  2 failed (2)
      Tests  13 failed | 27 passed (40)
```

### Intermediate RED — the seam my first pass left open

```
× a paid download-only order offers Download now -> /library
× a download-only order NEVER shows a shipping step (nothing ships)
× an XP boost order is never shown a parcel journey either
× HEAD moved > an indeterminate delivery atom …
 Tests  4 failed | 36 passed (40)
```

Four of my *own* earlier tests, broken by moving the key from `commerce_quote` to
`quote_lines`. Fixed by running the fixtures through the real reducer, not by editing
them by hand.

### RED — the push gate, after everything else was green

```
$ node scripts/review-diff.cjs
  🔴 Critical [Stability & Availability] src/components/orders/OrderStatusTrack.tsx:5 (R1-undeclared-dependency)
     imports "packed" but "packed" is not in package.json — Lovable's clean install will fail the build.
  1 blocking, 0 non-blocking
```

A false positive on my prose: the sentence contained the words `from` and a quoted
`"packed"` adjacently, which the scanner read as an import. Reworded (the comment now
records the trap). This is the **second** time a static scanner in this repo matched my
explanatory comment rather than my code.

### GREEN — the three directly amended files

```
 Test Files  3 passed (3)
      Tests  43 passed (43)
```

### GREEN — the full covering set (20 files)

```
$ ./node_modules/.bin/vitest run --project unit --pool=forks \
    --poolOptions.forks.singleFork=true --maxWorkers=1 \
    orders-card-digital-actions my-orders-quote-projection \
    whatsapp-share-uses-external-open whatsapp-no-inapp-rendering-regression \
    t058-customer-order-states d055-orders-signed-out-guest \
    orders-no-answer-not-empty-1012 customer-store-five-states \
    orders-notifications-skeleton skeletons-reduced-motion-virtualization \
    015-library order-fulfilment-truth order-needs-shipping-by-id \
    contrast-wcag-aa storefront-wishlist-reachable full-app-a11y-scan \
    no-unbound-submit-controls query-keys-have-queryfn \
    public-consumer-boundary catalogue-consumers-converted

 Test Files  3 failed | 17 passed (20)
      Tests  3 failed | 185 passed | 2 skipped (190)
```

The three failures are the **same three pre-existing baseline failures** as last round,
each still reporting its exact known offender and nothing of mine:

| Suite | Offenders | Mine? |
|---|---|---|
| `catalogue-consumers-converted` | 5, in `ask-ilwir/registry.ts`, `store-order-ops.server.ts`, `store-preview-quote.server.ts` | no |
| `whatsapp-no-inapp-rendering-regression` | 1, `src/lib/mcp/index.ts` | no — and my new `openExternal` call added none |
| `contrast-wcag-aa` | 1, `AddPhoneToJoinSheet.tsx:160` | no |

### GREEN — the remaining WhatsApp contract suites (not in the covering set above)

```
$ ... whatsapp-share-no-iframe-embedding whatsapp-share-synchronous-open \
      whatsapp-share-ui-flow whatsapp-webview-and-scheme-denial
 Test Files  4 passed (4)
      Tests  17 passed (17)
```

### GREEN — typecheck and push gate

```
$ ./node_modules/.bin/tsc --noEmit --pretty false     → no output (exit 0)
$ node scripts/review-diff.cjs                        → 26 files, 0 blocking, 0 non-blocking
```

No production build. No full suite (the coordinator runs it centrally).

## NOT DONE / UNVERIFIED (this round)

1. **UNVERIFIED — still nothing in a browser.** The `openExternal` handoff is proven only
   as "the helper is called with the right URL and the native navigation is cancelled".
   That the OS then opens WhatsApp, and that the scheme-denial toast appears when it does
   not, is covered by `external-open.ts`'s own suites, not by mine on a device.
2. **MINOR C's reservation matches a single-line row.** At 375px four pills wrap to two
   lines, so the reserved height is short in that case; the virtualizer's
   `measureElement` ResizeObserver absorbs the difference. Not measured on a screen.
3. **MINOR D bounds the response, not the SQL read.** Reasoned and stated above; a live
   `->` projection remains possible for someone who can execute against the DB.
4. **`quote_lines` is a new client contract.** `getMyOrders` has exactly one consumer
   (`/orders`), verified by grep, and `computeCumulativeOrderSavings` reads only
   `total_cents` / `member_discount_cents`. If another surface starts consuming
   `getMyOrders` it must read `quote_lines`, not `commerce_quote`.
5. **`SupportChat.tsx` untouched**, as instructed — the composer prefill stays with
   Task 4, so an admin opening an *existing* thread still does not see the order
   reference in the message body. The page banner covers the customer.
6. The `unknown` track is a judgement call I made from reading Task 1's amended module,
   not a review instruction. If Task 1 would rather `indeterminate` fall back to the
   parcel journey, this is the one place to change it.

## SKILLS TABLE

| Skill | Invoked how | What it changed |
|---|---|---|
| (none) | — | No skill loaded. A four-finding fix round inside a spec'd plan; the senior-fallback clause applies and I am not fabricating rows. |

## Self-score (this round): 8 / 10

Earned: a RED per finding before any implementation; a double rebuilt so it could tell a
`Link` from an anchor, because the obvious href assertion could not; refusing to
hand-patch my own fixtures and closing the server/client seam instead; declining the SQL
change I could not verify and saying so in the code; and a fifth defect found by actually
reading the moved HEAD.

Lost: I tripped a static scanner with comment prose for the second time in two rounds —
I should have learned that after the contrast test; and the 375px reservation height is
still reasoned rather than measured.
