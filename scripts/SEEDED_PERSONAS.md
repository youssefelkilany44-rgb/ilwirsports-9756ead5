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

## Phase 2 — the runner (BUILT: `e2e/store-personas.spec.ts`)

A Playwright spec consumes `.qa/store-personas.json`. Per non-guest persona it
authenticates **programmatically** — the same token-grant + `sb-<ref>-auth-token`
localStorage injection as `seven-tabs-smoke.spec.ts`, never the app's login form —
then loads `/cart` and asserts, against the stable test-ids added to `Cart.tsx`:

- `[data-testid="cart-total"]` `data-cents` === manifest `expected_total_cents`
  (the exact regression guard for the "−MYR shown but Total unchanged" bug), and
- for Pro/Elite, `[data-testid="cart-member-savings"]` `data-saved-cents` ===
  `member_saved_cents`, and `subtotal − shown_saving === total` (proving the row
  and the total can never diverge).

Guest runs signed-out and asserts the storefront loads with no fatal errors.

### One command (once the service key is exported)

```bash
export SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=...        # seed needs service role
export VITE_SUPABASE_URL=... VITE_SUPABASE_PUBLISHABLE_KEY=... # runner needs anon key
export PLAYWRIGHT_BASE_URL=https://<app-origin>              # or http://localhost:8080
npm run e2e:store-personas
```

`e2e:store-personas` seeds (`--seed-cart`), sources the git-ignored
`.qa/store-personas.env` it writes, then runs the spec on chromium. To run the
two halves separately, source `.qa/store-personas.env` yourself before
`bunx playwright test e2e/store-personas.spec.ts --project=chromium`.

The runner **self-skips** (never red) when the manifest or env vars are absent,
so it is safe to leave in CI until the seed has run.
