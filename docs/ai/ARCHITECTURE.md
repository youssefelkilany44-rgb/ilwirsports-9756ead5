# Architecture

## Boundaries

- Browser UI calls server functions and public route handlers; server-only credentials never enter
  client bundles or browser storage.
- Supabase owns auth, Postgres state, RLS, and security-definer RPCs. The service role is used only
  on server boundaries.
- HitPay owns hosted checkout and recurring billing. A verified signature is necessary but not
  sufficient: the callback must also match the persisted provider reference, amount, currency,
  order mode, and a payable order.
- Payment claims are recorded before downstream work. Failed fulfillment releases the claim for a
  provider retry and records the release failure if that recovery action fails.
- Signed actions use a confirm-page GET and a POST mutation with expiry, nonce, signature,
  authorization recheck, idempotent mutation, audit, and durable claim outcome.

## Store and membership invariants

The order quote is the authority for money and inventory. Guest payment retries reuse the existing
order and attempt rather than creating or repricing a second order. Inventory and discount changes
are transactional in Postgres. Membership activation requires exact provider money evidence and
successful RPC/update outcomes; notification and receipt failures are nonfatal but observable.

Private product and importer/provenance columns stay in the private model. Public catalogue access
must use explicit public projections with intentionally released rows, never wildcard selection or
JavaScript-only redaction.

No migration in this convergence packet is applied automatically. The signed-action outcome SQL is
a proposal and requires staged owner review.
