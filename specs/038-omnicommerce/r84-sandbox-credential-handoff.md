# R84 payment onboarding and product-control recovery

> Scope: owner annotations C1-C8 and existing A1-A9/B1-B5; Spec 028 T020-T024/T107 and Spec 038 T085-T092.
> Preserve existing design tokens, routes, ACLs, authority gates, historic payments and all stored credentials.

## Evidence and decisions

- R83 migration 20261127112000 is installed; both status/save RPCs exist, two eligible admins, zero Sandbox Vault slots, three Live slots. No full revision/readiness v2 yet.
- Lovable plan-mode diagnostic reports configured names HITPAY_API_KEY, HITPAY_SALT, HITPAY_SANDBOX_WEBHOOK_SALT and HITPAY_MODE, not runtime values. Existing server returns false if any Sandbox/shared secret exists. A complete, unambiguous existing pair may be copied exactly into empty canonical Vault slots only by an explicit authorized administrator action; never silently shadow, delete or rotate an environment secret. Partial/conflicting pairs fail closed. Existing endpoint-specific salts stay intact. No provider readiness or Live activation is implied.
- T107: paid product rail controls discoverable without expanding unrelated details; free product shows Free claim and no paid toggles. Actual authority still required. No guessed customer payment availability.

## Tasks

- [x] Add server/contract regression tests for initial setup reasons, exact coherent Sandbox pair adoption, explicit phrase, partial/ambiguous/shared-live conflicts, no client values, denial/error, atomic no-overwrite RPC. Red first.
- [x] Implement nonsecret access status and explicit adoption using existing admin-authenticated setup RPC. Require explicit Sandbox mode for shared aliases; reject mixed/inconsistent API pairs and live-env collisions; preserve effective standby salt and do not touch event salts. No new database migration or automatic credential transfer.
- [x] UI: explicit reason and retry, initial setup poll on focus/reconnect and while open, typed confirmation and one-click secure copy only when eligible. No credential values returned to UI. All Live/general controls remain guarded.
- [x] Product controls: move existing mobile product rail component outside unrelated expansion; show free-claim only from verified product rail snapshot (price alone is not checkout authority); hide paid switches for free products; stale/failed query cannot mutate. Poll open product control, preserve revision confirmation and readback.
- [ ] Run targeted red/green, SQL fixture and existing payment/query regression tests; typecheck/protected guard on exact SHA; independent review, merge and publish only when cleared; verify exact source digest and authenticated actor if available.
- [ ] Full recovery remains separately gated: reviewed numbered prerequisite/authority/checkout/membership migrations, issuer, actual Sandbox provider and webhook acceptance; restore full controls only after authority and real acceptance; wider Store/wishlist/inventory and old annotations open. No Live activation or additional prod migration under this source-only patch.

## Failure cases

Missing/malformed DB RPC, denied actor, partial legacy env, mixed mode aliases, mismatched explicit/shared pair, collision with configured live env, concurrent Vault insertion, uncertain save, tab reconnect, stale product revision, free product, provider unavailable, auth scope change, failure after query refresh. Do not claim production completion without evidence.

## Source evidence

- Production readback confirms R83 installed history/RPCs, two eligible admins, zero Sandbox slots, three Live slots; main prior runtime c0044c394. Lovable plan-only diagnostic wrote .lovable/plan.md at 6f51e14af; no runtime changes in that commit. Configured secret names confirmed; actual runtime values not verified. Do not remove aliases.
- R84 incident issue #186 comment 7220675264 preserves all eight new annotations. Fresh last-24h log count 53 (24 configuration, 15 store payment authority, 4 wishlist, 4 membership payment authority, 1 customer-store payment authority, 5 other); 5 last-hour occurrences. MCP still resource_binding_required.
- Red: 6 failing cases (missing access/adoption contract and free-rail rendering). UI red: 4 expected failures. Green: 49/49 across 9 focused suites including existing SQL fixture, route-isolation, payment/product rail policy and credential UI; scoped ESLint clean. Actual runtime adoption remains an explicit owner action, not executed by these tests. Product control moved into primary mobile card, free paid toggles hidden after authoritative read. Polling while visible; no promise of instantaneous or offline synchronization.
- Remaining: exact full protected guard, independent review, merge/publish/live fingerprint, authenticated actor/provider acceptance. Full authority cutover and all other migration/Live gates remain open. No production DB write, credential copy, mode change, customer charge or unrelated configuration action in R84.
