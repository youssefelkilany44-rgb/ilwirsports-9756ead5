# R10 Release E test-union correction — independent source addendum

Date: 2026-11-25 UTC

Reviewer: /root/r10_independent_review

Verdict: **APPROVED for the exact test-only correction; no new P0/P1/P2 findings.**

## Exact identity

- Worktree: `D:/app/ilwir-omnicommerce-release-e`, branch `release/omnicommerce-e-storefront`.
- Base: `9a835df41c6d24a0654d657395deacf3130af028`.
- Candidate: `8a8fa85455ddde34de979613b6e9658dd9765f4d`.
- Independent identity readback confirmed that exact parent/candidate and a clean working tree.
- Complete delta: one file, `src/test/038-r10-homepage-public-products.test.ts`, eight insertions and one deletion.

Together with the prior full E, UUID and serialization reviews, this supports **combined source approval of `d7738d4d0442f2cab3c7acb4415f4b2793fb54e9..8a8fa85455ddde34de979613b6e9658dd9765f4d`**. No full-guard or publication approval follows from this source verdict.

## DID

Read the complete exact diff and surrounding helper/fixture context. Read the complete saved r2 compiler diagnostics and the correction's focused-test log. Inspected the saved scoped lint/diff-review outputs and independently verified the preserved r2 diagnostic hash.

No application source, assertion or test case changes in this delta. No compiler or test was run by this reviewer.

## Assessment

The test helper still calls the actual typed `getLiveStorefrontContent()`. It awaits that result, retains all its properties with a spread, and explicitly narrows the two variant-specific properties with:

- `"section_products" in result`
- `"content_error" in result`

For a property that exists, the helper returns its actual value. For an absent property, it returns undefined. It does not fabricate an empty product array, suppress an error, coerce a value, add a cast, replace the inferred ServerFn return type or weaken an assertion.

This gives the tests a common typed access surface while retaining the real success/failure union as the source. The actual application ServerFn, public DTO/projections, UUID matching, authored settings, hydration, SSR/browser behavior and runtime error handling are unchanged from the approved 9a835df source.

## EVIDENCE

- `R10-release-e-r2-tsc-failure.log`: complete 40-line file read. It contains exactly **19 diagnostics: 18 TS2339 and one TS7006**, all in the changed test. No TS2345 appears in this complete captured diagnostic list.
- Independently verified its unchanged SHA-256: `45f0b1ef9587c30c7af53f535651c484e1030973859de6085ca892aec5e07d93`.
- `R10-release-e-r2-9a835df41-local-validation.json`: the inspected receipt records the exact 9a835df full guard as FAILED. The earlier source approval is not relabeled as a guard pass.
- `R10-E-UNIONTEST-focused.log`: complete saved log read; **16/16 tests in the changed file passed**, 675 ms total. This is the author's execution, not a reviewer rerun.
- `R10-E-UNIONTEST-lint.log`: no lint diagnostics; the author reports exit 0.
- `R10-E-UNIONTEST-review.log`: one-file exact-base review reports zero blocking and zero nonblocking findings.

The prior serialization review remains `R10-release-e-9a835df-independent-serialization-review.md`. Its source findings and evidence limits remain applicable; only the reviewed test helper changes afterward.

## FAILED / BLOCKED

The historical 9a835df full guard failed. **The exact 8a8fa85 full guard remains a separate required gate; no successful result is claimed here.**

Root's automatic-review publication hold remains in force. This receipt does not authorize push, main promotion, deployment or live acceptance.

## NOT DONE

No compiler, tests, generator, app build, source/ledger/STATE/aggregate/lease edits, SQL, provider calls, remote Git writes, deployment or browser testing. The only reviewer write is this unique receipt.

## NEXT

Bind the validation helper's next unchanged full guard to `8a8fa85455ddde34de979613b6e9658dd9765f4d`. Preserve both previous failed-guard receipts. Review any later source delta separately.

## SKILLS TABLE

| Skill / instruction | Invoked how | What it changed |
| --- | --- | --- |
| Actual installed wb-workbuddy catalog | Previously read actual local catalog | Selected installed expert review workflow. |
| wb-expert-code-review-expert and complete persona | Previously read actual installed skill and full persona | Exact committed delta, assertion-preservation check and explicit source/execution distinction. |
| Repository security-review | Previously read actual skill | Checked that test normalization does not change public-data or error behavior. |
| Applicable Release E AGENTS | Previously read actual instructions; unchanged in this test-only delta | Preserved owner isolation and no heavy execution. |

Self-score: **9/10** for this exact test-only source review; compiler acceptance remains with the assigned guard runner.
