<!-- source: phase-e/mcp (2026-10-23_14:55) -->
claimed_by: none
heartbeat: -
# Lane S: status (only this lane writes here)

status: in progress (5 of 8 closed; T012 blocked on SM; T014/T015 open)
tasks: 5/8 (T010, T011, T013, T016, T017)
last_commit: T014 source/test `db7129042`; T013 source `92b5ac0d7` (coordinator `fabe25b99`)
focused_tests: PASS — T014 `node ./node_modules/vitest/vitest.mjs run --configLoader runner --project unit src/test/022-s-preview-empty.test.tsx`, 2/2; prior coordinator gates remain: 022-s-store-manager-gating 5/5, 022-s-member-discount-pct 6/6, 022-s-publish-idempotent 3/3,
  022-s-refund-ceiling.pglite 12/12, plus regressions 015-product-authority 20/20,
  015-publish-visibility 4/4, 015-mcp-store-tools 14/14, commerce-order-writer 7/7,
  mcp-full-control-1008 22/22.
typescript: BLOCKED — `node ./node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` exits 1 on known LG-owned duplicate keys in `src/lib/i18n.tsx:6746-6747` (`TS1117`); no T014 diagnostics.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T010 | `memberStoreDiscountPercent(tier)` is the one rate table; the quote uses it for the member rule and the order writer copies it into `orders.member_discount_pct` (was always 0, so the totals trigger recomputed the discount as zero) | `b6a420ca6` |
| T011 | `publishProduct` is keyed by product + request id (or the starting state); a replay writes no second `store.product_publish` row and runs no second publish effect; dedupe is the `store_audit_log_idem_uq` index, not a read-then-write | `6c118b1ba` |
| T013 | Server-backed `beforeLoad` gate and denial notice on the S-owned MCP Control Tower and MCP audit routes; denied queries stay disabled, server authority remains, and a mid-query role denial also renders the notice. Coordinator focused test 5/5 and TSC exit 0 | Lane `92b5ac0d7`; coordinator `fabe25b99` |
| T016 | `assert_refund_allowed(order, amount)` — `FOR UPDATE` lock, fulfilment-status precondition, cumulative refunds <= captured, service-role only. Called by the store refund entry point before the dry run and before the provider | `41a6e58b3` |
| T017 | Self-audit: no TODO/FIXME in the four touched files; every `publishProduct(` caller still compiles against the optional key; no duplicate rate table left behind | — |

## NOT DONE (with the reason, not an excuse)

| Task | Why |
|---|---|
| T012 | Both halves live in lane **SM** files (`src/lib/mcp/tools/store-manage-product-packages.ts:107` returns the generic `packages_update_failed` for a 23505; `store-variant-input.ts` + `confirm_store_variant_set` treat a missing `package_id` as unlink). Nothing to change inside S's paths. REQUEST written below. |
| T014 | The existing candidate changes `getPreviewOrder` to return `null` for an absent row and passes the focused regression 2/2. T014 stays unchecked because the required lane TSC gate exits on LG-owned duplicate keys at `src/lib/i18n.tsx:6746-6747` (`TS1117`). The implementation is behaviorally equivalent to handoff commit `78da3dc5b`; this lane test uses the existing server-function harness because `src/test/support/route-scan` is absent here. |
| T015 | Needs the payment-confirmation path (where an order becomes `paid`): `updatePaymentStatusCore` in `admin.functions.ts` plus the HitPay webhook. A guard there is a money-path change and was not attempted rather than half-done. The read-only list of the 12 itemless paid sandbox orders was **not** produced (needs a live SELECT; deferred out of Phase B). |

## REQUESTS to other lanes

- **REQUEST to lane SM** — `src/lib/mcp/tools/store-manage-product-packages.ts:107`: on a Postgres `23505` from `confirm_store_variant_packages`, return a specific code (`package_slot_taken`) naming the `(package, size, color)` collision instead of the generic `packages_update_failed` (PD D3-F2).
- **REQUEST to lane SM** — `src/lib/mcp/tools/store-variant-input.ts` + the `confirm_store_variant_set` SQL: an omitted `package_id` must mean "unchanged", never "unlink all" (PD D3-F3). Today a 30-row diff hides a mass unlink.
- **REQUEST to lane SM** — `src/lib/mcp/tools/store-publish-product-with-confirmation.ts:138`: pass `idempotencyKey: confirm_token` to `publishProduct` so an MCP retry of the same confirm is provably a replay. The parameter exists now and is optional.
- **REQUEST to lane LG** — `src/lib/i18n.tsx:6746-6747`: remove or reconcile the duplicate `store.boost.unavailable` and `store.boost.retry` object keys causing `TS1117` in the S lane; rerun the lane TypeScript gate and report the exact result. S will not edit this LG-owned file.

## REQUESTS received (done?)

- none

## T012 continuation — 2026-10-22 coordinator
- The missing-package half is implemented in the S-owned product authority, using the current trusted variant snapshot. No change to the context-free schema or an already-applied SQL migration is needed.
- Preview, hash and confirm RPC use the same resolved package value. Omission keeps an existing variant's package; explicit null clears; a new id inherits nothing; a changed snapshot rejects the old hash.
- Package RPC errors now retain `code` and `constraint` for SM's safe `package_slot_taken` mapping. Raw details stay inside the server boundary.
- EVIDENCE: named `022-s-packages.test.ts` red (omission cleared package), then 5/5 green; expanded test red (lost error identity), then 6/6 green. Existing variant schema 6/6; TypeScript exit 0.
- REQUEST to lane SM: finish specific collision mapping in its owned tool and rerun T160. T012 remains unchecked until this second half is integrated.
- NOT DONE: direct service-role RPC callers that bypass the authority are not changed; browser/live behavior is not proved. No SQL applied, build or push.

## T013 checkpoint — integrated 2026-10-23
- Lane source/report commits `92b5ac0d7` / `9fa34bc2e` were integrated as coordinator commits `fabe25b99` / `530aee0c6`.
- Coordinator ran `node ./node_modules/vitest/vitest.mjs run --configLoader runner --project unit src/test/022-s-store-manager-gating.test.tsx`: 5/5 passed.
- Coordinator ran `node ./node_modules/typescript/bin/tsc --noEmit --incremental false`: exit 0. The earlier TS1117 report came from the older S lane snapshot; the coordinator tree has one copy of each translation key. Withdraw the LG request; no LG change is needed on the coordinator tree.
- PD D3-F5/D4-F4 cited `/admin/users`, `/admin/roles`, `/admin/payments`, and `/admin/audit-log`; those routes are outside S ownership, remain untouched, and need coordinator assignment to their owner lane.

| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Read installed SKILL.md | Reproduced both bugs before editing; traced normalize/preview/hash/RPC consumers |
| database-migrations | Read installed SKILL.md | Kept applied SQL immutable; fixed the owned server boundary instead |
| react-patterns | Read installed SKILL.md before T013 | Applied route-level denial gating, disabled protected queries, and preserved server authority |

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: the refund ceiling is a money-safety invariant for every tier — never a perk.
- TIER PERK IDEA: the member store discount is already tiered (Elite 10% + free shipping, Pro 5%, Plus/Free 0%).
  A future perk could be a **30-day return window on Free vs 60-day on Plus/Pro/Elite**, enforced by the same
  `assert_refund_allowed` status check. Proposal only, nothing built.
- TIER PERK IDEA: keep MCP telemetry and audit routes staff-role-gated for every membership tier; do not unlock privileged admin views through a membership tier.

## Blockers

- **`git fetch origin main` fails in this shell** (no credential helper; `gh` is not on PATH). The branch was
  created from local `fix/017-launch-blockers` at `454647ffb`, so "is my base the pushed SHA?" is
  UNVERIFIED. Phase C must re-fetch before merging.
- Migration `20261022091000_refund_ceiling.sql` is **NOT applied** — Phase B never applies SQL. It is
  forward-only, idempotent, `lock_timeout='8s'`, no TRUNCATE, and PGlite-proven against the real enum.
