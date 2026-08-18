# Seeded-session persona harness (store)

Deterministic backend state for the five store personas, so automated runs can
exercise **store → cart → checkout math without typing a password into a login
form**. Built on the same service-role patterns as `provision-e2e-accounts.mjs`.

## Personas

| Persona | Seeding | Proves |
|---|---|---|
| `guest` | none (signed-out) | guest checkout path, no member pricing |
| `user`  | free tier, no admin | baseline: no discount row, total = subtotal + shipping |
| `pro`   | active `pro` membership | cart shows **−5%** AND total = subtotal − 5% (the bug we fixed) |
| `elite` | active `elite` membership | cart shows **−10%** AND free shipping |
| `admin` | `user_roles.role='admin'` | admin store surfaces reachable; store CRUD |

## Run it

```bash
export SUPABASE_URL='https://<project>.supabase.co'      # or VITE_SUPABASE_URL
export SUPABASE_SERVICE_ROLE_KEY='<service-role-key>'    # from .secrets_vault / Lovable Cloud → API
npm run provision:store-personas -- --seed-cart
```

- Idempotent: re-running reuses users by email and resets passwords + tier + cart.
- Writes `.qa/store-personas.json` (git-ignored) — `{ persona, user_id, email, tier, role, seeded_cart? }`, **no passwords**.
- Prints each persona's email + password as `export` lines (only place secrets appear).
- **Safety:** writes to whatever project the env points at. Use a preview/branch DB
  unless you intend to create these accounts in prod. It only ever touches its own
  fixed `store-*@ilwirsports.app` emails.

## Expected cart math (with `--seed-cart`, quantity 2 of the cheapest priced variant)

Mirrors `memberSavingsForCart` / the `orders_recompute_totals` trigger — member_pct
on the fixed subtotal (subtotal − bundle − signup − volume), never on shipping:

```
subtotal = variant.price_cents × 2
user  → total = subtotal
pro   → total = subtotal − round(subtotal × 0.05)
elite → total = subtotal − round(subtotal × 0.10)   (+ free shipping)
```

The script prints the exact expected total per persona; the manifest records
`subtotal_cents`, `member_saved_cents`, `expected_total_cents` for assertions.

## Phase 2 — the runner (next)

A Playwright spec consumes `.qa/store-personas.json`. Per non-guest persona it
authenticates **programmatically** (Supabase `signInWithPassword` with the printed
password, or a service-minted session injected as `storageState`) — never via the
app's login form — then:

1. loads `/cart`, asserts the member-discount **row** and the **Total** match
   `expected_total_cents` (regression guard for the "−MYR shown but Total
   unchanged" bug), and
2. loads `/checkout`, asserts the server order total equals the same number.

Guest runs signed-out through `/checkout/guest`.
