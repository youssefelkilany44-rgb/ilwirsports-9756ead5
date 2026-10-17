# PIP 08 — Store staff + MCP connector
Pairs with prds-v2/08-store-staff-mcp.md · Version 2.0 · 2026-10-17
Scope: execution-grade future handoff only; this analyst writes documents, not src/migrations/git or live mutations.
Source root: D:/app/ilwirsports2/_codex_work/phase-c-0929/.

## 0. Summary
| Phase | Goal | FRs | Release | Exit criteria | Owner gate |
|---|---|---|---|---|---|
| P0 | Reconcile schemas, roles and owner policy | MCP-FR-01–17 | 021 planning | Exact fields/history paths and approved QA fixtures | MCP-GATE-1/5/6 |
| P1 | Shared authorization, confirmation and durable audit | MCP-FR-12/13/14/15 | 021 | Zero preview writes; one success audit per changed commit | MCP-GATE-3 |
| P2 | Atomic lifecycle, variants and packages | MCP-FR-01/02/07/11 | 021 | All-variant order-history race cannot delete; no partial replacement | MCP-GATE-1/2/3 |
| P3 | Strict content, schedule and media parity | MCP-FR-03–06/10 | 021 | Shared validation/readback, no implicit side effects | MCP-GATE-2/5 |
| P4 | Private signed-upload grant and attachment | MCP-FR-08/09 | 021 | Confirmed grant + bound object + durable version switch | MCP-GATE-3/4/5 |
| P5 | Registry, contract and owner live proof | MCP-FR-01–15 | 021 | Ten gap families pass all positive/negative/retry checks | MCP-GATE-7 |
| P6 | Connector setup and fulfilment follow-up | MCP-FR-16/17 | next: proposed 023-store-operations-connectors | Approved policy/setup scope with real operators | MCP-GATE-6/7 |
- P1 is a hard dependency for every new/changed mutation; do not ship G1–G10 before their shared safety boundary.

## 1. Preconditions & assumptions
- Read PRD 08 source and contradiction register; do not treat the brief's tool count as a current registry measurement.
- Confirm current staff helper behavior and deployed SQL separately; PRD 10 owns broader admin inheritance.
- Inspect all order creation and variant creation paths before choosing delete locking; product-row locking alone may not serialize child insertion.
- Inspect admin deleteProduct/restoreProduct source before reuse; a familiar function name does not prove atomicity.
- Preserve rule: any order line, including cancelled/refunded/sandbox history, prevents product hard delete.
- Do not rely on capped REST variant IDs; determine all historical/legacy associations through actual DB schema/catalog evidence.
- Confirm audit rows survive product deletion and identify existing trigger/RPC audit paths before removing any wrapper audit.
- Existing _admin-audit.ts throwing does not make a preceding independent domain mutation atomic; design transaction ownership explicitly.
- Admin updateOrderStatus input remains a string, but current core enforces checkOrderTransition and CAS at src/lib/admin.functions.ts:2450–2476; preserve this working boundary rather than treating ORL:167 as a current missing state machine.
- Grant creation is a side effect even without bytes; preview must not call storage signing, fetch/rehost or upload SDKs.
- Verify official signed-upload provider semantics before promising expiry/revocation; PRD [4] extraction failed.
- Use owner-approved private QA draft products only; do not publish/hard-delete existing real products to demonstrate a test.
- QA_ADMIN/QA_ADMIN2 are admin fixtures, not automatically proof of super_admin or store_manager-only permissions.
- QA_FREE/QA_FREE2/QA_FREE3 cover denied caller, wrong ownership and stale-preview checks; QA_PLUS remains a non-staff caller.
- Pro-specific evidence remains BLOCKED; never elevate a member to create missing QA proof without owner approval.
- Proposed new files/RPC names below are handoff proposals, not claims they exist today.

## 2. Phases
### Phase P0 — Policy and source reconciliation
- Goal: bind existing authority/importer/schema to G1–G10 without changing product policy; all FRs; 021.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 08-00 | Inventory tool contracts and audit owners | src/lib/mcp/index.ts; src/lib/mcp/tools/_admin-audit.ts; src/lib/store/product-authority.server.ts | Enumerate actual tools, defaults, writes and duplicate audits; distinguish telemetry from domain audit | src/test/mcp-store-inventory-021.test.ts; `npx vitest run src/test/mcp-store-inventory-021.test.ts` | search-first; agent-mcp-builder |
| 08-01 | Reconcile admin parity and history links | src/lib/admin.functions.ts; src/lib/store-product-schema.ts; src/integrations/supabase/types.ts | Read delete/restore, customer inputs, media and packages; verify DB constraints and legacy order links | src/test/mcp-store-parity-inventory.test.ts; `npx vitest run src/test/mcp-store-parity-inventory.test.ts` | postgres-patterns; security-review |
- Data/migration notes: read-only inventory; no production catalog query credentials printed or copied.
- Exit: field allowlist, history association inventory and current mutation/audit ownership reviewed by owner.
- Exit: clarify ORL:167 against current store_update_order_status enum and shared state machine before proposing policy change.
- Rollback: none; no domain mutations performed.
- Risk: collapsing “tool exists” and “safe runtime parity” repeats C16; maintain separate evidence columns.

### Phase P1 — One mutation safety and audit authority
- Goal: current authorization, exact confirmation and durable changed-operation audit; MCP-FR-12–15; 021.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 08-02 | Reuse canonical current staff check | src/lib/staff-guard.server.ts; src/lib/mcp/tools/_staff.ts | Resolve authenticated actor/current role before privileged preview and confirm; preserve scoped role sets | src/test/mcp-store-current-authority.test.ts; `npx vitest run src/test/mcp-store-current-authority.test.ts` | security-review; mcp-server-patterns |
| 08-03 | Bind preview and confirmation | src/lib/store/product-authority.server.ts; src/lib/mcp/tools/store-update-product-draft.ts; src/lib/mcp/tools/store-update-live-product.ts | Default preview; fingerprint actor/product/tool/payload/version/expiry; confirm reauthorizes and revalidates | src/test/mcp-store-confirmation-boundary.test.ts; `npx vitest run src/test/mcp-store-confirmation-boundary.test.ts` | agent-mcp-builder; api-design |
| 08-04 | Establish durable unique operation audit | src/lib/store/product-authority.server.ts; src/lib/mcp/tools/_admin-audit.ts | One transaction-owned mutation result/audit; remove redundant wrappers only after inventory; no-op/retry returns original | src/test/mcp-store-durable-audit.test.ts; `npx vitest run src/test/mcp-store-durable-audit.test.ts` | postgres-patterns; database-migrations |
- Data notes: propose operation-id uniqueness and transactional audit or durable external-effect intent; do not assume store_audit_log alone supplies idempotency.
- Migration is forward-only, idempotent, owner-reviewed/applied, lock_timeout ≤8s; preserve existing SECURITY DEFINER signature/search_path/grants unless separately approved.
- Audit failure test must prove no unaudited success is reported; partial external state is recoverable and explicitly pending/reconciling.
- No-op test compares before/after domain state and success-audit count, not merely returned unchanged=true.
- Denied attempt/read telemetry uses distinct event class; never counted as a mutation success.
- Exit: changed commit creates exactly one success event; lost response replay and identical no-op create zero new success events.
- Exit: altered payload, expired preview, wrong actor and role revoked after preview all deny before side effect.
- Rollback: stop new mutation entry points, retain committed operation/audit records and reconcile pending operations; never delete audit evidence.
- Risk: wrapper and SQL trigger both write audit; inventory and uniqueness assertion must cover actual DB paths.

### Phase P2 — Lifecycle, variants and packages
- Goal: atomic G1/G2/G7/G10 with retained order history; MCP-FR-01/02/07/11; 021.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 08-05 | Restore safely to draft | src/lib/mcp/tools/store-set-product-active.ts; src/lib/product-lifecycle.ts; src/lib/store/product-authority.server.ts | Add restore mode through shared authority; handle slug collisions; atomically clear public flags | src/test/mcp-store-restore-021.test.ts; `npx vitest run src/test/mcp-store-restore-021.test.ts` | react-testing; security-review |
| 08-06 | Add uncapped atomic safe deletion | src/lib/store/product-authority.server.ts; src/lib/admin.functions.ts; src/lib/mcp/tools/store-delete-product.ts (proposed) | One guarded transaction coordinated with order/variant creation checks all history and records durable deletion audit | src/test/mcp-store-delete-concurrency.test.ts; `npx vitest run src/test/mcp-store-delete-concurrency.test.ts` | postgres-patterns; database-migrations |
| 08-07 | Type and atomically replace variants | src/lib/mcp/tools/store-set-variants.ts; src/lib/store/product-authority.server.ts | Strict owned IDs/prices/stock/SKU; explicit clear flag; refuse destructive removal of ordered variants | src/test/mcp-store-variants-021.test.ts; `npx vitest run src/test/mcp-store-variants-021.test.ts` | api-design; postgres-patterns |
| 08-08 | Link/unlink packages consistently | src/lib/store/product-authority.server.ts; src/lib/mcp/tools/store-manage-product-packages.ts (proposed) | Shared package/product checks, coherent requires_package state, atomic changed-operation audit | src/test/mcp-store-packages-021.test.ts; `npx vitest run src/test/mcp-store-packages-021.test.ts` | security-review; testing-api-tester |
- Data notes: candidate safe-delete RPC name `delete_store_product_if_unordered` is proposed; exact migration path assigned only after schema/lock review.
- Use server NOT EXISTS predicates or equivalent uncapped DB joins; never “fetch first 1000 variants then count orders”.
- Historical links include inactive/archived variants and all order statuses; ambiguous incomplete legacy links block deletion pending reconciliation.
- Tests include >1000 variants with ordered last variant and concurrent insert at every interleaving around confirm/delete.
- SQL constraints/transaction isolation and shared locks must prevent an order insert from succeeding against a deleted product; test both winner orders.
- Variant clear preserves order snapshots and references; no cascade deletion of order history or audit.
- Exit: safe delete removes only never-ordered products; ordered/concurrent cases return has_orders and suggest archive.
- Exit: restores remain hidden; package/variant failures leave zero partial domain mutations and zero success audits.
- Rollback: disable new lifecycle mutation entry points; restore only eligible accidental deletion through approved recovery, not fabricated history recreation.
- Risk: external storage cleanup coupled to delete erases paid assets; retain historical files and treat cleanup as separate approved work.

### Phase P3 — Typed content, schedule and media
- Goal: G3/G4/G5/G6/G9 through shared validators; MCP-FR-03–06/10; 021.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 08-09 | Share strict draft/input/capability schema | src/lib/store-product-schema.ts; src/lib/mcp/tools/store-update-product-draft.ts; src/routes/admin.store.products/-product-input-editor.tsx | Explicit allowlist, nested strictness, omitted/null distinction; checkout parity and protected-key rejection | src/test/mcp-store-typed-patch-021.test.ts; `npx vitest run src/test/mcp-store-typed-patch-021.test.ts` | api-design; react-testing |
| 08-10 | Expose schedule and readiness parity | src/lib/store/product-authority.server.ts; src/routes/api/public/hooks/publish-due-products.ts; src/lib/mcp/tools/store-update-product-draft.ts | UTC instants, explicit clears, local preview, same due/manual readiness and owner consent boundaries | src/test/mcp-store-scheduling-021.test.ts; `npx vitest run src/test/mcp-store-scheduling-021.test.ts` | postgres-patterns; testing-api-tester |
| 08-11 | Extend media with confirmed writes | src/lib/mcp/tools/store-manage-product-media.ts; src/lib/store-product-schema.ts; src/lib/store/product-authority.server.ts | Validate HTTPS video/poster/dimensions, ≤72 spin frames and primary media before fetch/upload; no partial reorder | src/test/mcp-store-media-021.test.ts; `npx vitest run src/test/mcp-store-media-021.test.ts` | security-review; agent-mcp-builder |
- Data notes: reuse existing product columns/types; migration only if current catalog proves missing constraints, not because metadata is convenient.
- Preserve existing importer backend and licensed/modest brand assets; imported text cannot authorize publish or suppress validation.
- Cover last-live-image removal, redirect SSRF, unknown nested keys, 73 frames, poster omission and capability contradictions.
- Exit: valid values and null clears round-trip through existing read tools/admin dialog; invalid proposals write nothing.
- Exit: schedule executor cannot bypass readiness; same logical publish retry produces no extra success audit or promotion side effect.
- Rollback: remove newly exposed fields/tools from callable mutations while preserving stored valid data and prior published product truth.
- Risk: productSchema includes is_active/id and loose metadata; do not use an unrestricted partial as the MCP patch allowlist.

### Phase P4 — Confirmed private upload capability
- Goal: G8 grant then attachment, both protected side effects; MCP-FR-08/09; 021.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 08-12 | Add metadata-only preview and confirmed grant issuance | src/lib/store/digital-asset-upload.ts; src/lib/mcp/tools/store-create-digital-upload.ts (proposed); src/lib/store/product-authority.server.ts | Preview returns constraints only; confirm uses durable actor/product/path-bound operation before signing | src/test/mcp-store-upload-grant-021.test.ts; `npx vitest run src/test/mcp-store-upload-grant-021.test.ts` | security-review; mcp-server-patterns |
| 08-13 | Attach verified private object atomically | src/lib/mcp/tools/store-attach-digital-asset.ts; src/lib/store/product-authority.server.ts | Recheck staff/grant/path/type/size; atomic current-version switch and one success audit; no public URL | src/test/mcp-store-upload-attach-021.test.ts; `npx vitest run src/test/mcp-store-upload-attach-021.test.ts` | postgres-patterns; database-migrations |
- Provider documentation section retrieval failed; verify actual SDK/provider grant lifetime before choosing a ≤10min target or owner-approved exception.
- If provider signing cannot be rolled back transactionally, persist a unique issuance intent, reconcile outcome, and never return an untracked usable grant.
- Retry returns same logical grant/outcome if valid; expired grant requires new explicit review/confirmation, not silent capability minting.
- Ordinary audit stores grant ID/path/constraints/expiry, never the signed token/URL; protect any retrievable secret in a suitable private store.
- Existing URL-fetch upload also mutates; put its fetch/upload behind confirmation rather than exempting old tools.
- Data/migration notes: forward-only grant/idempotency/asset uniqueness proposal; owner applies, lock_timeout ≤8s; abandoned object retention needs owner approval.
- Exit: no signing SDK/network/storage calls during preview or denied tests; confirmed grant and confirmed attach each have one durable changed-operation record.
- Exit: wrong product/path, expired grant, MIME mismatch, concurrent attachment and lost response are safe and recoverable.
- Rollback: disable issuance/attachment entry points; already-issued bearer capability may remain valid until verified expiry, so report limitation honestly.
- Risk: assuming immediate revocation that provider does not support; gate promises on verified API behavior.

### Phase P5 — Registry, contract and owner live acceptance
- Goal: integrate all ten gap families without overclaiming count or runtime; MCP-FR-01–15; 021.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 08-14 | Register actual tool set and schemas | src/lib/mcp/index.ts; src/lib/mcp/_telemetry.ts | Discover unique names/capabilities, safe annotations and sanitized outputs; telemetry does not write second domain success audit | src/test/mcp-store-registry-021.test.ts; `npx vitest run src/test/mcp-store-registry-021.test.ts` | agent-mcp-builder; verification-loop |
| 08-15 | Exercise all changed tool contracts serially | src/test/mcp-store-durable-audit.test.ts; src/test/mcp-store-delete-concurrency.test.ts; src/test/mcp-store-upload-grant-021.test.ts | Run actual transaction/race cases, preview/confirm/denied/retry/readback; publish only owner-approved candidate | src/test/mcp-store-gap-closure-021.test.ts; `npx vitest run src/test/mcp-store-gap-closure-021.test.ts` | testing-api-tester; testing-reality-checker |
- Live QA uses owner-approved hidden fixtures and actor sessions; do not call connected production tools opportunistically from this planning session.
- Exit: 10/10 G families and every cross-cutting safety invariant have direct current-source plus post-Publish evidence or remain BLOCKED.
- Rollback: owner-approved callable surface rollback; retain durable audit/operation history and reconcile in-flight grants.
- Risk: counting imports instead of actual discovery; compare real tool names and schemas, not only a numeric registry constant.

### Phase P6 — Future operational UX
- Goal: accurate setup and existing fulfilment proof; MCP-FR-16/17; next proposed 023-store-operations-connectors.
| # | Work item | Files (exact paths) | Change shape | Test (new file + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 08-16 | Reconcile connector entry/setup/status | src/routes/connect.tsx; src/routes/ask-ilwir.connect.tsx; src/routes/settings.account.connections.tsx | Correct Ask routing and external-browser steps; status follows authorization/read test, not copy/open | src/test/mcp-connect-setup-truth.test.tsx; `npx vitest run src/test/mcp-connect-setup-truth.test.tsx` | better-accessibility; engineering-i18n-engineer |
| 08-17 | Verify fulfilment policy without changing it | src/lib/mcp/tools/store-update-order-status.ts; src/routes/admin.orders.$id.tsx; src/lib/store-order-ops.server.ts | Reuse state machine/refund scope; source/runtime reconcile ORL:167, audit changed transitions once | src/test/mcp-store-fulfilment-parity.test.ts; `npx vitest run src/test/mcp-store-fulfilment-parity.test.ts` | security-review; browser-qa |
- Data/migration notes: none assumed; existing policy changes require distinct owner approval.
- Exit: operator can distinguish connected account, available permissions, preview and actual commit; real names/statuses, no dummy data.
- Rollback: retain prior reachable setup and core state-machine route; never hide a permitted staff recovery path.
- Risk: third-party assistant UI steps drift; verify current official client instructions during implementation.

## 3. Dependency graph
- P0 → P1 → P2/P3/P4 → P5; P2/P3/P4 can be independently developed only after shared safety contracts are frozen.
- PRD 10 role/SQL parity → positive super_admin and scoped-staff acceptance.
- PRD 07 order writer/history → P2 atomic deletion locking; order insert and delete cannot be designed independently.
- PRD 07 buyer projections + P3/P4 → end-to-end catalogue/digital readback.
- Provider capability verification + MCP-GATE-4 → P4 expiry promise and rollback behavior.
- P6 is next, not a prerequisite to claiming only the admitted 021 G1–G10 slice.

## 4. Verification plan
- Unit: strict unknown/protected/nested key rejection, null clear semantics, exact confirmation fingerprints and no-op comparisons.
- Contract: disposable real Postgres for delete/order interleavings, >1000 variants, ordered inactive variants, atomic replacement and audit rollback.
- Contract: signing/upload SDK spies must prove zero calls during preview/denial; real provider verification remains separate.
- Fault injection: audit write failure, response loss after commit, storage object failure and provider grant uncertainty each produce recoverable honest result.
- Live Phase D: QA_ADMIN executes approved hidden-draft flow; QA_ADMIN2 independently reads persisted product/audit; QA_FREE/QA_PLUS are denied mutation callers.
- Need dedicated owner-approved super_admin/store_manager-only identities to prove those role boundaries; existing account labels alone are insufficient.
- Pro remains BLOCKED; do not borrow an admin tier as membership proof.
- Screen matrix: all PRD routes inherit six states, 375px/desktop, seven locales/RTL, AA themes, keyboard and reduced-motion checks.
- Tool discovery: exact unique names, strict schemas, preview defaults, safe annotations, output redaction and registry tests.
- `node_modules/.bin/tsc --noEmit` is the only typecheck command; never `npm run typecheck`, `npm run build` or local `vite build`.
- Vitest files run serially, one file at a time; report skips as skips, not green proof.
- Future coding task stages explicit reviewed paths only; never src/routeTree.gen.ts or public/version.json.
- Migrations are forward-only/idempotent with lock_timeout ≤8s; owner applies and Publishes; no source or migration edits occur in this task.

## 5. Owner gates & decisions needed before each phase
- MCP-GATE-1 before P2: history association/locking design review; existing zero-order-lines policy is preserved.
- MCP-GATE-2 per lifecycle/media publication/deletion action: explicit owner consent for exact product and change; never reuse broad prior approval.
- MCP-GATE-3 before P1/P2/P4: approve durable operation/audit schema and recovery contract.
- MCP-GATE-4 before P4: verify provider TTL/capability semantics after failed official section retrieval; approve any target exception.
- MCP-GATE-5 before live tests: approve hidden fixture IDs, staff role sessions and private orphan-object cleanup retention.
- MCP-GATE-6 before P6: only genuinely new fulfilment policy requires decision; reconcile current state machine first.
- MCP-GATE-7 before P5/P6 release: owner applies migrations and Publishes exact candidate; D2/D4/K1 future UX scope separate.

## 6. Effort & sequencing
- 08-00 S; 08-01 M: source/schema reconciliation precedes code design.
- 08-02 M; 08-03 M; 08-04 L: shared authorization/confirmation/durable audit is the correctness foundation.
- 08-05 M; 08-06 L; 08-07 L; 08-08 M: history-safe transactional lifecycle and relation work.
- 08-09 M; 08-10 M; 08-11 L: typed and external-media parity.
- 08-12 L; 08-13 L: private capability/recovery and atomic versioning.
- 08-14 S; 08-15 L: actual registry and cross-path contract proof.
- 08-16 M; 08-17 M: explicitly future setup/fulfilment follow-up.
- S/M/L express relative complexity only, not delivery-time predictions.
- Future setup RICE: Reach UNVERIFIED, Impact proposed 2/3, Confidence 0.7 from ORL repeats, Effort M; score deferred until usage measured.
- Future user skill packages RICE: Reach UNVERIFIED, Impact proposed 2/3, Confidence 0.5 pending user-tool scope, Effort L; not admitted to 021 by staff parity.
- Future bulk operations RICE: Reach UNVERIFIED, Impact proposed 1/3, Confidence 0.3, Effort L; park until single-operation safety is verified.
- Report DID / EVIDENCE / NOT DONE / NEXT; G1–G10 checkboxes cannot be closed by document existence or tool count alone.
