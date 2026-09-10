# ILWIR SPORTS Store Agentic Import Proof - 2026-07-18

## Shopee short-link truth + inline media recovery - 2026-07-19

- Root cause fixed: the public-reader parser used whitespace matching that could cross the newline after an empty `Title:` field and capture `URL Source:` as the product title. Title parsing is now line-bounded.
- Reader responses that contain CAPTCHA, unavailable-page, login-required, language-selector, or `URL Source:` title shells are rejected as blocked pages with zero product truth.
- The tested Shopee short link resolves to a marketplace path but the public response is login/CAPTCHA protected. ILWIR does not bypass access controls and does not claim universal scraping.
- The Store import preview now includes direct multi-photo upload. Uploaded real product media is compressed/stored through the existing signed upload path and attached to the inactive preview, up to eight images.
- Apify dataset JSON remains the repeatable structured fallback for supported actors. Manual real-photo/fact input remains the fastest fallback for one product.
- Publication truth is unchanged: positive verified price, real stored media, substantive description, and relevant variant/shipping/identifier facts are required. Nothing auto-publishes.

## Identity and build proof - 2026-07-19

- Avatar crop now supports `Fit whole photo` and `Fill the circle`, with the 512x512 saved image matching the selected mode.
- Nested duplicate avatar rings were removed; `AvatarTier` owns the visible ring. Profile names use the shared tier-name component with overflow-safe text.
- TanStack dynamic navigation callbacks were updated to the current `never` callback contract while preserving existing search/parameter state.
- Windows-only Vite MCP path normalization prevents the plugin's slash mismatch from aborting local builds; production/Linux behavior is unchanged.
- Proof: parser tests 4/4, focused touched-file lint clean, full TypeScript clean, and production Vite build clean. The repository still contains unrelated historical `no-explicit-any` lint debt.
- Auto-sync commits `7eeedb6fc` and `09c60ad29` reached the source repository. Worktree is clean and no `autopilot_error.txt` remains.

## Remaining production proof order

1. Deploy and retest the exact Shopee link; verify honest blocked/empty status.
2. Upload real photos in the preview; save draft; verify stored images in phone preview and public PDP.
3. Complete product truth and pass the server validator.
4. Explicitly publish one product and verify Google/Meta/TikTok feed rows.
5. Complete real checkout, payment, receipt, fulfillment, cancellation, refund, and stock proof.
6. Run the equivalent MCP evidence/confirmation chain with owned or licensed media only.

## External platform state

- Google AdSense shows `Review requested` and `Getting ready` for `ilwirsports.app`. Ownership is verified. This is an external review state; do not resubmit repeatedly or claim approval.
- The required ads.txt record is `google.com, pub-8601180242474373, DIRECT, f08c47fec0942fa0`.
- AdSense may temporarily show `ads.txt: Not found` while its crawler refreshes. The live file, not the dashboard delay, is the source of truth.
- Yandex ownership file added at `/yandex_281a259ff2e273e1.html` with verification token `281a259ff2e273e1`. Click Verify only after that file is deployed and returns HTTP 200 publicly.
- Post-sync live check: the Yandex path returned the ILWIR app shell (26,358 bytes), not the 263-byte verification file. This proves Git/Lovable sync completed but the production deployment had not yet landed.

## Production channel-feed evidence

- Google XML, Meta CSV, and TikTok CSV endpoints return HTTP 200 with correct content types, ETag, Last-Modified, and caching headers.
- At the 2026-07-18 check, all three production feeds contained zero product rows: Google XML had only the channel shell; Meta and TikTok had only CSV headers.
- Therefore the honest state is: endpoint transport is healthy, production catalog inclusion is empty.
- Current source already accepts published storefront products and contains taxonomy/identifier diagnostics. Production must deploy the current source before feed inclusion can be re-proven.

## Agentic Import milestone

- Single-URL import is now a two-step admin flow: `Fetch preview` -> review/edit -> `Save as draft`.
- The preview exposes title, description, price, currency, product type, GTIN, MPN, source brand, source URL, and up to six real source images.
- Admin can remove bad images before saving. Missing price/media and partial bot-blocked imports are shown honestly.
- Imported source brand and identifiers are retained in draft metadata for audit. Images are copied into ILWIR storage and may receive an ILWIR-branded variation through the existing fail-soft image pipeline.
- Variants are never invented. The UI explicitly requires real size, color, stock, shipping, and identifiers in the full editor.
- Saving remains draft-only (`is_active=false`). No auto-publish, checkout, payment, order, or fulfillment path was changed.

## Verification

- Full TypeScript: clean.
- Focused Store feed tests: 6/6 passed.
- The large legacy product editor still has historical `no-explicit-any` lint debt. New formatting findings were corrected; full-file lint is not claimed clean.

## Next Store chain

1. Deploy current source and prove all three feed bodies contain the intended published product rows.
2. Run one real URL import end to end in production: source extraction -> preview -> edit -> save draft -> stored images.
3. Complete real variants/media/shipping/returns for the founder's first product.
4. Run the publish validator and public phone preview.
5. Publish one real product, revalidate Google/Meta/TikTok rows, then submit each catalog to its platform.
6. Keep AliExpress auto-fulfillment deferred until funded-account, LVG tax, supplier, reconciliation, refund, and delivery-risk decisions are real. Shopee remains affiliate link-out only unless an official supported fulfillment path exists.

## Agentic Import reliability pass - 2026-07-18 15:00 MYT

- The false `private/internal address` diagnosis is removed for public AliExpress/Shopee URLs. Literal localhost, private IPs, unsafe schemes, and unsafe redirect destinations remain blocked by the SSRF guard.
- Marketplace URLs are normalized and tracking parameters are removed. The importer records a visible stage report for normalization, direct fetch, and the public-reader recovery path.
- AliExpress reader proof used item `3256809134313915`: HTTP 200 returned the real title and product image candidates. The reader timeout is now 22 seconds because the observed response took about 15 seconds; candidate URLs still run concurrently.
- Reader parsing now removes marketplace suffixes from titles, rejects logos/search icons/tiny GIFs, prioritizes high-resolution product media, and discards marketplace navigation/legal boilerplate from descriptions.
- The admin Product flow is explicitly `URL -> extract -> ILWIR polish -> media protection -> editable draft`. Nothing publishes automatically. Recovery guidance remains Apify dataset URL, real photo/facts upload, or another public supplier page when login/CAPTCHA prevents extraction.
- The admin notification bell now routes to `/admin/notifications` and no longer displays a fake unread dot.
- MCP now includes admin-only `ilwir_generate_product_media_plan`: it reads real product/image fields and returns four rights-aware ILWIR SPORTS shot prompts, truth locks, negative prompts, and an approval gate. It does not mutate a product or publish media.
- Brand protection: unknown image rights automatically downgrade product redesign to non-destructive catalog framing. Product shape, material, color, features, accessories, logos, and claims are locked. Athlete prompts require sports bottoms/compression pants that completely cover both knees.
- Intermittent marketplace CAPTCHA proof: a later AliExpress reader request returned `Captcha Interception`. The parser now rejects CAPTCHA/unusual-traffic/access-denied pages as zero product truth, so another candidate or the recovery path is used instead of creating a fake product.
- Verification: full TypeScript clean; focused importer/brand/copy suite 7/7 passed. Synced through commit `a549d497a` on `origin/main`.
- Deployment boundary: the authenticated production tab still showed the old warning and old notification button during QA because the latest Lovable deployment had not landed. Do not claim the production importer fixed until the deployed UI shows the new stage report.

## MCP generated-media attachment - 2026-07-18 15:30 MYT

- Added admin tool `attach_product_media_with_confirmation` to close the plan-to-draft gap.
- Workflow: choose inactive product draft -> provide public generated image URL -> declare rights owned/licensed -> receive preview -> compare product truth -> call again with `confirm=true` -> rehost in ILWIR storage -> optionally apply non-destructive obsidian/gold catalog frame -> append to `product_images` -> audit.
- Live products are refused. Unknown rights are refused. The tool never publishes a product.
- Repeated attachment is idempotent by stored URL. If the audit write fails, the product-image row and uploaded storage objects are rolled back.
- Existing browser Product import and MCP now share `brandImageAssetForStore`; focused lint on all touched media/MCP files is clean.
- Full TypeScript is clean. Source synced through commits `8e18457b5` and `248b9a95e`; branch equals `origin/main`.
- Local Windows-safe preview is running at `http://127.0.0.1:5176/` and returned HTTP 200. It intentionally omits the MCP Vite plugin because that plugin has a Windows path-separator containment bug; production MCP remains in the normal config.

## Catalog truth + MCP publication gate - 2026-07-18 16:05 MYT

- Added one shared `validateProductCatalogTruth` contract for title, slug, description, verified positive price, stored image/poster, GTIN, and apparel variant fields.
- `upsertProduct` now enforces that contract server-side whenever a product would be active. Client UI, stale tabs, or alternate admin callers cannot bypass it.
- New products now start inactive instead of accidentally defaulting live.
- Added admin MCP tool `publish_product_with_confirmation`: first call returns truth errors/warnings and a publish preview; only an explicit second call with `confirm=true` can activate the product.
- MCP publication writes the audit record and rolls product status back if auditing fails. Repeated calls are idempotent for an already-published product.
- Corrected the legacy MCP FAQ/pillar publisher to the real ILWIR SPORTS pillars: Iman, Leadership, Workrate, Ikhlas, Respect. Its copy now states clearly that it publishes content fields only and does not activate the product.
- The malformed wrist-bottle row at MYR 0 with no image is now blocked by the server contract on its next write/publish attempt. No live catalog data was silently mutated.
- Evidence: full TypeScript clean (105.7 s), focused new-file ESLint clean, Store importer/copy/catalog truth tests 9/9. Auto-sync commit `bbf97c40c` reached the source repository.
- Production still served the old Products importer during authenticated browser QA. Application deployment remains required before claiming this milestone live.

## MCP supplier URL import + manifest proof - 2026-07-18 16:38 MYT

- Added admin-only `import_product_url_as_draft`, completing the MCP entry path from a public supplier URL to an inactive product draft.
- Browser admin and MCP now reuse `extractProductImportPreview`, so normalization, redirect-by-redirect SSRF checks, direct fetch, public-reader fallback, CAPTCHA rejection, media filtering, price honesty, and recovery guidance cannot drift between surfaces.
- First call is preview-only. `confirm=true` is required to create a draft; publication is never part of this tool.
- Source media is stored only when rights are declared `owned` or `licensed`. Unknown rights remain detached. Optional ILWIR framing is non-destructive; truth fields, variants, stock, identifiers, delivery, returns, and claims are never invented.
- Duplicate source URLs return the existing inactive draft. Media or audit failure rolls back the draft and uploaded storage assets.
- The generated MCP manifest was stale at 54 tools. It is regenerated at 58 tools and now exposes the complete Store chain: media plan, supplier URL import, confirmed media attachment, and confirmed publish.
- Evidence: focused MCP lint clean; Store truth/import/copy tests 9/9; full TypeScript clean. Source commits `4988d5fa2` and `28769081d` reached `origin/main`; the manifest artifact is pending the background sync commit.
- Production boundary remains unchanged: `ilwirsports.app/version.json` predates these commits and Lovable's project editor remained stuck on its loading screen. Do not claim the new MCP/import chain live until application deployment and authenticated production proof complete.
