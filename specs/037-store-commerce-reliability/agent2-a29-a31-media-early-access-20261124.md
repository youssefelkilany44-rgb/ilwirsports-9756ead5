# Spec 037 — Owner browser comments A29–A31 (24 Nov 2026)

Source: owner annotations on /admin/store/products (two selections) and /store (one selection). These are **new IDs**, appended to existing A01–A28. Agent 5 owns the canonical acceptance ledger and must incorporate A29–A31 without renumbering.

## A29 — Media thumbnails and video
- Merchant index now projects the product's real product_images (ordered by position), video_poster_url, thumb_url, and video_url.
- Shared thumbnail component renders static poster/image, or a truthful unavailable-media icon. If a video URL exists it shows a Video badge, but never autoplays dozens of videos.
- Read-only Media action opens an accessible dialog with on-demand video controls or a still image. URLs are restricted to HTTP(S) and app-relative paths.
- This is media **preview**, not a successful TikTok/Shopee seller-media upload or proof that the asset rights have been verified.

## A30 — Mobile admin card ergonomics
- Product title/detail row now has its own full-width column instead of competing horizontally with every action.
- Admin secondary actions form a distinct, wrapping row beneath the title; Edit/Preview and media remain available without opening the product editor.
- No changes to product mutation authority, delete/order history guards, or publication permissions.
- Agent 5 must run Ego Lite/Chrome QA at 320/375/493/768/1280 px, including no clipping, touch and keyboard, and actual image/video records.

## A31 — Early Access promotional feature toggle
- New feature_flags key: `store_early_access_promo` — **default false**, policy switch excluded from bulk enable.
- Admin-only audited setFeatureFlags writes and admin-truth read at Store Settings; feature appears in the existing Admin Features panel.
- Store promotional teaser and greeting and Store membership-banner promotional text now check this flag.
- Membership plans, feature comparison, Overview, Playbook and Success hide **marketing claims** about 48h/72h early drops while the flag is OFF.
- This is deliberately a **promotional display flag**, not a bypass of product-level early_access_until, publication or quote restrictions. If product-gating semantics are changed, Agent 1 must review the quote and server guard first.
- Production feature flag was explicitly saved OFF and audited; the new frontend source is NOT deployed, so the existing live site may still display old promotional copy. Do not claim completed UI rollout.

## Validation and release
- A29–A31 targeted Vitest 8/8 PASS; expanded Admin Features, membership, defaults and media regression 57/57 PASS across five suites. Full project TypeScript 8GB heap exit 0. Git diff --check and source diff review 0 findings.
- Strict full-repository ESLint remains red due substantial existing Prettier/CRLF, Fast Refresh and explicit-any findings in touched old files; no claim of full lint acceptance.
- The existing Admin Features test was updated from a brittle "only last switch is policy" assertion to validate *all* policy switches are excluded from bulk enable. Initial 56/57 correctly failed, then rerun 57/57 passed.
- The trusted live `feature_flags.store_early_access_promo` key was saved OFF with audit evidence. Old deployed storefront still displays the teaser until reviewed source is published. No inventory, payment, member entitlement or customer changes.
- Protected guard, commit/push and live QA remain separate until verified.
- Preserve existing QA fixture data; NEVER publish, delete or alter QA products to make visual tests look green.
- Agent 5 must incorporate these three IDs into its canonical 28-item ledger (now 31 owner IDs) with distinct SOURCE, TESTED, REVIEWED, MERGED, DEPLOYED, LIVE_ACCEPTED stages.
- Source changes are owned by Agent 2; avoid overlapping edits to Storefront.tsx when integrating Agent 3 taxonomy.
