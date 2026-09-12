# ILWIR SPORTS - Decisions

Snapshot: 2026-09-12.

## D-001 GitHub source of truth

GitHub `main` at `b0228b4ccc8783850d535ca007089af59c9b10d4` is the current source
baseline. Lovable reports the same latest source SHA for project
`30f83fcd-12f5-4c50-9ee3-df47d5332543`.

Decision: work from a clean branch based on this SHA. Do not treat the dirty root
checkout or the older convergence pointer as the active implementation tree.

## D-002 Runtime errors outrank source optimism

The Store connector reports concrete failures in `/admin/store`, `/store`, product
admin, and realtime subscriptions.

Decision: Store runtime/source/schema reconciliation is the first implementation
lane. A passing typecheck or a published Lovable source snapshot cannot close it.

## D-003 Public catalogue remains an explicit boundary

The existing source contract uses `store_public_products` and child public views.
Private product and importer metadata must remain behind the admin/server boundary.

Decision: fix or verify the existing boundary; do not add a second catalogue model,
raw-table public wildcard, or JavaScript-only redaction.

## D-004 Import remains draft-first

The current importer pipeline and PR #1 preserve private drafts, provenance, and
explicit publish behavior.

Decision: review the existing pipeline and PR before extending it. No auto-publish,
credential export, or scraper bypass is allowed.

## D-005 External proof is separately labelled

HitPay sandbox email evidence, GitHub workflow email evidence, connector telemetry,
source tests, and Lovable publication are different evidence classes.

Decision: release documents name the class and never promote one class into another.

## D-008 PR #1 review boundary

PR #1 (`18bf4065c45484555907f4062766d5b68522630a`) is an importer/MCP type
narrowing and formatting patch across seven files. Its claimed focused tests,
typecheck, and build were not independently rerun in this environment. The
connector reports 16 failed PR workflow runs; three sampled jobs have zero
steps, so they are classified as external CI startup failures rather than code
failures. Decision: keep the PR open and do not merge until an executable CI
run and owner review exist.

## D-006 Fleet release gate

The configured Fable planner bridge previously failed before returning a plan. The
read-only Warp checks now succeed after the required host-permission retry:

- `oz --version`: `Oz v0.2026.09.09.08.26.stable_02`
- `oz whoami`: Yusuf Hatem, workspace `YUSUF's Team`
- Fable medium model: `claude-5-1-fable-medium`
- Astra high model: `gpt-6-astra-high`

Decision: use the exact model IDs above for the transport fallback. No Luna
executor, merge, or release claim is authorized until Fable returns a plan and
the host reviews its dependency DAG.

## D-007 Fable Wave 0 verdict

The native planner returned `APPROVE_WITH_NONBLOCKING_NOTES` for the existing
Wave 0 docs on 2026-09-12. The notes require an exact seven-file doc checkpoint,
truthful classification of the 292 unchecked rows, an evidence-linked release
pointer with a revalidation date, and explicit retention of the five live Store
and MCP divergences. No source, SQL, deployment, or worker action is included in
this checkpoint.

## D-009 Astra public catalogue and MCP boundary review

The Astra review on 2026-09-12 confirms the architecture direction but does not
prove the live database state. The public Store contract must use an explicit,
shared allow-list for anonymous and ordinary authenticated reads, with an
intentional live/public row predicate. Private product, supplier, importer, and
provenance metadata remains behind the authenticated server/admin boundary.

Decision: keep the existing public-view model and remove wildcard projections
from all list, PDP, SEO, feed, and embed paths where necessary. Do not broaden
anon/auth grants or switch to an owner-executed view merely to hide a
schema-cache or permission error. Verify effective grants, ownership, policies,
schema cache, and deployed behavior separately. MCP schema discovery must be
code-owned and least-privilege; `information_schema`, `pg_catalog`, arbitrary
identifiers, and unrestricted SQL are not public contracts.

Required proof remains open: direct anon/auth/admin access, list/PDP/SEO/feed and
embed behavior, draft/private negative controls, metadata leakage checks, and
schema-cache/deployment reconciliation.

## D-010 Warp model and environment revalidation

Revalidated on 2026-09-12 with the authenticated Warp CLI:

- `oz --version`: `Oz v0.2026.09.09.08.26.stable_02`
- `oz whoami`: Yusuf Hatem, `YUSUF's Team`
- Fable 5.1 Medium: `claude-5-1-fable-medium`
- Astra High: `gpt-6-astra-high`

The canonical locked dependency tree was restored with `npm ci` in the isolated
convergence worktree using a D: drive cache. Real TypeScript now passes and the
focused Store/MCP suite passes 27/27. No production credentials, SQL, or deploy
action were used.

## D-011 Warp external review boundary

The requested Warp Delegate Fable transport was attempted on 2026-09-12 with
`claude-5-1-fable-medium`, an isolated planning worktree, and a sanitized brief.
Host safety rejected sending repository architecture, paths, commit state, and
unresolved security/runtime issues to the external transport. This is recorded
as `WARP_EXTERNAL_REVIEW_BLOCKED`; no Fable result is attributed to that run.

Decision: do not retry the full-repository transport through a workaround or
indirect source transfer. Continue with local evidence, the native read-only
agents where available, and root review. Any later facts-only advisory packet
must remain explicitly redacted and cannot be treated as source inspection.

## D-017 Store briefing payment-time projection

Source review found that `getStoreToday` passed order rows to
`summariseStoreToday` without selecting `orders.paid_at`, even though the
summary uses that field to date revenue and evaluate dispatch urgency. The
fallback to `updated_at` could misattribute cash to the wrong local day.

Decision: keep the existing aggregation and service-role/admin boundary, add
`paid_at` to the explicit order projection, and lock the projection with a
focused contract. Commit `44d230aec` passes the focused 14-test gate. This is
not deployed proof; the old `/admin/store` telemetry remains open until a
candidate deployment is re-probed.

## D-018 Warp transport retry boundary

The required sanitized Fable packet was attempted again on 2026-09-12 after
the authenticated CLI preflight. The installed relay timed out its fixed
10-second `oz --version` preflight, and the host safety boundary rejected a
direct `oz agent run` fallback because that transport has unrestricted local
and network access. No Warp agent was dispatched by the failed retry, and no
source mutation or provider action resulted.

Decision: do not bypass host safety or treat the failed retry as planner or
advisor output. Continue with local evidence and the already recorded
redacted Warp advisory runs until the relay can execute within the approved
boundary.

## D-019 Full-suite ESLint contract timeout

The full unit run initially exposed one timeout in the first ESLint contract
case under 758-file parallel load; the same test passed in isolation. The
assertions and rule coverage were retained, and the generated QA reports were
restored after the run.

Decision: give the contract cases an explicit 30-second test timeout so the
suite measures the ESLint rule rather than host scheduling contention. Commit
`e860515b9` now passes the full unit gate at 6,650 passed and 172 skipped.

## D-012 Current Store/MCP boundary checkpoint

The source checkpoint commit `189e889164729277e1e079b2e21b115e8f40bb2d`
implements two bounded contracts. Admin schema discovery is an admin-checked,
fixed-shape SECURITY DEFINER RPC over the public schema; it does not use
PostgREST's unsupported `information_schema` schema endpoint, arbitrary SQL, or
the service-role browser key. The public catalogue is an owner-evaluated,
security-barrier view boundary with explicit product, image, variant, package,
and metadata allow-lists. Anonymous and ordinary authenticated callers receive
only intentionally live/public rows; the trusted service role retains explicit
view and private raw-table access.

Local Vitest (71/71), TypeScript, the 35-case commerce migration harness, and a
disposable PGlite role/grant/row proof pass. The migrations
`20260912090000_admin_public_schema_metadata.sql` and
`20260912100000_public_catalogue_boundary_reconcile.sql` remain `NOT_APPLIED`
owner gates. Decision: do not claim live schema, PostgREST embed, deployed SEO,
feed, or admin-tab proof until the owner applies them and records direct anon,
authenticated, service-role, list, PDP, SEO, feed, and embed results.

## D-013 Store operational reads and save completion

The Store admin must not convert database read failures into an empty catalog,
zero analytics, or an apparently synchronized deployment. Product SEO draft
content is a second persistence boundary, and bundle cart writes are successful
only when their lookup and write responses contain no error.

Decision: keep the base product save and SEO draft clear/upsert inside one
user-visible completion contract; propagate Store staging, schedule, analytics,
offers, discount-code, banner, and cart lookup/update/insert errors. Source
proof is the `b3fb4c84c5607343e170a31f79875f3cab9f9e3` checkpoint and its 102/102
focused test run. This does not prove live RLS, transaction atomicity, deployed
admin behavior, or production schema state.

## D-014 Redacted Warp advisory boundary

The full-repository Warp transport was attempted on 2026-09-12 and rejected by
host safety as `WARP_EXTERNAL_REVIEW_BLOCKED`. A second attempt used two
facts-only packets with no source files, secrets, credentials, customer data,
or repository URLs. The packets completed advisory runs using the exact models
`claude-5-1-fable-medium` and `gpt-6-astra-high`:

- Fable run `01a092b1-c79a-7409-a7bf-b0eeb96325b0`, session `59162`.
- Astra run `01a092b1-d7fa-7213-8e93-65b97ddc71fe`, session `31383`.

The returned DAG and security notes were reviewed as advice only; no source,
SQL, deployment, or release decision was delegated to Warp. Because the packet
directory was nested below the repository ancestor, Warp's touched-file count
was contaminated by the parent worktree and is not evidence of repository
inspection. Keep full-source external review blocked and keep local source/test
evidence separate from runtime and owner gates.

## D-015 Importer PR #1 reconciliation

PR #1 (`18bf4065c45484555907f4062766d5b68522630a`) was reviewed against the
current convergence branch rather than trusted from its CI label. Its typed
MCP/importer and JSON-shape hardening was integrated as `b94810e01`. The
follow-up `1bfd04f5c` retains the explicit `supabaseAdmin` service binding so
the revoked-catalogue scanner does not mistake the server-only import-status
reader for an ordinary customer-credential catalogue read. Importer/MCP
focused tests, direct TypeScript, and the full unit gate pass. The PR remains
unmerged to `main`, and live marketplace extraction and draft persistence are
still runtime evidence gaps.

## D-016 Admin/customer shell boundary

The deployed Store snapshot showed the customer verification journey and a
Playbook state. Source inspection found the root shell hid the Playbook pill
only for Store/product paths, while `/admin/*` hid bottom navigation but still
rendered the customer overlay. Decision: treat admin as an operational shell
boundary and suppress the Playbook pill there. `74f085e7a` implements that
condition and adds a source regression contract; the admin-shell/root-hydration
gate passed 10/10 and the full unit gate remained green. This does not claim
deployed proof until the feature is published.

## D-020 MCP Store overview fail-closed contract

The MCP `admin_store_overview` handler previously continued with partial query
results and could present empty or zero KPIs when a Supabase read failed. It
also ignored the feed loader's explicit error flag. Decision: treat any KPI or
feed read error as a tool failure with code `overview_failed`; do not fabricate
an apparently healthy admin overview.

Source commit `16d62f592` adds the shared predicate and a 4/4 focused contract
test. This is source/test evidence only. The deployed admin response, live
RLS/grants, and production schema remain unverified; no SQL or publish action
was taken.

## D-021 MCP customer and filtered product read contracts

The same partial-success defect existed in customer store activity reads and in
the filtered admin product feed path. Decision: propagate orders, boosts,
reward-ledger, and feed-load errors as explicit MCP failures rather than
returning empty arrays, a zero balance, or an empty skipped-product result.

Source commit `13e07be4e` covers these paths with a combined 7/7 focused gate.
This remains source/test evidence only; no deployment, SQL, or provider action
was taken.

## D-022 Store rollback-preview read contract

The Store admin rollback preview previously converted live product, collection,
and homepage-section count query errors into zero counts. Decision: treat each
count query as a required read and fail the preview when Supabase returns an
error; zero is valid only when the count query itself succeeds.

Source commit `ff1912015` adds the three explicit error checks. The focused
Store/MCP gate passes 4 files and 24 tests; the full unit gate passes 6,655
tests with 172 skipped. This is source/test evidence only. The separate
read-only MCP audit was the input to the bounded follow-up recorded in D-023.

## D-023 MCP Store read failures must fail closed

Source commit `9c2083806` closes the next bounded MCP lane. Import status,
confirmed URL import, media attachment, product publish, product detail and
diagnostics, feed status/diff, generated Canva/video briefs, and media-plan
reads now preserve the distinction between a failed read and a successful
absence. A failed lookup returns `read_failed` or `feed_failed` and stops
before persistence or generated output; valid absence keeps its existing
`not_found`, `no_draft`, or feature-subject fallback semantics.

The focused gate is 11 files and 60 tests. The full unit project passes 6,687
tests with 172 skipped across 766 files. This is source/test evidence only:
live RLS, deployed MCP responses, production SQL, marketplace extraction, and
browser/provider proof remain open. The Fable relay used
`claude-5-1-fable-medium` (run `01a09412-c01b-7839-b89f-9cda2d882768`); the
Astra attempt used `gpt-6-astra-high` but ended with Warp's out-of-AI-credits
error before returning advice. No Warp external run changed files; the bounded
Luna edits were reviewed in the shared feature worktree before commit.

## D-024 Store admin surfaces and MCP write integrity

Source commit `bbc672d1ea1b6db920bc38f97be24316b8462b6d` closes the next
bounded Store integrity slice. Admin Audit, Products, Settings, and Bundles
must distinguish loading, failed, empty, and success states; a failed read must
not be rendered as an empty log, an all-clear draft queue, or a writable
unknown setting. MCP audit readers include both `product` and `products` entity
names plus the current draft/import/media actions used by writers. Publish and
draft audit failures now verify their rollback result; draft retention read and
delete failures return `retention_failed`; overview refuses to sum a truncated
order result.

The focused Store/MCP/UI gate passed 62 tests with 27 skipped, and the
post-checkpoint integrity/read gate passed 9/9. The full unit run reached 6,694
passed and 172 skipped but timed out one existing build-version-emitter case
under suite load; the same file passed 7/7 in isolation. This is source/test
evidence only. No production SQL, Lovable Publish, deployed browser proof,
TestSprite run, or live provider proof was performed.

## D-025 Customer catalogue consumers use the public contract

Source checkpoint `2cc8f4c16` closes three consumer-side boundary defects. A
customer wishlist product must be resolved through the released public catalogue
views, never a service-role raw product join that can disclose a hidden UUID.
Review eligibility must first establish caller-owned order item IDs and may use a
server-only variant-to-product lookup only after that ownership check. A failed
existing-product pre-read must stop an admin mutation rather than allow a stale
client ID to recreate or validate against uncertain state. Unavailable wishlist
rows remain visible without private title, price, image, inventory, or provenance
data.

The focused source gate passed 47 files, 396 tests, and 27 intentional skips;
`verify-commerce-migrations.mjs --release-precheck` passed 35 behavior cases and
the disposable public-catalogue verifier passed. This decision does not certify
live RLS/grants, deployed behavior, the actual migration upgrade replay, or the
Home/SEO child-query error follow-up.
