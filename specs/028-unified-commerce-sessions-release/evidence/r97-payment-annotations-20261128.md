# R97 — Four owner annotations: trusted payment status and instant product sync

Date: 2026-11-28 MYT | Base: R96 merge `9a71697f7249287b3e5840de698e6222ef46f7f3` | Owner: implementation/review/release

## Exact observed annotations

1. Public PDP `/product/ilwir-obsidian-energy`: payment choices show "No payment methods are available right now." Admin changes must synchronize without refreshing (Spec 028 FR-028-111, T108/T116).
2. `/admin/store/products`: "Payment configuration cannot be verified" / retry banner persists. Distinguish incompatible public projection, transport outage, and deliberate checkout pause. Catalog availability must remain independent.
3. Product payment controls are confusing: separate per-product **saved choice**, global configuration, domain allowance and **effective buyer checkout**; explain preview, confirm, rollback and live update feedback.
4. `/admin/store/settings`: Live mode preview gives an obscure hard blocker. Make this a clear go-live checklist, not a dead switch. Never claim provider acceptance from stored keys or a local webhook count.

Owner requested A/B/C/D work and no Lovable AI messages. GitHub PR #199 is an auth-specific hotfix (not payment history); preserve its login/return-destination and OAuth recovery behavior.

## Phase A — verified baseline

- Source: Spec 028 A1/A2 + tasks T106/T108/T116 + existing R92 payment control migration.
- Production source before work: R96 fingerprint `c2bce14c7b5b12cd06173a7af9c96e42ca9fdcc1845c7d4df340440c216d0689`.
- Root P1: installed `get_public_payment_methods()` is legacy JSON (no `authority_version`), yet `getPublicPaymentMethods` requires `payment-authority-v2`. The R92 safe cutover explicitly preserved this old RPC. Hence Catalog and PDP queries are rejected regardless of stored preferences. The independent R92 runtime/payment acceptance authority reports `accepting_new_payments=false`, Sandbox. The old projection's ready flags do **not** authorize checkout.
- Realtime publication includes `public_payment_methods` and `products`, but admin product editor hides valid snapshots whenever `isFetching` and resets drafts on query errors; background polls cause flicker.
- Live mode currently cannot be enabled through the guarded R92 server contract. Actual provider proof, checkout release, and owner approval remain prerequisites.

## Phase B — implementation

1. Append a new forward migration implementing a privacy-preserving public RPC bridge to verified R92 runtime authority; never replace the admin-only RPC/grants or change money acceptance. Return `authority_version`, `accepting_new_payments`, verified enabled/domain fields, and zero effective readiness while paused; null for unavailable/mismatched authority.
2. Explicit client contract for paused vs unverified, recoverable failure, and free claim. Fail closed for checkout; distinguish safe display copy from transaction authority.
3. React Query/realtime stabilization on PDP and product controls. Keep last valid admin editing draft visible; disable stale writes; invalidate current product/query caches on audited commits; avoid background-fetch unmounting. Subscribe expanded admin product controls to verified `products` and `public_payment_methods` Realtime changes and release the channel on collapse/unmount.
4. Clear UI: product rail selection, "saved for this product", "customer checkout currently paused", preview impact and confirm; Live mode checklist explains verification and why the server refuses activation.

## Phase C — verification

- Synthetic PGlite DB tests for public RPC: anon reachability, privacy, version, direct admin RPC denial, stale mismatch, paused ready=false, eventual provider-approved synthetic state. Never use live credentials.
- Unit/react tests: no stale methods after failure, no draft erasure on background refetch, product change invalidation/acknowledgment, per-domain locking, free products remain free, visible pause vs error.
- Run targeted regression + `tsc --noEmit` + `pre-push-main-guard.cjs` + diff review. Only apply forward migration with explicit exact-source hash and independent read-back.

## Phase D — delivery

- Commit reviewed work; protected fast-forward merge; Lovable code sync and Publish without AI chat; verify deployed source digest and backend RPC version/permissions; public PDP and 7-tab smoke tests, auth UI and no persistent heap growth.
- Do not call checkout live or promise money acceptance until provider evidence is actually verified and a separately reviewed control plane authorizes it.
