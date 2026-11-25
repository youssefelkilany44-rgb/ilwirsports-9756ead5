# Agent01 order/report recovery and typed contracts

## Source scope

Continuation branch: `feat/omnicommerce-01-round5`. Base: `0af789de05680581fdb000cf7a8af611caf1b157`, containing integration `f6e3ae3408dd45c5684ff0d18f8a35b8d82bf7d1` and the verified explicit-boolean authorization corrections from `4fd652c3ce047a05264f232ef106bcc1b41afcc6`.

Recovered seven dirty files were backed up with hashes before merging. Their original stash `c8dbf57d0f5261c9039657258c141a362984b595` remains intact. Both appended HANDOFF histories were retained in the merge. No reset, clean, force push, package download, production build, production write, or migration was used.

## Behavior

- `store_list_orders` consumes the existing merchant query, source classification and filters. It preserves product/free-claim/league/membership/mixed/review categories, search, status and live/sandbox/free/unknown payment environments.
- The strict MCP read validates an exact complete parent count, direct child identities/counts/ownership/content, and a second full parent read. It refuses incomplete or changed evidence. It deliberately limits the candidate set to 1,000 orders and each child relation batch to 500 rows; callers must narrow date/payment filters when necessary.
- Signed 15-minute continuation cursors bind actor, currently verified role, normalized filters, page size, offset and dataset fingerprint. Malformed, changed, stale or expired continuations never silently restart.
- Output distinguishes distinct `line_count` from summed `quantity_count`; legacy `item_count` remains the quantity alias. Latest recorded payment is explicitly operational evidence, not verified capture. Complete absence is null; unavailable evidence is an error.
- Order/payment chronology retains PostgreSQL microseconds and uses a unique ID tie-breaker. Contacts remain masked and addresses reduced; unsafe tracking links remain excluded.
- `store_sales_report` retains the canonical atomic capture/refund reconciliation. Precise output contracts validate timestamps, the half-open order cohort, currencies and day/product variants. Confirmed refund/net-capture totals remain separate from pre-discount product line value and bank settlement.
- Host-removal fixtures now implement the actual atomic release/promotion RPC. A negative regression proves that a stale preview waiter cannot become this action's promotion receipt.

## Verification at source checkpoint

The first focused run could not collect tests because the inherited dependency junction referenced an incomplete older installation. The continuation worktree now uses the existing complete installation with an identical frozen lockfile; the old junction is preserved. No dependency version changed.

Final eight-file focused suite: 152 assertions, covering the strict reader, MCP adapter, real order/report handlers, reconciliation, both merchant selection regressions, session core and actual SDK output success/error validation. The separate session-core disposable PGlite verifier passed 39 assertions.

Actual SDK and registry batch: 41/41 in five files, including role-filtered signed discovery, full registry, generated manifest, registry policy and eight output-contract checks (overlaps the focused suite). Related role-evidence, SDK token rejection, connection diagnostics, staff guard, schema and domain-validation suites also passed. Initial stale-manifest mismatch was resolved by the official extractor; no expected outputs or assertions were removed.

Official SDK extractor: 236 registered tools, 61 declared output schemas, 175 remaining, 189 direct guard observations, zero orphan/inventory problems. The merged base had 59 outputs. Only the list/report definitions changed; tool names and OAuth metadata are unchanged. D9 table and AST evidence were regenerated and checked.

All new modules/tests and changed small tool/selector files pass ESLint. A changed-line lint assessment reports zero findings for edits in the older shared service/query/full-control/rails files. Full-file lint still reports existing debt outside those edits; it is not claimed clean. No rule was disabled.

Independent security reviewer: no remaining concrete P0/P1/P2 finding in this package. The review checked HMAC binding, fail-closed evidence, source semantics, microsecond chronology, private-field projection and SDK success/error compatibility. `super_admin` expansion and nonnullable stored variant identities were checked against integrated source. Formatting-only updates followed review; no authority semantics changed.

## Release and convergence state

Implemented, focused-tested and independently reviewed. The exact full guard, normal push and remote SHA receipts are recorded separately in LANE-01; none is implied merely by this document. Integration, migrations, deployment and live acceptance remain separate Agent05 gates. There is no new SQL dependency in this package; existing canonical snapshot/reconciliation dependencies remain unchanged.

T010/T014/T023/T030 and the full 778-obligation ledger remain open. The strict reader is a bounded operational recheck, not an MVCC page snapshot or proof of large-dataset indexed performance.

Separate next work: host identity/token and explicit atomic receipt validation; review the existing SQL host-only restriction versus advertised admin removal; native resources/prompts on the locked SDK; remaining concrete output and ownership contracts; current connector lifecycle/trace/refresh/revocation acceptance. The current connector alias passed a read-only Echo and protected-health baseline on 25 November MYT. The authorized hourly 72-sample diagnostic schedule is enabled; no elapsed 24/72-hour acceptance is claimed.
