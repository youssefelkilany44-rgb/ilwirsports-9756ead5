# Agent 03 — OmniCommerce theme/media handoff (2026-11-24)

Status: partial implementation; not live accepted. Base: 34a9ffd7c40288ed359d3195bb11bd9a9414060c. Branch: feat/omnicommerce-03-theme-media. Separate clone: D:/app/ilwir-omnicommerce-agent03. The full standalone OmniCommerce master document was not located; this slice follows the owner Agent 03 task and existing Spec 037 contracts. Agent 05 owns integration and deployment.

## Source manifest
- src/lib/store/homepage-theme.ts: typed bounded seven-kind authoring schema, URL safety, opt-in version projection. Public rendering currently supports hero_banner, rich_text, countdown only. Other four kinds remain authorable legacy sections, not represented as complete public support.
- src/lib/store-admin.functions.ts: validated staged edits; direct published status rejected.
- src/lib/mcp/tools/draft-edit-store-section.ts: validated patch against existing row; remains audit proposal, not confirmed application. Agent 01 to coordinate shared executable draft contract.
- src/lib/store-public.functions.ts: reads only opted-in published theme sections from active store-version snapshot; legacy launch lock and authoritative live product catalog preserved.
- src/components/store/useStorefrontData.ts, Storefront.tsx: authored CTA, responsive hero artwork, alignment, rich copy, real countdown, ordered supported sections; product CTA only for currently returned catalog product. No pricing changes.
- src/routes/admin.store.homepage.tsx: staging workflow, preview/release links, duplicate, unsaved changes, narrow layout, mobile/desktop section preview; existing arrow ordering still non-atomic.
- src/test/omnicommerce-03-homepage-theme.test.ts: contract and negative fixtures.
- Separate baseline repair: src/integrations/supabase/previewAuthStorage.ts restored exactly from 03ff8f83e (same-day prior guard restoration); only lost revision protection differed. Preserve during integration. No other agent registry/pricing/scheduler changes.

## Agent 01/02/04 interfaces
Existing store_manage_product_media supports confirmed image ordering, primary selection, video/poster and spin fields through product authority; attach_product_media_with_confirmation handles existing image attachment/import. admin_attach_product_video is older separate adapter. Reuse Agent 02 product/variant authority; no parallel inventory/pricing writes. Agent 04 typed PDP sections and article hero metadata remain separate; shared asset IDs, job status and references still need agreement. Do not register competing tools.

## Acceptance matrix (all live gates OPEN)
- Domain 5: existing product media operations inspected only; shared library, signed image/video upload, actual frame extraction/background worker, asset dedup/reference protection, variant media, explicit grid thumbnail, crops/derivatives, folders, article/collection/social assets and supported 3D remain open. No fake media generated.
- Domain 6: verify working-copy edit, duplicate, ordered hero/countdown/rich-text, draft/live isolation, approved release and rollback; use 320,375,768, desktop; long copy, keyboard, reduced motion, no overflow/hydration/broken references. Remaining nested blocks, atomic reorder, global settings, dynamic collections, templates, landing pages, navigation, media picker, undo, and timed release automation open.
- Domain 7: canonical product CTA safety only in this slice; real premium links, OG/QR/WhatsApp validation and checkout/share integration remain open.
- Browser evidence/screenshots: none for this branch yet; Agent 05 to deploy integrated source then test isolated fixtures. No production changes; no migrations authored or applied. Use existing release version and rollback workflow, not a new parallel catalog.
- Baseline regression: mcp-boundary-audit expects 150 non-helper files; base tree has 170. Agent 01 owns registry; do not change count test to conceal failure.
- QA evidence: initial focused suite 79/80, new suite 21/21. Final rerun and typecheck results to be recorded in release report; no claim of completed full scope.
