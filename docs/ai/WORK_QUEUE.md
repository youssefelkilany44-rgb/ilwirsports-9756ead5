# ILWIR SPORTS - Work Queue

Base for the next implementation wave: `50e31e66b4fcb37bec3bd63d0422f27ac986f8de`.

No executor is released until a bounded task has an approved plan, isolated
worktree, non-overlapping ownership, and a mechanical evidence contract.

## Current checkpoint status (2026-09-12)

| Wave | Result | Evidence | Remaining boundary |
| --- | --- | --- | --- |
| W0 | Implementation checkpoint pushed on `codex/wave0-convergence-0912` | source checkpoint `b4d76f9bf` (Lovable 4-fix merge `50e31e66b`, 10/10 security authorization tests, HitPay mock alignment); Store/MCP selection 396 passed / 27 skipped; migration precheck 35/35; public-catalogue verifier passed; direct TypeScript and diff check passed | owner must apply/revalidate migrations and re-prove the deployed profile/importer/Articles/Store flow; public wishlist/review access, actual migration upgrade replay, Home/SEO child-error behavior, and live grants remain open; `main` is merged |
| W1 | Landed | 292 unchecked rows have a truthful disposition; no task checkbox was changed | runtime/provider/owner proof remains external where classified |
| W2 | Landed | read-only audit recorded five Store/MCP divergence classes | live grants, schema cache, deployment, and browser roles remain unverified |
| W3 | Partially landed | `a29ff4bb1` clarifies admin status/feed semantics; current boundary suite 71/71; public catalogue proof and admin schema RPC are source-verified | product validation, live grants/schema cache, and Store-manager runtime proof remain open |
| W4 | Reviewed | Astra boundary advice recorded in `ARCHITECTURE_INVARIANTS.md` and `DECISIONS.md` | no migration, RLS, grant, payment, or realtime architecture change is approved by source-only evidence |
| W5 | Open | owner/provider work is isolated in the release evidence matrix | no production SQL, Lovable Publish, live HitPay cutover, or device FCM proof |

## Wave 0 reconciliation

| ID | Goal | Owner scope | Depends on | Acceptance |
| --- | --- | --- | --- | --- |
| W0-001 | Maintain current truth docs | `docs/ai/CONVERGENCE_STATE.md`, `ARCHITECTURE_INVARIANTS.md`, `TASK_LEDGER.md`, `WORK_QUEUE.md`, `DECISIONS.md`, `RELEASE_EVIDENCE.md` | current refs and connector evidence | exact SHA and evidence boundaries; `git diff --check`; no false GREEN |
| W0-002 | Review importer PR #1 | read-only PR and importer files only | W0-001 | classify patch, merge relation, tests claimed versus locally rerun; no merge action |
| W0-003 | Reconcile Store runtime errors to source and schema | read-only first; then the smallest owned Store files if a fix is approved | W0-001 | reproduce or falsify `paid_at`, public-view schema cache, product validation, realtime findings; no production SQL |
| W0-004 | Inventory customer/admin journeys | read-only route/test inventory | W0-001 | route matrix for Store, sessions, clubs, competitions, membership, checkout, and all seven tabs |
| W0-005 | Audit MCP schema discovery and public-view privileges | `src/lib/mcp/tools/admin-list-tables.ts`, current catalogue migration grants, MCP tests | no broad privilege grant and no production SQL | reproduce connector error, define least-privilege service-role/admin contract, add negative controls |

## First implementation lanes after reconciliation

| ID | Goal | Owned files | Forbidden changes | Required proof |
| --- | --- | --- | --- | --- |
| STORE-001 | Repair the Store overview data contract | `src/lib/store-admin.functions.ts`, `src/lib/store-today.ts`, focused tests | no schema guessing, no migration, no zero-on-error fallback | targeted unit test, typecheck, source query-column proof, deployed admin response |
| STORE-002 | Resolve public catalogue boundary and schema-cache parity | catalogue server reader, public-view migrations, catalogue tests | no wildcard public select, no browser service key, no production apply | anon/auth list and PDP, draft negative control, SEO/feed, PostgREST embed checks |
| STORE-003 | Stabilize admin product/import validation | exact importer/product dialog files identified by W0-003 | no importer redesign, no auto-publish, no provenance removal | create/edit/import invalid and valid cases, reload persistence, audit evidence |
| STORE-004 | Reconcile product status and feed counts | read-only source/query contract first | no data edits or status relabeling | explain 4 active versus 8 archived and 33 feed-included rows |
| MCP-001 | Repair schema discovery without PostgREST system-schema guessing | `src/lib/mcp/tools/admin-list-tables.ts`, focused MCP tests | no arbitrary SQL endpoint, no public schema disclosure | admin schema discovery works through an approved server path; ordinary users remain denied |
| MCP-002 | Review service-role access to public catalogue views | catalogue migration grant statements and MCP tests | no `USING(true)`, no raw private-table grants, no production apply | admin tool can inspect public views while anon/auth access remains the explicit allow-list |
| IMPORT-001 | Land or close PR #1 after independent review | importer files touched by PR #1 only | no unrelated cleanup, no merge without owner review | local focused importer tests, typecheck, build, review of the exact diff |
| QA-001 | Run TestSprite only against a reachable deployed target | `.testsprite` plan/artifacts only | no localhost claim, no production mutation, no credit spend without target and auth | preflight, run ID, failure artifacts, route-level result |

## Current bounded implementation checkpoint

Commit `bbc672d1ea1b6db920bc38f97be24316b8462b6d` is the current source checkpoint;
it hardens Store admin failure states, audit coverage, rollback verification,
retention error reporting, and overview truncation handling on top of the
previous MCP Store read-failure wave. The focused current slice is 62 passed / 27
skipped across 12 files, with a 9/9 post-checkpoint integrity/read gate.
Commit `9c2083806` remains the preceding source checkpoint; it hardens the Store/MCP
read-failure boundary for import status and confirmed URL import, media
attachment, product publish and diagnostics, feed status/diff, generated
Canva/video briefs, and media plans. Failed reads now return explicit errors
before persistence or generated output; successful absence keeps its existing
meaning. The focused gate is 11 files and 60 tests, and the full unit gate is
6,687 passed / 172 skipped with zero failures or unhandled errors. It also
makes the Store
rollback-preview count reads so live product, collection, and homepage-section
count errors fail closed. The MCP Store
read-failure contracts on top of the full-suite
ESLint contract timeout after the Store projection fix. Commit `44d230aec`
adds the missing
`orders.paid_at` projection to `getStoreToday` and its 14-test contract. The
previous `107b6ef32` checkpoint preserves the missing Apify
source titles as missing and excludes title-less rows from the bulk draft action.
The focused importer batch passed 17 tests; live extraction and persistence are
not proven. The Articles list Publish/Unpublish action now calls a server-owned
current-row transition with explicit readiness fields and an `updated_at` guard;
its focused gate passed 3 tests, but live admin proof remains open. Commit
`30fc16c03` defers the XP guidance
`localStorage` read until after hydration and adds a 3-file/7-test regression
gate for the deployed `/profile` React 418 observation. Commit `74f085e7a`
includes the admin-shell overlay fix on top of importer PR #1. Commit `1bfd04f5c` includes importer PR #1
(`b94810e01`) and the prior `fb7341f50` auth/test contract repairs. The earlier
`b3fb4c84c5607343e170a31f79875f3cab9f9e3` Store hardening commit and
`189e889164729277e1e079b2e21b115e8f40bb2d` boundary commit
remains its parent. The current slice adds fail-closed Store admin reads and
explicit product-save and bundle-cart write contracts, with 102 focused tests
passing. The two migrations are `NOT_APPLIED` owner gates; no production SQL or
Lovable Publish was used.

## W0-002 importer PR reconciliation

PR #1 head `18bf4065c45484555907f4062766d5b68522630a` was fetched read-only and
compared against the convergence branch. Its seven-file change tightens
importer/MCP types and runtime JSON shape handling without changing the draft-only
or provenance-private boundary. It was integrated as `b94810e01`; the follow-up
`1bfd04f5c` retained the explicit `supabaseAdmin` binding required by the
revoked-catalogue source scanner. Focused importer/MCP tests passed 11/11 files
and 80/80 tests, the post-resolution negative-control batch passed 5/5 files
and 44/44 tests, direct TypeScript passed, and the full unit gate remained
6,642 passed, 172 skipped, with zero failed or unhandled. PR #1 remains
unmerged to `main` and unpublished to Lovable.

## W0-003 admin/customer shell boundary

The deployed Store observation showed `Step 6 of 7` and a live Playbook state,
then source review confirmed that the global pill condition excluded Store
surfaces but not admin surfaces. `74f085e7a` adds `isAdminSurface` to the root
chrome boundary. The focused admin-shell/root-hydration gate passed 3/3 files
and 10/10 tests, and the full unit gate passed with zero failures. No admin
data mutation or deployment was performed. The deployed profile observation also
showed React hydration error 418; the source fix is in `30fc16c03`, but it has
not been published for live re-proof.

## Later dependency lanes

- Membership payment and entitlement lifecycle
- Flex player and match lifecycle, including doubles behavior
- Team League roster, payment, fixture, and result lifecycle
- Tournament registration and bracket progression
- FCM and email delivery proof
- AdSense consent, account, SEO, and layout evidence
- Independent browser release QA across seven tabs

Every later lane must reuse the existing domain models and cite the invariant file
before changing money, auth, RLS, migrations, or state transitions.

## Fable Wave 0 review

The native Fable planner returned `APPROVE_WITH_NONBLOCKING_NOTES` for the current
Wave 0 docs on 2026-09-12. Its ordered DAG is:

1. `W0-LAND`: commit these seven docs only, with a clean worktree and no source or
   SQL changes.
2. `W1-LEDGER`: classify all 292 unchecked rows without changing their checkboxes.
3. `W2-AUDIT`: produce a read-only divergence audit for the five Store/MCP signals.
4. `W3-FIX-LOWRISK`: only after audit, fix the product validation, schema-discovery,
   and overview status-contract surfaces; no migrations, RLS, auth, payment, or
   realtime architecture changes.
5. `W4-ASTRA`: review public-view privileges, realtime/RLS implications, and money
   invariants before any architectural change.
6. `W5-EXTERNAL`: owner/provider gates only: production SQL, Lovable publish, PR #1
   merge, and HitPay/live evidence.

Required notes: no `/spec-converge` proof exists for current `main`; the five live
divergences must remain explicit; no executor or release claim is authorized by a
checkbox snapshot alone.

## Current bounded Store wave

`2cc8f4c16` is source-only. Existing-product mutations now stop on an uncertain
pre-read. Customer wishlist reads and writes resolve product data through the
public catalogue views, and review eligibility uses caller-owned order item IDs
plus a server-only variant mapping instead of the revoked raw embed. Unavailable
wishlist rows remain visible without private title, price, image, inventory, or
provenance data. Importer and feed negative controls cover missing titles,
missing images, missing variants, variant price/stock, and child hydration
failures.

The source gates are green for this wave, but the release remains blocked on the
owner-run anon/auth/service-role access matrix after applying the migrations,
actual replay of the intervening invoker/grant changes, and deployment proof.
Home/SEO child-query error propagation is an identified follow-up and is not
claimed fixed here. Fable planner bridge attempts failed without advice, and the
Warp external review was stopped by the safety gate; neither is source evidence.
