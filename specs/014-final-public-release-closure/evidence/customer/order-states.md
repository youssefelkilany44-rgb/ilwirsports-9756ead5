Task: T-014-058 customer order journey states (FR-228)
Evidence: SOURCE+TESTED_LOCAL (DOM) — DEPLOYED_BROWSER half blocked by OG-204
Date: 2026-09-21
Repo SHA: 4db815c6e
Deployed SHA: fe319cb6d2fb1fecb79c0934e267e4bca3785fb9  (GIT != LIVE)

SKILLS: react-patterns, accessibility

## The problem with the test that already existed

`customer-store-five-states.test.tsx` claims to cover this task, and does not.
Every assertion reads the source text:

```ts
const src = fs.readFileSync("src/routes/orders.tsx", "utf8");
expect(src).toContain('data-testid="orders-failed"');
```

That proves a string is present in a file. It cannot fail when the render path
is broken, it cannot distinguish a state that renders from one that is merely
written down, and it passes with the component commented out. This is the same
anti-pattern already replaced for T-014-057. It was left in place; the new test
supersedes it for `/orders`.

## What was written

`src/test/t058-customer-order-states.test.tsx` (9 tests) renders the **real**
route component (`Route.options.component` from `src/routes/orders.tsx`) and
asserts the DOM for each of the five states.

| State | Driven by | Asserted in the DOM |
|---|---|---|
| restricted | `useIsAuthLapsed() → true` | `orders-restricted` + the sign-in affordance; **not** empty, **not** failed |
| loading | `isLoading: true` | `orders-loading` skeleton; not empty, not success |
| failed | `isError: true` | `orders-failed` with `role="alert"`, "Couldn't load your orders", the real error message, and a working **Try again** |
| empty | `data: []` | `orders-empty`, "You don't have any orders yet."; no success-only chrome |
| success | one shipped order | `orders-success`, item title, tracking label, total, per-order timeline, savings figure |

### The negative control that matters here

T-014-058 states it explicitly: *"Force the query to error and confirm
'couldn't load' rather than an empty list that reads as 'no orders'."*

The failed-state test asserts the DOM **and then asserts the absence of the
empty state**:

```ts
expect(screen.queryByTestId("orders-empty")).toBeNull();
expect(screen.queryByText(/don't have any orders/i)).toBeNull();
```

A customer whose query failed is never told they have no orders. The restricted
test carries the same control: a lapsed session with an errored query still
shows the sign-in affordance and never the empty state.

### Other assertions worth naming

- **Try again actually refetches** — clicking the button calls `refetch` once.
  A retry control that does nothing is worse than none.
- **No fabricated tracking** — an order with `tracking_number: null` renders no
  tracking row and no Track link. The tracking link carries
  `rel="noopener noreferrer"` and a per-order accessible name.
- **Support affordance** — `/orders` links to `/settings/support/contact`.
- **Savings figure** — renders only when a tier resolves.

### Accessibility

The failed state is `role="alert"`; the retry control is a real `<button>`; the
tracking link is a real `<a>` with an accessible name (`Track shipment for order
<id>`); the order list is a labelled `role="region"`. No `role` is used where a
semantic element exists.

## Fixed while here

`src/test/pdp-preview-parity.test.tsx` (my T-014-054 work) had three
`TS2353` errors: the test invented `id` / `position` / `is_primary` /
`media_kind` fields on `GalleryMedia`, which is only `{ url, alt }`. Typecheck
had been reporting EXIT=2 on those three lines. Corrected to the real shape.

## Result

```
t058-customer-order-states.test.tsx   9/9
pdp-preview-parity.test.tsx           6/6
```

## Not done

- **No customer order DETAIL route exists.** `src/routes/` has `orders.tsx`
  (the list) and admin routes only — there is no `/orders/$id` for a customer.
  FR-228 names "order detail" as one of the journey surfaces. It is not
  covered here because it does not exist; recording that rather than treating
  the list as sufficient.
- The support affordance links to the general contact page and **does not carry
  the order id**, so the thread it opens is not scoped to the order the
  customer was looking at. FR-228's "the support affordance opens the thread
  for that order" is therefore **not met** by the list surface. Recorded as a
  gap, not silently accepted.
- `DEPLOYED_BROWSER` half: publish is owner-gated (OG-204), and the deployed
  build predates this work (`GIT != LIVE`).
