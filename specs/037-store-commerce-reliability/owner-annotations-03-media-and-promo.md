# Spec 037 — Owner annotations A29–A31 (additive)

**Evidence:** Owner's two /admin/store/products selections and one /store selection, recorded in Agent 2's `agent2-a29-a31-media-early-access-20261124.md` on PR #181 head `219a142aa319d592c83bf13fb26934f3130e2558`. Screenshot pixels are not independently attached here. This file extends, never replaces, A01–A28. No source or targeted test proves a production deployment.

## 037-A29 — Product thumbnails and video preview
- **Screenshot annotation / requirement:** Owner A29, /admin/store/products, genuine image/video thumbnails and an optional on-demand media preview.
- **URL, React UI:** /admin/store/products; `AdminProductThumbnail.tsx`, `admin-product-media.ts` and `admin.store.products.tsx`.
- **Backend / tables / MCP:** Ordered `product_images`, `video_poster_url`, `thumb_url`, `video_url` projections for the authenticated merchant list.
- **Role:** Authorized merchant staff/admin. **Current observation:** Agent 2 PR #181 source shows static image/poster/video badge, controlled preview and truthful missing media; not on deployed main.
- **Desired acceptance:** Real lead image, correct poster/video badge, accessible on-demand player, no mass autoplay, no unsafe URL scheme, no false seller-media upload claims.
- **Priority / dependencies / security:** P1; A07/A08/A30; media origin, content rights, URL injection and keyboard/scroll behavior.
- **Implementation:** Recover newest Agent 2 commit without replacing existing product/media permissions or private QA exclusions.
- **Tests / expected outcome:** Agent 2 `037-a29-a31-store-media-early-access.test.ts` 8/8 and expanded 57/57 source evidence. Re-run integrated test, real media fixture, broken link, touch, focus, five viewports and backend media readback.
- **Review / GitHub:** Draft PR #181 source head `219a142aa`, no APPROVED GitHub review; cross-lane review still pending.
- **Lovable / production acceptance:** No exact-source deploy or authenticated video/image QA evidence.
- **Status:** `FOCUSED_TESTED`; **remaining blocker:** Integration, independent review, real asset and live role tests.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] authenticated live accepted [ ] final owner accepted.

## 037-A30 — Product management responsive action layout
- **Screenshot annotation / requirement:** Owner A30, /admin/store/products, compact actions that remain fully usable on narrow screens.
- **URL, React UI:** /admin/store/products, `admin.store.products.tsx`, product list title/media and Edit/Preview/Media action controls.
- **Backend / tables / MCP:** Existing product mutation/preview guards, no new publication or deletion authority.
- **Role:** Authorized merchant/admin. **Current observation:** Agent 2 source moves title to its own row and wraps secondary actions; production visual behavior unverified.
- **Desired acceptance:** No clipped or overlapping actions at 320/375/493/768/1280px; usable keyboard/touch, safe long localized titles, clear button purpose.
- **Priority / dependencies / security:** P1; A07/A08/A29, inadvertent destructive actions from overlap.
- **Implementation:** Integrate current Agent 2 UX with Agent 3 catalog taxonomy and existing finance/product permission boundaries.
- **Tests / expected outcome:** Agent 2 A29–A31 source tests 8/8 and broad 57/57; merged focused cases, screen screenshots and no overflow, real Edit/Preview/Media use with protected QA product.
- **Review / GitHub:** Source PR #181 `219a142aa`, independent cross-lane review and merger remain open.
- **Lovable / production acceptance:** No verified deployed UI and five-viewport acceptance.
- **Status:** `FOCUSED_TESTED`; **remaining blocker:** source convergence and authenticated responsive visual proof.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] authenticated live accepted [ ] final owner accepted.

## 037-A31 — Early access promo OFF/ON policy
- **Screenshot annotation / requirement:** Owner A31, /store, hide/show early-access promotional copy only when its audited admin setting permits; include member-facing pages.
- **URL, React UI:** /store; /product/:slug; /admin/store/settings; /admin/features; /membership/overview, /membership/playbook, /membership/success; `StoreSettingsOperations.tsx` and `feature-flags.tsx`.
- **Backend / tables / MCP:** `feature_flags.store_early_access_promo.enabled` defaults false; audited admin-only `setFeatureFlags`, read-only `admin_feature_flags`.
- **Role:** Admin controls setting; Guest, current Free, Plus, Pro, Elite shoppers see correct enabled/disabled promotional text. **Current observation:** Agent 2 reports real backend flag OFF and audit readback, but old public UI source is still deployed.
- **Desired acceptance:** OFF suppresses 48h/72h promo claims across site and member pages; ON shows only accurate eligible marketing. The toggle is excluded from bulk-enable and never bypasses `early_access_until`, quote, product gating, memberships or payments.
- **Priority / dependencies / security:** P1, rising to P0 for any server eligibility bypass; policy authorization, misleading marketing, current-vs-historical membership interpretation.
- **Implementation:** Integrate Agent 2 admin policy switch, default OFF and display-only gates, preserving finance/product guard. Do not change a live feature flag without owner-approved QA fixture.
- **Tests / expected outcome:** Agent 2 targeted 8/8, broader 57/57 source suites; verify admin/stranger access, audited save+readback, OFF/ON across real role accounts, 320/375/493/768/1280 and no stale cache/campaign claims.
- **Review / GitHub:** Agent 2 PR #181 `219a142aa`; zero APPROVED GitHub reviews.
- **Lovable / production acceptance:** Backend OFF alone is not UI acceptance; exact source deploy and cross-role live proof missing.
- **Status:** `FOCUSED_TESTED`; **remaining blocker:** admin policy review, deployed UI and real role/page ON/OFF receipts.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] authenticated live accepted [ ] final owner accepted.

## Crosswalk
A29/A30 extend existing 037-07, 037-14, 037-16 workstreams; A31 extends 037-14/037-15 and admin feature settings. Preserve all original 18 workstreams and 16 merchant MCP families.
