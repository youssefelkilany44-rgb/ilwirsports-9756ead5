# Store-first scoped analysis

2026-09-26. PLAN_ANALYSIS=CLEAN for the bounded Store-first execution contract.
This is not SOURCE_READY, ROLLOUT_READY or a completed whole-app convergence.
No unresolved material product/manufacturing question remains after the owner's
three clarification answers. Runtime access and production approval gates remain.

## Requirement coverage

| Requirement | Implementing tasks | Acceptance |
| --- | --- | --- |
| SF01 |332|S23,S24,S03|
| SF02 |332,334|S23,S24,S26|
| SF03 |333|S25,S05|
| SF04 |333,334|S26,S27,S28,S08-S13|
| SF05 |333|S25,S28,S07,S10|
| SF06 |334,336|S23,S26,S31|
| SF07 |336|S31,S32 plus every original route|
| SF08 |337|S05-S13,S18-S19,S28|
| SF09 |335,337|S14,S16,S29|
| SF10 |335|S18,S19,S30|
| SF11 |337|S15,S16|
| SF12 |337|S20-S22|
| SF13 |338,339|identity/schema gates for S01-S32|

## Findings resolved in the plan

1. P0: variant-only identity is present in cart, quote grouping, writer cardinality
   check and DB finalizer. D2 covers all four plus direct-DB cart writes, not only
   UI text inputs. Inventory aggregation remains variant-based and locked.
2. P0: quote-v1 rejection of duplicate variants means changing the map alone breaks
   checkout. Separate v2 exact-snapshot binding and legacy verification are explicit.
3. P0: a UI disabled restock checkbox cannot enforce manufacturing policy. D4 adds
   irreversible item marker and locked inspection/restock enforcement, including
   provider-success/local-failure/reconciliation paths and mixed same-SKU lines.
4. P1: arbitrary metadata is not a safe public draft mechanism. D1 uses dedicated
   typed published config/private draft and revision-aware atomic publication.
5. P1: old layout source pins call9rem padding 'correct', but do not measure expanded
   form height or physical keyboard. T336 requires real geometry/negative control.
   One 375px baseline did not reproduce clipping; no speculative CSS patch authorized.
6. P1: model/priority handoffs still pointed to optional PERF. Current pointers now
   direct to Store tasks332-339; accepted source and deferred tasks remain intact.
7. P1: customer 'through HitPay' printing persistence must not leak extra private
   text to provider metadata. The frozen order/reference carries identity end-to-end.

## Consistency and residual limits

- Phase-A requirement checklist checks are not task completion. All8 execution tasks
  unchecked, original22 acceptance cases unaltered,10 extensions also NOT_RUN.
  Source implementation tasks332-337 are0/6;338 is release gating and339 runtime
  acceptance. Do not call eight execution tasks eight source changes.
- No absent-feature claim is inferred from one failed glob: candidate consumers,
  SQL constraints and source symbols were read; Windows glob errors were corrected
  with root-based file inventory. Public catalogue file includes `.server.ts`.
- Stock0 on current preorder product is not a finite-stock bug. Separate owned
  finite-stock fixture required; old MYR81.10 QR order is not new proof.
- Live PDP's Pro75.05 price and printed placeholder image number are not an order
  configuration. Customization is not inferred from artwork or existing metadata.
- Preview and provider sandbox modes must be traced separately in implementation.
- New config activation is a release/data action, not included in Phase-A DDL or
  silently enabled while old code runs. Proposed migration names are not files yet.
- Three new forward migrations are design proposals; final bodies/locks/grants need
  implementation review and target17 proof. Nine branch additions are not a complete
  live pending-history claim. Full existing target metadata/backup gates preserved.
- No app tests/build/migration harness run in Phase A; docs checks only. Prior tests
  are labelled historical. No source/SQL/credentials/customer mutation in this phase.

## Analyze invocation and verification

Loaded installed spec-analyze guidance and used the manual existing-feature
equivalent; no missing standard prerequisite script or slash CLI was fabricated.
Read current artifact/source contracts and owner answers; checked ambiguity,
duplication, coverage, conflicts, preservation, dependency order and proof classes.
Final mechanical checks validate all new task IDs/requirements/links and doc-only
diff, JSON parse and whitespace. Output/evidence recorded in phase-A-checkpoint.md.

NOT DONE: implementation, targeted application/migration tests, target readiness,
approved rollout, Store/provider/device acceptance, Sessions and remaining app.
