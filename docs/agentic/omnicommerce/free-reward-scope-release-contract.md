# Free reward product and collection scope release contract

This is the Agent02 R5-05 implementation package. The SQL is a forward candidate, not a migration receipt. Agent05 owns migration version allocation, production preflight and application, main promotion, and the existing Lovable project's publication. No policy was enabled and no cost approval, customer charge, campaign, or production write was performed by this package.

## Behavior and authority

The existing reward policy now accepts explicitly selected existing paid products and collections. Their union is resolved completely, with at most 50 distinct variants. The resolver rejects overflow instead of silently truncating. It returns real identity, status, price and currency for review, and a null cost for every target. Selling price never supplies cost. An owner must explicitly approve every numeric cost, including an intentional zero, the margin floor, percentage, expiry, and complete eligibility snapshot.

An approved policy freezes its resolved variant identities and original product/collection provenance. Issuance copies that snapshot to the existing account-bound grant. Later collection membership changes do not expand or narrow an issued grant. Redemption uses issued terms and refuses a scoped variant that has been reparented to a different product. Historical grants retain null provenance; current catalog data is not used to fabricate historical membership.

The SQL configuration RPC is the final authority. It validates the actor's current admin role, exact saved-policy revision, complete target/cost set, catalog revision, signed-request operation key and durable audit receipt. Exact receipt replay precedes fresh catalog validation. Fresh writes take bounded catalog and row locks to fence concurrent inserts, membership changes and role changes. A contention refusal requires a deliberate refreshed review; it is not automatically retried as a different write.

An exact stop action submits the saved approved policy with only `enabled:false`. It preserves all saved scope, costs and evidence bytes and can stop future issuance after collection deletion or membership changes, without approving new costs. Issued grants retain their original terms. Ordinary edits and re-enabling still need fresh validation. An existing scoped policy cannot silently fall back to the legacy variant-only mode.

The UI, authenticated server functions and MCP tools use the same service and schemas. The new `admin_resolve_free_product_reward_scope` tool is registered in the actual MCP tool array and both policy/module inventories, restricted to `admin` and `super_admin`, with read-only, non-destructive and idempotent metadata. No caller-supplied actor is accepted. Store-manager catalog access does not confer access to private reward policy costs.

## Confirmation and uncertain outcomes

Preview signs the exact source product, policy revision, terms, costs and full scope. Confirmation sends the same approved request to SQL without first substituting a newer scope. A lost response retains that exact token and request, and prevents a second independent approval.

After token expiry, only read-only receipt recovery is permitted. The service rechecks the signature envelope and exact fingerprint, derives the original nonce-bound operation key, and verifies actor, source, action, entity, full original request, approving actor and approved policy in the durable audit row. An expired request cannot call either configuration or scope-resolution RPCs.

Recovered receipt and current saved state are separate facts. Read-back is classified as verified, superseded or unavailable. If an earlier write was uncertain, an absent or unreadable receipt remains uncertain: an in-flight transaction may still commit. The editor does not turn that absence into fresh mutation authority. Product identity keys the editor so drafts and tokens cannot move to another product.

## Paired database prerequisites and rollout

Apply in this order, using uniquely reserved forward versions and the exact reviewed bytes:

1. Existing welcome/claim integrity prerequisites and `free-reward-core-candidate.sql`.
2. `free-reward-issued-terms-candidate.sql`.
3. `free-reward-scope-candidate.sql`.

The canonical claim/reward event extension is a separate package with an additional Agent04 consumer compatibility gate. This scope package does not activate that producer or any customer journey.

The scope migration adds nullable policy `scope` and grant `issued_scope`; it does not backfill historical grants. It extends the existing configuration, issuance, immutable-term guard and quote functions, adds private shape/role/snapshot helpers and a service-only resolver, and preserves the existing welcome reservation and finalizers. The shopper quote response shape and private cost boundary are unchanged.

DDL uses a 5-second lock timeout and 30-second statement timeout. Mutation functions retain bounded lock behavior. The two new shape CHECK constraints are created NOT VALID to avoid a historical scan during DDL, while immediately enforcing new writes. Agent05 must inspect existing values and separately validate those constraints under an approved operational window. No destructive rollback, broad privilege grant or trigger disabling is an accepted recovery method.

The old strict select-all policy reader cannot parse a new scope column. Deploy the compatible reader before adding that column, or use an explicitly coordinated application/database cutover. The scope editor and resolver cannot be accepted until the matching SQL is installed. Missing/malformed RPC results fail closed, and do not imply approval or an empty eligible set. Keep all unapproved reward policies disabled. Generated database declarations should be refreshed through the normal schema workflow after the final migration sequence is accepted.

Before production application, Agent05 verifies target identity, predecessor definitions and grants, reserved version/history uniqueness, exact SQL checksums, current locks and transaction age, and a concrete forward recovery plan. Rehearse the exact assembled migration chain in native PostgreSQL; then verify definitions, ACLs, constraints, immutable triggers and same-transaction migration history on the target. Preserve legacy omitted-scope signed receipts and padded evidence bytes.

## Frozen native pins and executed evidence

| Artifact | SHA-256 |
| --- | --- |
| Core candidate prerequisite | `09ac8a23f824a97f0240814f2854a9352e71eced31bb428a5c899463ef8323c0` |
| Immutable issued-terms candidate prerequisite | `17d87c27c95291482ad73364ded74ccaecdd85dc73d6e2ae874912d6ac62e6b1` |
| Scope candidate SQL | `15f45d101b6f28a898aa97596a468ef09bbd8368e210684a15ad3a9a44717669` |
| Scope native additions | `e72d4c90f670218700b3e8b73a6479dec29de1ec2329a870b4261d7a9ff64f82` |
| Combined native harness | `08b15ed30047b9dc8cebb443d40679052ecdb3cd263169026bc2c8f8735dc67a` |

`bash scripts/test-omnicommerce-free-reward-native-pg.sh` passed **40/40 groups**, exit 0, on PostgreSQL 18.6 at 2026-11-25T01:02:36.244Z. This consists of the previous 25 groups plus 15 scope groups; it is not 65 distinct checks. The disposable fixture uses the real collection enum and delete behavior, separate database sessions, observed lock contention and bounded barriers. It covers complete and overlapping scope, overflow, complete cost sets, historical provenance, issuance, immutable terms, policy/collection changes, collection deletion, exact replay, role/catalog races, and unchanged payment/refund reservation behavior.

The first applied TypeScript/UI regression run passed **159/159 tests in 15 suites**, exit 0, at 2026-11-25T01:10:18.491Z. This includes real Happy DOM editor/service/HMAC recovery, schema and adapter failures, quote regressions, full MCP registry/manifest parity and SDK transport. Initial scoped lint found only formatting additions in three new tests; its failed receipt is retained. Final formatting corrections, role-scoped SDK tests, final independent review, full guard and remote SHA are recorded separately in the pinned release handoff. These source checks are not production browser acceptance.

## Required live acceptance

Use approved QA identities and sandbox flows after Agent05 verifies the exact imported and served release:

1. An admin resolves an overlapping product/collection selection. The complete count and real labels match the database; a new cost is blank, explicit zero remains zero, and incomplete or over-limit scope cannot be approved.
2. A customer, host and store manager cannot list or call the private reward resolver/read/write tools. Admin/super-admin can use the real role-scoped MCP transport.
3. Change collection membership between preview and confirmation. A stale approval is refused; the draft remains available for deliberate refresh. A successfully committed request can still replay its original receipt after later catalog changes.
4. Approve a sandbox policy with owner-approved costs. A qualifying account claim produces its actual immutable grant. A guest, replay, already-rewarded account or ineligible prior purchaser does not receive an invented second grant.
5. Change or stop future policy issuance and move/delete a selected collection. Existing grants retain their issued discount, expiry and eligible variants. Reparenting a scoped variant does not transfer eligibility to the new product.
6. Simulate a lost response, retry the same request, then recover an existing receipt after expiry. Confirm no extra configuration RPC runs after expiry and no second approval becomes available while an earlier result remains uncertain.
7. Verify sandbox quote, shared welcome reservation, expiry/release, successful finalization, failed payment and refund behavior with exact receipts. Do not infer real-money activation or provider settlement from a quote or HTTP success.

R5-05 remains open until its remaining receipt/success-screen/journey integration and required deployed acceptance are evidenced. This document does not mark any broader Spec038 obligation complete.
