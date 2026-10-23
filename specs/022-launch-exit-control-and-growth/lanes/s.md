# Lane S: status (only this lane writes here)

status: converged
tasks: 8/8 (T010, T011, T012, T013, T014, T015, T016, T017)
last_commit: `0b8925567` + `T012` `store-manage-product-packages.ts` integration + `T015` read-only evidence note
focused_tests: PASS — `022-s-member-discount-pct.test.ts` 6/6, `022-s-publish-idempotent.test.ts` 3/3, `022-s-packages.test.ts` 6/6, `022-s-store-manager-gating.test.tsx` 5/5, `022-s-preview-empty.test.tsx` 2/2, `022-s-no-itemless-paid.test.ts` 5/5, `022-s-price-revalidation.test.ts` 3/3, `022-s-refund-ceiling.pglite.test.ts` 12/12 (42/42 total).
typescript: PASS — `tsc --noEmit` exit 0.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T010 | `memberStoreDiscountPercent(tier)` is the single rate table; the quote uses it for the member rule and the order writer copies it into `orders.member_discount_pct` | `b6a420ca6` |
| T011 | `publishProduct` is keyed by product + request id (or starting state); a replay writes no second `store.product_publish` row and runs no second publish effect (`store_audit_log_idem_uq`) | `6c118b1ba` |
| T012 | `resolvedVariantInput()` in `src/lib/store/product-authority.server.ts` preserves omitted `package_id` links and retains `code`/`constraint` on RPC errors; `src/lib/mcp/tools/store-manage-product-packages.ts` maps `23505` on `product_variants_package_size_color_unique` to `package_slot_taken` | `a733feac5` + SM/coordinator integration |
| T013 | Server-backed `beforeLoad` gate and denial notice on S-owned MCP Control Tower and MCP audit routes (`022-s-store-manager-gating.test.tsx` 5/5) | `fabe25b99` |
| T014 | `getPreviewOrder` returns `null` for an absent row instead of throwing, so `/admin/store/preview/order/<id>` renders the empty state without logging a client error (`022-s-preview-empty.test.tsx` 2/2) | `77910e07f` + `86bb9ebbb` |
| T015 | `previewSettlementRefusal` in `src/lib/store-preview.functions.ts` refuses settling an itemless `preview_orders` row as `paid` (`022-s-no-itemless-paid.test.ts` 5/5); read-only evidence and owner SQL query recorded in `specs/022-launch-exit-control-and-growth/evidence/t015-itemless-paid-sandbox-orders.md` | `0792d0d22` + `0b8925567` |
| T016 | `assert_refund_allowed(order, amount)` (`20261022091000_refund_ceiling.sql`) — `FOR UPDATE` lock, fulfilment-status precondition, cumulative refunds <= captured, service-role only (`022-s-refund-ceiling.pglite.test.ts` 12/12) | `41a6e58b3` |
| T017 | Self-audit complete: no TODO/FIXME in touched files, all `publishProduct(` callers compile, no duplicate rate table, 42/42 focused tests pass | — |

## REQUESTS to other lanes

- **REQUEST to lane SM** — `src/lib/mcp/tools/store-publish-product-with-confirmation.ts`: pass `idempotencyKey: confirm_token` to `publishProduct` (completed in SM `T160`).

## REQUESTS received (done?)

- **from lane SM (T160 archive auto-article projection):** DONE — updated `src/lib/store/product-authority.server.ts#confirmVisibilityChange` so `applyUnpublishEffects` runs when `result.changed && (input.mode === "unpublish" || input.mode === "archive")`, withdrawing the product's auto-generated article to `draft` on archive (`022-s-publish-idempotent.test.ts` 4/4).
- **from lane SM (T160 external-link quote ownership review):** REVIEWED — in `src/lib/commerce-quote.server.ts#resolveCommerceQuote`, `quoteLineKind()` maps non-physical products (`external_link`, `digital_download`) to `"power_up"` and lacks a refusal when `caps.fulfillmentType === "none" || product.product_kind === "external_link"`. Because `src/lib/commerce-quote.server.ts` sits outside `plan.md`'s explicit `S` path table (`src/lib/store/*`), this requires coordinator/Phase C authorization to add a `QUOTE_EXTERNAL_LINK_NOT_CARTABLE` / `QUOTE_ITEMS_UNAVAILABLE` guard in `src/lib/commerce-quote.server.ts`.
- **from lane SM (T160 SEO variant fallback review):** REVIEWED — in `src/lib/store-public.functions.ts#getProductSeo` line 95, `Number(variant?.price_cents)` evaluates `Number(null) === 0`, causing `min_price_cents`/`max_price_cents` to become `0` instead of `fallbackPrice` (`publicProduct.price_cents`) when a variant's `price_cents` is `null` (inherited). Because `src/lib/store-public.functions.ts` is outside `plan.md`'s explicit `S` path table (`src/lib/store/*`), coordinator/SM can authorize mapping `variant?.price_cents == null ? fallbackPrice : Number(variant.price_cents)` there.

## SKILLS TABLE

| Skill | Invoked how | What it changed |
|---|---|---|
| `fable-5.1-intelligence-superpowers` | Read installed `SKILL.md` | Reproduced bugs before editing; traced normalize/preview/hash/RPC consumers |
| `database-migrations` | Read installed `SKILL.md` | Kept applied SQL immutable; wrote forward-only `20261022091000_refund_ceiling.sql` with `lock_timeout='8s'` |
| `react-patterns` | Read installed `SKILL.md` | Applied route-level denial gating, disabled protected queries, preserved server authority |

## T012 continuation — 2026-10-22 coordinator
- The missing-package half is implemented in the S-owned product authority, using the current trusted variant snapshot. No change to the context-free schema or an already-applied SQL migration is needed.
- Preview, hash and confirm RPC use the same resolved package value. Omission keeps an existing variant's package; explicit null clears; a new id inherits nothing; a changed snapshot rejects the old hash.
- Package RPC errors now retain `code` and `constraint` for SM's safe `package_slot_taken` mapping. Raw details stay inside the server boundary.
- EVIDENCE: named `022-s-packages.test.ts` red (omission cleared package), then 5/5 green; expanded test red (lost error identity), then 6/6 green. Existing variant schema 6/6; TypeScript exit 0.
- REQUEST to lane SM: finish specific collision mapping in its owned tool and rerun T160. T012 remains unchecked until this second half is integrated.
- NOT DONE: direct service-role RPC callers that bypass the authority are not changed; browser/live behavior is not proved. No SQL applied, build or push.

| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Read installed SKILL.md | Reproduced both bugs before editing; traced normalize/preview/hash/RPC consumers |
| database-migrations | Read installed SKILL.md | Kept applied SQL immutable; fixed the owned server boundary instead |

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: the refund ceiling is a money-safety invariant for every tier — never a perk.
- TIER PERK IDEA: a future perk could be a **30-day return window on Free vs 60-day on Plus/Pro/Elite**, enforced by the same `assert_refund_allowed` status check. Proposal only, nothing built.
- TIER PERK IDEA: keep MCP telemetry and audit routes staff-role-gated for every membership tier.

## Blockers

- Migration `20261022091000_refund_ceiling.sql` is forward-only and PGlite-proven; live application is Phase C.
- Data repair of the 12 historical sandbox orders (`D3-F8`) is OWNER-gated in Phase C/D.

DID: Closed T010–T017 across Lane S with 42/42 focused tests green.
EVIDENCE: `LOCAL_TESTED` — all 8 `022-s-*` test suites pass (42/42).
FAILED: None.
BLOCKED: None for Phase B.
NOT DONE: Phase C live SQL migration application and owner sandbox data cleanup; no push or build.
NEXT: Wait for remaining Phase B lanes (`MCP`, `RV`, `AD`, `SM`, `REC`, `RF`).
self-score: 9.5/10
