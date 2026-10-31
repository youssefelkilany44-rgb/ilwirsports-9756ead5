# Spec 028 Phase C repair regressions

Evidence class: **LOCAL_TESTED**, limited to the controlled unit, rendered-component, and disposable PGlite fixtures described here. No target database, payment provider, deployed site, or multi-connection PostgreSQL proof is claimed.

## Reproductions before the repairs

- `028-repair-rails.test.ts`: exit 1, 5 failed and 4 passed. Read failures for `order_entitlements`, `order_items`, and `product_variants`, and missing variant/product rows all returned permissive store rails. Healthy store, disabled Flex, ordinary product-read failure, free claim, and mixed power-up controls passed.
- `028-repair-whatsapp.test.tsx`: exit 1, 3 failed. A real rendered checkout passed an empty item list to the rail resolver despite saved `commerce_quote.lines`; clicking WhatsApp made no claim call in both claim scenarios.
- `028-repair-recovery.test.tsx` plus `fixtures/028-repair/legacy-fulfilment.test.ts`: exit 1, 3 failed and 1 passed. The recovery control was absent on an admin paid order. Applying the original binding migration to disposable PGlite, committing its claim, forcing a Flex target foreign-key failure, and retrying returned `already_fulfilled`. The legacy fixture now records that historical behavior, while the forward migration test independently requires rollback and a successful retry.
- A later frozen-price test failed on the intermediate source: a previously paid power-up made free in the catalog was treated as free during existing-order rail enforcement.
- A convergence follow-up found that a frozen physical/shipping quote could be reclassified after its catalog delivery override changed to `account_unlock`. The focused order-resolver run exited 1 with **1 failed, 4 passed**: HitPay alone was returned despite all three product flags. A further fix and rerun were pending at this checkpoint.

## Observed focused results

- Final copied source snapshot: **10 files, 79 passed**, exit 0. This run includes the expanded Flex trigger negative controls, both checkout payment-attempt recovery paths, the order-authoritative rail endpoint and authorization cases, and the updated webhook crash-recovery regression. It supersedes the smaller intermediate runs below for the files included in that command.
- Separately, `src/test/fixtures/028-repair/recovery-mcp.test.ts`: **6 passed**, exit 0. It executes the registered MCP tool's schema and handler with the transport/admin boundaries mocked, verifying preview, confirmation forwarding, authorization and structured stale/expired-token errors. It is not a live MCP invocation.
- Latest rail resolver snapshot: **15 passed**, exit 0, including the frozen-order-price power-up control. The first run on that snapshot failed the healthy test because the test fixture omitted the actual `order_items.unit_price_cents` snapshot; the fixture was corrected before the passing run.
- Corrected audit-table SQL and server verification: **4 files, 31 passed**, exit 0. The fixture models actual enum values and roles, the original order-entitlement migration, the original Flex registration trigger, `payment_audit_logs` with its participant-payment foreign key and non-null actor, and the verified `store_audit_log` columns. The three new SQL migration files are applied to disposable PGlite. The tests cover target-write and audit-write rollback, retry and duplicates, paid-order/payment/binding mismatches, service-only grants, existing fulfilled bindings with missing effects, guest and owner claims, correct quote hashing, reservation/guest expiry, closed orders, active HitPay attempts, and null guest audit actor. Queued duplicate claims execute on one PGlite connection and do **not** prove inter-connection locking.
- Rendered checkout and PDP plus recovery server/UI: **4 files, 14 passed**, exit 0. A subsequent focused checkout/PDP run after adding unavailable, error-retry, disconnected polling and missing-quote controls: **2 files, 10 passed**, exit 0. The tests render components under controlled data mocks. The disconnected polling case advances the fake clock and verifies that the visible product rail chips update.
- The public WhatsApp claim handler and public recovery server-function tests use controlled Supabase clients and real quote/token helpers; they are not target-database or network tests. Handler authorization, claim failure, malformed/tampered quote, owner/guest checks, actor-bound token, stale state/reason, and token replay are exercised.

## Runner

The shared dependencies contain Vitest 3.2.7 but a stale top-level `@vitest/runner` 2.1.9. `fixtures/028-repair/pinned-runner-loader.mjs` points runner imports to the Vitest-nested version. `fixtures/028-repair/vitest.workspace.ts` selects only the unit project and excludes the Storybook browser project. From the test worktree root, the command pattern is:

```powershell
$env:NODE_OPTIONS='--experimental-loader=file:///D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-028-repair-tests/src/test/fixtures/028-repair/pinned-runner-loader.mjs'
node ./node_modules/vitest/vitest.mjs run --workspace src/test/fixtures/028-repair/vitest.workspace.ts <focused-files> --maxWorkers=1 --reporter=dot
```

Final focused files, in the same command: `src/test/028-repair-rails.test.ts`, `src/test/028-repair-fulfilment.pglite.test.ts`, `src/test/028-repair-whatsapp.test.tsx`, `src/test/028-repair-product-rails.test.tsx`, `src/test/028-repair-recovery.test.tsx`, `src/test/fixtures/028-repair/legacy-fulfilment.test.ts`, `src/test/fixtures/028-repair/order-rails-server.test.ts`, `src/test/fixtures/028-repair/recovery-server.test.ts`, `src/test/fixtures/028-repair/whatsapp-server.test.ts`, and `src/test/hitpay-webhook-crash-recovery.test.ts`.

## Remaining proof

- The latest Checkout test targets the order-authoritative rail endpoint. Owner and guest access, residual tokens on owned orders, null or expired guest expiry, frozen paid power-up pricing, and digital-download inventory projection passed in the final focused run.
- The fixture represents only columns and constraints needed by these paths, not the entire Supabase schema or its deployment state. Separate database sessions, production data, provider delivery, deployment, and real-browser journeys remain unverified.

| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Read installed SKILL.md | Required an observed baseline, evidence-bounded results, and verification. |
| spec-implement | Read installed SKILL.md | Used the Spec 028 contracts and checklist and tested before accepting repairs. |
| e2e-testing | Read installed SKILL.md | Favored observable, timed user interactions and explicit negative controls. |
| speckit-converge | Read installed SKILL.md | Checked the seven scoped repair tasks against source and raised the frozen-delivery reclassification finding to the root agent. |

Self-score: 8/10. The focused local suite is green; production, provider, and true multi-session concurrency are not proven.

## Root final integration verification (2026-11-01 MYT)
Root independently ran the combined 16-file suite: 124 passed, 5 Docker-only skipped, exit 0. Re-ran final order-snapshot fixture after copying the added current-product-switch assertion: 5/5 pass. Session SQL contract: 39 pass. Final TypeScript: exit 0. Narrow ESLint on both new production modules: exit 0 after formatting with emitted-AST equivalence. Static review: zero blockers/non-blockers. See PHASE_C_HANDOFF.md for exact command and evidence limits. These results supersede pending integration lines above; they do not establish live or separate-connection proof.
