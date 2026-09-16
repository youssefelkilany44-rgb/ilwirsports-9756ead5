# Spec 013 Store checkpoint — media, refund ledger, feed diff and CI

Date: 2026-09-16
Branch head before this evidence commit: `65c0b4726c04605f7130c9a28b79e03ab840223a`

## Live media audit

`PROVEN_LIVE` read-only result: `product_images` returned 14 rows across 10 unique products.
Two products own ordered multi-image galleries (2 and 4 rows); the remaining eight represented
products have one image each. Positions 0–3 are exercised. `version_id` is null on the sampled
live rows.

Seven of the 14 rows have `alt = null`. This is a concrete accessibility/catalog-readiness gap,
not a claim that the images are unusable. The other seven have authored alt text. No live media
row was changed.

The current catalog count is 12 products, so the read implies two product ids have no
`product_images` row in the returned complete 100-row window. Status/kind correlation was not
joined in this read; do not infer that either image-less product is currently public.

## Refund ledger

`PROVEN_LIVE`: the canonical public relation is `refund_requests`; a correctly named read
succeeded and returned zero rows. This proves the relation is reachable through the live
connector. It does not prove source and production policy/constraint parity, and zero rows is not
refund-provider evidence.

## Feed-diff defect and source fix

`PROVEN_SOURCE` defect: public feed serializers preserve `preorder`, but
`store-feed-diff.functions.ts` previously mapped every non-`in_stock` Meta/TikTok row to
`out of stock`. The admin QA surface therefore disagreed with the actual served feed for every
preorder product.

Source fix at `65c0b4726c04605f7130c9a28b79e03ab840223a`:

- added `spacedStoreFeedAvailability` as an exhaustive three-state mapping;
- reused it for Meta and TikTok in the admin feed diff;
- made the feed/store comparison preorder-aware;
- added a focused table test and a negative control proving preorder is never collapsed to
  out-of-stock;
- added the test to the existing focused `typecheck.yml` job; no duplicate workflow.

All four files were read back from the commit with complete tails. Classification remains
`CODE_READY / CI_PENDING`.

## Actions checkpoint

Automatic PR runs for head `65c0b4726c04605f7130c9a28b79e03ab840223a`:

- Typecheck run `35079154790`: completed failure in 3 seconds;
- Clean TS + Build run `35079154858`: completed failure in 4 seconds;
- both report `UBUNTU.total_ms = 0` and job duration 0;
- neither allocated a runner or executed a step.

Classification: `OWNER_GATED / NO_RUNNER_ALLOCATED`. These red icons contain no compiler, test,
guard or build result and must not be used to repair application code. No rerun was requested.

## Main reconciliation and PR

`main` was merged into the implementation branch through GitHub's non-force update operation at
`e4d8c8a60373decfa02a6e30de7cc70aa18105b5`. Draft PR #2 was updated to the current Phase 8 +
Spec 013 scope and remains open/draft. No merge to main occurred.

## NOT DONE

- Browser/device proof (T087 / OG-8)
- Phase 8 convergence (T089)
- In-repo compiler/test/build proof
- Live `product_kind` type/constraint discovery (T101 / OG-107)
- Capability migration (T103)
- Private digital storage policy (T105 / OG-102)
- Live or new sandbox-money provider transaction
- Lovable Publish and merge to main
