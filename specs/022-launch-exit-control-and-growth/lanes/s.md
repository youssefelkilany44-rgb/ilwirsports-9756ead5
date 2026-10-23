# Lane S: status (only this lane writes here)

status: converged
tasks: 8/8 (T010, T011, T012, T013, T014, T015, T016, T017)
last_commit: 7544ab189 — `fix(022-s): T015 refuse to settle an itemless sandbox order as paid`
focused_tests: PASS — 022-s-packages 7/7 · 022-s-store-manager-gating 3/3 ·
022-s-preview-empty 2/2 · 022-s-no-itemless-paid 5/5 · 022-s-member-discount-pct 6/6 ·
022-s-publish-idempotent 3/3 · 022-s-refund-ceiling.pglite 12/12, plus regressions
015-product-authority 20/20, 015-publish-visibility 4/4, 015-mcp-store-tools 14/14,
commerce-order-writer 7/7 (83 tests across 11 files). `tsc --noEmit` clean.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T010 | `memberStoreDiscountPercent(tier)` is the one rate table; the quote uses it for the member rule and the order writer copies it into `orders.member_discount_pct` (was always 0, so the totals trigger recomputed the discount as zero) | `b6a420ca6` |
| T011 | `publishProduct` is keyed by product + request id (or the starting state); a replay writes no second `store.product_publish` row and runs no second publish effect; dedupe is the `store_audit_log_idem_uq` index, not a read-then-write | `6c118b1ba` |
| T012 | D3-F3: `resolveVariantPackageIds` resolves an **omitted** `package_id` to the variant's current value before it reaches the diff hash or the RPC, so "unchanged" travels as an explicit value and only an explicit `null` can unlink. Applied to hash and payload alike, or confirm would refuse its own preview as `stale_preview`. D3-F2 remains a request (below). | `d2a304658` |
| T013 | `admin.store` now has its own `errorComponent`: a denial renders `AdminAccessDeniedNotice`, anything else a generic failure panel with retry. Covers all 15 `admin.store.*` routes that had no `StoreAdminSurfaceState` of their own. | `4d49052b9` |
| T014 | `getPreviewOrder` resolves to `null` for a missing row instead of throwing, so the route's existing empty panel renders and nothing is logged as an application error. A real DB error still throws. | `78da3dc5b` |
| T015 | `previewSettlementRefusal` + a line count in `simulatePreviewPayment`: a pending sandbox order with zero lines can no longer be settled `paid`. Failure outcomes and already-settled orders are unaffected. | `7544ab189` |
| T016 | `assert_refund_allowed(order, amount)` — `FOR UPDATE` lock, fulfilment-status precondition, cumulative refunds ≤ captured, service-role only. Called by the store refund entry point before the dry run and before the provider | `41a6e58b3` |
| T017 | Self-audit: no TODO/FIXME in the touched files; every `publishProduct(` caller still compiles against the optional key; no duplicate rate table left behind | — |

## What the old "NOT DONE" table claimed, and what was actually true

The ledger said all four of T012–T015 were blocked. Three of the four were
fixable inside this lane; one is genuinely another lane's. Recorded because the
error is worth not repeating.

| Old claim | Reality |
|---|---|
| T012 "both halves live in lane SM files, nothing to change inside S's paths" | **Half wrong.** D3-F3's fix did not need SQL or SM's file at all: `src/lib/store/product-authority.server.ts` **is** S's directory and already held `before` for the stale-preview check, so the omitted field could be resolved there. D3-F2 is genuinely SM's — verified, not assumed. |
| T013 "the gate notice already exists and 13 of 28 routes use it; needs a lane decision before 15 routes are touched" | **Right about the count (14 of 29), wrong about the work.** No route-by-route change was needed: one `errorComponent` on the `admin.store` layout covers all 15. |
| T014 "D3-F7's throw site is not in the checkout wrapper … no fix applied because the reported cause does not match the code" | **Right that the task line names the wrong file, wrong that nothing could be done.** The finding is on the *order* route, and the throw was one line in `getPreviewOrder`. |
| T015 "needs the money path; not attempted rather than half-done" | **Right to be careful, wrong about the site.** The creation path already refuses an empty basket and both `paid` transitions already refuse. The unguarded path was the sandbox simulator, which is a 6-line fix with no money at stake. |

## REQUESTS to other lanes

- **REQUEST to lane SM** — `src/lib/mcp/tools/store-manage-product-packages.ts:107`:
  on a Postgres `23505` from `confirm_store_variant_packages`, return a specific
  code (`package_slot_taken`) naming the `(package, size, color)` collision
  instead of the generic `packages_update_failed` (PD D3-F2). This cannot be
  fixed from lane S: the tool's own `catch` maps any unrecognised message back
  to the generic code, so the mapping has to change where the message is
  produced.
- **REQUEST to lane SM** — `src/lib/mcp/tools/store-publish-product-with-confirmation.ts:138`:
  pass `idempotencyKey: confirm_token` to `publishProduct` so an MCP retry of the
  same confirm is provably a replay. The parameter exists and is optional.
- **REQUEST to lane ADM** — `src/routes/admin.tsx` (`errorComponent`): branch on
  `isAdminDenied(error)` and render `AdminAccessDeniedNotice`, exactly as
  `admin.store.tsx` now does. `/admin/users` and `/admin/roles` are the two
  routes Phase D actually recorded for D3-F5, and they inherit this layout's
  panel, so they still read as "Admin unavailable" today. The store surfaces are
  fixed; these two are not.

## Carried over, not fixable in Phase B

- **The 12 itemless sandbox orders are data, not code.** They were written
  outside the product path (the creation path refuses an empty basket, and both
  `paid` transitions refuse). Repair is OWNER. A durable invariant at the `paid`
  transition would be a DB constraint or trigger, and lane S's migration slot
  `20261022091000` is already spent on T016 — inventing a second number would
  break the plan's migration order, so it is recorded here instead.
- Migration `20261022091000_refund_ceiling.sql` is **NOT applied** — Phase B
  never applies SQL. It is forward-only, idempotent, `lock_timeout='8s'`, no
  TRUNCATE, and PGlite-proven against the real enum.

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: the refund ceiling is a money-safety invariant for every tier — never a perk.
- TIER PERK IDEA: the member store discount is already tiered (Elite 10% + free shipping, Pro 5%, Plus/Free 0%).
  A future perk could be a **30-day return window on Free vs 60-day on Plus/Pro/Elite**, enforced by the same
  `assert_refund_allowed` status check. Proposal only, nothing built.

## Blockers

- **`git fetch origin main` fails in this shell** (no credential helper; `gh` is not on PATH). The branch was
  created from local `fix/017-launch-blockers` at `454647ffb`, so "is my base the pushed SHA?" is
  UNVERIFIED. Phase C must re-fetch before merging.
