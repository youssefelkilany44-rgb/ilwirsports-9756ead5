# Static GLB inspection — release-owner preflight

This is a source candidate. Agent05 reserves its forward migration version, verifies native target behavior, deploys through the protected release, and records authenticated acceptance. Agent03 must not apply it. Existing image/video finish authority is unchanged; the additive v2 finish accepts only static GLB upload jobs with a complete matching inspection receipt. Public PDF support remains unavailable.

## Dependencies and contract

Apply only after the exact media-library schema and media-lineage identity triggers/finish authority. Confirm actual constraint names store_media_assets_path_check, store_media_assets_mime_check and store_media_uploads_mime_check before applying; stop on drift. Existing triggers must be enabled. The migration is transactional, forward-only, uses short lock/statement timeouts, and contains no data or bucket deletion.

The application inspects the complete GLB2 structure, checks every resource/span/index/finite coordinate, rejects authored URIs, extensions, animation, skins, morphs and compressed geometry, and sequentially decodes embedded PNG/JPEG textures using the existing bounded raster decoder. It hashes the original bytes, publishes them immutably, and verifies exact public size/MIME/hash before calling finish_store_media_upload_v2. The receipt records profile, SHA-256, MIME, byte length, counts, resource charges and computed world bounds. SQL validates the exact shape, budgets, actor/current role, owned live lease and job origin before atomically writing asset and ready job. SQL cannot independently decode storage bytes; that application boundary and service-only grants remain necessary.

Caps:20MiB file;512KiB JSON;128 nodes;64 meshes/rendered primitives;600k rendered vertices;200k triangles;32 materials;4 textures/4MP decoded aggregate;16MiB conservative geometry charge; finite scene coordinates within ±1,000,000. Geometry charge includes distinct renderer buffer-view copies, accessor outputs and a conservative missing-normal reserve; it is not BIN length. These are policy caps, not a claim of actual Workers CPU/mobile GPU acceptance.

## Native and storage gates

- Verify service_role is the actual application role and SECURITY DEFINER owners are the approved migration owner, not an untrusted login; anon/authenticated must have no execution on finish_store_media_upload_v2 or the capability RPC.
- Exercise actual SQL with admin/store-manager and denied roles; missing/wrong actor or lease, expired lease/job, wrong origin/MIME/path/hash/size/receipt, negative/fractional/oversized counts, null/unknown keys, reversed/non-finite bounds, duplicate/different receipts, direct service-role model insert, inspection mutation and ready-job replay must fail safely as appropriate. Preserve all six legacy finish formats and their lineage checks.
- Confirm the private staging bucket stays private and restrictive storage policy remains enabled. Inspect real public store-assets bucket policy. The migration appends only model/gltf-binary to existing non-null allowlists; a null unrestricted allowlist stays null. Existing size limits are not increased. Capability is false if either bucket cannot hold20MiB or if the receipt trigger is absent/disabled.
- Run an authorized isolated model fixture through signed upload, actual storage read-back, public HTTP decoding and exact ready receipt. Retry after a lost response, refresh job recovery, archive/unarchive, wrong-role, cancelled/expired job and A→B→A must be observed in the actual app.
- Measure accepted maximum fixtures within the deployed Workers CPU/memory budgets and representative mobile viewer budgets before activating the capability. Passing Node fixtures or having an installed Three dependency does not establish that runtime result.
- Agent05 updates/reviews the reference-index GLB recognition and future product model reference source before any physical deletion can be enabled. Existing image-only placement selection remains unchanged. A library model is not a product attachment.

## Recovery and acceptance limits

On processing/HTTP/receipt failure, the owned job remains recoverable under the existing bounded retry policy; never delete another actor's staged object or cancel a server job merely because a component unmounted. An immutable ready receipt is the authority after lost client responses. Physical deletion stays blocked. Roll back dependent callers before any rollback of the additive RPC; retain assets, inspections, jobs, source lineage and migration history. Record exact deployed source identity and actual browser/storage/native results separately from source tests.
