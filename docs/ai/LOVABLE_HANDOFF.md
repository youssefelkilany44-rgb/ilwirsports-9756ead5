# Lovable Handoff

## CURRENT MAIN CONVERGENCE

Start with [`RELEASE_POINTER.md`](RELEASE_POINTER.md). The remote feature ref
must be verified with `git ls-remote` before syncing. Git sync is not Lovable
Publish; do not apply production SQL or expose a service-role key. The reviewed
source baseline is `821a1432067171baf566177a45e9c04d44fd6fd6`, and all remaining
deployment, DB, HitPay, FCM-device, AdSense-account, and TestSprite checks are
explicitly unproven.

## Candidate

- Feature branch: `codex/commerce-kernel-convergence-0910`.
- Remote feature ref: `codex/commerce-kernel-convergence`.
- Candidate SHA after the approved feature-only push: `c090a7d081ee73b8ee677d1ddf78eabea37fbb33`.
- Remote `main` SHA before push: `8bc6043f6b22ed98c66a5696a962b3d1aa5736cf`; this run does not
  merge or push `main`.
- Lovable/deployed SHA: unverified until Lovable reports it and the public domain is measured.

## What changed

Payment callbacks now require persisted provider references and exact money evidence before store
fulfillment or membership activation. Returned RPC/update failures are visible and retryable;
commerce audit observations use the webhook ledger. Signed-action GET/POST handling is no-store,
same-origin, replay-aware, and records claimed/completed/failed outcomes. Tests and a disposable SQL
precheck were added. Initial membership activation is idempotent across return/webhook delivery,
and payment ledger writes use a compare-and-set status guard.

## Owner gates

Review the candidate diff, apply the ordered SQL only in a staged database, verify RLS/PostgREST and
multi-session concurrency, run an authorized HitPay sandbox paid flow, deploy the exact SHA, then
run authenticated browser/TestSprite checks. Do not publish or apply production SQL from this
handoff.

Ordered commerce migrations, still owner-gated:

1. `20260906110000_commerce_quote_snapshot.sql`
2. `20260906111000_store_payment_attempts.sql`
3. `20260906112000_commerce_inventory_scope.sql`
4. `20260907040000_products_public_read_anon.sql`

## Next Lovable prompt

"Sync the reviewed feature branch only. Do not publish. Show the exact synced SHA, keep production
SQL unapplied, and report which runtime checks remain owner-gated: staged migration postconditions,
HitPay sandbox payment/webhook persistence, deployed browser flow, and final-SHA TestSprite."
