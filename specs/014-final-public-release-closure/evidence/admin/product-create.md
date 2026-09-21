Task:            T-014-052 (build only the MISSING product-creation fields)
Date:            2026-09-21 (Asia/Kuala_Lumpur)
Repo SHA:        b263b388d + this packet
Evidence class:  SOURCE + TESTED_LOCAL — DEPLOYED_BROWSER half NOT DONE
Verdict:         CODE_READY · 19/19 · typecheck EXIT 0

# Scope: exactly two groups, because T-014-051 proved only two were missing

T-014-051 marked 15 of 17 FR-241 groups EXISTS and 2 MISSING. This builds those
two and **nothing else**. Building any of the other 15 would be exactly the
duplication FD-7 exists to prevent.

# The trap this task was one edit away from falling into

`upsertProduct` validates its input with `productSchema.parse(d)`:

```ts
export const upsertProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => productSchema.parse(d))
```

**zod strips keys it does not know.** So adding `compare_at_price_cents`,
`preorder` and `unlock_level` to the form alone would have produced a UI that looks
like it works, reports success, and silently writes nothing — the fields would be
deleted by the validator before the insert ever ran. They are therefore declared in
`src/lib/store-product-schema.ts`, and the first test asserts the schema accepts
them precisely so that this cannot regress.

# What was built

## Group 7 — compare price

An input bound to `compare_at_price_cents`, kept as a **string** in form state so
an empty box means *unset* rather than `0`. A compare price of 0 would render a
struck-through "RM 0.00" and a sale badge — a lie. Converted to cents at save:
`Math.round(Number(text) * 100)`, or `null` when blank.

**Honesty guard.** `store-badges.ts:41` marks a product "sale" when
`compare_at_price_cents > price_cents`. A compare price *below* the price therefore
advertises a struck-through price lower than what you actually pay — a false
discount claim. Publish now blocks it, and a live warning appears as the admin
types rather than only at the end.

## Group 8 — preorder + unlock level

- `preorder` — checkbox. `ProductDetail.tsx:636` already branches its purchase flow
  on `product.preorder === true`.
- `unlock_level` — numeric input. `Storefront.tsx:478` already renders a reward
  ladder keyed on it.

Both columns existed and were actively read by the storefront with **no admin path
that could set them**. That was the real gap: not dead columns, but live columns
with no writer.

# Visibility is driven by the capability resolver, as the task requires

The task's constraint: *"Field visibility is driven by `resolveProductCapabilities`,
**not** a hand-written switch per screen."*

The dialog previously decided visibility inline (`v.product_kind === "power_up" && …`).
That is the forbidden per-screen switch, and it is how a second kind quietly gets
the wrong fields. New module `src/lib/product-field-visibility.ts` has ONE field
list and ONE predicate, both derived from `resolveProductCapabilities` — the same
resolver cart, quote and checkout already use. A test asserts the dialog imports it.

## A logic bug my own test caught

First version gated `preorder` on `needsStockGate`, which is
`physical && !preorder`. That means a product that IS preorder would not show the
preorder control — **making preorder impossible to turn back off.** A field that can
only be set and never cleared is a trap. The gate is now
`needsStockGate || needsShipping` = "does this line have inventory at all".

# Tests — 19/19, with the task's named negative controls

```
✓ the schema accepts it — without this zod would silently strip it
✓ rejects a negative compare price
✓ is nullable — clearing it must be possible
✓ the schema accepts preorder and unlock_level
✓ ACCEPTANCE: a physical preorder product can express preorder
✓ NEGATIVE CONTROL: a purely digital product has NO shipping/weight fields
✓ NEGATIVE CONTROL: a physical product DOES have shipping/weight fields
✓ NEGATIVE CONTROL: an unlimited entitlement is NOT offered a preorder field
✓ an UNKNOWN kind falls back to the universal set only — never guesses
✓ a REFUSED capability combination shows the universal set only
✓ NEGATIVE CONTROL: the server validates with productSchema, not the client
✓ NEGATIVE CONTROL: order pricing is read from the database, never from the client
✓ capabilities still resolve as before for the two legacy kinds
```

**The shipping negative control was proven to fire, not assumed.** Mutating
`if (caps.needsShipping)` to an unconditional push fails exactly that test
(`1 failed | 18 passed`), then restored → 19/19.

On the second named negative control — *"a client-supplied price is ignored
server-side"* — I did **not** invent a new mechanism to satisfy it. I verified the
existing authority: `guest-checkout.functions.ts:99` builds its price map from
`.select("id, price_cents, products:product_id(price_cents)")`, i.e. from the
database, so a client-sent price has no path in. The test asserts that shape rather
than pretending I built something.

# NOT DONE

- **`DEPLOYED_BROWSER` proof is NOT DONE.** No admin has actually created a
  preorder product through this form. The acceptance criterion is *"a new physical
  preorder product can be created, previewed and published from the UI with no
  SQL"* — that is a runtime claim and I am not making it from unit tests.
- **The three new fields are untested against a real save round trip.** Unit tests
  prove the schema accepts them and the payload includes them; they do not prove
  the row lands in Postgres, nor that `unlock_level` renders on the storefront
  afterwards.
- **The controls are not verified at 375px.** Three new inputs in a grid that
  already has a `sm:col-span-2` fieldset — the mobile layout needs the deployed pass.
- **Group 9 (shipping/weight) was corrected to PARTIAL** in the T-014-051 matrix
  after I found its "EXISTS" rested on incidental prose. Not built here, because
  weight/dimension columns would be new architecture the task did not specify.
