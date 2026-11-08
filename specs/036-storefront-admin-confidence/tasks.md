# Spec 036 — A / B / C / D task ledger for ALL 19 annotations

**Legend:** [x] means only the expressly named **phase/evidence** passed; does not mean published, browser-proven or full acceptance. [ ] requires action/evidence. No user data or payment mutation as part of read-only QA. Priority P0=checkout/permission gate; P1=functional/customer/support; P2=polish.

## Phase A — SPECIFY · CLARIFY · DISCOVER

- [x] A036-00 Create a dedicated cross-cutting spec instead of overwriting Spec 034 (sessions) or 035 (merchant MCP). Log 19 screenshots and comments, category paths, owner decisions, Shopify/Apify/TikTok reference links and safe release constraints.
- [x] A036-01 Identify source of RM104.50 vs RM110.00: package `MemberPrice` applies local 5% Pro math, sticky uses verified quote or catalog fallback. Same base kit RM110. Not a second product price.
- [x] A036-02 Inspect store health raw-table anonymous check. HTTP 206 is not proof of secure 401/403 denial; cannot paper over it. Full grant/RLS assessment open.
- [x] A036-03 Inspect marketplace export UI; source itself marks seller templates provisional, 0/22 ready screenshot is readiness failure, not a successful seller-upload test.
- [x] A036-04 Inspect 3D atlas: geopoints come from resolved city values; 140 unmapped city screenshot implies sparse source data, not necessarily broken WebGL.
- [x] A036-05 Inspect Store Brain server functions; current feature returns weekly analytics and **draft experiments**, no campaign scheduler/sender.
- [ ] A036-06 Obtain validated/current Shopee MY and TikTok MY **seller templates** and a rights-cleared public sample product URL / Apify fixture for integration tests. Do not invent category IDs.
- [ ] A036-07 Confirm every admin route's action ownership, staff permissions, logs, database read/write semantics and release state with precise failure proof.

## Phase B — IMPLEMENT / 19 owner annotations

- [x] B036-01 [P0, ANN 1] Local change: selected package price only displays validated server quote or regular base; unselected packages never claim assumed member/XP/promo amount. Added `pdp-price-presentation.ts` and focused pricing regression. Browser/role QA open.
- [x] B036-02 [P0, ANN 2] Local change: PDP hero removes premature local membership price and shares selected verified quote authority with sticky bar. Need guest/Pro/Elite/Plus, first-order, XP/promo, qty2, customization, cart/checkout tests before live pass.
- [ ] B036-03 [P1, ANN 3, LOCAL PARTIAL: responsive filter/search/table hint implemented; live mobile untested] Player Command Center directory: responsive 320/375/536 screens, filter wrap/search resizing, minimum 44px controls, focus/tab scroll and table hint; no classification or profile changes from read-only QA.
- [ ] B036-04 [P1, ANN 4, LOCAL PARTIAL: zero-geodata fallback implemented; real touch/zoom untested] Growth Atlas: if no city eligible, show a helpful no-data mode/list/direct admin directory instead of giant undifferentiated globe; actual points only when city confirmed and privacy aggregation passes. Verify touch/zoom/autospin/reduced motion and WebGL fallback.
- [ ] B036-05 [P1, ANN 5] Redesign Player Command Center IA: separate Find Players / Live Activity / Regions / Insights, readable context and safer admin action sheet, professional mobile toolbar, preserve role checks and retention.
- [ ] B036-06 [P1, ANN 6] Users insights: verify totals, signup cohorts, 7d active, online-now, geo completeness, top sports and privacy thresholds against live SQL snapshots; add missing-data and last-updated/source labels; no inferred locations.
- [ ] B036-07 [P1, ANN 7] Shopee .xlsx: validate actual generated workbook against official current seller template, category/parcel/size/SKU/media field mapping and file integrity; show all rejected records and fixes, prove accepted in authorized seller test.
- [ ] B036-08 [P1, ANN 8] TikTok .xlsx: same verification against current TikTok MY category template; do not add/remove predefined columns; test image URLs through Product Media Centre where needed.
- [ ] B036-09 [P1, ANN 9, LOCAL PARTIAL: safe in-admin copyable agent prompt and instructions; dataset MCP not implemented] Apify dataset URL help: display safe steps for obtaining `https://api.apify.com/v2/datasets/{id}/items?format=json` (or signed URL); normalize supported actor output, errors and sample, reuse preview+inactive draft pipeline; add protected ILWIR MCP dataset import preview/confirm if existing tools lack dataset URL. Do not expose API tokens in links/logs.
- [ ] B036-10 [P1, ANN 10] Any website URL / PagePilot-style importer: stage-by-stage progress, fallback/public-data adapter, allowed platform support (Shopee/Lazada/AliExpress/Amazon/Pinduoduo if permitted), source attribution, image-rights review and editable ILWIR branded draft. No CAPTCHA bypass/private scrape/silent publish.
- [ ] B036-11 [P1, ANN 11] Marketplace preflight: validated PDF/Excel field glossary, per-market category-specific templates, exact read-only export/rejection sheets, images compatible with authorized seller centres; current 0/22 ready must not be hidden.
- [ ] B036-12 [P0, ANN 12] Offers: prove server-side promo, AOV boosters, volume, gifts-with-purchase, membership/first-order/XP/reward code interaction/stacking and expiry under one commerce quote for guest/member; clear preview vs live-state operator guide. Add guarded MCP preview/create/update/disable tools only if missing.
- [ ] B036-13 [P1, ANN 13] Homepage builder: live vs DRAFT explanation, section positioning/preview, thumbnail/mobile view, deploy impact/rollback; keep versioned publication guard while improving labels.
- [ ] B036-14 [P0, ANN 14, LOCAL PARTIAL: checkout_start relabeled as server-created order in dashboard/Store Brain/MCP; browser checkout-entry session metric still missing] Analytics: reconcile events vs unique sessions, view->cart->checkout->paid funnel, 30d vs 60d, sandbox vs live, refunds/net revenue, attribution, mobile data charts, event idempotency + freshness; test live event pipeline, not dashboard appearance alone.
- [ ] B036-15 [P1, ANN 15] Store Brain: clearly explain current draft-only mode; implement **opt-in** segments, consent/channel eligibility, approval queue, scheduled welcome/abandoned cart/product launch email/FCM and optional future WhatsApp, frequency caps/cost ceilings, delivery statuses and kill switch. No unsolicited blast or autopublish.
- [ ] B036-16 [P0, ANN 16] Health: reproduce guest/public view checks vs raw products HTTP 206 under anon role; fix authorization/grants if needed, preserve real permission failure; verify payment mode, webhook receipt, ledger, inventory, feeds, scheduler, connected MCP and alerts.
- [ ] B036-17 [P1, ANN 17, LOCAL PARTIAL: title false positive fixed with shared comparator; live catalog ingestion untested] Feed vs Storefront: test variant-aware title/price/availability/image parity, grouped product mapping, feed URL/HTTP MIME content, Google/Meta/TikTok catalog setup guide; false title drift vs actual mismatch separated.
- [ ] B036-18 [P1, ANN 18] Wishlist alerts: prove subscriber save, back-in-stock/price-drop/low-stock event, queued vs delivered vs failed, dedupe and threshold logic, email consent + unsubscribe; no recipient means zero sends expected.
- [ ] B036-19 [P1, ANN 19] Deploy live: review route action snapshots and rollback. Owner wants less clutter; contextualize/hide global action on irrelevant tabs only after making homepage/draft release affordance visible and preserving scheduled releases, versioned publish and audit.

## Phase C — test, inspect, and review

- [x] C036-01 Focused local tests 56/56 passed across 036 price/admin source, commerce-teaser, cart, tier PDP and quote robustness; later 3/3 new feed title tests also passed. Existing tier suite printed localhost ECONNREFUSED during setup but all tests completed successfully.
- [ ] C036-02 TypeScript, full checkout/membership/reward and promotional stacking regression, source diff reviewer, session-core dependency and pre-push guard.
- [ ] C036-03 Real fresh guest mobile 320/375/536 + tablet/desktop quote readback; selected kit base/discount equal to sticky, product/cart/checkout, qty2, shipping MY=0 and foreign rates; no real payment.
- [ ] C036-04 Isolated authorized Pro, Elite, free, Plus and XP/reward/promo QA identities; exact server quote vs list/benefit labels, zero old order repricing, first purchase suppression and mutually exclusive codes.
- [ ] C036-05 Browser mobile users Directory, Atlas, Insights with keyboard, touch, no horizontal viewport overflow, truthful city placeholders and WebGL failures.
- [ ] C036-06 Seller XLSX fixture generation and structural/content validation vs signed current templates; draft import with public rights-cleared fixture; safe URL/SSRF/CAPTCHA refusal.
- [ ] C036-07 Analytics and notification: event ID dedupe, 24h/7d/30d/60d breakdown, paid vs pending vs sandbox, refunded net; opt-in email/push and unsubscribe integration in disposable accounts.
- [ ] C036-08 Admin surface review: offers/homepage/health/feed/wishlist/Brain action-permission matrix and audit; no blanket service-role read to normal staff; release-step messaging.
- [ ] C036-09 [P0 PRODUCTION SQL FIX VERIFIED; EXTERNAL HTTP HEALTH RECHECK OPEN] Transactional migration `20261109033000_revoke_raw_catalog_column_reads.sql` applied. Four raw product tables now have effective SELECT=false for anon AND authenticated at every column, while all four public views remain SELECT=true for both roles. PGlite SET ROLE + catalogue consumer tests passed (27/27 with PDP regression). Direct unauthenticated REST status/health UI recheck and durable GitHub migration release pending; do not silently bless HTTP 206.

## Phase D — live-proof and release gates

- [ ] D036-01 Scoped commits only; no user attached / untracked QA files; fetch+fast-forward guarded push to main, explicit Lovable publication and served runtime fingerprint.
- [ ] D036-02 Postpublish 320/375/536/desktop, guest/member product + sticky bar + cart/checkouts; no errors, clipping or premature discount at screenshots; screenshots and API quote evidence.
- [ ] D036-03 Admin-only accounts: 19 feature journeys with action-level PASS/FAIL/BLOCKED and screenshots; actual seller-centre upload/live gateway/WhatsApp pushes require owner permission.
- [ ] D036-04 Do not certify sales-ready while catalogue privacy check fails, QR merchant is unverified, paid webhook tests skipped, or checkout amount and fulfillment are not end-to-end tested.
- [ ] D036-05 Converge 19 annotations in `analysis.md`; mark source+mock+DB+MCP+published/browser/provider separately and add follow-up tasks without erasing historical evidence.

## Research and implementation reminders
Shopify: https://help.shopify.com/en/manual/products/details/product-pricing/sale-pricing , https://help.shopify.com/en/manual/reports-and-analytics/shopify-reports/report-types/analytics-fields , https://help.shopify.com/en/manual/promoting-marketing/create-marketing/shopify-messaging/marketing-automations
TikTok: https://seller-my.tiktok.com/university/essay?knowledge_id=7753778887919361&lang=en
Apify: https://docs.apify.com/storage/dataset
PagePilot reference: https://pagepilot.ai/ai-product-pages
