Task: T-014-054 preview parity with the published PDP
Evidence: SOURCE+TESTED_LOCAL
Date: 2026-09-21

SKILLS: ilwir-codebase-workflow, react-testing, react-patterns

## Architecture truth

Preview and live are the SAME component. There is no preview-only render path:

| Route | Render |
|---|---|
| `src/routes/admin.store.preview.product.$slug.tsx` | `<ProductDetail slug={slug} source="preview" mode="sandbox" />` |
| `src/routes/_tabs.product.$slug.tsx` | `<ProductDetail slug={slug} source="live" mode="real" />` |

`ProductDetail.tsx` is documented in-file as "Single source of truth for the
storefront — rendered live (public) and preview (admin). Never fork."

`useStorefrontProduct(source, slug)` branches only on the data source: for
`source === "preview"` it reads the draft row, otherwise the published row. The
render tree, gallery, price helpers, and variant logic are shared.

## Verification

`src/test/pdp-preview-parity.test.tsx` — 6/6 PASS:

1. The preview route imports `ProductDetail` and passes only `source="preview"` /
   `mode="sandbox"`; there is no `PreviewGallery` or preview-only path.
2. The public route imports the same module with `source="live"` / `mode="real"`.
3. Same media in → byte-identical `srcset` output for the hero ladder
   (AVIF + WebP rungs at 320/480/640/960/1254, matching T-014-024).
4. Same thumbnails/counter for the same media list.
5. `formatPriceCents` is imported by `ProductDetail`, so price rendering is
   shared rather than re-implemented for preview.
6. Negative control (below).

## Negative control

The parity assertion must prove a SHARED component, not a coincidence. The
control changes the media list and requires the emitted hero ladder to move:

- signal-jersey media → hero srcset contains `signal-jersey-640.avif`, and does
  NOT contain `match-kit-640.avif`.
- match-kit media → hero srcset contains `match-kit-640.avif`, and does NOT
  contain `signal-jersey-640.avif`.

A forked render that merely resembles the public PDP would keep the old rungs
and fail this control. The control is scoped to the hero `<picture>`; the
thumbnail rail legitimately carries every image's 320w rung.

## Not done

- The task's DEPLOYED_BROWSER half is not met: the deployed build
  `fe319cb6d` predates all Wave 2–5 work, so a browser walk of the deployed
  preview route would not exercise this code. Recorded as GIT ≠ LIVE, not as
  passing.
