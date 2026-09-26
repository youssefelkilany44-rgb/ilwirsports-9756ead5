# T-014-334 preview continuation (2026-09-27)

Status: SOURCE_PARTIAL / LOCAL_TESTED. Not release acceptance.
Input commit: c93e6984cd6508ba46de768fbb946d046971127b.
Worktree/branch: repair-runtime-0924 / repair/runtime-0924 (PR15).

## Source delta

- Shared PDP/cart/checkout now request the staff-only preview quote resolver,
  instead of using an unrelated client-side preview price calculation. Current
  preview overlays private typed input drafts; a pinned version uses that
  version's product configuration and price. Synthetic preview has no customer
  membership or first-order eligibility. Promotions/shipping still use the
  existing shared rules, not a historical snapshot of all commerce rules.
- Preview cart lines preserve exact customization/line identity. Same SKU with
  different printing remains separate; identical printing merges. Checkout
  compares the displayed quote hash, freezes the quote and print on the order,
  and atomically consumes only the expected cart contents. Failed item insertion
  rolls back the order and retains the cart. No live order/stock/provider write.
- Preview cart mutations enforce staff permissions and actor ownership at the
  server and service-only SQL RPC. Existing public request schemas cannot select
  preview authority. Direct anon/authenticated mutation and RPC execution are
  denied, including TRUNCATE. Existing read policies are unchanged.
- Live and preview checkout show exact printed item summaries. PDP matching
  accepts one configured purchased line plus server-added gift lines. Simulated
  payment settlement cannot overwrite an already settled outcome.
- Pinned-version changes invalidate the actual shared storefront, preview cart
  and preview quote query keys. Preference/version read failure does not fall
  back silently to another catalogue.

## Verification

- Focused run: 146/146 passed across 14 files. Includes preview server roles,
  pinned version failure, terminal payment race, exact YUSUF/07 quote transport,
  same-SKU separate prints, aggregate stock, live/preview gift quote acceptance,
  mounted discount/total rendering, guest resume and existing order writer.
- Two historical regex tests failed after removal of the legacy preview math.
  They were replaced with mounted shared-summary assertions and a guard against
  reintroducing a second checkout pricing path; the legacy arithmetic matrix
  remains intact. No skipped tests were added.
- Migration harness `node scripts/verify-store-preview-lines-migration.cjs`
  executes the actual migration twice in disposable PGlite, checks staff/actor
  boundaries, anon/member denials, exact snapshots, stale-cart rejection,
  rollback and checkout replay refusal. This is NOT independent-session
  concurrency, full target RLS or PostgreSQL17 proof.
- Final TypeScript `node node_modules/typescript/bin/tsc --noEmit`: exit0.
- Final Vite client/SSR/Nitro build: raw child status0, signal null. Captured in
  `%TEMP%/ilwir-preview-final-build.log`; generated version.json was restored to
  the unchanged tracked version after inspecting this build's own timestamp delta.
  Earlier PowerShell merged-stream capture returned1 despite emitted output;
  the explicit child-status rerun, not that ambiguous run, is the passing gate.
  Existing route-export/chunk/Framer Motion/Nitro option warnings remain; this
  is not a claim of zero repository warnings or deployed identity.
- Final `git diff --check`: exit0. Private preview resolver sentinel is present
  in the emitted server bundle and absent from browser assets (positive control
  plus negative search). This narrow check is not a complete secret audit.

## Pending migration and recovery

New file: `20260926161500_store_personalized_preview_lines.sql`, UNAPPLIED.
SHA256: `0d3034039d1d4de93b44729d56f8e24160ce212d8cffdd1929b4e733d4daf963`.
Local dependency order: existing preview schema and roles -> D1 160000 ->
D2 161000 -> preview 161500 -> planned D4 manufacturing 162000. This is not
the complete production migration inventory or an instruction to execute SQL.

The migration is additive; it preserves old preview snapshots and refuses
ambiguous duplicate legacy carts/lines without deleting them. Before rollout,
inspect target definitions/grants, row counts and legacy duplicates, capture
backup/previous definitions, and set bounded lock/statement timeouts during the
approved preview maintenance window. ALTER/index operations can block writes.
New server code requires the new RPCs; deploy only with the coordinated schema
gate. If recovery is needed, disable preview mutations and forward-fix; do not
drop snapshots or restore unsafe variant-only merging/direct browser writes.

Official review references: [PostgreSQL17 locking](https://www.postgresql.org/docs/17/explicit-locking.html)
and [privileges](https://www.postgresql.org/docs/17/ddl-priv.html). These explain
the parent-row transaction lock and explicit privilege boundary, not runtime proof.

## Remaining work

- T-014-334 remains open: sign-out/account-switch draft clearing, deliberate
  one-time login transfer, guest SSR/recovery, real 375px/RTL/keyboard geometry.
  Read-only worker identified these; they were not silently marked completed.
  Next owner files: ProductDetail.tsx draft effects, guest-personalization-draft.ts,
  the guest checkout route, and the existing auth-boot.ts lifecycle (do not add
  another auth listener). Source inspection also found auth-boot mutates one
  shared state object while auth.tsx passes it to setSnapshot; reproduce the
  subscriber identity issue before any shared-auth repair. These files were not
  changed for draft lifecycle in this preview checkpoint.
- T-014-335 printing/blank inspection/no-restock enforcement is not implemented.
- No target SQL, PostgREST, independent-session races, provider settlement,
  deployed browser or S01-S32 acceptance was run. No main merge or Publish.
- TestSprite CLI0.6.0/auth are available; no MCP tool is exposed here. Its V3
  frontend target-url is ignored, and this candidate is undeployed. No test run
  against a stale project environment was substituted for candidate proof.

## Skills

| Skill | Invoked how | Effect |
|---|---|---|
| database-migrations | Read SKILL.md | Additive, replayed SQL with explicit recovery/target limits |
| fable-5.1-intelligence-superpowers | Read SKILL.md | Inspect before edits; separate observed proof from claims |
| spec-converge | Read SKILL.md; manual existing-task review | T-014-334 stays partial; no duplicate tasks or invented slash invocation |
| testsprite-verify | Read SKILL.md; CLI version/auth | Records undeployed target blocker rather than a stale-build run |

Spec wrapper scripts/extensions are absent from this worktree's `.specify`;
manual review used the existing Store spec/plan/tasks. No new specification.
