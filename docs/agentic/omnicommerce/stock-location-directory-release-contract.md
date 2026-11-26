# Stock-location directory release contract v1

## Scope and evidence status

This is the partial D04 foundation for `store_list_locations` and `store_manage_stock_locations`: staff-managed **location metadata only**. The candidate creates `public.store_stock_locations` and `public.store_stock_location_operations`. It does not redefine inventory, reservations, availability, manual-adjustment history, transfers, procurement or receiving.

Canonical requirement evidence comes from the read-only Agent05 requirements ledger and the saved D04 extraction. At that observation, the location/supplier/purchase-order/receiving entries were `NOT_STARTED`, with broad inventory mappings explicitly qualified as source-inventory-only. The actual inspected inventory read contract says `global_variant_inventory`; adjustment history says `manual_adjustments_only`. A manual count reason named `received` is not a purchase-order receiving authority.

The proposal author has not applied SQL or run native/project tests. Local Bash and embedded-Python syntax inspection is the only author-side execution validation. Root reported that the existing committed release remained preserved when remote reads timed out; that coordination fact does not establish a deployed schema or permission state. Do not update migration, deployment or live-acceptance stages from this proposal.

## Existing authority and prerequisites

The target review must confirm the installed `public.user_roles` identity/role schema, `public.app_role` enum, actual `public.has_role(uuid, public.app_role)` and `auth.role()`. The source helper migration is `supabase/migrations/20261017090000_has_role_admin_superset.sql`; it gives `super_admin` the admin superset behavior while preserving exact scoped-role semantics.

The new SQL calls the existing helper. It does not replace it, change role grants or reinterpret customer/host roles. The three admitted staff roles are `admin`, `super_admin` and `store_manager`. The trusted service supplies the actor from verified identity; no public actor or operation-key selector is supported. TypeScript uses the actual staff guard and MCP uses real `requireStaff`.

A trusted migration owner installs the forward transaction. The proposal requires UTF-8 and uses explicit `postgres` ownership. `CREATE TABLE` / `CREATE FUNCTION` deliberately fail on name collisions; do not change them to permissive replacement without reviewing an existing target definition and data. No historical rows are migrated, inferred or deleted.

Both tables revoke all direct privileges from PUBLIC, `anon`, `authenticated` and `service_role`, including reads, DML and truncation. RLS is enabled with no API policies. Only the three public RPCs are executable by `service_role`; all internal helper functions remain private. Every exposed function is SECURITY DEFINER with an empty search path and schema-qualified application references.

Explicitly add both table names to the application's protected store and forbidden generic-write sets in `src/lib/mcp/tools/_store-catalog-guard.ts`. Its current default-deny allowlist already excludes new tables, but explicit protection must survive future allowlist changes. Preserve the existing categories and test generic insert/update/delete refusal.

## Transaction and immutable receipt rules

The application remains the cryptographic boundary. It verifies the existing HMAC token against actor, fixed tool `store_manage_stock_locations`, exact target and canonical request fingerprint. It derives the private operation key from the fixed tool, actor and verified nonce. SQL neither has the HMAC secret nor accepts an arbitrary browser identity.

The mutation lock order is:

1. Validate service/staff authority and the strict request/key.
2. Acquire the transaction advisory lock for the operation key.
3. Lock all currently qualifying actor-role rows in deterministic UUID order using `FOR SHARE NOWAIT`; refuse if no qualifying row was actually locked; recheck actual staff authority.
4. Read the immutable receipt for this key. Equal actor and full request return the original receipt before fresh CAS/no-op checks.
5. For a fresh create, insert with a globally unique immutable code. For a fresh edit or activation change, lock the row and compare the entire approved snapshot.
6. Write the metadata and insert its operation receipt in the same transaction.

The transaction retains authority locks until its enclosing transaction ends. An in-progress role deletion/update makes a new confirmation refuse; a role revoker must wait behind an already-authorized operation. A role removed while the command waits for its key cannot supply authority through a later unlocked read.

`store_stock_location_operations` has a unique 64-lowercase-hex operation key and independent UPDATE/DELETE/TRUNCATE guards. Actor identity is stored as historical UUID data without a cascading account FK; later account deletion must not erase the operation record. Location references use `ON DELETE RESTRICT`. No delete RPC exists.

Create replay returns the original generated location ID. Edit/deactivate/reactivate replay returns its original before/after states, even if later operations changed the row. It never presents an old receipt as a fresh current read. A changed actor or request under an existing key is an idempotency conflict. Fresh no-ops have no receipt and do not consume a key. Receipt failure or outer transaction rollback must undo the metadata change and key consumption.

The private receipts are the mutation authority for this package. Shared `store_audit_log` permits broader legacy callers, so this proposal does not reserve a shared action through a SECURITY DEFINER `current_user` check or a caller-settable flag. It writes no shared audit copy. No canonical event is added; event/consumer compatibility and delivery obligations would need their own reviewed contract.

## Exact data and response contract

Use the paired wire contract without transformations between preview and confirm. Codes are immutable lowercase ASCII strings of 1–32 characters. Names preserve case and normalization form and use 1–120 Unicode code points, not UTF-16 code units; exact control and boundary-whitespace rules are specified there. Reject isolated UTF-16 surrogates before signing. Versions are positive decimal bigint strings with no leading zero and never pass through a JavaScript Number.

All DTO and JSON request UUIDs are canonical lowercase. SQL UUID-typed parameters naturally canonicalize during casting; that is not evidence that SQL rejected an uppercase spelling. UTC timestamps remain exact opaque snapshot strings. Receipt `recorded_at` is database operation time, not an asserted COMMIT timestamp.

List results explicitly say `coverage:"location_directory_only"`. Pagination is UUID keyset order with `complete` and `next_cursor`, not chronology and not a frozen multi-page database snapshot. A successfully verified empty result differs from an unavailable RPC, parse failure or access refusal.

The confirm response is either a fresh operation (`changed:true`, `already_applied:false`) or an exact replay (`changed:false`, `already_applied:true`). The service validates the whole receipt, original actor/key/request, source identities, timestamp relations and exact transition. It does not read current metadata before confirmation or invent a read-back success field.

Only the wire's exact known SQL message plus its expected SQLSTATE establishes refusal for the current database attempt. Provider throws, substring matches, wrong states, corrupt/malformed receipts and unknown errors remain unverified. A later known refusal does not resolve an earlier unknown outcome. HMAC rejection proves only that the current call did not reach SQL. The UI must preserve any earlier uncertainty and support exact retry while the original token is valid; this package introduces no expired-token recovery endpoint.

## Native acceptance matrix

The paired disposable harness contains 34 named groups. Its expected final line is exactly:

```text
NATIVE STOCK LOCATIONS: 34 groups passed
```

| Groups | Required native observations |
|---|---|
| 1–4 | Missing real helper fails atomically; actual catalog ACL/RLS/ownership and empty search paths; verified empty/missing reads; customer/host/API-role refusals; all three staff roles with the actual `has_role` migration. |
| 5–14 | Original create ID replay; Unicode/code/request/key rules; complete-snapshot CAS; activation lifecycle; no-op key reuse; bigint boundary; inactive code reservation; historical replay and actor/request conflicts. |
| 15–18 | Direct table/helper access denied even to service credentials; immutable receipts; immutable location identity/version; a permitted legacy audit insert cannot forge a private receipt or consume its key. |
| 19–23 | Fixture-only receipt-insert failure rolls back create/edit/version/key; outer rollback; corrupt historical receipt fails closed; complete bounded UUID traversal; caller timezone cannot change approved UTC snapshot strings. |
| 24–30 | Observed same-key, different-payload, unique-code and row-CAS waits; exact one-winner state and receipt deltas; same-key edit replay; leader rollback releases key/code for a fresh waiter. |
| 31–33 | Both uncommitted role DELETE and UPDATE cause NOWAIT refusal; retained role SHARE locks block a revoker through commit; role removal during advisory-key wait prevents mutation. |
| 34 | Existing global product/variant stock/reservations, orders/items, legacy audit and actual helper definition equal their pre-candidate fingerprints. |

The harness creates an isolated UTF-8 database over a local Unix socket. It reads and uses existing non-superuser API roles without creating or altering cluster roles. All identity/catalog/order data are dynamic fixtures inside that database; no secrets or production IDs are required. The actual role-helper source file is read, never modified. The only non-QA-database query is the bounded local maintenance-database role preflight.

From the preserved proposal directory, verify artifact integrity and Bash syntax with:

```bash
sha256sum --check MANIFEST.sha256
bash -n scripts/test-omnicommerce-stock-location-native-pg.sh
```

After the integration owner has copied and pinned the reviewed files in the lane, run native acceptance in the already-approved local QA PostgreSQL environment:

```bash
ILWIR_STOCK_LOCATION_SOURCE_ROOT=/mnt/d/app/ilwir-omnicommerce-02 \
ILWIR_STOCK_LOCATION_SQL=/mnt/d/app/ilwir-omnicommerce-02/docs/agentic/omnicommerce/stock-location-directory-candidate.sql \
  bash /mnt/d/app/ilwir-omnicommerce-02/scripts/test-omnicommerce-stock-location-native-pg.sh
```

This command is a handoff, not an executed result. It requires an existing local OS/database authentication arrangement for `postgres` and the three API roles. Do not alter authentication, create cluster roles or use an application connection string to make it run. Retain complete stdout/stderr and the real exit status, including when a wrapper records the log. A different socket may be selected only through the explicit absolute Unix-directory setting `ILWIR_STOCK_LOCATION_PG_SOCKET`.

The database is removed only if this process successfully created it. EXIT cleanup stops the harness's own live background jobs and drops its own disposable database. SQL timeouts and finite polling deadlines bound the barriers. The tests observe specific blocking relationships before release; fixed delays do not stand in for contention.

Negative cases compare the full private and global fixture state. Races compare the full projected row/receipt state against exactly one winning original receipt, with unchanged global fingerprints. Fixture-only corrupt/max-version/receipt-failure setup is labeled and does not replace the candidate RPC, actual role helper or ACL to make assertions pass.

This is not a full application-schema rehearsal. The harness models the relevant existing table/identity shapes and loads the real role helper; existing checkout/reservation/refund RPCs are not reinstalled or retested here. It proves this package's bounded noninterference against those fixtures. The actual target catalog and integration chain still require owner review.

## Application and transport acceptance

The root-owned integration must also establish:

- Strict direct contract/function parsing, scalar/code-point behavior, BigInt bounds, exact HMAC vectors and unchanged signed bytes.
- Actual verified actor propagation, fixed trusted tool identity and user/account override isolation through the installed SDK/OAuth/default-principal path.
- Visibility/invocation for admin, super_admin and store_manager; customer, host and unauthenticated refusal.
- Truthful SDK normalization: unknown raw-shape fields may be stripped, but cannot select an actor, operation key or different trusted command.
- Original receipt validation, same-token lost-response retry, malformed/provider failure handling, and no current-state read before confirm.
- Generic-admin guard refusal for both tables.
- UI distinction among preview, current-attempt refusal, earlier unknown outcome, fresh historical receipt, replay and unavailable current directory; pagination and inactive metadata without inventory-allocation claims.

Mocked provider/service results establish these application boundaries, not native SQL concurrency or ACL behavior.

## Cutover and remaining work

Preserve the existing committed package and keep this proposal unapplied while target access or runtime evidence is missing. After source access returns, verify intended new paths and target schema collisions, inspect actual dependencies/ACLs, pin the integrated bytes, complete native and focused application/SDK acceptance, and obtain independent review against that pin.

Before exposing the tools, the migration owner must install the reviewed forward SQL and verify the resulting function/table ACLs on the actual target. Apply the protected-table guard and matching service/MCP/UI/registry contracts together. A missing migration must surface as unavailable; do not return an empty directory or simulated success.

A source merge, local native run, migration application, deployment and live acceptance are different evidence stages. Record each separately with exact candidate/input hashes, timestamps, exit codes and readback evidence. Keep failed validation attempts. If reverting application exposure is necessary, disable the new entry points and preserve issued operation receipts; do not truncate or delete recorded history as a rollback shortcut.

L148, location quantities/balances, immutable stock-movement coverage, transfers, suppliers, purchase orders and actual receiving remain open. Future location-stock work must define allocation and reconciliation against the existing global inventory authority before introducing any new quantity ledger.
