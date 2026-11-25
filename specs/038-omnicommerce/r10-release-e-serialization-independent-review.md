# R10 Release E serialization correction — independent source review

Date: 2026-11-25 UTC

Reviewer: /root/r10_independent_review

Verdict: **APPROVED for the exact source correction. No new P0/P1/P2 findings.**

This is source approval, not full-guard or publication acceptance.

## Exact identity and scope

- Worktree: `D:/app/ilwir-omnicommerce-release-e`.
- Branch: `release/omnicommerce-e-storefront`.
- Correction base: `bba278ea730655a6e3296a49c8c5d5492f0be9da`.
- Reviewed candidate: `9a835df41c6d24a0654d657395deacf3130af028`.
- Independent final readback: exact HEAD confirmed; `git status --short` emitted no changes.
- Complete three-file delta: 129 insertions and 12 deletions, comprising the public ServerFn source, its existing public-product test and a scoped evidence document.

Prior scope remains bound to `R10-release-e-78f176c-independent-review.md` and `R10-release-e-bba278e-independent-correction-review.md`. The original full review, UUID correction approval and this addendum support **combined source approval of `d7738d4d0442f2cab3c7acb4415f4b2793fb54e9..9a835df41c6d24a0654d657395deacf3130af028`**. They do not establish a successful compiler, release guard or deployment.

## DID

Read the complete three-file diff and evidence document. Read the full canonical public catalogue reader/hydrator, the four actual generated public-view Row declarations, the generated Json type, and the installed TanStack serializer's conditional type.

Independently compared declared public-view keys with the actual explicit select columns using read-only source analysis. Checked the unchanged source dependencies by Git blob identity. Read the new regression and its existing public-only fixtures. Read the actual saved focused log and the preserved failing guard excerpt, and independently verified the two original failure-artifact hashes.

No compiler, tests, generator, application code, SQL or release action was executed by this reviewer.

## Source assessment

### The DTO describes the selected public response

The previous local type was `{ id: string; [key: string]: unknown }`. The canonical hydrator returns its generic input type, so that unknown-valued index signature survived into `section_products` at the ServerFn boundary.

The correction uses a type-only import of the existing generated Database authority and derives the product and child shapes from its public catalog views. It does not change the generated schema.

Independent field-set comparison found exact agreement:

| Public view | Selected fields | Generated Row fields | Missing or extra fields |
| --- | ---: | ---: | --- |
| `store_public_products` | 43 | 43 | None |
| `store_public_product_images` | 5 | 5 | None |
| `store_public_product_variants` | 12 | 12 | None |
| `store_public_product_packages` | 8 | 8 | None |

The product selection consists of 34 base fields plus nine capability fields. The correction makes exactly those nine capability properties optional, matching `readPublicProductRows`' existing missing-column retry against the base projection.

The variant selection has eleven base fields plus `available`. The correction makes `available` optional, matching the existing fallback when that public-view column is absent. The existing fallback's availability semantics are not changed or strengthened by this type repair.

Hydrated image and variant arrays use the selected public-view field types. A variant's `product_packages` is its selected public package row or null, matching the actual package lookup. The generated scalar, nullable and Json types are retained. No raw private product-table shape, inventory-reservation field, unknown index signature or new any assertion is introduced.

### No runtime or authority weakening

The executable source diff consists only of a type import, type declarations and removal of the old local type declaration. The actual queries and return statements are unchanged.

Git blob comparison confirms these dependencies are unchanged from bba278e:

- `src/lib/store-public-catalogue.server.ts`
- `src/lib/store-public-client.server.ts`
- `src/lib/store/homepage-theme.ts`
- `src/components/store/useStorefrontData.ts`
- `src/components/store/Storefront.tsx`
- `src/integrations/supabase/types.ts`

Consequently, this correction does not alter the metadata-only administrative deployment/version read, current public product authority, explicit column selections, ID/slug filtering and limits, canonical UUID deduplication, QA/public eligibility filtering, child hydration, or safe unavailable/error-retry result.

The approved authored settings, outside-grid hero resolution, separate catalog grid, SSR/browser normalization and missing/private-product withholding remain unchanged. There is no new private-data read, query bypass or serializer override.

### Serialization diagnosis and its limit

The installed `@tanstack/router-core/src/ssr/serializer/transformer.ts` maps an otherwise unsupported type to `SerializationError<"Type may not be serializable">`. Its object branch recursively validates fields. The generated Json authority describes JSON/scalar values rather than an arbitrary unknown-valued record.

This supports the source diagnosis and the proposed type repair. **It does not replace exact compiler execution.** The original guard's nested message is truncated; no expanded compiler diagnostic or successful new compiler result is inferred.

## EVIDENCE

### Existing regression strengthened

The test now calls `getLiveStorefrontContent()` with its actual inferred server-function return type, removing the former unknown cast to an invented HomeResult.

The added case checks preservation of nested public metadata, FAQ, pillars, customer-input schema, media fields, capability values, images, variant stock/availability/price and a null package. It requires JSON round-trip equality and retains the private-snapshot exclusion assertion.

The fixture still rejects raw private catalog table reads and limits the public client to the four public views. Existing lookup, error, missing/private and UUID assertions are retained. This is a business-handler regression under the existing ServerFn fixture plus a JSON round trip, not a new real deployed-transport test.

### Saved execution evidence inspected

- `R10-E-SERIALIZATION-focused-green.log`: complete saved log read; **91/91 tests across seven files**, 11.96 seconds. This is the author's run, not a reviewer rerun.
- `specs/038-omnicommerce/r10-release-e-serialization-evidence.md`: complete document read, including reported test lint success, the unchanged ten-error source lint baseline and zero added-line diagnostics.
- Original `R10-release-e-full-guard.log`: actual TS2345 excerpt at the public ServerFn handler read; original failure retained. Independently verified SHA-256 `797e56d0cb68b22a92747075fc192dc808e99218871177f9e6ff9038c91a1b08`.
- Original `R10-release-e-blocked-local-only.json`: independently verified unchanged SHA-256 `ae9096ea6ed7d77b53684e6b5e2c6fa010f790cc061b7cce01c44f56f2dfc3c0`.

The evidence does not relabel the earlier failed bba278e guard as passing. The author explicitly records that the corrected candidate's full TypeScript/protected guard remained pending.

## FAILED

No new P0/P1/P2 source findings. The historical full guard on bba278e failed and remains preserved. No exact 9a835df guard pass is claimed in this receipt.

## BLOCKED

The assigned validation helper must complete the unchanged protected guard on the exact clean `9a835df41c6d24a0654d657395deacf3130af028` candidate. Source approval alone does not make E locally ready.

Root's automatic-review publication hold remains in force. No feature push, main promotion, deployment, signed-in acceptance or other remote-write permission is supplied by this review.

## NOT DONE

No source/ledger/STATE/aggregate/lease changes, compiler, tests, manifest/fingerprint generation, package installation, app build, SQL, provider call, remote Git write, deployment or browser/live acceptance. The only reviewer write is this unique local receipt.

## NEXT

Root and the validation helper should bind the exact full-guard result to 9a835df. If it fails, retain the actual diagnostic and review any subsequent source correction as a new delta. Keep publication authorization and live acceptance separate from source and local-guard outcomes.

## SKILLS TABLE

| Skill / instruction | Invoked how | What it changed |
| --- | --- | --- |
| Actual installed wb-workbuddy catalog | Previously loaded the actual local catalog | Selected installed source-review capability. |
| wb-expert-code-review-expert and complete persona | Previously read actual installed skill and full expert persona | Exact-delta review, complete changed code/test/evidence and explicit execution limits. |
| Repository security-review | Previously read the complete actual skill | Checked public/private data authority, explicit projection and error boundaries. |
| Applicable actual Release E AGENTS | Previously read for this worktree; no applicable instruction path changed in the three-file delta | Preserved owner isolation, no heavy execution and evidence discipline. |

Self-score: **9/10** for this scoped source correction. Field projections and failure provenance were checked independently; compiler and release acceptance remain with their assigned owners.
