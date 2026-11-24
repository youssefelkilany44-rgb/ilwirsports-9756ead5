# Round 4 owner media decisions and agent workflow

Read-only production baseline: all five anonymous catalog rows, 34 variant rows and 11 gallery rows. See agent03-round4-catalog-media.json for product IDs, actual URLs, status, decode dimensions and ordering. 20 PDP viewports, four storefront viewports, four flagship video interactions. No customer/paid files inspected. Public variant view does not expose a variant-artwork mapping.

## Proposed repairs (not applied)
- Obsidian Energy: existing four 1254px square photographs, portrait poster and video decode successfully. Preserve them. If the owner wants a dedicated still grid card, select the existing signal-jersey gallery photo by its ID from action=list; otherwise retain present video behavior. No broken-storage replacement justified.
- Quranic Duas: dedicated grid and primary reference the same working 1600x2000 cover. Preserve both and the three legitimate gallery photos. No paid original access.
- Momentum, Ascend, Relentless: shared legitimate 512px brand icon, not three distinct product visuals. No distinct approved artwork located in tracked public assets. Owner can supply licensed artwork for each; do not fabricate or repurpose unrelated images.

## Agent 01 workflows (candidate; registration and authenticated acceptance pending)
1. Discover product IDs using existing merchant catalog listing; call store_manage_product_media action=list with the exact product_id. It returns gallery IDs and independent resolved references. An active flag is not itself proof of anonymous publication.
2. Discover approved assets with store_media_library_list. Read store_media_library_get with exact asset ID; checks object path, bytes, detected format and SHA-256. Never guess a URL.
3. Create public-licensed media upload using store_media_upload_create (new request UUID, name, folder, MIME, exact bytes, publicLicensed=true). PUT file to signed staging URL, keep token private. Call store_media_upload_job action=finalize; then status if interrupted. Ready receipt returns the verified asset ID and public URL. Do not confuse upload readiness with product or page publication.
4. Change only a grid thumbnail or video poster: store_manage_product_media with product_id, action=set_grid_thumbnail or set_video_poster, and exactly one asset_id / existing gallery image_id / explicitly provided public artwork_url. Omit confirm to inspect diff; confirm only the exact action/inputs and returned diff_hash after owner approval. List/read back again and check public PDP/store. Agent02 replay/event reconciliation still required for release.
5. Existing gallery mutations use add/remove/set_alt/reorder/make_primary with preview and diff_hash. Never remove last live image; never reorder based on guessed IDs.
6. For video frame capture use the merchant browser frame extractor with authorized video, timestamp and preview; save its JPEG as new public artwork and select a verified reference. No server-side extraction tool is claimed.
7. Inspect store_get_media_usage for known product, collection, homepage, store version, article and visual page revision references. It is bounded and not an authoritative reverse index; physical deletion remains blocked.
8. Recover uploads via status and retry/finalize; do not repeat ambiguous confirmed product mutations or claim publication from an unverified receipt. For page publication use existing separate draft/release confirmation.

No bulk correction executed. Source-level fixes require Agent05 integration and live validation.
