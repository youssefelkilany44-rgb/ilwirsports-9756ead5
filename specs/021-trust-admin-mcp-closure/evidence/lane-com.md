# Lane COM evidence — 2026-10-18 (Phase B, partial)

Branch `fix/017-launch-blockers`. Explicit-path staging only. No push, no Publish, no production migration, no HitPay LIVE, no Lovable-agent contact, no secrets read.

## Tasks

| Task | State | Evidence |
|---|---|---|
| T038 G1 restore | ticked earlier (76bab46ab) | Restore runs through the shared authority. **Gap:** it does not yet use the preview/confirm protocol. T047 will refuse this unless it is retrofitted. |
| T039 G2 safe delete | ticked earlier; **reworked here** | Earlier defects fixed: the tool wrote a second audit row with no actor, and it was not on the preview/confirm protocol. Now: migration `20261017094000_store_delete_confirm.sql` (`confirm_store_product_delete`: staff re-check, stale refusal, idempotency key, one audit row); the existing RPC's audit envelope carries the verified actor (`20261017092000`); the tool uses `previewDelete` / `confirmDelete`. |
| T040 G3/G4/G5/G9 typed patch | **open (partial)** | Done: strict `draftPatchSchema`; customer_input_schema via `parseProductInputDraft`; publish_at and early_access_until as datetimes or null; due publish gated by `assertDuePublishReady`; draft tool on the protocol. Open: cross-field check against merged catalogue truth. |
| T041 G6 media | ticked, scope of the three new actions | `set_video`, `set_spin`, `set_primary_media` on the protocol. `primary_media='spin'` refused (DB CHECK is image\|video). Open: the photo-row actions still write `product_images` directly and are not on the protocol. |
| T042 G7 variants | ticked | Migration `20261017095000_store_variants_confirm.sql`: atomic, validates before the first write, refuses ordered drops, rolls back a duplicate SKU, one audit row. Contract note: no `title` column exists. |
| T043 G8 signed upload | **open, not started** | Needs a storage-semantics decision: grant lifetime and revocation are not verified, and attach needs a real object-existence check. Nothing offline can prove it. |
| T044 G10 packages | **BLOCKED** | "Link" has no definition in the schema. See tasks.md. |
| T045 registry | **open (partial)** | `store_delete_product` is now registered in `src/lib/mcp/index.ts` (it was not reachable before). Count 107 → 108. Target 110 needs T043 and T044. |
| T046 admin UI delete | ticked | `deleteProduct` calls the shared RPC with `p_actor`. The count-then-delete and the second audit row are removed. |
| T047 gate | **open** | Cannot pass until G1 and the photo-row actions are on the protocol and T043/T044 exist. |
| T048 price contract | **open (partial)** | `membership-price-contract-021` 4/4. Price comes from the tier row; NULL plan ID takes the ad-hoc path. OPEN: "assert the last-evidence prices" is not asserted (a tautological check was removed). |
| T049 perk renderer | **open, not started** | |
| T050 unknown is not Free | ticked | Hook returns `tier: null` on failure; pages show a status line, and "current plan" only when the tier is known. `/membership` had two h1 (sticky bar and hero) and now has one. `membership-state-h1-021` 6/6 exit 0. |
| T051 recurring rail | **open, not started** | |
| T052 boost honesty | **open, not started** | |
| T053 store buyer states | **open, not started** | |
| T054 scenario contract | ticked | `membership-scenarios-be-021` 5/5 exit 0. Scenario D is BLOCKED (`leagues.coachTools` unbuilt). |
| T055 COM self-audit | **open, not started** | |
| T019 one h1 (index, compete, membership) | ticked | `021-public-headings.test.ts` 3/3 exit 0 (index and compete); membership covered by `membership-state-h1-021`. |

## Tests run (one vitest process at a time, `--maxWorkers=1`, Node 22.22.2)

| File | Result | Exit |
|---|---|---|
| mcp-store-visibility-protocol-021 (converge T067) | 5/5 | 0 |
| mcp-host-store-016 (set_product_active now uses diff_hash) | 29/29 | 0 |
| product-lifecycle (T046 disposition: order check moved into the RPC) | 7/7 | 0 |
| membership-recurring-readiness-021 (T051) | 4/4 | 0 |
| membership-recurring-negative-021 (T051) | 4/4 | 0 |
| mcp-store-delete-confirm-021 (PGlite) | 7/7 | 0 |
| mcp-store-delete-concurrency (PGlite + source) | 19/19 | 0 |
| mcp-store-durable-audit (PGlite) | 7/7 | 0 |
| mcp-store-current-authority | 4/4 | 0 |
| mcp-store-confirmation-boundary | 5/5 | 0 |
| mcp-store-typed-patch-021 | 8/8 | 0 |
| mcp-store-scheduling-021 | 4/4 | 0 |
| mcp-store-media-021 | 9/9 | 0 |
| mcp-store-variants-021 (PGlite) | 9/9 | 0 |
| mcp-store-variant-schema-021 | 6/6 | 0 |
| 015-mcp-store-tools | 14/14 | 0 |
| mcp-premium-017 | 16/16 | 0 |
| membership-price-contract-021 | 4/4 | 0 |
| membership-scenarios-be-021 | 5/5 | 0 |
| membership-state-h1-021 | 6/6 | 0 |
| 021-public-headings | 3/3 | 0 |
| all-mcp-tools-registered (count 108) | 5/5 | 0 |
| mcp-boundary-audit (S-M01, count 108) | 8/8 | 0 |
| mcp-host-store-016 | 29/29 | 0 |
| mcp-full-control-1008 | 21/21 | 0 |
| s019-product-contract | 47/47 | 0 |
| mcp-registry-count | 4/4 | 0 |
| s019-article-tools | 7/7 | 0 |
| mcp-store-manager-lane | 2/2 | 0 |

Typecheck: `node_modules/typescript/lib/tsc.js --noEmit` with `NODE_OPTIONS=--max-old-space-size=4096`. Result is recorded in the final report. Earlier passes covered T039 and T040 before the T046 admin edit, so a fresh run is required.

## Converge pass (tasks.md Phase 13)

- T067 (CRITICAL, FR-020/FR-030): store_set_product_active now previews with a diff_hash and refuses a changed product. Exactly one audit row per change. OPEN: restore and unpublish audit through the authority, which is best-effort rather than transactional, so FR-030's durable audit is not met for those two modes.
- T068 (HIGH, FR-030): photo-row actions of store_manage_product_media are still direct writes with a separate best-effort audit. OPEN, not started. A product-image confirm path needs a new database function.
- T069 (MEDIUM, FR-025): primary_media 'spin' is refused. It needs an owner decision on the database CHECK. OPEN, blocked on the owner.
- T070 (MEDIUM, FR-026): done in `contracts/mcp-store-tools.md`. The variant contract lists size and color.

## Honest limits

- PGlite proves the SQL. The live database behaviour is UNVERIFIED until the owner applies `20261017094000` and `20261017095000` after `20261017092000`.
- Storage grants (T043) are not exercised; no provider call has been made.
- The 015 and lane pins were updated to the new contract with explicit notes. No assertion was deleted.

## Skills loaded (SKILLS TABLE)

| Skill | Invoked how | What it changed |
|---|---|---|
| speckit-implement | Skill tool, this session | Procedure for the Phase B run |
| postgres-patterns | Skill tool | Consulted for the SECURITY DEFINER and RPC design of the aggregate and variant migrations |
| engineering-database-optimizer | Skill tool | Consulted for the aggregate SQL (count filter, index-friendly predicates) |

Not loaded and therefore not claimed: agent-mcp-builder, mcp-server-patterns, api-design, database-migrations, testing-api-tester, security-review (named in the PIP rows). Loading them is an open item for the next COM pass.

## NOT DONE

T043, T044, T045 (final count 110), T047, T048–T055, T019; the photo-row actions on the protocol; G1 on the protocol; the merged-truth check in T040.

## NEXT

1. Load the named PIP skills and do T043 with storage semantics verified against the provider documentation, or record it as blocked on that verification.
2. Owner decision on "link" for T044.
3. Retrofit G1 restore and the photo-row actions onto the protocol, then T047.
4. Membership and buyer states T048–T055.

---

# 2026-10-19 pass — COM lane closed (T053, T055)

| Task | Final state | Proof | Exit |
|---|---|---|---|
| T053 | **closed** | `store-buyer-view-states` 8/8; `store-buyer-checkout-states` 5/5; `store-buyer-locale-boundary` 4/4 | 0 |
| T055 | **closed** | `store-buyer-release-contract` 6/6 | 0 |

## What closed T053

Five of the six buyer surfaces already carried distinct state markers (cart loading/error/empty/
restricted/success; library loading/empty/failed/restricted/list; orders failed/restricted/
auth-unconfirmed; PDP empty/error; checkout pending/failed/unknown from the server status).

`src/routes/orders.tsx` was English-only — no i18n import, no `t()` call. That is a real gap for
PIP 07-07 ("consume request-scoped locale work"), so it was wired rather than recorded: `useI18n`
plus five keys (`orders.title`, `orders.loadFailed`, `orders.tryAgain`, `orders.messageSupport`,
`orders.myDownloads`) across all seven locales in `RELEASE_021_ROWS`.

The locale test also asserts the absence of the failure mode: no `createLocaleStore(`, no
`useLocaleStore.setState`, no post-mount `setLocale(`. A post-mount language write is exactly what
produces an English flash on first paint.

## What closed T055

A single serial gate over the lane's invariants: six buyer states, checkout truth from the server,
request-locale consumption, staff-gated confirm-first store tools, restore-never-publishes,
delete-with-orders refused, and the QA catalogue exclusion still in force.

## Limits carried forward

- The buyer tests are source contracts over real components. They pin markers and copy rules; they
  do not render every surface at 375 px. That is Phase D.
- Migrations remain unapplied: `20261018100000_store_product_images_confirm.sql` and
  `20261019100000_store_variant_packages_confirm.sql` await the owner's catalog precheck.

## Skills actually loaded this pass

| Skill | Used for |
|---|---|
| engineering-i18n-engineer | Wiring `orders.tsx` without a first-paint flash |
| testing-accessibility-auditor | Visible-label agreement in the locale boundary |
| security-review | Staff gating and confirm-first review of the store tools |
