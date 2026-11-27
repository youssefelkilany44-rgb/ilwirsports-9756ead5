# Counted inventory command release contract

`D04-store_set_inventory` exposes a named counted-stock command through the established physical-variant inventory adjustment authority. It sets global on-hand stock for one existing variant. It does not create a warehouse balance, incoming purchase order, stock transfer or movement ledger. The existing admin stock editor already exposes the same counted quantity.

## Authority and confirmation

The service accepts only the trusted internal command names `store_adjust_inventory` and `store_set_inventory`; the existing name remains the default for all older callers. The runtime allowlist is additional to the type. Browser/SDK inputs have no actor or command selector. Both named tools use the same strict request/result schemas and the same authenticated staff role check.

Previews read the real product/variant identity, row version, stock and held quantity without writing. The signed confirmation binds the exact actor, variant, snapshot, target and reason, plus the trusted command name. An approval cannot move between tools or actors. The nonce-derived operation key includes the trusted name. Confirmation invokes the unchanged `store_confirm_inventory_adjustment_v1` authority, which owns the durable operation receipt and the stock/audit transaction. The target cannot consume held stock, and stale snapshots fail closed. Receipt values are checked against the approved effect before reporting success.

Confirmation expiry remains the existing fifteen-minute limit and is checked before the SQL call. Exact retry is supported while the token is valid. After expiry, inspect existing manual adjustment history and reconcile the uncertain result before seeking fresh approval; this package does not add expired-token receipt recovery. History remains bounded UUID keyset pagination and is explicitly manual-adjustments-only, not chronological proof of every stock movement.

## Registration and audience

The actual index handler array, explicit legacy policy and Agent02 domain module must all include the new tool exactly once. Allowed roles are store manager, admin and super admin; customer and host are denied. Domain metadata is financial risk, signed one-use confirmation and operation-key idempotency. Regenerate and inspect SDK manifest/inventory identity. A module export alone is insufficient registration.

The handler passes the verified staff actor and literal trusted command to the service. The actual SDK constructs objects from raw input shapes and strips unknown fields; no arbitrary-field-denial claim is made at that layer. Transport tests must prove actor/tool/key hints cannot alter the verified service call. Supported malformed fields and incomplete confirmations remain refused. Fresh `requireStaff` authorization after transport scope resolution is preserved.

## Database and rollout

No SQL migration is changed by this package. The existing migration `supabase/migrations/20261124182000_omnicommerce_inventory_adjustment_v1.sql` supplies the snapshot/confirmation authority and must already be installed with its reviewed ACLs before deployed acceptance. Agent05 owns target catalog comparison, migration dependencies, main promotion and Lovable release. Do not infer production installation or concurrency success from source or mocked services.

Required checks cover original and new service behavior, actual HMAC command/actor/snapshot binding, held-stock protection, identical retry keys, untrusted receipts, direct handler guard/error handling, actual SDK role filtering and fresh authorization, full registry/manifest parity, scoped lint, independent final applied review and the unchanged protected full guard under the exclusive lease. The SDK suite mocks only role/HTTP and inventory-service boundaries and does not claim stock mutation or native concurrency. The SQL bytes must remain unchanged. Existing native evidence remains separate.

Live acceptance requires approved sandbox/QA staff identities and a disposable test variant: preview is mutation-free; the exact confirmed count and audit receipt commit once; retry reuses the receipt; changed reservation/version and below-held targets refuse; customer/host cannot list or invoke the command; older adjustment UI and command continue to work. Do not adjust real saleable stock solely to test this release. Location/supplier/procurement/receiving requirements remain open, and no real charges, customer campaign or financial activation is included.
