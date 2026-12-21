# Plan: a real guest cart, server-side, for the store lane

Status: plan only, not started. Written by the bug lane 21 Dec 2026 at main's request. This is
tomorrow's work, not tonight's, because it touches the checkout entry and the site is hours old.

## Where we are

A signed-out shopper's Add to cart never reaches the server. `useAddToCartFlow` line 161 sends
them to `/checkout/guest` with the variant in the URL, and `Cart.tsx` line 263 disables the live
cart query when there is no actor. `cart_items` therefore has no guest rows, by design. Signed-in
members do get a server cart through `addToCart` (`src/lib/cart.functions.ts` lines 77 and 215).

The interim in `PATCH-2026-12-21-guest-cart-localstorage.md` keeps a guest's bag in their own
browser. That fixes the common case and does not fix the real one: a bag that follows the person,
works on their phone after they started on a laptop, and can be recovered after a crash.

## The four parts, in dependency order

### 1. A guest cart identity that survives a return visit

A server-issued token in an httpOnly, Secure, SameSite=Lax cookie (`ilwir_cart`), minted by the
first `addToCart` call from an anonymous visitor. Server-side, the token maps to a `carts` row
(guest cart) and the existing `cart_items` rows hang off it.

Why a cookie and not localStorage: the cart id must not be forgeable - a shopper who can type
someone else's cart id into a query parameter can read or modify their bag - and it must survive a
tab close without JavaScript cooperation. httpOnly means the page cannot read it, which is fine:
nothing in the UI needs the token, only the server does.

Sketch:

```sql
create table if not exists public.carts (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,          -- sha256 of the cookie value, never the value
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

The cookie carries a random 32-byte value; only its hash is stored, so a database read cannot be
replayed as a cart session.

### 2. `addToCart` callable without a session

Today every server function runs behind `requireSupabaseAuth`. The guest path needs a variant that
resolves the cart from the cookie instead of from `auth.uid()`, writes with the service client, and
is rate-limited per IP and per token so a script cannot fill the table. The admin client is
already available in that runtime (`@/integrations/supabase/client.server`), so this is a routing
change plus a limiter, not new infrastructure.

Authorisation model, stated plainly: the cookie IS the credential for a guest cart. That is the
same trust level as a session for the things a cart can do - read its own lines, change quantities,
delete them. It must never be enough to read an order, a price quote beyond the public one, or
anything belonging to a member.

### 3. Reading the cart back

`Cart.tsx` currently disables the query without an actor. With a guest cart it becomes: enabled
when there is an actor OR a guest cart cookie exists. The header badge reads the same way. The
server function returns the same normalised shape, so `normalizeLive` does not change.

### 4. Guest checkout reads the persisted cart

Today `/checkout/guest?variant=…&qty=…&slug=…` builds its quote from the URL. With a persisted
cart it should build from the cart id in the cookie, and the URL parameters become a fallback for
the first visit only. This is the part that touches the checkout entry, which is why it is last:
everything before it can ship without the checkout path changing at all.

## What would make this go wrong, and how to know

- **Cart merging on sign-in.** A shopper adds as a guest, signs in, and expects their bag. The
  merge must be explicit (add guest lines to the member cart, de-duplicate by variant, never
  silently drop either side) and it must be tested in both directions, including the case where
  the same variant is in both.
- **Cookie lifetime.** A cart that never expires accumulates rows. Give the cookie 30 days and
  sweep carts untouched for 60.
- **Abuse.** Anonymous writes to a table are a spam target. Per-IP and per-token limits, plus a
  cap of, say, 50 lines per cart.
- **Privacy.** A cart is personal data. Do not log the token, do not put it in analytics props, and
  make sure the row is deleted when the shopper checks out or clears the bag.

## Order of work, if it is one day

1. `carts` table, token minting, and the cookie (half a day with tests).
2. `addToCart` guest path plus the read path and the header badge (the rest of the day).
3. Checkout reading the cart: a separate change, reviewed on its own, because it is the money
   screen.

Parts 1 and 2 give a guest a bag that follows them across devices. Part 3 is what makes it feel
like a shop rather than a bag they have to re-add.
