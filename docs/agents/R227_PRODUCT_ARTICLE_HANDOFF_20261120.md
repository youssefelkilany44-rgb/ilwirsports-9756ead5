# Spec036 R227 — Gate Store Product Articles Behind Article Brain

**Date:** 20 November 2026 (Malaysia). **Branch:** `fix/036-r227-product-article-publish-gate`.

## Root cause verified in source
The legacy `onProductPublished` side effect inserted or re-published a deterministic template directly into `articles` as `published`, without the independent Article Brain factual/editorial readiness gate. This created a source-linked article immediately, so R212's `eligibleUnwrittenProductId` considered the product already covered and could not select it for the verified AI workflow. The legacy admin visibility wrapper also allowed a status change to publish pre-existing template drafts. On unpublish, the old broad update drafted *every* product article, including manually written or locked content.

## Source intervention
- A new public product is **queued as private planning memory** `product:<uuid>` / `product_published` / `research`; no article, sitemap URL, AI call, user record, customer order or advertising claim is generated at catalog publish time.
- The existing **hourly Article Brain** now recognizes this product-event priority alongside explicit owner priority. It alone can spend its existing daily bounded lease, source-check, compose, CAS, quality-gate, publish and request sitemap discovery.
- Existing product-linked drafts (including manually authored or locked) are never adopted or silently changed by a product publish event.
- Unpublish/archive only drafts `metadata.auto === true` articles that are *not* `manual_lock === true`, using exact article ID, product ID, current status and `updated_at` CAS. Other linked journalism stays untouched.
- The legacy admin `syncProductArticleVisibility` entrypoint calls the SAME source queue and safe withdrawal, never directly re-publishes templates. No parallel publisher, no new DB migration or AI spend.
- The Store publish continues independently if optional private editorial planning is unavailable; it returns an explicit failure receipt instead of falsely claiming Article Brain queued successfully.

## Tests and acceptance
- [x] New Store MCP matrix tests: physical, power_up, digital_download, external_link product publication queues research but leaves blog sitemap private; unpublish/archive auto-only; manual/locked/no-owner states preserved.
- [x] Existing store effects/metadata and R212 product-priority focused suites passed on the modified branch; one earlier full run was red because legacy fixtures lacked required `updated_at` and expected immediate low-value public articles; corrected those fixtures and updated the tests to the new contract.
- [x] Full four-file focused run PASSED **91/91** (Store MCP matrix 52, S019 effects 24, concurrency/metadata 8, R212 product priority 7), including legacy visibility wrapper; no live database writes.
- [x] Full 8GB TypeScript `--noEmit -p tsconfig.json` PASS (exit 0, 20 Nov MYT); no local build.
- [ ] Mandatory guarded diff/prepush, Lovable hosted build, protected GitHub review+merge.
- [ ] One Lovable production deploy only after exact GitHub source SHA sync, then verify both public hostnames' deployment IDs.
- [ ] Production source event acceptance requires a genuine *future* published product and Article Brain job receipt. Do NOT change a real product's visibility merely to manufacture a test. Google indexing, GA4 conversions, R225 gateway failures and GEO/AEO evidence remain independently open.

## Limits
This fixes **event handoff on successful product publication**, not the request for zero-delay AI creation. Article Brain still runs hourly and may defer for budget, hero work, insufficient factual source evidence or failed provider output. Public pages remain gated; no promise that Google indexes them. Existing published content is not modified by this source release.
