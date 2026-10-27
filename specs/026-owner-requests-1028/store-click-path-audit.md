# Store click-path audit (T070)

Date: 2026-10-28 · agent `deepseek-v4.1-flash` · ROOT `pc-coordinate-1027` @ `eceed4860`
Scope: the customer-facing store routes only. Admin store screens are out of scope for T070.

## Method (what was actually run)

Static, over the real files — no browser, no deployed URL:

1. `grep -rn "onClick={() => {}}\|onClick={() => undefined}\|href=\"#\"\|href={undefined}\|onClick={undefined}"` across
   every store route and every `src/components/store/*.tsx`.
2. `grep -rn "TODO\|FIXME\|not implemented\|coming soon"` across the same set — a placeholder is a dead control in waiting.
3. Per-route inventory of loading / error / empty / disabled handling.
4. Read of the cart and checkout route shells (`cart.tsx`, `checkout.tsx`) because a layout bug there once shadowed
   `/checkout/guest` and `/checkout/success`.

**Not run:** a 375 px browser pass, any click against production, or HitPay sandbox payment. Those are Phase D and
are listed under Residual risk, not claimed.

## Route inventory

| Route | Renders | Loading | Error | Empty | Dead handler | Verdict |
|---|---|---|---|---|---|---|
| `/store` (`_tabs.store.tsx`) | `Storefront` | in child | yes (2) | in child | none | pass (static) |
| `/product/$slug` (`_tabs.product.$slug.tsx`) | `ProductDetail` + buy bar | in child | yes (10) | yes (1) | none | pass (static) |
| `/cart` (`cart.tsx`) | `Cart` in a `QueryErrorBoundary` with `CartBoundaryFallback` | in child | yes, with a "clear bag" escape | in child | none | pass (static) |
| `/checkout` (`checkout.tsx`) | `Checkout`, or `<Outlet/>` on sub-paths | in child | in child | yes (1) | none | pass (static) — the sub-path shadowing is fixed and commented |
| `/checkout/guest` (`checkout.guest.tsx`) | guest form | yes (10) | yes (17) | yes (3) | none | pass (static) |
| `/checkout/success` (`checkout.success.tsx`) | HitPay return | yes (4) | yes (10) | n/a | none | pass (static) |
| `/library` (`library.tsx`) | library list | yes (9) | yes (4) | yes (3) | none | pass (static) |
| `/orders` (`orders.tsx`) | order list + detail | yes (6) | yes (7) | yes (4) | none | pass (static) |
| `/rewards` (`rewards.tsx`) | rewards/boosts | yes (2) | yes (1) | in child | none | pass (static) |
| `/wishlist` (`_authenticated/wishlist.tsx`) | wishlist | yes (1) | — | yes (1) | none | pass (static) |

## Findings

**No blocking finding.** Every scanned store route has a real component, a handler on every control the static scan
could see, and an explicit loading and empty state. The two shapes that usually produce "dead buttons" —
`onClick={() => {}}` and `href="#"` — do not occur anywhere in `src/components/store/*.tsx` or in the store routes.

Non-blocking observations, kept as notes rather than fix tasks because neither is a dead control:

1. `/wishlist` has no error branch: `useQuery` destructures only `{ data, isPending }`, so a failed read renders the
   empty state ("nothing saved yet") instead of an error. A shopper whose read failed would be told their wishlist is
   empty. `src/routes/_authenticated/wishlist.tsx:33`.
2. `/rewards` shows loading only via `isPending` at two call sites; a refetch failure leaves the previous numbers on
   screen with no indication. `src/routes/rewards.tsx`.

Both are honesty bugs of the same family the owner keeps reporting ("no errors"), and both are cheap: an `isError`
branch that says the read failed and offers a retry. They are recorded here as T071 and T072.

## T071 / T072 — appended fix tasks

- **T071** `/wishlist` error state: destructure `isError`/`refetch`, render a short "Couldn't load your wishlist" with a
  retry button, and never show the empty copy on a failed read. Test: `src/test/026-store-fix-1.test.tsx`.
- **T072** `/rewards` refetch failure: show a non-destructive inline error with retry instead of silently keeping stale
  numbers. Test: `src/test/026-store-fix-2.test.tsx`.

## Residual risk (not covered by this audit)

- No browser pass at 375 px, so hit-target size, overlap and focus order are unverified.
- No HitPay sandbox payment, so the money path's success/failure branches are unverified end to end.
- Server-side refusals (stock, price drift, membership) were not exercised; the audit only proves the client controls
  exist and are wired.
