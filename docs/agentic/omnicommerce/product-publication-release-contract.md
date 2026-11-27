# Product publication authority — release contract

## Scope and source ownership

Agent02 owns the commerce semantics in this package. Agent05 assigns the forward migration version, reconciles the integrated candidate, applies production SQL, promotes main and publishes the existing Lovable project. Agent01 reviews the explicit MCP registrations and role metadata; Agent03 owns shared visual design; Agent04 owns downstream canonical-event consumers.

The publication package is a source candidate for the existing catalog and R5-10 obligations. It does not close the broader commerce program, the added R10 requirements, or live acceptance. Preserve the original master identities, later owner additions, and the existing reward/order-note/customer-note commits.

## Behavior

Every manual product publication uses `previewProductPublication` followed by `publishProduct` in `src/lib/store/product-authority.server.ts`. A general product edit, creation confirmation, plan hash, or `confirm: true` boolean does not authorize publication. The existing signing helper binds the verified actor, product, publication intent, product revision, media/source revision, payment-configuration revision and expiry.

The snapshot includes the product and its variants, packages, images and digital assets in one SQL statement. Paid publication requires an effective method after applying the global switch, configured provider, domain permission and saved product preference. Free products do not require a gateway and must have zero-priced children. Archived products and revision drafts cannot directly publish. Existing catalog, apparel, identifier, image, description, asset and video-poster checks remain.

| Surface | Resulting contract |
| --- | --- |
| Admin editor | Saves fields and media first; stages FAQ/pillars privately; then offers a separate saved-state publication review. Existing visibility is not overwritten by a stale edit. |
| Direct MCP publication | Returns a persisted-state preview and signed token; confirmation echoes that token. Field patches have a separate signing scope and never publish. |
| Advanced product creation | Returns an inactive saved draft. A requested publication produces a fresh preview after variants and rails are saved. |
| Bulk activation | Bounded to ten distinct products, with one signed approval and result per product. Mixed activation/field-edit commands and legacy plan-hash activation are refused. |
| Ask staff action | Uses the same authority and exact token. If the chat client cannot render the structured confirmation, it provides the admin link. No complete chat confirmation UX is claimed. |
| Scheduler | Uses the same current readiness and transactional proof; the SQL requires a genuinely due schedule for actorless publication. |

A commit receipt and current public state are separate facts. Responses include `audit_id`, `replayed`, `changed`, `committed_changed`, `committed_published` and `read_back` (`verified`, `superseded`, or `unavailable`). Only verified public state closes the editor as successfully published. An uncertain network result retains its original operation token; a first definite busy/stale/expired/readiness refusal permits an explicit new review. A later refusal cannot erase an earlier uncertain request.

## SQL candidate and dependencies

Candidate: `docs/agentic/omnicommerce/publication-rail-gate-candidate.sql`.

SHA-256: `f1aa0e66cbfb92ee4357d6db9bfd568c5a85e44e64e455f1bf6cd453f034df4b`.

Do not assign or reuse a historical migration number in the lane. Agent05 must reserve a unique forward version against repository and target history and record its deployed bytes.

Required existing objects and contracts:

- `admin_product_rail_snapshot_v1(uuid)` and the payment-configuration revision authority.
- The existing two-argument `publish_product_atomic(uuid,uuid)` implementation, audit receipt support including `store_audit_log.omni_product_request`, and `mcp_confirm_token_uses`.
- The real canonical producer, integrated as `20261124223200`, with transaction-bound `store_omni_events_v1` product events.
- Immediate, nondeferrable foreign keys from product variants, packages, images and digital assets to products.
- Existing staff role semantics and the configuration/media write authorities.

The candidate adds service-only `admin_product_publication_snapshot_v1(uuid)` and the eight-argument overload `publish_product_atomic(uuid,uuid,text,text,text,jsonb,text,jsonb)`. It revokes PUBLIC, anonymous, authenticated and service-role access to the old unfenced two-argument entry point. The definer-owned fenced wrapper still calls that implementation internally. Do not restore the old public grants as a rollback shortcut.

### Target preflight — Agent05

Verify actual target definitions, not just migration filenames. Read the function definitions and owners, audit/nonce columns, canonical producer and child foreign keys. In particular, confirm that the wrapper owner can call the original implementation, that child constraints are immediate, and that all caller paths can transition together. Check waiting locks and long-running or idle transactions before the bounded migration.

Useful read-only catalog checks include:

```sql
SELECT to_regprocedure('public.admin_product_rail_snapshot_v1(uuid)'),
       to_regprocedure('public.publish_product_atomic(uuid,uuid)'),
       to_regclass('public.mcp_confirm_token_uses'),
       to_regclass('public.store_omni_events_v1');

SELECT c.conrelid::regclass AS child, c.condeferrable, c.condeferred,
       pg_get_constraintdef(c.oid) AS definition
FROM pg_constraint c
WHERE c.contype = 'f' AND c.confrelid = 'public.products'::regclass
  AND c.conrelid IN ('public.product_variants'::regclass,
                    'public.product_packages'::regclass,
                    'public.product_images'::regclass,
                    'public.product_digital_assets'::regclass);
```

After application, verify that only service_role can execute the snapshot and eight-argument function, and that service_role, authenticated and anon cannot execute the two-argument function. Inspect the empty search paths, function ownership and deployed checksum. These are release checks; this lane has not applied production SQL.

## Transaction and recovery

The function requires READ COMMITTED. It locks the actor's current eligible role rows, serializes the operation key, checks an exact existing receipt, and fences configuration, product and media state before consuming the one-use nonce. It compares all three revisions and rechecks expiry and effective rail rules. Child-row locks protect existing rows; the parent lock plus immediate foreign keys fences new child insertions. NOWAIT refusals avoid waiting cycles with legacy child-first writers.

Visibility, nonce use, the operation audit and a genuine `product.published` event for the same product/current transaction commit together. A missing canonical producer or receipt-insert failure rolls the transaction back. Exact replay returns the earlier receipt without republishing or repeating legacy effects. No-op publication still has an honest operation receipt.

Plan the migration and caller deployment as one compatibility transition. Old callers lose their unfenced RPC capability; new callers require the added snapshot and overload. Publication must fail closed if either side is unavailable. On a failed deployment, preserve audits and nonce history and repair forward; do not delete receipts, reset catalog visibility, rewrite an applied migration or enable the legacy bypass. An unchanged operation can be retried through its original token when its result is uncertain.

## Verification and acceptance

The exact candidate above passed 23 native PostgreSQL 18.6 groups using independent sessions, explicit barriers and observed lock waits. Native harness SHA-256: `f2a503fde41bb16c4103c5f6595327668024aa3604236669b16d848f2e44d89e`.

```sh
bash scripts/test-omnicommerce-publication-rail-native-pg.sh
```

Coverage includes stale product/configuration/media, free and archived records, malformed proof, revoked and in-flight revoked staff roles, exact replay/cross-actor conflicts, no-op receipts, schedule due checks, media locks/insertion fences, duplicate-operation contention, and forced audit/producer failure rollback followed by same-approval retry. The harness uses the real producer candidate, not a success-only trigger.

Focused suites cover authority, admin staging, bulk activation, rails, Ask, advanced creation, exact MCP name-set parity with negative controls, shared role evidence, and real Radix/Happy DOM approval recovery. Final command receipts, source hashes, independent verdict, full TypeScript/guard result and pushed SHA are recorded in the lane's delivery checkpoint; focused tests alone are not release acceptance. Keep pinned dependencies, one Vitest worker, the existing test environments and the exclusive heavy-validation lease. Do not run a local production build.

After Agent05 deploys the compatible release, verify the served release identity and use approved staff/customer identities with release-approved catalog data to exercise preview, explicit confirm, stale state, unavailable rails, free publication, safe retry, withdrawal, and scheduled due publication. Inspect the actual receipt, visibility flags, public product page and transaction event. Check authorization denial before privileged reads. A successful HTTP response or source import is not signed-in feature acceptance.

## Downstream and remaining limits

Agent04 must reconcile the canonical consumer's stale-event rule: legacy SEO metadata effects can append a later `product.updated` event immediately after `product.published`. A publication-only workflow must not be silently discarded merely because that harmless update has a higher aggregate version. Acceptance cases are publish → SEO update → one publication workflow, and publish → withdrawal → no stale public workflow. Preserve genuine withdrawal fences and event deduplication. No consumer or provider flag was activated by this lane.

Canonical event persistence is transactional; this does not make every legacy SEO/notification effect durable. A lost response after a successful database commit does not repeat those effects on replay. A separate acknowledged media attachment is retained during editor retry; a media-insert response lost after the insert still lacks a dedicated attachment receipt. Record these limits in integration acceptance rather than claiming all downstream delivery was proved.
