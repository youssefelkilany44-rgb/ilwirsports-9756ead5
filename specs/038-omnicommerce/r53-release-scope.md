# Spec 038 - R53 release scope and gates

Status: source checkpoint only; RELEASE HOLD. Do not mark canonical acceptance complete.
Canonical Spec 038 remains in the existing omnicommerce integration worktree. This append-only scope supplement does not replace or renumber its tasks. Retain R51 historical source disposition receipts and issue #186.

## Exact PR convergence

R51 base 7acf5771afe83e4512e6968ebae088c1cc786514. Review checkpoint 54ff3c5628f04bc76bf1be45c76c45660d1af03d. All pins below are ancestors of this checkpoint; no duplicate PR merges are needed. The counts compare each PR's main-merge-base path set to the checkpoint. Changed paths still require successor review; ancestry is not behavioral equivalence.

- #201 14e622e78094281d9862f9c82c50440f541d2edc: 112/117 exact paths; changed successors: .lovable/mcp/manifest.json, src/lib/store-admin.functions.ts, src/lib/store/merchant-order-page.ts, src/lib/store/order-family.ts, src/test/038-release-legacy-merchant-order-filter.test.ts.
- #202 0ea5159768cd17e016228e1435f4cc048b49f7c5: 115/120 exact paths; changed successors: .lovable/mcp/manifest.json, src/lib/store-admin.functions.ts, src/lib/store/merchant-order-page.ts, src/lib/store/merchant-order-views.ts, src/lib/store/merchant-orders-query.functions.ts.
- #203 962f785c2613e861e4d48522b0aa881dd73465de: 9/9 exact paths; changed successors: none.
- #204 77b6add76a1d395a6a6522b9a8127965da0a027b: 4/4 exact paths; changed successors: none.
- #205 5dedba2050d06122a0ac1751035938adbe90775e: 13/13 exact paths; changed successors: none.
- #206 ce6150dc2125318d79e6135f573efb8a7d0c99b1: 2/2 exact paths; changed successors: none.
- #207 344f78b79b3ff27fab091260591fef70bb262538: 15/15 exact paths; changed successors: none.
- #208 8316ede99986f8440e2ca2c950a5bb72c26b9628: 8/8 exact paths; changed successors: none.

R51 saved census: 4,947 historical path/version rows, 492 exact main, 89 candidate-only, 4,366 not proven equivalent. Not distinct feature counts. Prior receipt: R51-AGENT05-CONVERGENCE/r51-final-closure-receipt.json and final-historical-source-dispositions.jsonl. R53 transferred accepted order/product detail source and scoped finance/feed changes; other unresolved archive dispositions remain open. Do not merge obsolete branches wholesale.

## Deferred competition-only scope

Defer Flex League, Team League, Tournament checkout/initiation and C01-C28 competition staging acceptance in the R28 competition plan. Archive branch archive/agent03-r28-competition-regression-r2; exact baseline b890c5adc787cbae7da704f293a202d657e30635; composite HOLD 503aade822a530e9f3279373d66229f3dfd3e6f3; shared mode predecessor d9c5c43bd6eef0809ad9071c465ceddf409e79fc. Do not import those composite trees wholesale. Preserve shared Store/membership original-mode binding, immutable quote/rail/actor evidence, canonical replay, payment-attempt isolation, refunds/ledger reconciliation and authorization. No competition-only changes were added by the R53 continuation. Deferral is not an assertion of full shared-dependency equivalence.

## Source acceptance still open

T040 order contract: focused order/claim checks green; native authority verification pending. T048/T010/T023: SDK 0.20.0 exact lock, real manifest 175 unique tools and 8 typed output contracts; remaining families need concrete success/error proof. T043: guarded scalar MYR analytics and atomic V1 merchandise reconciliation; Store Today is explicit order-status value, not capture; membership MRR withheld until a reconciled recurring ledger exists. Store Brain/marketing V2 authority and remaining membership finance are not complete. T064/T066/T067-T071: inherited isolated checkout/digital/weekly and protected gates remain open.

## Required release gates

1. Staff Health lease 5c51d859-314d-4f8f-b6ea-9320056e9c18 must be terminally archived/released by authorized coordinator or explicitly transferred. Do not seize based on PID disappearance. Separate approved runner is acceptable.
2. Run full build, typecheck, lint, protected checks, independent review and isolated PostgreSQL/HitPay sandbox validation on exact final SHA. No live provider operations.
3. Production history read: pending files 20261124223400_omnicommerce_product_replay_binding.sql, 20261124223500_omnicommerce_payment_config_revision.sql, 20261124223700_omnicommerce_product_rail_confirmation.sql are absent from recorded migration history. Version 20261124224000 is recorded without statements; 20261124224600 with one statement. Do not replay old SQL or infer equivalence from history. Rehearse forward-only sequence with exact target fingerprint, catalog preimages, locks, rollback/recovery and transactional history receipts. Direct Lovable query_database can run SQL but atomic migration/history behavior is not yet proven. Git sync imports code and does not publish; automatic SQL application for this project has not been established.
4. Only after gates: protected merge, recheck migration history, apply reviewed forward migrations via direct connector with proven history recording; verify imported SHA on existing project 30f83fcd-12f5-4c50-9ee3-df47d5332543, then direct deployment and exact served-revision proof at ilwirsports.app. Hand Dot merged SHA, migration versions, deployment ID and evidence for post-publish read-only walkthrough. No Lovable AI, replacement project, old Published badge or draft PR counts as delivery.
