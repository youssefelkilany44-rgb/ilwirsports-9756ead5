# Release E public homepage serialization contract

## Pin and actual failing evidence

- Worktree: `D:/app/ilwir-omnicommerce-release-e`
- Branch: `release/omnicommerce-e-storefront`
- Correction base: `bba278ea730655a6e3296a49c8c5d5492f0be9da`
- Release base remains `d7738d4d0442f2cab3c7acb4415f4b2793fb54e9`.
- Ownership: shared-bus `R10-E-SERIALIZATION-OWNERSHIP.json`.

The actual unchanged full guard on clean `bba278ea7` failed at 2026-11-25T01:21:09.263Z with TS2345 at `src/lib/store-public.functions.ts(170,83)`. The rejected boundary is `getLiveStorefrontContent`'s TanStack ServerFn return. The guard truncates the nested compiler diagnostic at 1,500 characters.

Preserved original evidence in `D:/app/ilwirsports2/_codex_work/.agentic/ilwir/omnicommerce/`:

| Artifact | SHA-256 verified unchanged during repair |
| --- | --- |
| `R10-release-e-full-guard.log` | `797e56d0cb68b22a92747075fc192dc808e99218871177f9e6ff9038c91a1b08` |
| `R10-release-e-blocked-local-only.json` | `ae9096ea6ed7d77b53684e6b5e2c6fa010f790cc061b7cce01c44f56f2dfc3c0` |

This is the red execution evidence. No expanded compiler message is claimed.

## Source diagnosis and correction

The handler defined `ReferencedPublicProduct` as `{ id: string; [key: string]: unknown }`. The canonical hydration helper returns its generic row type, so this unknown-valued index signature reached `section_products` unchanged. Inspection of the installed TanStack serializer shows that unknown values fall through to `SerializationError<"Type may not be serializable">`; a query DTO must describe the actual public JSON/scalar fields.

The correction imports the existing generated `Database` type and derives the reference response from the four public catalog view Row authorities. The explicit public product column projection, generated schema, and hydration implementation were inspected together.

- All existing public product fields retain their generated scalar/Json types.
- The nine capability columns remain optional to reflect the canonical reader's existing missing-column fallback.
- Images and hydrated variants/packages have their generated public-view field types.
- Variant `available` remains optional to reflect its existing fallback to the base variant projection.
- No unknown index signature, new `any` cast, serializer override, or serialization round-trip workaround is introduced.

The source diff changes only a type import and type declarations. Query filters, explicit column lists, bounded ID/slug queries, deduplication, public eligibility/QA policy, metadata-only administrative reads, child hydration, and runtime return statements are unchanged. The UUID correction, outside-grid authored hero behavior, SSR/browser normalization, and safe failure/retry contract remain untouched.

## Focused evidence

The existing public-read suite no longer casts the server function through `unknown` into a manually invented return shape. It calls the actual typed server function, so the next full guard also checks the test assertions against the real serializable result.

One additional behavior regression verifies nested public metadata, FAQ, pillars, customer input schema, media, capability fields, images, and variant availability survive the response and JSON round trip. Snapshot-private product data remains excluded.

Command:

```text
node node_modules/vitest/vitest.mjs run --project unit --maxWorkers 1 --minWorkers 1 src/test/038-r10-featured-hero.test.tsx src/test/038-r10-homepage-public-products.test.ts src/test/038-r10-homepage-normalization.test.ts src/test/038-r10-homepage-recovery.test.tsx src/test/036-r224-public-storefront-ssr-policy.test.ts src/test/omnicommerce-03-homepage-theme.test.ts src/test/store-normalize-product.test.ts
```

Result: **91/91 passed across seven files, one worker, exit 0**, 11.96 seconds.
Log: shared-bus `R10-E-SERIALIZATION-focused-green.log`.

Changed test-file ESLint: **exit 0**. Existing source-file lint remains **10 errors, zero warnings**, exactly matching `bba278ea7`, with **zero diagnostics on added lines**. Logs: `R10-E-SERIALIZATION-test-lint.log` and `R10-E-SERIALIZATION-lint-comparison.json`. Unrelated baseline lint is unchanged.

## Compiler coordination, release hold, and recovery

An initial diagnostic acquisition attempt detected A01's active guard/compiler and launched no compiler. Its unique blocked receipt is `R10-E-SERIALIZATION-tsc-diagnostic.json`. A03 subsequently acquired the shared lease; neither active lease was changed. Root then authorized using the existing actual failed guard as red evidence and assigning the next heavy slot to the corrected candidate's full guard. The prepared second diagnostic was not launched.

**Full TypeScript and unchanged full guard on this correction remain pending.** The focused unit tests do not establish compiler acceptance. Root's validation helper owns fresh guarded execution after receiving the exact new clean pin and source freeze; expanded diagnostics should be captured if that gate still fails.

No guard changes, local app build, package/lock changes, registry edits, SQL, generated fingerprint, push, PR, main mutation, deployment, or other remote write occurred. Original failed receipts remain immutable. The automatic publication hold remains in force; source review and compiler acceptance are separate from publication.

Only this evidence document, `src/lib/store-public.functions.ts`, and its existing public-read test change. Recovery is a normal revert of this correction commit; the original UUID/hero/retry history remains intact. Root owns aggregate handoff/state and release promotion.
