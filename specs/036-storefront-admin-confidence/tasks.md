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
- [x] C036-09 [P0, DATABASE + EXTERNAL HTTP HEALTH VERIFIED] Forward-only `20261109033000_revoke_raw_catalog_column_reads.sql` applied and tracked in commit `6c0d7f917` on the released main history. Production role/column metadata independently confirms all four raw product tables: table SELECT=false and **0 readable columns** for both anon and authenticated; four public views SELECT=true for both roles. Direct anonymous REST read-only 8/8: public product/variant/image/package views HTTP 206 (positive exact counts 6,35,9,3); raw products, variants, images and packages HTTP 401; zero writes or exposed records. Authenticated live `/admin/store/health` showed catalogue pass, sandbox payments, 0 failed checks and 3 appropriately unknown source-dependent checks; no 5xx/exceptions/mobile overflow. This closes C036-09's DB/REST visibility acceptance, NOT all B036-16 provider/webhook/payment integrity items.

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

## Phase A2 — 14 new annotations (9 Nov 2026), additive to the original 19

**33 total**. The precise 33-row evidence register is [new-14-annotations.md](./new-14-annotations.md). Never edit history or flip a task complete solely because a UI rendered. Each new ID below maps to the owner's corresponding screenshot and comments.

- [x] A036-N01 Recover existing 19-item ledger and append the 14 without replacing original specs. Confirmed Spec 034=venue/session, 035=MCP-commerce and 036=store/admin/analytics.
- [x] A036-N02 Source-map join funnel, onboarding analytics, Users tab, branding, client errors, 13-source user journey and SEO routes; distinguish screenshot text, code truth and external research.
- [x] A036-N03 Clarify alternative payment states vs ordered join stages; sign-up onboarding browser telemetry vs `profiles.onboarded` outcome, and user location vs visitor analytics. No silently tracked GPS.
- [x] A036-N04 Clarify app icon storage versus static/public manifest and splash, grouped client error versus per-user occurrence, editorial humanizer versus actual generation pipeline.
- [ ] A036-N05 Finish authenticated staff and disposable-player browser reproduction of all 14 at 320, 375, 536, tablet and desktop; preserve screenshots/console/network and error sample without sensitive PII.
- [ ] A036-N06 Count actual user and session analytics per source under identical dates, signed-in role and timezone, measuring event coverage and delayed delivery; distinguish no events from missing analytics.
- [ ] A036-N07 Confirm App Identity exact static asset/manifest resolver, version hash, installation caching and login artwork. Do not generate or auto-publish master icons without an owner-provided image.
- [ ] A036-N08 Confirm available SEO article generation model and human editorial review, legal rights, AdSense eligibility policy without promising platform approval.

### Phase B2 — incremental implementation (new 14)
- [x] B036-N01 **Local source** Join Funnel: corrected misleading sequential drop calculation between mutually exclusive payment buckets; free flow hides n/a payment rows; note distinguishes payment states and attendance.
- [x] B036-N02 **Local source** Onboarding: replace "Class A Empty State — Real Telemetry Active" claim with truthful zero browser-wizard events, direct profile truth and telemetry-coverage next action.
- [x] B036-N04 **Local source** Users engagement tab: show explicit request-failure notice, safe retry and no fake empty results.
- [x] B036-N11 **Local source** App Icon: stop claiming immediate installed/PWA publication merely from branding-storage asset record; explain cache and static asset dependencies.
- [ ] B036-N03 [P1, ANN 3] Harden diagnostics toggle with staff-only local mode, clear event source, default off and no PII/log tokens; add bounded coverage detail and accessible mobile 44px control.
- [ ] B036-N05 [P1, ANN 5] Redesign onboarding/account analytics information architecture: profile truth, browser telemetry, cohort selection, coverage, trend and drop-off, deduped metrics and source labels; auto freshness with proven data.
- [ ] B036-N06 [P1, ANN 6] Privacy-safe city aggregate: user-authorized coarse city (or consent-based event IP-derived aggregate when lawful), provenance, threshold and expiry; no background silent GPS or fictional users on map.
- [ ] B036-N07 [P1, ANN 7] Player Command Center full UX: separate Directory, Live, Growth Atlas, Insights, support and history; target 320px, 44px touch, accessible tabs and meaningful empty states.
- [ ] B036-N08 [P1, ANN 8] SEO articles: original people-first content, sources, author/reviewer, AI/disclosure where relevant, human review, schema, duplication, SEO readiness and publication schedule; AdSense policy review but no guarantee.
- [ ] B036-N09 [P1, ANN 9] Audit all Articles/Clusters/Entity Backfill/SEO Insights/Findings/Audit/Scan/Hub QA/Dispatch routes and action forms; admin role, preview/dry-run, confirmation, error retry, output, job progress, no accidental bulk publish.
- [ ] B036-N10 [P1, ANN 10] App Identity navigation and role guards, upload-file validation, storage error handling, draft/active markers, preview/upload semantics.
- [ ] B036-N11B [P0/P1, ANN 11] Versioned source-of-truth icon manifest + favicon + apple touch + Android maskable and existing installed app update; explicit splash/login distinct controls, rollback.
- [ ] B036-N12 [P1, ANN 12] Client-error incident hub: grouped and per-user occurrences, auth/server/FCM events and failed actions, severity/freshness and safe one-click drilldown. Authorized staff email/in-app/push only for real high-priority cases, opt-in/cooldown/audit, no secrets.
- [ ] B036-N13 [P1, ANN 13] User Directory responsive premium view plus bounded 13-source activity timeline and per-user errors; label unavailable events, no permanent invasive clickstream or unnoticed GPS; retention and access log.
- [ ] B036-N14 [P1, ANN 14] Simplify PCC guide-card density, fix sidebar and tab wrap, mobile surfaces and keyboard navigation; UI component design system consistency across all staff routes.

### Phase C2 — verification (new 14)
- [ ] C036-N01 Tests: payment-state partition and no sequential payment drop; date-scoped session truth and duplicate join key; free vs paid and attendance.
- [ ] C036-N02 Tests: profile onboarded >0 and browser events 0 shows gap message, not false conversion rate; wizard version 2026-06 and current manifests, CSV consistency and date range timezone.
- [ ] C036-N03 Tests: Users engagement failures/retry/permission; safe read-only use of analytics; admin-only actions cannot email/push with accidental QA.
- [ ] C036-N04 Tests: App branding upload storage success versus 404 static icon/manifest case, proper fallback, browser/iOS/Android cache updates and old installation migration.
- [ ] C036-N05 Tests: real browser guest/staff at 320/375/536/768/desktop for join, onboarding, SEO, errors, player directory and atlas, no clipping and no direct raw DB reads.
- [ ] C036-N06 Tests: original SEO articles truth/duplicate/author-source checks, publishing readiness, dry-run/rollback; external provider checks separately.
- [ ] C036-N07 Tests: client error grouped counts versus occurrence per user, authentication failures, alert dedupe and permissions; email/push sandbox only and no sensitive payloads.

### Phase D2 — release gates and convergence
- [ ] D036-N01 Scope only proven code/docs; TypeScript+Vitest source review and protected fast-forward push, explicit Lovable deploy and served bundle fingerprint.
- [ ] D036-N02 Role/device screenshot and Network/Console evidence for each of the 14; compare before/after without pretending passed builds mean backend services work.
- [ ] D036-N03 Production event SQL snapshot/joins, sandbox delivery receipts, app icon manifest fetched directly, alert suppression and failure tests. No real checkout, user messages or background GPS from a smoke test.
- [ ] D036-N04 Update the 33-row evidence register and .md handoff with PASS / PARTIAL / BLOCKED / NOT_TESTED. Preserve all original 19 and every unresolved issue when the session ends.

### New P0 analytics authority finding and incremental fix
- [x] A036-N09 [PRODUCTION READ-ONLY SQL] Existing `analytics_events` SELECT RLS is **only** `user_id = auth.uid()` for authenticated browsers. The old `admin.analytics.tsx` direct browser read cannot see every user's onboarding events. Database last30d contains **196 onboarding_step_viewed events (28 distinct step-0 users) and 16 onboarding_completed events**. Thus screenshot zero is a client-RLS reader defect, not no events.
- [x] B036-N02B [LOCAL CODE] Added `getAdminOnboardingEvents` as role-checked `requireSupabaseAuth` + `assertAdmin` server function with stable exact paging, limited metadata and fail-closed partial reads; `admin.analytics.tsx` uses useServerFn/react-query with 60s refresh, role-aware retry and unchanged cohort/csv semantics. No RLS grant changed, no synthetic events inserted.
- [x] C036-N08 [SOURCE TEST] New `036-admin-onboarding-rls-source.test.ts`: 5 assertions for admin authority, stable exact read, limited props, no browser .from(analytics_events), reload+retry. 14/14 targeted tests with extended analytics and checkout semantic suites passed. TypeScript and live role-browser QA independent.
- [ ] C036-N09 [ROLE BROWSER] Log in as authorized staff and new disposable player, open /admin/analytics. Verify actual nonzero last30d counters and expected 196 raw step events/16 browser completions (source values may change with time), CSV parity, admin denial for player, timezone and data freshness; do not expose other user IDs.
- [ ] D036-N05 [DEPLOY] Confirm deployed served bundle uses admin `getAdminOnboardingEvents`, test network unauthorized 403, staff nonzero chart, CSV and detection of telemetry coverage mismatch after publish. Retain this as open until tested.

## Phase R — 9 November Sessions production incident: owner annotations S01–S02 (34–35)

- [x] R036-S01-A [P0, ANN 34, root-cause proof] Inspect `sessions-mine.functions.ts`, database grants and route error. Confirm wildcard session SELECT conflicts with revoked `sessions` private columns; do not alter grants or RLS.
- [x] R036-S01-B [P0, ANN 34, LOCAL SOURCE] Use explicit `SESSION_LIST_WITH_SPORT` and `RELATED_SESSION_LIST_SELECT` for owner, participant, invite and access-request queries, plus legacy My Sessions. Preserve truthful error/retry; focused regression 5/5 and session-core+034 tests 22/22 passed; PostgreSQL permissions separately inspected.
- [x] R036-S02-B [P1, ANN 35, LOCAL SOURCE] Include complete own-hosted history even when paid tier limits joined-player history; add History `Use again` only on past OWN-hosted cards; fetch authenticated owner-scoped fields; initialize a new session form with copied configuration and reset dates, recurrence, lineup, payments and attendees; securely re-sign and prefill previous verified QR by default with selectable replacement. Fast-path review validates every step, then host explicitly creates. Never create until host completes existing wizard; focused regression covers both QR options.
- [ ] R036-S01-C [P0] Run TypeScript/strict diff review, session-core contract and `node scripts/pre-push-main-guard.cjs`. Check server projection against current PostgreSQL SELECT grants and correct failure behavior for joined/invited as well as hosted flows.
- [ ] R036-S01-D [P0] Push with normal fast-forward guarded process; Lovable published build and custom domain must be probed separately; signed-in host My Sessions active/hosting/history at 320/375/473/536 and signed-in attendee/guest isolation; 0 client error groups after release. `/version.json build: unknown` needs behavioral fingerprint if unchanged.
- [ ] R036-S02-D [P1] Authenticated host uses History > Use again; verify prefilled sport/venue/setup, fresh date/time, empty lineup and new QR requirement; verify no old people, payments, notifications or reuse writes. Test nonhost cannot read source; actual create only with disposable authorized QA session, never real customer data.
- [ ] R036-S00-CONVERGE Audit original 33 annotation statuses independently against code, tests and production. Never tick a full acceptance row based on this incident's narrowly scoped source fix.

### Phase R — confirmed live acceptance and team-template extension (9 Nov MYT)

- [x] R036-S01-C1 [P0, VERIFICATION] Commit `c86c6ed19` passed TypeScript, 43/43 targeted tests, 39/39 disposable session-core PGlite assertions, mandatory fast-forward pre-push guard and ordinary `main` push. Lovable source SHA matched and custom-domain served bundle included `reuse-hosted-session`. No database migration required.
- [x] R036-S01-D1 [P0, LIVE READ-ONLY at 473px] `qa-tools/036-my-sessions-live-readonly.mjs` on deployed custom domain: signed-in admin+player, active/hosting/history all selected, zero browser exceptions, site 5xx, horizontal overflow, auth redirect, or My Sessions error panel. Host-specific historical failure reported by owner was not reproduced by QA identities before release; direct user-account acceptance stays open.
- [x] R036-S02-D1 [P1, LIVE READ-ONLY] `qa-tools/036-reuse-flow-live-readonly.mjs`: host sees 9 past-game reuse cards; verified previous QR selected, replacement and restoration both work, future date/time blank, title prefilled, review blocked until valid date; nonhost template access denied; zero mutations, one 473px viewport. No real new session was submitted.
- [x] R036-S02-B2 [P1, LOCAL SOURCE] Preserve previous saved team-count, formation and team labels from owner-authorised `session_lineup_settings` only. `sanitizeReusableLineup` strips player/captain IDs, group invitations, seat assignments and unknown keys. Never import `session_lineup_spots` or `session_participants`; 7 focused reuse tests and 20 create-recovery tests passed.
- [ ] R036-S02-D2 [P1, LIVE AFTER FOLLOW-UP DEPLOY] Verify actual team names/formation are retained on a previous hosted match with saved lineup, while all user/seat/player assignments remain empty; test paid+free, nonhost, QR consistency, 320/375/473/536 mobile, accessible labels and no write-on-preview.
- [ ] R036-S02-D3 [P1, DISPOSABLE QA ONLY] If authorized disposable host/sports session creation is available, confirm a newly created session has no inherited participant/payments/attendance and joins only through current gates. Do not create or charge a production customer record during a read-only acceptance test.
- [ ] R036-S00-PERSIST Continue all O01–O19 and N01–N14 independent implementation/review; latest 35-row crosswalk is not blanket-accepted. `/version.json` still reports unknown build, so use served fingerprint and role/browser evidence separately.

### N02 event-semantics correction and production audit — 9 November

- [x] A036-N10 [READ-ONLY SQL] Production real signup cohort last30d: 30 new accounts, 20 completed, 10 still onboarding. All 20 completed real profiles have `onboarding_step_viewed`; only 14 have `onboarding_completed`; 6 completion-event deficit. `admin_account_truth` explicitly counts distinct `onboarding_completed` users, not any browser event. Do not classify this as six users with no telemetry.
- [x] B036-N02C [LOCAL CODE] Change admin truth-card label to `Completion-event coverage`; describe missing `onboarding_completed` accurately, preserve date-window warning and no synthetic backfill. On actual onboarding success and already-onboarded resume, start `flushAnalytics()` immediately after `trackOnce` instead of waiting up to 15s for the normal event batch timer. Best-effort only; does NOT guarantee a persisted receipt or repair historical events.
- [x] C036-N10 [TESTS] New `036-onboarding-completion-coverage.test.ts` sources SQL and wizard dispatch; 4 assertions plus existing 7 related tests passed (11/11). Independent staff 473px production baseline: accounts 30, pending 10, observed completion events 14, gap 6, no JavaScript errors. 320px and 473px title and truth-card visibility needed 5–9s; no horizontal overflow.
- [ ] D036-N06 [DEPLOY] Guarded fast-forward push, Lovable build, custom domain fingerprint and authenticated 320/375/473/536/768 recheck with new accurate completion-event wording and relevant error states.
- [ ] C036-N11 [FUTURE] Determine why 6 event deliveries are absent; distinguish historic event versions/optional client analytics, failed background flush and timezone-window mismatch. No synthetic backfill. `trackOnce` sets dedupe before fire-and-forget DB insert, so delivery is not guaranteed; add a durable acknowledged completion-event contract only after privacy and idempotency review.
- [ ] D036-N07 [UNRESOLVED] Other original O01–O19 and N01–N14 criteria remain in the ledger; source test ticks are not end-to-end closure.

## Phase R3 — N01/N02/N04 independent convergence evidence (9 November, after 10:54 MYT)

- [x] R036-N01-SQL [P0, database + live browser] Read-only independent PostgreSQL 30-day source reconstruction yielded 24 unique (user, session) journeys, 3 free, 21 paid; 22 roster/waitlist, 13 paid not started, 7 pending, 1 approved, 0 rejected, 0 attendance. Authenticated 473px admin 30-day dashboard matched every partition count. 320/473/768 UI navigation and alternative-state explanation passed without JS errors/5xx/overflow. No participant/payment rows changed.
- [x] R036-N02-LIVE [P0/P1, deployment] Commit `755c7bf9b` on GitHub/Lovable and custom-domain source with truthful `Completion-event coverage` verified in authenticated 320/375/473/536/768 mobile/tablet QA, zero JS exception/site 5xx/overflow. Profile truth: 30 real signups, 20 completed, 14 completion-event users; six-event gap remains and is not silently backfilled.
- [x] R036-N09-ROUTES [P1, smoke only] Admin 473px routes passed 19/19 HTTP/navigation/zero JS errors, zero site 5xx, zero horizontal overflow: users, analytics, join funnel, branding, errors, articles, clusters, entity backfill, SEO insights/findings/audit/scan/hub QA/dispatch, store, offers, products, notifications, orders. Store page returned no h1 (accessibility follow-up), and action-level permissions/jobs are NOT PROVEN.
- [x] R036-N04-SOURCE [P1, local patch] Confirmed N04 UX root cause: `admin.analytics.tsx` early-returned on slow/error onboarding-event query and unmounted the independently fetched Users tab. Introduced controlled `analyticsTab` with resilient fallback, leaving UsersEngagementAnalytics accessible during onboarding loading/error; preserves explicit retry and no invented zeros, 44px tabs. New contract `036-admin-analytics-isolated-tabs.test.ts` 3/3, with related coverage tests total 12/12. TypeScript/release guard/deployed browser pending.
- [ ] R036-N04-LIVE [P1] Publish isolated-tab fix via protected guarded push and Lovable, reproduce onboarding-data read failure (controlled QA fault injection if safe), verify Users remains accessible with independent retry and no cross-tab regression at 320/375/473/536/768; do not send emails/push/discounts during QA.
- [ ] R036-N01-FULL [P1] Validate Join Funnel CSV source counts and 24h/7d/All scoped read, attendance semantics and duplicate payments with trusted fixtures; live read-only count match does not prove all action paths.
- [ ] R036-N09-ACTIONS [P1] Test each SEO/commerce/admin action's role enforcement, dry-run/confirmation, progress/results, retry, rollback with disposable fixtures; navigation-only smoke cannot close N08/N09 or O-series store tasks.
- [ ] R036-S02-LAYOUT [P1] Verify previously saved team labels/formation are visibly retained in the actual reuse wizard while all player positions empty. Bundle fingerprint and sanitized source tests passed; previous multi-card QA attempted a too-specific step label and did not establish full form assertion. No real session was created.
- [ ] R036-N11-ASSET [P1] Branding assets table currently 0 rows; manifest/favicons/maskable HTTP endpoints exist but static URLs aren't sourced from branding_assets. Need owner master icon before actual publish/cache/installed-PWA acceptance; don't generate or claim an icon installed.
- [ ] R036-CONVERGE-35 All 19 original + 14 new + 2 session annotations remain tracked separately; finish per-row acceptance with current account, provider sandbox, permissions and production evidence, not blanket tick.

### Research gates — official provider/PWA checks, not provider acceptance

- [x] R036-O08-DOC Official TikTok Shop Malaysia seller guidance (updated 27 Aug 2026) confirms that each bulk-listing Excel template is category-specific, only one category per template, prescribed rows/columns must not be added or deleted, and Product Media Centre URLs are recommended for images. This is documented source evidence, not an authenticated Seller Centre accepted file. Reference: https://seller-my.tiktok.com/university/essay?knowledge_id=7753778887919361&lang=en
- [ ] R036-O08-EXTERNAL Validate the actual category-specific workbook from the authorized TikTok Seller Centre with sample product/variant/media, check accepted/rejected file and exact column parity. Do not claim provisional export is accepted.
- [x] R036-N11-CHROME Chrome 144+ changes installed web-app identity update behavior: new icon URL or manifest icons metadata is required to trigger icon updates; static replacement without URL change is insufficient. Reference: https://developer.chrome.com/blog/improvements-to-web-app-updates
- [ ] R036-N11-DEPLOY Implement and verify versioned active icon URLs plus manifest/favicons/Apple touch/maskable/installed update consent and rollback. No authorized master branding image has been provided; no icon publish should be simulated.

## Phase R4 — 9 November admin failures: real PostgreSQL column/roster repair

- [x] R036-N04-DB [P0, N04] Read-only production `client_error_occurrences` grouped by route/source showed repeated admin-user-engagement SQL errors: `user_sport_prefs.id` and `user_presence.id` do not exist. Schema metadata confirms both tables have `user_id` as PRIMARY KEY (no `id`). Query source `admin-user-engagement.functions.ts` used `.order("id")` on both. Fixed stable, exact pagination to order by `user_id`, preserves strict admin auth and no invented counts.
- [x] R036-ROSTER-DB [P0, session admin operations] Production error for `getStaffSessionRoster` requested nonexistent `session_participants.payment_status`; payment state actually lives in `participant_payments.status`. Owner/staff-authorized source now fetches roster without the revoked/missing column and separately fetches every approved or refund-requested payment by unique `participant_payments.id`, fails closed on incomplete read, counts distinct affected users in a cancellation/refund-risk warning. No payment/roster mutation.
- [x] R036-ROSTER-TEST [P0] `036-admin-engagement-roster-sql-contract.test.ts` four checks including conservative status-count helper; 21/21 scoped regression suite with `session-core-contract.test.ts`, plus `verify-session-core-contract.cjs` 39 disposable PGlite assertions PASS. Actual staff authenticated production roster and user analytics must still pass after deploy.
- [ ] R036-N04-SERVER-RELEASE [P0] Run TypeScript, full protected prepush with 8192MB, fast-forward main, Lovable deploy and custom-domain browser. Verify Users tab returns real engagement rows without `column ... .id does not exist`; separately simulate onboarding source failure safely to ensure independent Users still works.
- [ ] R036-ROSTER-LIVE [P0] After deployment open `/admin/sessions` staff roster for authorized disposable session with confirmed payment; prove distinct paid users/cancel warning, pending-only counts zero, non-staff forbidden, fail-safe errors and no mutation.
- [ ] R036-ERRORS-OBSERVE [P1] Review error occurrence window after live release to ensure these class errors do not recur on actual use. Prior 24h had 32 occurrences, 1h had 9 (most admin analytics); zero last-hour sessions-tab errors. No promise of universal zero errors.

## Phase R5 — 9 November storefront QA and guarded Lovable sync recovery

- [x] R036-O01-MOBILE [P1] Public `/product/ilwir-obsidian-energy` read-only QA at 320 and 768px: catalog Signal Jersey RM35, Match Kit RM75, Complete Player System RM110; each selected kit's sticky CTA display matches its card, no page errors, site 5xx or horizontal overflow; no bag/checkout mutation. Prior 375/536 checks separately recorded. Member/XP/promotions and paid receipts remain unverified.
- [x] R036-RELEASE-GIT [P0] `8dfe52b43` (admin user engagement primary-key fix + canonical paid staff roster) passed guarded main push and exists on GitHub. Lovable project still reports preceding `dd5d8cbf5`, despite GitHub ahead. Do NOT deploy Lovable's stale revision as new.
- [x] R036-RELEASE-SYNC [P0, RELEASE VERIFIED] Scoped docs checkpoint `a2d9ca210` passed protected fast-forward push, restored Lovable GitHub import and matched Lovable source SHA before deployment. No disconnect/force-push/agent message.
- [ ] R036-RELEASE-E2E [P0] Once synced, explicit Lovable publish then custom-domain authenticated Users tab (DAU/WAU/MAU), staff roster with approved/refund requested money-warning, non-admin denial; recheck 24-hour client error occurrence groups, no real writes.

## Phase R6 — 9 November 12:46+ MYT: Offers first-run, live admin and promotion regressions

- [x] R036-DEPLOY-ALIGNED [P0, publication/browser] GitHub/Lovable source converged on `a2d9ca210`; explicit Lovable deployment requested and authenticated live Users analytics succeeded at 375/473/768 with DAU and no error/overflow/5xx. Admin sessions rosters 5/5 opened without missing-column errors; paid-positive roster showed one affected player, matching independent SQL, without mutations. Post-release occurrence window from 2026-11-09T04:00Z showed no errors, including prior three SQL-column defects.
- [x] R036-O12-UI [P1, source tested] `/admin/store/offers` used `StoreAdminSurfaceState isEmpty={!hasOffers}` which replaced all editing controls with read-only empty state on a new/empty shop, making first offer impossible. Keep error/loading/access-denied boundaries while allowing gift, tier and banner editor to render with a transparent first-run message. Add `036-admin-offers-first-run.test.ts` (2 pass). Current production has 1 GWP row, 2 volume tiers, 1 banner; true zero-offer browser acceptance still open.
- [x] R036-O12-MOBILE [P1, authenticated live read-only] Offers admin at 320/375/536/768px showed GWP Save, tier Add, banner and promo codes, no horizontal overflow, page error or 5xx. No offer saved/deleted, no discount issued.
- [x] R036-O12-QUOTE-UNIT [P1, fixture/source] Ran 160 focused commerce/quote/promo/discount tests across nine files; 160 pass after replacing two stale pinned source-string assertions with current version-aware quote finalization and shared admin empty-state expectations. Preserves real quote source, no production checkout invoked. Does not close live code/XP/membership stacking or external provider acceptance.
- [ ] R036-O12-ZERO-INSTANCE [P1] Validate deployed first-run offer creation affordances using empty disposable store / controlled fixture; current production contains offers, so don't delete live offers to create a zero state.
- [ ] R036-O12-E2E [P0] Authorized disposable guest/member promo quote tests (percent, fixed, free shipping, volume and gift) with non-stacking + expiry/usage + immutable orders and payment provider sandbox; no real paid order until approved. Verify amount consistency across PDP, cart, checkout, stored order and receipt.
- [x] R036-R6-RELEASE [P1, PUBLISHED SOURCE/ROLE/HTTP] Commit `66892d780` passed TypeScript, review, 160/160 focused promotion/quote tests and full protected fast-forward push. Lovable imported matching SHA; explicit deployment id `93487929-d216-40c8-ab4c-abbe6a0790cb`; published custom-domain bundle `admin.store.offers-CHNA3x94.js` includes first-run forms message. Authenticated Offers 320/375/536/768, guest auth redirect, 27/27 live smoke, 40/40 production GET checks passed. Zero-offer fixture and checkout/payment provider still open; 35 annotations not blanket closed.

## Phase R7 — post-publish QA evidence and open external gates (9 November 2026)

- [x] R036-R7-ROUTE-FINGERPRINT [DEPLOY] GitHub and Lovable source agree on application commit `66892d780`. Lovable import edit transitioned pending→completed. Published `ilwirsports.app/admin/store/offers` now loads `admin.store.offers-CHNA3x94.js` with first-run copy and authoring controls; old `admin.store.offers-D-8l85D8.js` is superseded. This proves compiled route reached custom domain, NOT a zero-offer account runtime acceptance.
- [x] R036-R7-LIVE-SMOKE [DEPLOY] `node scripts/live-smoke.mjs` guest run: 27/27 PASS (11 public sections, hydration, store product in-app navigation, CTA paint under 3s for listed product, private Orders sign-in, no uncaught client errors). No signed-in add-to-cart or payment charge.
- [x] R036-R7-SLA [DEPLOY] Fresh production 4×10 GET probes of `/`, `/store`, `/sessions`, `/about`: 40/40 HTTP 200 under 5 s. Authenticated Offers 320/375/536/768 showed GWP, tiers, banner and promo controls with 0 JS/5xx/overflow. Unauthenticated `/admin/store/offers` routed to `/admin/login`, no edit controls.
- [x] R036-R7-SQL-OBSERVE [DEPLOY] Post-deployment read-only `client_error_occurrences` audit had 0 occurrences in its selected last-30-minute window (including none of the three previously repaired missing-column SQL errors). This is a point-in-time observation, not zero future errors.
- [x] R036-R7-VOLUME-PDP [P0/P1, LIVE CONFIGURED QUOTE PASSED] Active 10% min-qty-3 volume tier verified for Obsidian Energy. Initial guest/admin qty3 PDP tests returned MYR225 catalog fallback because the product's enabled personalization required choosing a printing mode first. After selecting Standard, guest Match Kit qty3 became `server_quote`, MYR67.50/unit × 3 = MYR202.50 total, with Volume discount label; staff account returned `server_quote` MYR60.75/unit × 3 = MYR182.25 total, Member discount label, reflecting volume-first plus eligible order-level benefit. Zero exceptions/5xx and no cart/order mutation. Checkout, persistence, provider settlement and other combinations remain OPEN in R8 and R7-PROMO-PROVIDER.
- [ ] R036-R7-ZERO-OFFERS [P1] Verify rendered first-run form when GWP/tier/banner tables are all empty in disposable fixture. Production has configured rows, so actual zero-state not exercised; do not delete live offers.
- [ ] R036-R7-PROMO-PROVIDER [P0] Real authorized guest/member/free/Pro/Elite/XP/promo volume+gift stacks, min subtotal/expiry/redeem/refunds, sandbox payment and immutable order receipts remain unverified. Source 160/160 is not provider acceptance.

## Phase R8 — configured volume-tier price truth + checkout gap

- [x] R036-R8-VOLUME-TEST [P1, deterministic pure source test] `src/test/036-volume-tier-order-benefit.test.ts` checks qty2 below threshold, qty3 10% volume MYR225→MYR202.50, and elite 10% order-level discount on the *post-volume* MYR202.50 to MYR182.25; 2/2 PASS, alongside Offers first-run tests 2/2. No money math changed.
- [x] R036-R8-VOLUME-LIVE [P1, custom-domain role browser] Real Obsidian Energy `customer_input_schema.enabled=true`, three fields with mode required and conditional printed name/player number. Live 473px read-only guest + authenticated actor chose Match Kit qty3 then Standard mode; both switched from catalog fallback to `server_quote`, respectively MYR202.50 and MYR182.25. No 5xx/page errors or writes. The pre-configuration catalog display is an intentional incomplete-kit state, not evidence of a failed discount.
- [ ] R036-R8-CART-SETTLEMENT [P0] Verify quote result persists intact through authenticated/guest add-to-bag, shipping region, checkout snapshots and *authorized sandbox* paid webhook/receipt; isolate promo-code vs member/volume/bundle interactions, refund and quote idempotency. Do not submit a real production charge.
- [ ] R036-R8-UI-COPY [P2] Review whether the PDP's initial catalog fallback should explicitly say 'Choose printing to see final discount' when a quantity tier is active and personalization is incomplete. Prevent a misleading assumed final price while keeping the server quote as sole authority.

## Phase R9 — 9 November: live catalogue permissions and honest partial-response Health

- [x] R036-R9-EXTERNAL-RAW-REST [P0] External production GET with publishable credential: public views 206 and exact positive counts (6 products, 35 variants, 9 images, 3 packages); all four raw catalogue tables HTTP 401. Live SQL effective SELECT grants and column-level privilege checks: anon/authenticated 0/0 readable raw columns, all four public views readable. Migration `20261109033000_revoke_raw_catalog_column_reads.sql` is committed, not a new unapplied migration.
- [x] R036-R9-HEALTH-LIVE [P1] Authorized read-only `/admin/store/health` mobile browser 375px: catalogue pass, HitPay remains sandbox, zero failed checks and three evidence-dependent Unknowns (no webhook signature/delivery data and incomplete messaging credentials); no page errors, 5xx or overflow. Do not convert Unknown to Pass or make live provider changes.
- [x] R036-R9-206-SOURCE [P1, local 14/14 catalogue-health tests] Existing public catalogue probe correctly accepted HTTP206 positive counts but displayed only bare "HTTP 206" without counts and falsely inferred an empty shop when exact count was missing. Repair presentation to include HTTP status + verified counts, treat missing totals as unknown, and explicitly flag raw HTTP206 with readable rows as an exposed private table. Added positive/negative mocked REST controls. Combined targeted tests 18/18 passed across Health, Offers first-run and quote tier fixtures.
- [x] R036-R9-206-PUBLISH [P1, COMPLETED IN R9 RELEASE] Health fix from `88fd7647d` already passed protected GitHub push, Lovable deployment, and custom-domain authenticated public catalogue card at 375/768. Cards displayed exact `HTTP 206, 6 products` and `HTTP 206, 35 variants`, and private raw products denied `HTTP 401`; no JS/5xx/overflow. This had been accidentally left unticked despite recorded production proof; reconciliation corrects the task ledger only.
- [ ] R036-R9-CHECKLIST [P0/P1] Spec 036 `checklists/requirements.md` has 36 items, 24 reviewer-quality items unchecked. Do not auto-check; full `spec-implement` and convergence clearance is not proven until reviewed and quality criteria pass. Existing bounded source repair/tests may still undergo standard project code review and release gating.

## Phase R10 — 9 Nov 2026: all 35 owner annotations reconciled; article-editor route

- [x] R036-R10-OWNER-35-REGISTER [P1, evidence] Independent `owner-35-acceptance-20261109.md` documents O01–O19 + N01–N14 + S01–S02, explicitly distinguishing narrow source/DB/HTTP/browser proofs from overall task completion. No whole annotation was falsely marked done where provider, authorized writes, quality or all-role acceptance remains unproven. The existing SpecKit 36-item requirements-quality checklist still has 24 unchecked reviewer-owned criteria.
- [x] R036-R10-ARTICLE-ROUTE-ROOT [P1, production observation + source diagnosis] Authenticated actual `/admin/articles/d8c677d1-f938-499e-a4bc-e3aa117798d8` returned HTTP 200 but rendered the Articles LIST at 320–768 rather than editor. Generated `routeTree.gen.ts` nests article detail correctly, but `admin.articles.tsx` parent rendered only `ArticlesList` without `Outlet`. Fixed parent switch to exact index list / nested child outlet, following `admin.orders.tsx` and `checkout.tsx`. New `036-article-editor-route.test.ts`, 49/49 scoped SEO/admin tests pass; no SQL/write/article publish.
- [x] R036-R10-ARTICLE-ROUTE-PUBLISH [P1, LIVE CONFIRMED] Commit `55f08b680` passed protected fast-forward GitHub main push, Lovable source/import COMPLETED and explicit deployment `6b5ff5b4-8143-4762-bb9c-57af10a80526` requested. Actual `/admin/articles/d8c677d1-f938-499e-a4bc-e3aa117798d8` subsequently loaded Edit article with original draft and Save/Preview/Readiness/Publish controls at 320/375/473/536/768, no page errors, 5xx or overflow. Guest redirected `/admin/login`; tested nonstaff cannot see edit controls. Readiness check: score below 60, publish blocked; JSON-LD syntax valid. NO article edit/publish/generation performed.
- [ ] R036-R10-ARTICLE-HUMAN-REVIEW [P1] The current draft has ~1,646 words, 5 FAQs and byline but no hero; assess fact sources, original reporting and no deceptive author biography; human review/signoff before any publication. SEO readiness ≥60 is a numeric technical gate, NOT Google/AdSense quality approval. Current article stays draft.
- [ ] R036-R10-SEO-ALL-TABS [P1] Audit separate Articles/Clusters/Entity Backfill/Insights/Findings/Audit/Scan/Hub QA/Dispatch with owner-authorized dry runs and reversible action logs, respecting permissions. This work is not implied complete by editor-route fix.
- [x] R036-R10-RELIABILITY [P1, BOUNDED LIVE RECHECK PASS] Prior concurrent 4×10 GET check was 37/40 due 3 five-second TimeoutErrors; this evidence preserved. Isolated repeat `node qa-tools/036-4x10-domain-smoke-readonly.mjs` passed 40/40 HTTP 200 <5s on /, /store, /sessions, /about (max 3842/3672/4270/3576ms respectively). Independently, 27/27 guest navigation smoke passed after Health release, and last-hour cron 209 succeeded with 0 failures in selected window. Does NOT imply permanent zero timeouts.
- [ ] R036-R10-FCM-ERRORS [P1] Last-hour client errors had 7 `fcm-registration` occurrences, 0 old SQL missing columns. Classify sanitized registration failure stages/codes, permission/worker/config and retry; verify opted-in delivery only, no automated push to real players.

## Phase R11 — live article route complete; responsive action audit

- [x] R036-R11-SEO-ROUTES [P1, read-only custom domain] Staff browser `qa-tools/036-seo-tabs-mobile-readonly.mjs` 9/9 routes at 375px PASS: Articles, Article Clusters, Entity Backfill, Insights, Findings, Audit, Scan, Hub QA, Dispatch, expected headings, HTTP200, no JS/5xx/overflow. No jobs, generation or exports run. Does **not** close N09 action workflows.
- [x] R036-R11-ARTICLE-SEO-READONLY [P1, site proof, point-in-time changed] Real owner draft `d8c677d1-f938-499e-a4bc-e3aa117798d8` checked via authorized editor: JSON-LD Preview syntax VALID. Initial score was below 60 (block), but a later 2026-11-09 live server recheck after article's `updated_at` advanced reported **60/100 WARN** (technically publish allowed), 9/15 checks passed, six failed: active sport/country, club, session, >=2 internal links, related published article, hero image. The current record remains draft with 0 hero/publish date; approx 1,646 words/5 FAQs/byline. NO article write/publish/generation by QA. Editorial/source review remains open; a warning score is not human approval.
- [x] R036-R11-EDITOR-TOUCH-SOURCE [P2, source tested] Actual live editor buttons Save Draft, Preview JSON-LD, SEO Readiness and Publish were under 40px tall in all 5 tested widths. Scoped local CSS patch applies `min-h-11` (44px) to authoring/action buttons and stacks Status + Publish date in one column on narrow screens. Added route/accessibility assertion, focused 10/10 tests PASS; **not yet deployed**, do not mark touch targets live.
- [x] R036-R11-EDITOR-TOUCH-PUBLISH [P2, PUBLISHED LIVE] Protected fast-forward pushed `f933e53cb` to GitHub main, Lovable imported it COMPLETED and explicit deployment `e9b4af3c-d65d-4808-b4c0-67bb21218232` accepted; custom domain served new compiled `admin.articles._id-CxIEdqIS.js` with `min-h-11` and single-column mobile fields. Live authenticated DOM checks 320/375/473/536/768 measured 44px exactly for Save draft, Preview JSON-LD, SEO Readiness, Publish now; status/date stacked on mobile, 0 overflow/JS/5xx, no writes.
- [ ] R036-R11-ARTICLE-AUTOFIX-STATE [P1, source concern] `autoFixIssues()` sets `setForm(next)` then immediately calls `save({})`, `generateHero()` and `checkLinks()` from the pre-update render closure; it may persist/check stale article content, and auto-rewrite substantive text based solely on absent internal links. Require a disposable draft regression and explicit no-data-loss confirmation before refactor. Do not run auto-fix on the existing 1,646-word owner draft.
- [ ] R036-R11-FCM-PUSH-DELIVERY [P1] Last 3h production SQL has 7 FCM registration `AbortError` code 20 events, permission granted on web, sanitized reason "Registration failed - push service error", including attempts beyond configured 3/3 due manual retry. Existing source caps auto-backoff but intentionally permits user retries; do not call this proof of service-side VAPID/worker defect. Diagnose worker scope/provider config on consenting disposable device; Firebase JS `getToken` now documented obsolete in favor of `register`/FID on current SDK, which requires backend migration, not blind replacement.

## Phase R12 — live 44px editor + installed-icon manifest + My Sessions cross-width

- [x] R036-R12-EDITOR-44-PROD [P2] GitHub commit `f933e53cb` protected fast-forward main push, Lovable source/import completed; new publish request `e9b4af3c-d65d-4808-b4c0-67bb21218232`; production article bundle switched from `admin.articles._id-O2pXcIYF.js` to `admin.articles._id-CxIEdqIS.js` with new min-h-11/mobile-grid code. Browser exact DOM heights 44px for Save draft, Preview JSON-LD, SEO Readiness, Publish now at 320/375/473/536/768; status/date stacking on mobile, 0 overflow/JS/5xx/writes. WCAG 2.2 AAA enhanced target 44x44 guidance: https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html
- [x] R036-R12-MY-SESSIONS-18 [P1, READ ONLY] Two QA roles (player_m/admin) × active, hosting, history × 320,375,536 = 18/18 HTTP200 selected tab and no old hosted error panel, exception, site5xx, overflow. Source first-run tests and previously reported 473 acceptance remain separate. Original user-account reproducer and private fixture not tested; do not close entire S01 annotation.
- [x] R036-R12-PWA-ASSETS [P1, READ ONLY] `/manifest.webmanifest`, FCM worker, favicon.ico, legacy icon-192.png, icon-512.png, apple-touch-icon.png all HTTP200 with bytes and expected media type. Every six versioned manifest PNGs (16/32/48/192/512 plus maskable512) fetched HTTP200, valid PNG headers and exact advertised dimensions 6/6. This proves CDN assets, **not already-installed app icon-cache migration**; keep N11 installed rollback and splash/login control open.
- [x] R036-R12-FCM-UNIT [P1, TEST FIXTURE CORRECTED] Initial combined 5-file FCM test run had 7 failures/4 unhandled errors in outdated fixtures: native Capacitor tests invoked real web-unimplemented PushNotifications plugin, while token-claim persist mock lacked the current `claimFcmToken` path. Updated `src/test/fcm-integration-full.test.ts` to isolate native permission plugin facade, preserve real native denied/default semantics, and mock successful server token claim. Re-run 5 files **41/41 PASS**, including full integration 18/18. No production notification code changed and **no provider or consented-device delivery proof**; seven AbortError/code20 occurrences still open as R036-R11-FCM-PUSH-DELIVERY.
- [ ] R036-R12-ARTICLE-AUTOFIX-GUARD [P1] Code inspection found `autoFixIssues()` may regenerate a >600-word draft if it merely lacks Markdown internal links, and calls setForm(next) then save({})/generateHero()/checkLinks() with stale closures. Requires disposable draft data-integrity regression, reviewer-approved no-overwrite design and explicit server persistence proof; do not run automation against owner draft.

## Phase R13 — 9 Nov 2026: protect authored SEO copy from auto-fix overwrites

- [x] R036-R13-AUTOFIX-SOURCE-UNIT [P1, SOURCE + MOCK] Root cause: \`autoFixIssues()\` counted absent Markdown internal links and empty SEO fields as reasons to regenerate the **entire** article, then called \`setForm(next)\` followed immediately by closure-captured \`save({})\` / \`generateHero()\` / \`checkLinks()\`. React state is a snapshot; this could save old content or overwrite user-authored content. New pure helper \`src/lib/article-autofix-safe.ts\` treats any nonblank authored body as protected, fills only empty deterministic slug/SEO title/meta fields, and preserves title/body/FAQ/id/status. AI draft generation happens only when body is blank, and only blank editor fields receive suggestions. Auto-fix no longer saves or publishes, invokes paid hero generation, or runs readiness on a stale state: it previews \`checkLinksFor(next)\` from the exact proposed snapshot. Manual \`Generate with AI\` now confirms before replacing any existing body in the editor. Button copy/tooltips say suggestions require human review and manual Save. Scoped 49/49 tests across five article/SEO files PASS, including six new pure/source negative controls. Local code/tests only; this task deliberately does **not** prove provider delivery or persisted draft E2E.
- [ ] R036-R13-AUTOFIX-PUBLISH [P1] Run TypeScript, code review + protected push guard, normal GitHub main fast-forward, Lovable source-import COMPLETED, explicit deploy, then real authorized browser at 320/375/536. With the real owner draft, **read-only only**: ensure button says Fill empty SEO fields and clicking it does NOT call article mutation/AI or alter original body; inspect network for write function and compare form state before/after. Do not click manual AI or Save/Publish, and do not simulate generated article with real database writes.
- [ ] R036-R13-AUTOFIX-PERSISTENCE [P1, EXTERNAL/WRITES] A reversible, disposable admin-only draft fixture is required for Save Draft→reload→server readiness parity; verify no body loss, metadata validation, concurrency conflict or expensive hero job. Requires owner-authorized fixture and safe cleanup. Keep R036-R11-ARTICLE-AUTOFIX-STATE / R036-R12-ARTICLE-AUTOFIX-GUARD open until actual persistence acceptance; source tests alone are insufficient.
Research: React state snapshot https://react.dev/learn/state-as-a-snapshot ; TanStack Query invalidation https://tanstack.com/query/latest/docs/framework/react/guides/query-invalidation ; people-first review https://developers.google.com/search/docs/fundamentals/creating-helpful-content . SpecKit reviewer-owned quality checklist still has 24/36 open; do not auto-tick review criteria.

## Spec036 P0/P1 safety-slice acceptance (2026-11-09)
- [x] N15/N16 registered as PARTIAL, preserving every original owner annotation and its status.
- [x] Review eligibility mirror, cancellation/window gates, unverified-feedback copy and distinct story/recap links implemented; first verification: 12 focused files / 103 tests PASS.
- [x] SQL review/XP draft tested locally; duplicate lock plus existing XP unique ledger prevent repeat rewards in fixture. SQL is NOT APPLIED and requires installed-function/security review and controlled target validation.
- [x] Hero job tests cover provider/configuration/storage failure, successful image, superseded lease and explicit retries. Request-bound execution is not a durable queue guarantee.
- [x] Nullable article metadata/FAQ guard and explicit proposed diff implemented without saving, publishing or duplicating the existing draft.
- [ ] Guest verified-email no-signup journey: existing account claim is not a guest email-verification flow. Pending moderation is not verified ownership. No customer emails sent.
- [ ] Session lifecycle completion: do not infer attendance or update historical roster. Ended-time review gate works independently of stale live status; installed scheduler/transition policy requires review.
- [ ] Deployed review submission/readback and XP ledger proof, private/QR/guest target tests, hero provider/storage proof, automatic quality-gated hero, and 320/375/473/768 browser acceptance remain open.
- [ ] Release guard: preview-auth per-key guard test fails in untouched source. No auth edits permitted in this slice; block publishing rather than bypass it.
- [ ] Spec031 not found in tracked spec paths nor all-history name search; 001–030 and 032–036 inventory inspected. This is repository-visible absence only.

## R15 — Public reading page + article brain, integrated on current `origin/main` (2026-11-09)

**Scope:** This is a narrow, forward-compatible addition to the 37-owner-annotation acceptance matrix, not a declaration that all 37 have passed. The `owner-37-acceptance-20261109.md` matrix retains O01–O19, N01–N16 and S01–S02 individually, preserving the original 35 baseline. The source was rebased by integrating into fresh `cd7adba55`; competing older hero/review SQL was NOT added.

### A — Inspect/specify/clarify

- [x] R15-A01 [SOURCE] Compare upstream hero generation, review/XP migration, guest claim, review route and article-auto-fix with older local changes; preserve upstream request-bound hero leases and forward-only feedback-safety migration.
- [x] R15-A02 [SOURCE] Map original 37 owner IDs and risks; distinguish article-publication content from private review input, QR check-in, verified official rating, guest feedback and AdSense content eligibility.
- [x] R15-A03 [RESEARCH] Check Google people-first/spam, Search Console Search Analytics/latency, Cloudflare Worker task lifecycle and Semrush Keyword Magic guidance. Record no invented keyword volumes, AdSense approval counts, authorship or 3D performance promises in the editorial brain.
- [ ] R15-A04 [OPEN] Full SpecKit reviewer checklist remains incomplete (24/36 open historically); confirm Spec 001–036 traceability and the missing Spec 031 folder without guessing requirements.

### B — Implement

- [x] R15-B01 [SOURCE+UNIT] Public review URL now renders a readable matchday journal, a lightweight mobile pitch hero, verified public host write-up, consented verified voices and the entire already-published session article inline. Recap and canonical article links remain visible; the form is independent below. Private/unpublished article data never enters the reader. Focused `036-review-public-reader` + `023-slug-review-route` pass.
- [x] R15-B02 [SOURCE+UNIT] Hub, product and session writers use the shared `article-agent-system-prompt.ts`; product country/city SEO metadata defaults to Malaysia/KL but inventory, material and cost remain evidence-only. Review editorial rules ready, but automatic review writer remains open.
- [x] R15-B03 [SOURCE] Admin navigation directly links to existing role-protected Sponsors/Play Page panel (`?tab=play`), without creating a duplicate settings authority. Browser click proof pending.
- [x] R15-B04 [SOURCE] Review input and recap routes stay ad-forbidden; existing canonical, sufficient public blog articles remain AdSense-gated by enabled/consent, actual slot ID, quality/indexability, and approval. Ad units on the review input surface are not automatically allowed.
- [x] R15-B05 [PLANNING] Preserve the existing 10-topic active article queue and create a separate `docs/content/article-topic-candidates-50.md` **non-executable** research backlog of exactly 50 candidate topics with explicit source/duplicate gates; do not trigger bulk publishing.
- [x] R15-B06 [SOURCE+UNIT] Retain upstream `src/lib/article-hero-job.server.ts` and `20261109110000_spec036_review_feedback_safety.sql` instead of merging incompatible earlier drafts. Existing upstream hero/XP tests pass in integrated set; **production apply and provider QA remain open**.
- [ ] R15-B07 [OPEN] Fix remaining owner annotations: actual product archive/unpublish hooks, daily article planner, GSC signal health, consented paid/free review E2E, human verified author, 50 sourced article drafts, AdSense placement after approval, admin bulk job/cost ceiling and mobile browser review.
- [ ] R15-B08 [OPEN] Tackle other O/N/S acceptance rows according to their individual blockers; no blanket completion.

### C — Review/guard/release

- [x] R15-C01 [UNIT] Integrated 7 focused files, 61/61 pass including hero/review PostgreSQL fixture, public reader and article brain on latest main. Does not imply full suite.
- [ ] R15-C02 [PENDING] Full TypeScript after integration, protected pre-push guard, audited migration grant/roles, scoped commit and non-force main push, matching Lovable import and explicit publish. No production mutation before all gates.
- [ ] R15-C03 [OPEN] Reconcile unapplied `20261109110000_spec036_review_feedback_safety.sql` from installed DB definitions before any `CREATE OR REPLACE` or XP ledger mutation.

### D — Browser/provider live QA

- [ ] R15-D01 [OPEN] Authenticated and signed-out 320/375/473/536/768 review deep-link: entire article, guest/member/verified form, reading focus, no private draft, no mobile overflow or JS/5xx.
- [ ] R15-D02 [OPEN] Disposable review+QR/XP dedupe audit, article hero live generation/storage, non-destructive auto-fix on disposable draft, GSC connector freshness, AdSense no-fill/approved slot and admin Play Page navigation.
- [ ] R15-D03 [OPEN] Finish remaining externally gated Shopee/TikTok/HitPay/FCM/Wishlist and analytics acceptance tests with authorized provider sandboxes and truthful PASS/PARTIAL/BLOCKED statuses.

**NEXT:** wait for integrated TypeScript, then pre-push guard and scoped commit/release; compare live /version.json before Phase D; never announce 37/37 without provider evidence.

## R16 — Autonomous Article Autopilot owner correction (2026-11-09)

**Owner requirement:** The editorial agent, not the owner, decides to publish. The agent must run as a server scheduler, automatically examine ILWIR's real products, sessions and consented reviews, use Search Console's actual dated signals, fix safe omissions and publish factual, eligible articles without a per-article approval click. Owner delegates routine editorial publication; source truth, privacy, role, budget and Search/AdSense policies remain hard gates. NO Lovable agent messages in this phase.

### A: research/inspect

- [x] R16-A1 [SOURCE+WEB] Reviewed official Google scaled-content, people-first, sitemap submit, Semrush Keyword Magic, Lovable SEO/AEO and app+chat connector docs; do not misuse ordinary-page Indexing API or invent Semrush access/keyword volumes. See `docs/content/ILWIR_AUTOPILOT_AGENT_SYSTEM_PROMPT.md`.
- [x] R16-A2 [SOURCE] Inspected actual server article functions, prompt generation, existing 5-min scheduled publish hook, session-story job, product lifecycle, GSC snapshot/URL inspection, admin Play AdSense config and current source review route.
- [x] R16-A3 [READONLY LIVE DB] Confirmed pg_cron + pg_net, Vault cron secret present; existing `ilwir-publish-scheduled-articles` active every 5min; 147 GSC snapshot records with latest 2026-11-08, but latest 3 snapshots show 0 impressions and 0 clicks (not proof of absent demand).
- [x] R16-A4 [REPO] All 37 annotations O01–O19,N01–N16,S01–S02 have distinct rows; 31 PARTIAL, 5 BLOCKED_EXTERNAL and 1 NOT_PROVEN. Spec 001–036 folder audit finds 35/36 folders; Spec 031 is absent. Do not assert 37/37.

### B: implementation

- [x] R16-B1 [SOURCE] Add automatic public product publishing worker `article-autopilot.server.ts`, independent from admin editor buttons: discovery of product sources, agent-owned draft review, automatic safe metadata fill, source fact check, readiness 80/100, dedupe and guarded publish, reason ledger. Manual articles remain locked.
- [x] R16-B2 [SOURCE] Add authenticated cron POST `/api/public/hooks/article-autopilot`, SQL migration `20261109205000_article_autopilot_cron.sql` (unique one MY-day AI claim per kind and hourly pg_cron). **Migration not yet applied; job not live.** No free-running promise.
- [x] R16-B3 [SOURCE+UNIT] Strengthen product generator against invented size table/fabric details, link concrete source product_id, Malaysia/Kuala Lumpur as SEO metadata only, choose only live/active/visible sourced product, writer auto pipeline bypasses legacy manual flag. Fail incomplete source rather than fabricate.
- [x] R16-B4 [SOURCE+UNIT] Read real GSC query data from Lovable connector gateway with 3-day lag; prioritize relevant product candidates, explicit unavailable status, submit canonical sitemap through GSC Sitemaps PUT. Do not call restricted Indexing API or claim Google indexed the URL.
- [x] R16-B5 [SOURCE] Operational system prompt `src/lib/article-autopilot-system-prompt.ts` (+ copy-ready `docs/content/ILWIR_AUTOPILOT_AGENT_SYSTEM_PROMPT.md`) is injected into hub/product full generation prompts and compact session rules remain. No per-article publish click for the autonomous path.
- [x] R16-B6 [SOURCE] Add Admin → Content → AI Article Agent with private service-role read of run receipts, blocked/generation status, actual published articles and GSC snapshot freshness; no fabricated cron success.
- [x] R16-B7 [SOURCE] Make public review deep link server-render real public recap and full published CMS article, canonical blog URL/noindex-follow duplicate policy, guest form separate and accessible; reduced-motion CSS pitch and mobile typography.
- [x] R16-B8 [SOURCE+UNIT] Public review article-only AdSense slot gated by indexable and substantial article (≥600 words), explicit admin confirmed AdSense approval, active config and actual numeric slot; no ad adjacent to form, no empty placeholder preapproval/no-fill, loader isolated from private review-only surfaces. Actual Google approval and fill **not verified**.
- [x] R16-B9 [SOURCE] Preserve existing Admin → Sponsors → Play Page controls and add direct Play Page & Ads navigation; add explicit one-time operator approval attestation. Do not claim the toggle itself is Google approval.
- [ ] R16-B10 [OPEN] Autonomous city/sport research HUB article generation and review editorial digest beyond existing session article automation; optional Semrush app+chat credential not verified; 50 topic research briefs are not 50 published articles.
- [x] R16-B11a [SOURCE+UNIT LOCAL] At hourly tick, withdraw published agent-owned product guides whose linked product is archived, inactive or invisible; preserve manually locked content and do not delete history. Added lifecycle regression contracts; production deployment unverified.
- [ ] R16-B11b [OPEN] Safety/quality automatic image generation lifecycle for all agent article kinds; new product drafts use verified PDP imagery, other kinds should not publish guessed photos.
- [ ] R16-B12 [OPEN] All outstanding 37 annotation owner acceptance criteria and full SpecKit 001–036 cross-coverage.

### C: quality/release

- [x] R16-C1 [UNIT] Earlier integrated 61/61 and additional newer 70/70 focused tests passed; source assertions updated for current upstream helper names. New GSC/ad-only tests written. **Final post-change focused/full suite and TypeScript still pending at this checkpoint.**
- [ ] R16-C2 [PENDING] Run full TypeScript after routeTree regeneration, page/ads/autopilot focused tests, guarded code review, migration privilege/lock preflight, scoped commit and fast-forward main push. Do not force push or overwrite newer upstream bot commits.
- [ ] R16-C3 [PENDING] Apply reviewed forward migration to production AFTER matching source release, verify hourly `ilwir-article-autopilot` cron job and private SQL ledger; no legacy review/XP migration overlap or payment risk.
- [ ] R16-C4 [PENDING] Deploy published custom-domain site, verify exact commit/Bundles/SSR and existing 5-min publishing cron still works. No Lovable chat messages.

### D: production evidence

- [ ] R16-D1 [OPEN] 320/375/473/536/768 article review reader in guest/member/verified/expired/rejected states; server HTML contains substantial published body, canonical, no private draft, no overflow/console 5xx; keyboard and reduced-motion.
- [ ] R16-D2 [OPEN] Disposable product published → auto article created/indexable → product archived → article unpublish, duplicate run no AI cost; show ledger receipt, sitemap provider response and canonical crawler HTML.
- [ ] R16-D3 [OPEN] GSC runtime connector actually available to deployed app (app+chat vs chat-only), keyword queries, date/country, sitemap submission, crawl/index observation; no indexing guarantee.
- [ ] R16-D4 [OPEN] Google AdSense site/account approval (external), reviewed content, numeric ad slot, consent, public article ad serving/no-fill, clear label, no ad near form.
- [ ] R16-D5 [OPEN] 37/37 annotation acceptance and previously blocked provider workflows; preserve honest PARTIAL/BLOCKED statuses.

**Release constraint:** Agent autonomy applies only within objectively checked public sources; private drafts, false claims, low-quality bulk pages and unverified provider status are not silently published. A target of 50 useful articles is a candidate plan, not a guarantee of 50 Google-indexed pages or AdSense approval.

### R16 post-push integration follow-up (2026-11-09)

- [x] R16-C5 [RELEASE] Commit `96eae4e46` fast-forward pushed to GitHub `main` after full 8GB TypeScript, local pre-push review, frozen lockfile and migration checks. Lovable project source synced to the same SHA.
- [ ] R16-C6 [DEPLOYMENT INCOMPLETE] Lovable direct deploy action returned `pending` (deployment `c1d1e421-2172-4caa-aa39-febc5d4a61f7`). Latest public custom domain GET `/admin/article-agent` and POST `/api/public/hooks/article-autopilot` returned 404; **do not register cron** until route is live. No Lovable AI messages sent.
- [x] R16-B13 [SOURCE+UNIT] Fix product gallery discovery: product hero is in `product_images`, while `thumb_url` may be blank and `primary_media` may be a discriminator (`video`/`image`). Filter site icons and require actual gallery image; remove stale forced fake size table; adapt article instructions to apparel versus digital store products; catch unsupported claims even in FAQs. Tests 22/22 passed after initial changes.
- [x] R16-A5 [READ-ONLY LIVE DB] 55 total article records, 48 published, 7 nonpublished; 6 live sellable products, but none met old ≥180-character description plus top-level image guard. `ILWIR Obsidian Energy` does have product gallery (4 photos), but also has an existing 1,378-word linked draft with no hero, unsupported technical-sounding meta claims and no agent ownership; do not overwrite/publish it uncritically. Existing draft is not equivalent to an indexed page.
- [ ] R16-C7 [PENDING] Complete post-image-fix static review, TypeScript and protected follow-up fast-forward push, trigger explicit Lovable deploy if needed, verify released routes and provider-side migration. No live publication or Google indexing receipt yet.

### R17 — Live share-link reader + unspent-daily-budget regression (2026-11-10 MYT)

- [x] R17-A1 [READONLY PROD] Reproduced missing SSR full article on public `/session/<slug>/review`: shell returned HTTP200, but article FAQ/body marker absent. Investigated route source and proved alias `session_.$slug.review.tsx` loaded only the preview, while internal `sessions_.$sessionId.review.tsx` SSR-loaded recap+article. Public published article sources still remain under CMS publish status and session visibility checks.
- [x] R17-B1 [SOURCE+UNIT] Alias loader now obtains public-only recap, validates canonical published article URL, loads full CMS body under bounded SSR deadline, and passes initial data into the common review reader. A private draft supplies no public URL/body. Adds noindex,follow and canonical link to distinct public blog story, while keeping the readable recap and separate review form. Unit test verifies full body and draft privacy.
- [x] R17-A2 [READONLY PROD] 2026-11-10 MYT live scheduled product agent ledger showed `skipped / no_sourced_product_candidate` from the old daily claim-before-discovery algorithm; no AI generation had been charged.
- [x] R17-B2 [SOURCE+UNIT] Source scan now precedes the daily spending claim, so an empty product list does not consume the budget. A historical `skipped` (unspent) row may only be re-claimed with atomic `run_day`, `kind`, `status=skipped` compare-and-swap; `claimed/completed/failed` rows cannot be re-claimed, preserving the hard one-generation/day cap. Six-file 28/28 focused tests PASS.
- [x] R17-B3 [DOCS] Removed erroneous `editor-approved draft` wording from 50-candidate topic backlog. Publication is delegated to the unattended agent when original evidence, policy, article readiness and safe cost limits pass; missing facts are an automatic deferral, not a staff approval request.
- [ ] R17-C1 [PENDING] Post-change TypeScript, source review, protected GitHub main fast-forward push, Lovable sync/deploy and live slug-reader article-content SSR test. No premature claim of production fix.
- [ ] R17-D1 [OPEN] On public share URL, browser/mobile + raw HTML verify whole CMS article text/FAQ at 320/375/473/536/768, canonical/noindex state and review form independently in guest/member, no draft leakage. Confirm report if a public session lacks any published article.
- [ ] R17-D2 [OPEN] Confirm future no-candidate hourly runs no longer write a daily spending ledger; when a new credible product is available, prove at most one real gateway generation, source-backed article, public URL, sitemap submission and owned product archive withdrawal without touching the existing manual Obsidian draft.

- [x] R17-A3 [READONLY LIVE SEO] Indexed-content audit: all 48 current `published` CMS rows are session stories marked `metadata.indexable=false`: 37 `readiness_below_60`, 9 `cancelled_session`, 2 `ungrounded_ai_copy`. Verified public `/blog/sunday-kickabout-1et2` HTTP200 SSR contains real full article sections/body and a `noindex` signal. No database flags changed; Google's actual crawl/index status is separate from the app metadata.
- [ ] R17-B4 [OPEN] Automatically produce original, source-backed, useful hub/product/area guides and enriched session retrospectives with verified public facts, hero imagery, canonical links and genuinely sufficient content; only lift `noindex` when all session-specific data provenance, ready-score, consent and near-duplicate gates pass. Do not index cancelled, fabricated or low-value pages merely to reach 50.

- [x] R17-B5 [SOURCE+UNIT] Shared review-ad path allowlist now recognizes both public `/session/<slug>/review` and UUID `/sessions/<id>/review` only after the server loader proves a substantial, canonical, indexable public article and the admin-approved genuine AdSense slot. Both SDK and actual article slot use the same strict path predicate; site ads remain disabled until approved, and form-only/private/message routes remain prohibited. Five focused route/ad files 20/20 PASS.
- [ ] R17-C2 [DEPLOY IMPORT PENDING] GitHub `4f644b9cd` passed protected pre-push guard and Lovable source SHA matches, but Lovable `list_edits` shows the corresponding `developer_update` status `pending` as of 2026-11-10 MYT; public slug review HTTP200 still emits previous `noindex,nofollow` and no SSR article marker. Do not mark deployed until import completed and HTML proof exists. No live DB changes for this alias fix.

## R18 — 10 Nov 2026 AI hero Cloudflare illegal invocation / unattended media repair

**Owner screenshot:** Article `d8c677d1-f938-499e-a4bc-e3aa117798d8` (Obsidian Energy), hero job failed 02:49:54 MYT with the exact Cloudflare error `Illegal invocation: function called with incorrect this reference`. Owner requested no clicking buttons, unattended failure reporting and correction, a visible admin agent error dashboard, public premium review/article pages, and continuing 37-annotation acceptance.

### A — inspect / research

- [x] R18-A1 [SOURCE+LIVE DB] Identified root-cause candidate `deps.fetch(...)` calling Cloudflare native `fetch` with the wrong receiver because the worker passed unbound `fetch` as a property. Cloudflare Workers docs explicitly warn about detached binding `this` errors. Read worker, storage, leases and existing 8 hero regression tests.
- [x] R18-A2 [READ-ONLY PROD] Confirmed 54 `hero_job_status=idle` and 1 failed exactly matching screenshot; 4 verified PNGs on the affected product `fcab8016-5601-4470-92fe-851983087dfb`, which is live, visible and active. Site-specific images exist; illustrative AI image need not pretend to be authentic product photography.
- [x] R18-A3 [RESEARCH] Cloudflare official best practices: do not call detached runtime methods; use the correct receiver. Google review snippets are not guaranteed for self-serving Organization/LocalBusiness pages, and incentives must be disclosed. Keep canonical blog story and `noindex,follow` review-form URL until independent indexability is established.
- [x] R18-A4 [SOURCE] Read SpecKit `spec-implement` skill and existing Spec 036 matrix. Requirement checklist still contains unresolved items. Do not claim 37/37 as completed or move provider-blocked items to PASS.

### B — repair and automate

- [x] R18-B1 [SOURCE+UNIT] Correct image provider call to `deps.fetch.call(globalThis,...)`, preserving Cloudflare runtime receiver and ordinary injected test transport; exact `Illegal invocation` regression test now passes.
- [x] R18-B2 [SOURCE+UNIT] Add `article-hero-autopilot.server.ts` to authenticated hourly `article-autopilot` tick. Real public product gallery photos repair image-less product guides at zero AI expense; never overwrite an existing or editor-locked hero. Fail closed on unsupported/archived/private products, QA fixtures, thin/empty drafts, and published session-story rows.
- [x] R18-B3 [SOURCE+UNIT] For long non-product editorial drafts with no real source photo, use bounded image generation: separate unique day/kind `hero` claim, fence lease, max three attempts, one-hour AI retry cooldown, status audit, and no client/popup button requirement.
- [x] R18-B4 [SOURCE] Extend Admin → AI Article Agent and admin-only MCP status tool with actual image jobs, failures, provenance, attempts and recovery state. Do not expose private records to guest users or send alerts to external contacts.
- [x] R18-B5 [SOURCE] Update article-agent system prompt and copy-ready operational prompt to prefer truthful product imagery and enforce media budget, provider retry/alerts/consent.
- [ ] R18-B6 [PENDING MIGRATION] Reviewed forward-only migration `20261110031000_article_auto_hero_budget.sql` extends private ledger kind check to `hero`. **Do not apply until matching code is deployed.** Existing hourly cron remains intact; no new cron needed.
- [ ] R18-B7 [OPEN] Wider automated hero pipeline for source-backed published indexable session articles (many current session pages intentionally noindex); do not mass-generate photos for cancelled, private or thin pages.

### C — QA / release

- [x] R18-C1 [UNIT] Initial 33/33 focused tests passed across hero binding, hero eligibility, publisher, MCP and public review reader. Repeat after final edits.
- [ ] R18-C2 [RUNNING] Whole-program TypeScript, static diff review, migration scan and protected fast-forward push to main, then direct Lovable deploy without messaging AI agent.
- [ ] R18-C3 [PENDING] Review production hero worker evidence, run one controlled authenticated cron tick, confirm Obsidian hero_url is a real existing catalog image, old error cleared, no duplicate AI credit, source article remains draft, and image renders at 320/375/473/536/768.
- [ ] R18-C4 [PENDING] Independent Lovable source import completed/deployed/served-HTML proof; previous `4f644b9cd` and `e2ac745d7` import lag blocked proving full SSR on `/session/<slug>/review`. Do not claim release just because GitHub has the commit.

### D — production acceptance

- [ ] R18-D1 [OPEN] Article hero fixes itself without owner intervention and resolves the screenshot's Cloudflare invocation. Dashboard gives exact recoverable error, last attempt and provenance. Auto provider fallback not evidenced until new image successfully generated.
- [ ] R18-D2 [OPEN] Public shareable review link serves entire verified, published article and honest rating/review UI in SSR; guest can review without signing in, attendance QR verification and +10 review XP remain separate and safe.
- [ ] R18-D3 [OPEN] All 37 original owner annotations 100% accepted; this screenshot is an **N15 follow-up incident**, not retroactive proof of completion. Other acceptance gates remain as in `owner-37-acceptance-20261109.md`.


## R19 — 10 November: Humanizer v3.1.0 + authored-draft visibility (N08/N16 partial)

- [x] SOURCE: Upgraded the pre-existing project-local `.claude/skills/humanizer/SKILL.md` from 2.1.1 to upstream `blader/humanizer` v3.1.0 (MIT), retaining the single canonical skill. This is an editorial instruction, NOT an anti-detection or factual validation guarantee.
- [x] SOURCE: Minimal additive changes to `article-agent-system-prompt.ts` and the operational autopilot prompt require mark → revise → recheck on all four kinds, including compact session-story generation. Preserve verified source facts and truthful attribution.
- [x] SOURCE: Private `/admin/article-agent` now lists product-linked authored drafts excluded from unattended autopublishing, with direct editor links, before hero diagnostics. Read-only, role-guarded; no article ownership conversion or silent publish.
- [x] UNIT/STATIC: Focused prompt, MCP, autopilot lifecycle and policy suite 29/29 passed; TypeScript (`tsc --noEmit`) passed with 8192 MB heap; `git diff --check` and quick protected pre-push review passed. This is source-level evidence.
- [ ] RELEASE: Protected full pre-push gate, GitHub main fast-forward, Lovable import/deployment, 320/375/536 authenticated staff QA and independently verified live route remain separate required gates; do not mark N08/N16 fully accepted from source tests.
- [ ] CONTENT: Obsidian draft still lacks `metadata.auto=true`/`article_agent=product` and its long form contains unsourced apparel-performance and size claims not in the live catalog. Do not silently transfer ownership or publish it to satisfy a post count. Need source-backed editorial correction and explicit ownership migration policy.
- [ ] CAPACITY/EMAIL: Current private product AI lease permits exactly one generated product article/day (not ten). Ten/day requires a quota/lease/budget migration with concurrency, cost and quality tests. Daily admin email summary/delivery receipts still need implementation and provider confirmation. Google AdSense readiness audit 48 public stories, 0 qualifying source-backed articles, not ready; no approval promise.


### R20 — 10 November 2026 MYT: autonomous editorial memory, self-repair, 10-slot budget, weekly owner digest

**Owner intent:** A continuously scheduled Article Brain that prioritizes actual source-backed content, corrects drafts and publishes without per-post clicks, learns from previous decisions, exposes an admin MCP tool and sends a weekly owner report. Do not grant unconstrained access to finance or user privacy, impersonate authors, or publish filler for AdSense.

#### Phase A — existing truth and policy
- [x] R20-A1 [SOURCE] Read actual Article Brain worker, image worker, source-validation gates, admin dashboard/MCP, Spec 022 founder E-E-A-T contract and all 37 acceptance rows. Author source specifies verified `Yusuf Hatem` profile and `ILWIR Editorial` byline; do not invent Yusuf Patel's credentials or silently rewrite provenance.
- [x] R20-A2 [PRODUCTION READ-ONLY] `article_agent_runs` has UNIQUE(day,kind), causing exactly one generation claim per MY day/kind. Three cron jobs active; first article agent runs skipped on unqualified products. Obsidian product-linked draft has no agent ownership, old unsupported claims and previously repaired hero. No speculative quick-publish.
- [x] R20-A3 [OFFICIAL GUIDANCE] Google Search Central: extensive AI publishing without original reader value can violate scaled-content-abuse policy. Google Indexing API is NOT for ordinary blog pages. Search Console Analytics/Sitemaps/URL Inspection are separate, and sitemap submission does not force indexing. Confirmed 37-row matrix does not justify blanket PASS.

#### Phase B — working code
- [x] R20-B1 [SOURCE + TEST] Forward-only, role-private memory / report / revision migration `20261110043500_article_agent_memory_and_slots.sql`: per-day AI claim slot 1..10; UNIQUE(day,kind,slot), preserving previous receipts with slot=1; RLS with only service_role table grants; strict private editorial-topic memory; weekly hashed recipient receipt; irreversible, private before-copy revision for factual rewrite.
- [x] R20-B2 [SOURCE + TEST] Atomic `claimDailyArticleSlot` consumes a slot only before real model generation; failed/completed/claimed claims never reused, except prior unused `skipped` claims through status-fenced compare-and-swap. Default 10 max claims/day, two existing drafts per tick; settings can lower to 0.
- [x] R20-B3 [SOURCE + TEST] The hourly agent writes private memory across CMS-published product/session/review/hub articles and limited relevant real GSC queries; records actual published, withdrawn and deferred product outcomes, avoids private player identifiers and untrusted canonical URLs. Admin dashboard and MCP status expose source, action, date and next-review receipts, not artificial traffic.
- [x] R20-B4 [SOURCE + TEST] After an evidence-backed public product is linked to a legacy editorial draft, the worker may automatically regenerate that SAME draft (preserves ID+slug), backed by a recoverable private article snapshot, bounded revision count and optimistic `updated_at` CAS; explicit manual_lock or auto:false prohibits takeover. Output still passes unsupported-claim and readiness checks, otherwise stays a private draft.
- [x] R20-B5 [SOURCE + TEST] The hourly cron checks once weekly after Monday 09:00 MYT: previous complete MY week, genuine generated public article URLs, private ledger outcomes and GSC snapshot/keyword observations; real confirmed admin/super_admin recipients only, managed provider email, hashed deduped weekly receipts and stable idempotency key. No test email sent to a real admin. Provider accepted is not delivered.
- [x] R20-B6 [SOURCE + TEST] Add `admin_article_agent_plan` protected MCP: admins prioritize a currently public/visible product by source ID, persisted in private memory and used by next tick to sort candidate order. This DOES NOT directly publish or bypass product/content/security/cost gates. Existing `admin_article_agent_status` includes memory and weekly reports.
- [x] R20-B7 [PROMPT] Minimal additions to the existing Article Brain system prompt and copy-ready docs: persistent evidence memory, safe same-article repair, factual provenance, weekly mail receipts, ten-slot ceiling and scoped agent tools. Humanizer v3.1.0 remains required in shared compact/full writers.

#### Phase C — release QA
- [ ] R20-C1 [SOURCE QA PARTIAL] TypeScript (8GB) passed, 48/48 focused tests and final 36/36 MCP/planning/policy suites passed, static diff review showed zero findings. GitHub protected full pre-push hook, published build and live browser acceptance remain separately pending.
- [x] R20-C2 [PROD DB VERIFIED] Forward-only migration applied after read-only constraint preflight. Verified three new private tables, anonymous/authenticated SELECT=false, service_role grant=true, RLS=true, ten-slot UNIQUE(day,kind,slot), slot range CHECK and original 3/3 receipts retained with slot=1. No customer/article content changed; old hourly cron remains compatible.
- [ ] R20-C3 Protected fast-forward push to main, Lovable import completion and explicit deploy without Lovable AI chat. Verify the served runtime fingerprint and real hourly cron receipt before marking live.
- [ ] R20-C4 Disposables/controlled browser: existing Obsidian draft version retained/edited in place, source-backed output, stable slug, correct author, live hero, QA/noindex handling, no fabricated product features, explicit lock negative control and safe rollback. Do not execute irreversible production edits without a revision and no user-data/payment mutation.
- [ ] R20-C5 Weekly email sandbox/provider acceptance, role-denied negative, idempotency/dedup, week rollover, no raw player data, opt-out/disabled flag and dashboard. No Monday real email receipt yet.
- [ ] R20-C6 MCP OAuth live admin allowed / nonstaff denied; source checked before plan, no arbitrary DB access, next hourly source preference and no bypass of AI cost/quality gates.
- [ ] R20-C7 SEO/AdSense readiness: original useful guides and verifiable sources, proper canonical/noindex, Search Console URL Inspection/sitemap status, publisher account approval and eligible ad-slot behavior. Do not assume that 50/10 publishes or reviews will force ranking or AdSense approval.

#### Phase D — acceptance
- [ ] R20-D1 User's 37 annotated flows end-to-end with real role and device evidence remain independent; earlier PARTIAL/BLOCKED statuses unchanged.
- [ ] R20-D2 Source-backed hub editorial generation and consented review digest publishing are not implemented by the current product worker. Existing independent session-story worker runs every ten minutes. Planning memory and an MCP priority tool are NOT a claim that every kind has a new generator today.
- [ ] R20-D3 Actual ten distinct articles published in one MY day is NOT proven; the change is a maximum generation capacity only and depends on source stock, article quality, model budget and site readiness.


### R21 — 10 November 2026: concise source-backed product guide publishing

- [x] [PRODUCTION EVIDENCE] After R20 import/deploy, HTTP 200 authenticated Article Autopilot receipt: GSC 100 query rows, planning memory 18 successful writes, two admin weekly emails accepted by provider (NOT recipient-delivery proof), hero budget not charged, one existing Obsidian product-linked article repaired IN PLACE with private before-copy revision. Published zero because generic 600-word/three-section product limits and a product PDP link omitted from internal link count. Article 345 words/two substantive sections/four FAQs, real linked catalog asset; source-confirmed ten size variants, three packages, MYR 35 base price. Source still has unsupported size-chart claim that requires correction.
- [x] [SOURCE] Product-specific SEO readiness now credits the verified internal PDP link and accepts a factual, substantive 300-word buying guide; generic sport × city hub still requires 600 words/two internal navigation links. Product publisher minimum 300 words and two real sections, plus mandatory source facts, unique canonical, buyer FAQs, original photo, readiness ≥80 and unsupported-claim negative gate. Not a blanket reduction for other article kinds.
- [x] [SOURCE] Conservative automatic correction of unverified size-chart availability assertions in agent-owned unlocked product draft body/FAQ; saves an independent private pre-edit revision and uses article updated_at compare-and-swap BEFORE readiness or publication. Dry-run does not mutate. Product generator instructions prohibit inventing a chart or unverified dimensions.
- [x] [UNIT] Product readiness, concise-guide 300-word threshold, facts/author/hero/FAQ/CTA, unsupported size-chart negative control, existing manual locks and full lifecycle integration: 25/25 tests passed. Full TypeScript, protected push, Lovable import, live Obsidian publication and post-publish IndexNow/GSC checks are NOT yet marked complete.
- [ ] [ACCEPTANCE] Article must be publicly readable, indexed only when actual canonical/robots/sitemap say eligible, and visibly link to live product on both mobile/desktop. Record independently verified publication URL and Google Search Console status; no guaranteed indexing, ratings or AdSense approval.

### R22 — 10 November 2026: owner-requested autonomous publish, stale-blocker cleanup, discoverable journal categories

#### Phase A — verified production truth
- [x] R22-A1 [DB+HTTP] Earlier source at Lovable commit `7482bf6be` was already deployed. Authenticated Article Autopilot HTTP request 126090 returned HTTP 200 with one published slug, GSC 100 query rows, sitemap submission, and 18 memory writes. The same immutable article ID `d8c677d1-f938-499e-a4bc-e3aa117798d8` changed from draft to published, with readiness score 97 and `metadata.indexable=true`. This is a real unattended-worker publication path (manually invoked for verification), not a claim of Google indexing.
- [x] R22-A2 [PUBLIC HTTP] Canonical `/blog/ilwir-obsidian-energy-unyielding-performance-modesty` returned HTTP 200, correct canonical, no `noindex`, and supported Article/Breadcrumb/Person JSON-LD. `/blog` returned HTTP 200 with Blog/ItemList JSON-LD. Need GSC URL Inspection to prove actual search indexing.
- [x] R22-A3 [DB] Now 49 published and six drafts. Current AdSense readiness was 48/0 (published/qualified) before publication; rerun this gate for a new baseline and retain ads off until account approval. Existing 37-annotation rows remain PARTIAL/BLOCKED/NOT_PROVEN; no blanket sign-off.

#### Phase B — maintenance and journal discovery
- [x] R22-B1 [SOURCE+UNIT] Successful agent publish strips stale `metadata.autopilot_blockers`. On later hourly ticks, agent may clear stale blockers from previously published, still-sellable agent-owned content only; explicit manual locks/dry-run respected, `updated_at` CAS protects editor changes. Do not edit human-owned articles. Added two lifecycle tests.
- [x] R22-B2 [SOURCE+UNIT] Public journal now exposes accessible Latest & all / Session stories / Store & kits / Guides & tips filters, derived only from CMS `session_id` or `product_id` (static and non-product guides are guides). All qualifying public article links remain server-rendered by default for crawlers and no duplicate URLs are created. Added category filter test; blog/article focused tests passed locally (43/43), before full release guard.
- [x] R22-B3 [RESEARCH] Google AdSense content/approval help prioritizes original value, sufficient content, clear navigation and valid traffic. Google Search guidance requires useful, unique content and warns against mass-generated search-only articles. The Indexing API is not a shortcut for ordinary blog indexing; sitemap submission is not index confirmation. Keep evidence-backed editorial gates, not a mandatory ten daily low-quality publications.

#### Phase C — protected release
- [x] R22-C1 [SOURCE+LIVE] Guarded GitHub commit `df9651838` fast-forwarded main; Lovable imported and published; Chrome 375/1280 tested filter selection/Obsidian product/17-all list, HTTP200 and zero page errors. No Lovable AI chat.
- [x] R22-C2 [DB+PUBLIC+SOURCE] Hourly cron succeeded, Obsidian metadata now has no obsolete blockers; source cleanup touches only metadata under updated_at CAS, not article body. Public article HTTP200/canonical and journal category filters live at 320-1280.
- [ ] R22-C3 Confirm user-facing site AdSense-readiness and GSC URL Inspection; publisher approval, search-indexing result, weekly email inbox delivery and the other owner annotations remain separate gates.

### R23 — 10 November 2026: evidence-backed source provenance for automatic product articles

- [x] R23-A1 [PRODUCTION+RESEARCH] The staff AdSense-readiness check after publication reported 49 CMS articles but zero qualified because it requires readiness >=60 AND a nonempty `metadata.sources` field. Obsidian product article has score 97 and a canonical public article, but source provenance metadata is missing. Its real linked product PDP `/product/ilwir-obsidian-energy` returns HTTP 200 with Product structured data. This is an evidence-field gap, NOT proof of AdSense eligibility.
- [x] R23-B1 [SOURCE] Introduce validated public-product provenance from actual catalog `id`/`slug`, never invented citations. A successful guarded product publication records the verified catalog reference if no existing editorial sources are present.
- [x] R23-B2 [SOURCE] Hourly recheck may add the same source reference to already-published, unlocked agent-owned articles whose source product remains live/sellable, and clear obsolete block messages in the same optimistic CAS update. Protect existing curated sources and manual locks; never change body text. Use the actual database `published` product status in the lifecycle check; do not assume a nonexistent `live` status enum.
- [x] R23-C1 [SOURCE+UNIT] 30/30 focused checks passed, 8GB TypeScript/full protected guard passed, source review clean, main fast-forwarded to `8cabdd0a6`, Lovable source import completed. Production backfill remains independently pending.
- [x] R23-C2 [LIVE] Lovable source and public site updated; 00:17 UTC hourly cron receipt succeeded. Production DB readback confirms real `metadata.sources` catalog URL, cleared stale blockers, unchanged slug/status and readiness 97; source updater changes metadata only. Independent AdSense check 49 published, 1/15 qualifying. No claims of AdSense approval, Google indexing or validated pre/post body hash.

### R24 — 10 November 2026: owner mobile article presentation + official product conversion

**Owner evidence:** two screenshots of `/blog/ilwir-obsidian-energy-unyielding-performance-modesty` at mobile width. Comment 1 reports crammed text, no editorial rhythm, little separation between sections and no compelling product-purchase action. Comment 2 only marks the same article region without additional instructions. This is a NEW owner acceptance request beyond the original 37-annotation snapshot, not a claim those 37 are complete.

- [x] R24-A1 [SCREENSHOT + SOURCE] Confirmed `renderMd` treated Markdown dash lists as soft-line-break paragraphs. Bare `prose` classes were not providing reliable typography spacing because no Tailwind typography plugin was configured. Article and public review recap share the same vulnerable presentation path.
- [x] R24-A2 [WEB RESEARCH] NN/g scanning principles, Google web.dev readable 45–75ch text measure and line-height, Microsoft scannable content, WCAG adjustable text-spacing and MDN reduced-motion guidance. Do not claim conversion-rate gains without controlled data.
- [x] R24-B1 [SOURCE+UNIT] Shared escaped Markdown renderer now emits semantic headings, paragraphs, numbered/bulleted lists and blockquotes without public HTML or internal session-facts markers; 31/31 focused tests passed at latest local check. Existing CMS Markdown is not rewritten.
- [x] R24-B2 [SOURCE] Shared `.ilwir-reading-content` editorial system with 68ch reading measure, scaled headline hierarchy, paragraph spacing, list panels, strong link focus, quotes and mobile/desktop support, applied to CMS blog and public review full-story article.
- [x] R24-B3 [SOURCE] Public, saleable product-backed articles fetch `product_link` from linked catalog row only, enforce published/active/visible/not-archived, validate slug and optional HTTPS thumbnail, render luminous 3D-depth CTA linking to real `/product/$slug` near introduction and after body; no fake prices, discounts or direct cart claims. Honors prefers-reduced-motion.
- [x] R24-B4 [SOURCE] Article byline/date/estimated reading duration, clean excerpt/hero arrangement, FAQ card spacing and compatibility with stored `q/a` or `question/answer` format.
- [x] R24-B5 [SOURCE+UNIT] Original Obsidian CMS body starts with an identical Markdown H1 already rendered in the page header. Shared `withoutRepeatedArticleTitle` removes only an exact leading duplicate at render time (including public review full-story view), never changes the saved `body_md` or hides a different heading. Positive and negative tests added.
- [x] R24-C1 [QA+GITHUB+LOVABLE] Multiple source/test gates and full guarded TypeScript passed; GitHub main `02cf5b7eb`, Lovable source import, production HTML at custom and Lovable domains verified. Final MYT date fix included. No Lovable AI chat.
- [x] R24-C2 [PRODUCTION BROWSER] CMS Obsidian 320/375/488/768/1280 Chrome checks passed headings/lists/product URL and actual navigation, reduced motion, zero JS/overflow; follow-up 12/12 Chrome passes on Obsidian + two permanent guides at 320/375/768/1280 with simulated 200% text size at 320 and working CTAs. Public review UUID route 320/375/768 Chrome verified full-story reading, 200% text size, guest form present, no index duplication/ad slot, zero JS/overflow. These are representative content/viewport checks, not every possible article/assistive technology.
- [ ] R24-C3 [ANALYTICS] True product CTA clicks, PDP visits and add-to-cart conversions need consent-aware first-party funnel instrumentation and baseline/experiment; no fabricated conversion uplift.
- [x] R24-C4 [BROWSER+SOURCE+UNIT+PRODUCTION] The initial 320px Chrome pass detected hydration #418 caused by UTC/MYT article dates. Explicit `Asia/Kuala_Lumpur` fix released at `02cf5b7eb`; subsequent live 320/375/488/768/1280 Chrome run passed with zero page errors/overflow, 18 semantic items, one H1, two H2, working product navigation and reduced-motion acceptance. The later 200% text-size, static-guide and review-page tests completed R24-C2 without changing authored copy.

### R25 — 10 November 2026: continuous Google indexing diagnostics (new explicit owner request)

- [x] R25-A1 [GOOGLE OFFICIAL] Verified Google Search Central: submitting a sitemap/re-crawl request cannot force inclusion; restricted Google Indexing API only supports JobPosting and qualifying BroadcastEvent in VideoObject. Do not promise all pages indexed or misuse the endpoint.
- [x] R25-A2 [PRODUCTION] Live robots.txt 200; root sitemap index 200 advertises eight child sitemaps; /sitemap-articles.xml 200 contains the one eligible source-backed Obsidian article; /sitemap-blog.xml 200 advertises 17 permanent public blog guides. The remaining 48 published session recaps are deliberately not indexed based on readiness, cancellation and source-quality checks. AdSense diagnostic: 49 CMS published, 1/15 internally qualifying, ads not approved/enabled.
- [x] R25-B1 [SOURCE+UNIT] New private daily Google URL Inspection monitor: reads actual public blog sitemap children, filters untrusted/out-of-origin/parameterized URLs, deterministically rotates max eight canonical URLs per day, checks GSC via the legal URL Inspection read-only API. Provider errors/rate limits never become 'indexed' or erase previous observed status. New pure-policy tests.
- [x] R25-B2 [SOURCE] New authenticated /api/public/hooks/gsc-index-monitor, private service-role-only seo_index_inspections table with RLS, 04:35 UTC pg_cron schedule, and admin Article Brain coverage UI. The existing hourly Article Brain sitemap PUT and 03:15 UTC GSC traffic snapshot remain separate.
- [ ] R25-C1 [RELEASE PARTIAL] TypeScript/27 focused tests/full protected guard passed; GitHub main `7ff3ebc37`, Lovable import completed, both public domains new endpoint POST unauthenticated HTTP401 (old predeploy HTTP404), live sitemaps valid. Chrome guest 320/375 was redirected to `/admin/login` and exposed zero private Google indexing rows. Authenticated staff dashboard UI acceptance remains pending; source and DB evidence do not substitute for it.
- [x] R25-C2 [LIVE DB+PROVIDER] Private `seo_index_inspections` table installed, RLS on, anon/auth SELECT denied, service_role read/write allowed. `cron.job` 364 active at 04:35 UTC; 2026-11-10 receipt succeeded; correlated `net._http_response` HTTP200 body reports 18 eligible canonical blog URLs, 8 inspected, 4 PASS, 4 not confirmed, 0 provider issues; eight genuine GSC URL Inspection observations persisted. Production endpoint unauthorized POST gives 401 as expected.
- [ ] R25-C3 [CONTENT] Improve the 37 low-readiness public session stories from verified attendance/reviews/host sources, leave 9 cancelled and 2 ungrounded protected; no mass indexing thin/QA/private pages. Continue the other 37 original owner annotation acceptance gates; external marketplace/payments/FCM/provider confirmations remain independent.
- [ ] R25-C4 [GOOGLE STATUS PARTIAL] Eight actual URL Inspection responses persisted 2026-11-10 04:35 UTC; 4 PASS (`Submitted and indexed`, Google/user canonical equal), 3 `URL is unknown to Google`, 1 `Discovered - currently not indexed`. The other 10 of 18 eligible public blog URLs (including the new Obsidian article) await the daily eight-URL rotation and Google-side decisions. Google may never index every URL; no recrawl spam, no fake guarantees.

### R26 — 10 November 2026: permanent guides share the CMS editorial design

- [x] R26-A1 [SOURCE] Confirmed the permanent 16 sports guides use one static `components/seo/BlogPost.tsx`, separate from the CMS markdown `blog.$slug.tsx` and public review reader; previously their paragraphs used 15px `leading-relaxed`, so R24 had not covered all blog categories.
- [x] R26-B1 [SOURCE+UNIT] Apply `ilwir-reading-content` typography to every semantic guide section, heading and paragraph in the common static `BlogPost` shell; preserve all 16 authored guide pages/links/CTA copy without adding sales claims. Fix date rendering to explicit MYT (same SSR/client contract). Four focused suites 23/23 PASS.
- [x] R26-C1 [GITHUB+LOVABLE+LIVE] Guarded GitHub main fast-forward `a54196bb0`; full TypeScript/guard tests passed, Lovable imported and served shared `ilwir-reading-content` class on canonical permanent guides, public HTTP200.
- [x] R26-C2 [BROWSER] 12/12 production Chrome passes across KL futsal, Bangsar running and CMS Obsidian guides at 320/375/768/1280: semantic section H2, 1 H1, 10 paragraphs for each static guide, shared 1.82 line-height, 3px accent border, zero page errors/overflow, simulated 200% text zoom no clipping at 320, correct CTA navigation. Non-product pages showed 0 product purchase cards.
- [x] R26-C3 [PUBLIC REVIEW READ-ONLY] `/sessions/c4801cab-5a6b-4475-9a3d-f5800b230cfd/review` guest Chrome 320/375/768 HTTP200, full linked public story rendered in shared reader (~1202 characters; 8 headings), one review form present, no product CTA/ad slot, `noindex,follow` and canonical blog story, zero JS/overflow, simulated 200% text-size no horizontal clipping at 320. Did NOT submit feedback, test XP, role-specific write permissions or review moderation.

### R27 — 10 November 2026: product-blog pre-order truth + consented click attribution

- [x] R27-A1 [PRODUCTION MCP] Official linked Obsidian product is published/active but marked `preorder=true`; 30 physical variants, 0 recorded stock/reservations, 3 package tiers RM35/RM75/RM110 with no package price mismatch. Do not describe this product as ready-to-ship inventory. Active HitPay mode sandbox. 7d store funnel: 60 store views, 54 PDP views, 1 cart add, 0 recorded checkouts and 0 verified paid orders.
- [x] R27-B1 [SOURCE] Public product bridge receives actual catalog `preorder` boolean in its safe source query and changes title, explanatory copy, accessible action label and button text to clearly say `pre-order`, with official PDP link unchanged. Never invent dates, shipping times, available quantities or merchant discounts.
- [x] R27-B2 [SOURCE] Consent-gated click-only event `article_product_cta_click` includes public article/product slugs and placement, excludes user identity and price; only fires from real CTA click when ads/analytics consent is granted and gtag exists. Click never recorded as paid order, and analytics failure never blocks PDP navigation.
- [x] R27-C1 [UNIT+RELEASE GUARD] Product-link/no-private-product checks, source-backed preorder labels, consent deny/allow GA4 click intent, failed analytics navigation safety and shared blog layout: 14/14 focused tests PASS. Full protected GitHub guard completed source review, TypeScript and guard tests without changes to payment/inventory; main commit `55e9bbf19` fast-forwarded.
- [x] R27-C2 [GITHUB+LOVABLE+PRODUCTION] Protected GitHub fast-forward to `55e9bbf19`, Lovable import `completed` and source SHA matched; explicit deploy requested; `https://ilwirsports.app` and `https://ilwirsports-app.lovable.app` Obsidian article HTTP200 served the exact preorder copy. Verified independently rather than relying on project ready flag.
- [x] R27-C3 [PRODUCTION CHROME] 4/4 Obsidian article width checks 320/375/768/1280: two source-backed `Explore options & pre-order` actions + accessible names, explicit preorder explainer, real PDP `/product/ilwir-obsidian-energy`, one H1, zero JS/hydration errors/overflow, reduced-motion transition 0s at 320, successful click navigation at 375; no fake inventory or shipping promise. Real consented GA4 provider receipt/add-to-cart/purchase attribution still OPEN separately under R24-C3/O14.

### R28 — 10 November 2026: evidence reconciliation against all owner annotations and production P0 audits

- [x] R28-A1 [LEDGER] The historical `owner-37-acceptance-20261109.md` currently has exactly 37 original owner rows: 31 PARTIAL, 5 BLOCKED_EXTERNAL and 1 NOT_PROVEN. The two newer N17 blog-editorial and N18 Google-discovery owner requests are additive, not a reason to overwrite the original matrix. The October 28 `docs/agentic/bus/TASK_LEDGER.md` and its generated open-checkbox count are older snapshots, not verified current acceptance.
- [x] R28-A2 [LIVE GOOGLE+CRON] Private RLS GSC monitor job 364 at 04:35 UTC returned provider HTTP200 and saved 8 actual URL inspection verdicts (4 PASS/indexed with matching Google/user canonicals, 3 unknown, 1 discovered-not-indexed) out of 18 eligible URLs. Product Obsidian URL not yet inspected. This validates the monitor and 4 URLs' current reported index verdicts, not all Google listings.
- [x] R28-A3 [LIVE BROWSER] 12/12 production Chrome pages/viewports (2 permanent guides + Obsidian CMS article × 320/375/768/1280), real links, 200% text enlargement at 320, zero JS errors, no overflow. Public ended-session review route at 320/375/768 also HTTP200, noindex/follow, linked canonical, full published review article, visible feedback form, no product/ad CTA, no JS errors/overflow. No review/write/XP tests.
- [x] R28-A4 [MCP+PRODUCTION P0] Obsidian is currently preorder=true, 30 variants, zero recorded stock, packages RM35/RM75/RM110 with zero package price mismatch. Store 7-day funnel: 60 store views, 54 product views, one add-to-cart, zero checkout-start and zero paid orders. HitPay sandbox mode active; live money/fulfilment unverified. FCM last 24h registered failures=0, but this does NOT verify push delivery or device token recovery. 53 idle + 2 completed article hero jobs, none processing/failed at observation. Do not turn any owner annotation PASS from a clean aggregate alone.
- [x] R28-A5 [PUBLIC/PRIVATE READ] Anonymous visitor to `/admin/article-agent` redirected to `/admin/login` at 320/375, no private GSC rows leaked; authenticated staff/role browser acceptance remains pending.
- [x] R28-B1 [GITHUB+GUARDED LEDGER] Reconciled production acceptance and 37 owner rows documented and fast-forward pushed to `main` in `e772b9aa3`; TypeScript, tests, security/migration/diff guards passed. This follow-up closes R27 live proof without closing unrelated original annotations.
- [ ] R28-B2 [HIGHEST P0] Finish actual sandbox quote/cart/checkout/order/webhook/refund reconciliation and member tier/XP/promo differential test cases with disposable accounts, preserving no-live-charge constraint.
- [ ] R28-B3 [OWNER/PROVIDER] Resolve Shopee/TikTok seller category templates and actual imports, consented FCM/emails and app icon installation QA; do not fabricate external provider acceptance.

### R29 — 10 November 2026: six new browser annotations, total 43; autonomous SEO + product feeds

**Owner intake:** [owner-43-acceptance-20261110.md](owner-43-acceptance-20261110.md) is the authoritative 38–43 annex linked to the intact original 37-row matrix. New screenshot IDs A38–A43 are distinct; A40/A43 share a UI target but request different behavior. Do not count R24/R25 followups as extra screenshot IDs.

- [x] R29-A1 [OWNER INTAKE] Record six verbatim-intent annotations A38–A43, original 37 preserved, input/output acceptance criteria and honest PARTIAL/BLOCKED_EXTERNAL statuses; no false 100% closure.
- [x] R29-A2 [OFFICIAL RESEARCH] Lovable GA connector send-only, GSC delayed search analytics and sitemaps/URL Inspection, Firecrawl linked-project + credit limitation, Google Indexing API only JobPosting/qualifying BroadcastEvent. Existing app screenshot shows GA + Firecrawl 0 linked Projects; verify actual app access separately.
- [ ] R29-B1 [SOURCE+UNIT] AI Article Agent 'Refresh status' must describe actual read-only input/output, show its last successful read vs last provider inspection, 90s polling, stale/error state and counts; no fake 'index now' behavior. 320px real browser acceptance.
- [ ] R29-B2 [SEO COVERAGE] Inventory all public canonical indexable route families across the eight sitemap children, excluding admin/auth/checkout/private/noindex/QA. Bound queued daily URL Inspection and genuine sitemap PUT, expose total eligible/observed/unknown/out-of-scope; avoid repeated unchanged submissions and Google's restricted Indexing API.
- [ ] R29-B3 [AUTONOMOUS CONTENT] Evidence-based daily target up to ten *distinct candidates* in private draft; keyword demand, existing-page cannibalization, cited sources, original analysis, human editorial locks, disclosure, dedupe and readiness. Published count may be zero when gates fail. No unverified mass publishing or invented content.
- [ ] R29-B4 [GA4 + GSC] Verify project linking (screenshot shows GA and Firecrawl 'Projects 0'), GA4 stream and consented pageview/CTA event delivery; GSC top queries/pages/clicks/impressions/CTR/position via server-side authorized API and delayed snapshot. Keep first-party money analytics distinct from GA4. Private dashboard without exposed tokens or misleading real-time claims.
- [ ] R29-B5 [PUBLIC PRODUCT IMPORT] Test permitted URL via MCP preview/confirm=false first; Firecrawl connection or explicit fallback, SSRF/domain/size/timeout checks, source price+variant/photo provenance, rights, inactive draft only. Test one authorized Shopee/Lazada/AliExpress/other fixture when available; no anti-bot bypass or copied branded media without rights.
- [ ] R29-B6 [APIFY / OSS SKILL] Verify Apify valid JSON items preview and alternate browser/fetch options, write runnable project skill/instructions favoring licensed Firecrawl/Crawlee/Crawl4AI or Scrapy with strict contracts; no tokens in URLs, no unapproved installs.
- [ ] R29-B7 [SELLER WORKBOOKS] Compare real current MY Shopee/TikTok category templates to output. Keep 22 unready products in rejected diagnostics, never fabricated ready rows. Include independently verified permitted image URLs; TikTok may require Media Centre URLs. Require Seller Centre accepted test upload before PASS.
- [ ] R29-B8 [FISHPILOT COMPARISON] Research public FishPilot.ai, related Shopee/Lazada e-commerce workflows, design a provider-agnostic staging pipeline; no reverse engineering hidden service internals, brand rights/terms honored.
- [ ] R29-C1 [GUARD] Explicit source/test review, frozen lockfile, 8GB TypeScript, focused suites, protected fast-forward GitHub push, Lovable import and deployed public/admin real-browser QA.
- [ ] R29-C2 [ACCEPTANCE] Actual GSC/GA4 provider receipts, staff dashboard accessibility/role denial, import fixture photo and draft, seller accepted import, quality-gated AI drafts; mark each of A38–A43 PASS only with all relevant evidence.

### R29 focused implementation evidence (source + unit, not yet production acceptance)

- [x] R29-P1 [A38 SOURCE+UNIT] Article Agent button now plainly says "Reload saved results", shows input/output, scheduled 90-second query polling, last stored GSC inspection vs current DB-read timestamp, busy/error and clear no-indexing/no-publication contract. Tests 4/4 PASS. This does not start the hourly/daily jobs.
- [x] R29-P2 [A38/A39 SOURCE+UNIT] Daily authenticated Google read-only URL Inspection job extended from blog-only sitemaps to eight public sitemap families (pages/clubs/sessions/blog/articles/sports/products/venues), with canonical origin/slug validation, private URL/QA/probe refusal, existing bounded 8-per-day deterministic rotation and provider failure semantics. Synthetic QA sessions no longer advertised in session sitemap. Earlier production inventory: 363 advertised before QA removal; 8 GSC observations at prior run. Live cross-section GSC cron output remains pending (R29-C1/C2).
- [x] R29-P3 [A41 SOURCE+UNIT] Marketplace preflight now explains upload-ready vs Rejected sheets, links vs embedded photos, Media Centre and real seller acceptance. Fixed disjoint TikTok/Shopee readiness counting via logical OR, instead of the undercounting min() shortcut. Zero-ready download result explicitly reports rejected reasons; never creates fabricated uploadable SKUs. Seller Centre accepted import and current per-category template still blocked.
- [x] R29-P4 [A40/A43 LIVE MCP PREVIEW] Public ILWIR PDP preview extracted its real title, description, MYR35 and one catalog image (variants absent); an actual Shopee URL failed safely with Apify connection missing, public reader HTTP429, no direct fields. Both were confirm=false: no draft, no sales, no borrowed images created. A successful authorized marketplace import with variants/media remains pending.
- [x] R29-P5 [A42 LIVE SKILL] Installed Lovable workspace skill `ilwir-product-import-brand-media` with source-provenance, authorized Firecrawl/Apify/Crawlee/Crawl4AI/Scrapy candidates, rights-aware image framing and guarded MCP preview/confirm/seller export rules. Installed skill is reusable guidance, not a working Firecrawl connection or evidence of seller upload success.
- [x] R29-P6 [FOCUSED TESTS] Six focused suites (new sitewide GSC, old GSC, admin refresh, marketplace clarity, existing seller workbook and sitemap) PASS 40/40, including negative controls. Full protected TypeScript/release, live 320/375 desktop QA, true sitewide cron receipts and external provider test remain R29-C1/C2.

### R30 — 10 November 2026: five NEW owner screenshot annotations A44–A48 (48 total), six execution tasks
Owner registry: `specs/036-storefront-admin-confidence/owner-48-acceptance-20261110.md`. Retain original 37 and six previous A38–A43; new screenshot count is **48**, not 49. Six tasks below cover five comments plus autonomous end-to-end orchestration. Never mark entire screenshot PASS from source/unit alone.

- [x] R30-A1 [INTAKE+RESEARCH] Added five browser-owner annotations A44–A48 and six precise acceptance tasks, verified existing default-branch seo.yml / workflow_dispatch vs stale GitHub repo in screenshot, author identity vs editorial byline, actual static PWA/OG assets and Google author/AI/spam/AdSense guidance. Owner memory handoff is in this ledger, not a claim of ChatGPT memory deletion/synchronization.
- [ ] R30-B1 [A44] Audit SEO Articles, Insights, Findings, Audit, Scan tabs with source inputs/outputs + live staff browser at 320–desktop; actionable shared diagnostics, accessible touch + stable pipeline links, no automatic unsafe writes. Define which jobs refresh vs auto-fix vs auto-publish with verifiable database receipts.
- [ ] R30-B2 [A45] Correct stale GitHub SEO dispatcher repository diagnostic, verify `.github/workflows/seo.yml` trigger exists on actual main and token permissions; label manual dispatch vs authenticated hourly/daily server cron. Do not silently set missing SEO_DISPATCH_KEY, dispatch without auth, or treat Github's test workflow as the content publisher.
- [ ] R30-B3 [A46] Branding admin always shows actual public currently served PWA/favicon icon and OG share photo, versions and public URL separately from unpublished storage upload; QA WhatsApp/OG crawler visibility and installed PWA cache. Owner-authorized OG upload needs separate safe versioned mutation gates, not blind static write.
- [ ] R30-B4 [A47] Published CMS article list adds visible, accessible 'View live' canonical URL link (nothing for drafts), row current status and optional last pub update; MCP article list/get verify admin auth scope. 375 px click destination and role privacy QA.
- [ ] R30-B5 [A48] Link accurate article byline to verified canonical author profile; small optional genuine headshot on confirmed founder profile from owner-provided local image, keep editorial organizational byline without personal face. Verify Person/Organization schema names and no fictional expertise, include image only when published real and rights confirmed. AdSense remains external.
- [ ] R30-B6 [CROSSCUTTING] Safe daily autonomous article research/drafts/quality checks, noindex and evidence-backed publication only; coordinate GSC search metrics + GA4 consent/private receipts and SEO Findings/Audit/Scan; design daily reports, stoppable jobs, retries/leases, rollback, dedicated 5–10 *candidate* ceiling rather than an unconditional 10 public posts/day. Full Phase C guards, phase D Google/provider receipts, no mass bot-generated content or guaranteed indexing.
- [ ] R30-C1 [RELEASE] Focused tests, lint/typecheck, no-unsafe-diff review, protected push to GitHub main, Lovable source/deploy proof, real staff/guest production Chrome at 320/375/768 and actual OG/public author link QA. Mark rows PASS only on complete source+unit+role+live+provider evidence.

### R30 tested source-level results — 10 November 2026 (not final browser/provider PASS)
- [x] R30-P1 [A44 SOURCE+UNIT] Shared five-tab SEO header now explains each route's input/output and links to Article Brain receipts vs separate manual GitHub dispatcher. Inspection of route code: Articles CMS list, Insights GSC trend + thin/coverage, Findings review registry/CI, Audit recorded JSON history, Scan read-only live JSON-LD/internal-links probe. 320/375 staff role/visual QA remains pending.
- [x] R30-P2 [A44 LIVE NEGATIVE CONTROL+SOURCE] Actual public `/api/public/seo-coverage` reported 25/27 with two HTTP404s (`/pickleball-shah-alam`, `/padel-mont-kiara`). Verified live canonical `/pickleball-malaysia` and `/padel-malaysia` both HTTP200 with JSON-LD + internal-link graph. Replaced dead scan targets, footer links, guide text and Ask pill hook with real routes. Re-scan 27/27 remains a **post-deploy** gate; old external 404 URL redirect is not yet verified.
- [x] R30-P3 [A45 PRODUCTION DIAGNOSTIC+SOURCE] Private/public GET `/api/public/seo-dispatch` showed stale `GITHUB_REPO` suffix `ilwirsports-d9235bc6`, GitHub HTTP401, no `SEO_DISPATCH_KEY`, workflow/dispatch flags false. GitHub `main` actually has `.github/workflows/seo.yml` with `workflow_dispatch`. Added daily `02:27 UTC` non-mutating GitHub SEO test schedule, exact canonical-repo guard, actual GitHub read-status UI (token presence ≠ API access), warnings and separation from pg_cron. **External server env token/repo/key repair and actual GitHub Actions run remain blocked**, never auto-dispatch to stale repo.
- [x] R30-P4 [A46 SOURCE+UNIT] Admin branding now fetches deployed `manifest.webmanifest` at runtime and displays the current installed PWA 192px icon from public path and default `/og-default.jpg?v=3` preview (1200×630), with raw URLs/cache explanation even if `branding_assets` has no active DB row. Dynamic article OG overrides default. **Owner-initiated OG replacement with versioned publish, WhatsApp cache test, installed app cache migration** remain open.
- [x] R30-P5 [A47 SOURCE+UNIT] Admin list now has accessible `View live` deep link ONLY when `status=published` and a slug exists, external new-tab safe attributes and 44px touch target. Actual member/admin 375px click/role link remains pending.
- [x] R30-P6 [A48 SOURCE+UNIT] Owner-provided local founder photo optimized to 240px/11.6KB public asset and applied only to verified founder profile and matching CMS founder bylines at 24px. Editorial byline links to /authors/ilwir-editorial **without the founder's face**. Corrected false schema author attribution on non-founder articles; preserve names and author facts. Google author guidance verified: image optional, true byline+profile URL matter; **AdSense approval not assured**.
- [x] R30-P7 [QA+DB] All 34/34 targeted SEO/author/dispatch/branding/link tests passed across eight suites (including existing SEO suites), 0 diff whitespace defects. Production pg_cron active: article at :17 hourly, scheduled publish */5min, session articles */10min, GSC daily traffic and index inspection. In last three days: 10 Nov 1 completed product run + 1 completed hero run, 9 Nov 1 skipped; articles 49 published/6 draft; GSC latest snapshots 0 clicks/0 impressions. This does NOT satisfy unconditional five-to-ten high-quality new articles/day and does NOT prove Google impressions or AdSense approval.

### R31 — 10 Nov 2026: live 48-owner registry acceptance evidence, all tasks remain honestly scoped

Full live/provider/CI evidence: [r31-live-release-evidence-20261110.md](r31-live-release-evidence-20261110.md). This report is an acceptance extension of the 48-screenshot registry, NOT a new annotation number.

- [x] R31-A1 [PHASE C] GitHub guarded `main` push e7fb30989 passed full TypeScript/review/tests/security checks. Subsequent Lovable bot-generated changes through 64148368b were reviewed (manifest metadata, TanStack route tree typegen, diagnosis plan only), fast-forward synced, TypeScript + 14 focused tests passed and worktree clean.
- [x] R31-A2 [PHASE D LIVE] Obsidian public article 4/4 width Chrome checks 320/375/768/1280, factual editorial author link, zero JS exceptions and overflow; genuine founder JPEG 240x240 and 62px mobile profile, default OG file 200, public QA stories `noindex,follow`.
- [x] R31-A3 [PHASE D LIVE SEO] Public SEO scan now **27/27 PASS** (before 25/27 with two actual 404 links), correct existing pickleball and padel country guides and valid footer links. All eight unauthenticated SEO/admin/branding routes redirected to login, no public admin data in guest UI.
- [x] R31-A4 [DB+MCP READ] Article pg_cron and GSC jobs scheduled and recent runs succeeded, staff MCP articles recent list works, GSC 8 inspections (4 PASS/4 unconfirmed), 49 published/6 drafts; Lovable analytics 512 visitors/1596 pageviews for 3–10 Nov (app-events source, not GSC/GA4), seven-day store funnel 60/54/1/0/0, zero paid orders and net GMV. AdSense meta id present but no loader/slots, not approved.
- [ ] R31-B1 [DEPLOY/PROVENANCE] Behavioural deployment verified but Lovable provider deploy request did not yield a final successful receipt and `/version.json` still reports `build: unknown` with stale date. Add provable SHA build metadata and rerun release acceptance.
- [ ] R31-B2 [ADMIN/ROLE] Real authenticated staff Chrome 320/375/768 paths and clicks for SEO tabs/branding/View live/dispatcher; guest login redirect isn't admin acceptance.
- [ ] R31-B3 [EXTERNAL] Fix stale GitHub repository setting, GitHub API HTTP401 credential, absent `SEO_DISPATCH_KEY` via protected secret configuration, verify first actual daily GitHub SEO test result. Daily test schedule is separate from the hourly Article Brain publisher cron.
- [ ] R31-B4 [SEARCH+CONTENT] Real next Google cross-sitemap inspection result, consented GA4/GSC query dashboard events and true conversion attribution; continue bounded quality-gated source-backed article candidate work. No invented 5–10 daily published count or guaranteed indexing.
- [ ] R31-B5 [REVIEW P0] Apply `20261109110000_spec036_review_feedback_safety.sql` only after coordinator-approved function+lock+staging review, live attendance/XP reconciliation tests, since current production review-derived attendance RPC still exists and migration version is not recorded applied.
- [ ] R31-B6 [OTHER OWNER ANNOTATIONS] Store checkout+HitPay, two marketplace seller accepted files, notifications, new-account joins, app icon cache, hero queue and original 37 annotation work remain open until source/provider/role/live evidence exists.

### R32 — SEO Article Brain no-op mutation + manual-lock protection + live CI scan (10 Nov 2026)
Evidence: `specs/036-storefront-admin-confidence/r32-session-story-seo-stability-20261110.md`. Derived implementation issue within existing A39/A44/manual author protection, **owner screenshot count stays 48**.
- [x] R32-A [SOURCE] Stopped repeated article UPDATEs when private/cancelled/ready/manual/failed retry and archived/QA states are already correct; true facts/content changes still persist. Protected historical/public `updated_at` from a ten-minute cron that made unchanged content look new.
- [x] R32-B [SOURCE] Fair ten-minute stable-ID window with exact count covers session stories without writing `updated_at` just to rotate cursor; backfill and rate limits retained.
- [x] R32-C [SOURCE] Preserve all `auto=false` staff title, markdown, marked fact blocks, FAQ and publication status; record stale source hash once for manual review, no silent AI publish.
- [x] R32-D [SOURCE+READ-ONLY LIVE] GitHub `seo.yml` scheduled/manual now validates deployed `/api/public/seo-coverage`, fails malformed/empty or broken routes, uploads JSON/HTML artifacts. Local fetch + same script PASS **27/27**. GitHub dispatcher credential still separately blocked.
- [x] R32-E [TEST] **38/38** targeted tests passed (five suites including PGlite, manual author lock, fairness, retry, live SEO status). Prior source TypeScript command passed, final protected push reruns.
- [ ] R32-F [RELEASE] Protected push GitHub main + Lovable deployed SHA evidence; require verified post-deployment timestamp unchanged over two actual cron intervals and a real GitHub SEO Actions run receipt. Do not mark full A39/A44 until providers and staff browser corroborate.

### R34 (10 Nov 2026) — Player Guide kind, truthful GSC zero-query responses and AdSense threshold disclosure
Full evidence: `specs/036-storefront-admin-confidence/r34-player-guides-gsc-adsense-20261110.md`. **48 owner annotations unchanged**; this is source work attached to prior A39/A44 and related article notes.
- [x] R34-S1 [SOURCE] Explicit `sport_slug=guide` cross-sport player-guide kind, distinct from store and strict sport×city hub; staff editor focus dropdown supports it. Avoid inventing a city/sport for an evergreen getting-started guide.
- [x] R34-S2 [SOURCE] Separate guide readiness with actionable /sessions journey, ≥2 distinct public internal links including root routes, ≥600 words, ≥3 FAQs, editorial author and duplicate protection as hard quality gates. Product/hub checks stay strict and independent.
- [x] R34-S3 [SOURCE+FOCUSED TEST] GSC Search Analytics HTTP200 omitted `rows` now returns available with empty keywords rather than a fake connector failure; HTTP429/malformed responses stay unavailable. Regres​sions updated.
- [x] R34-S4 [STAFF MCP EVIDENCE] AdSense audit: publisher ads.txt/robots and seven trust pages PASS, 49 published articles but **only 1 internally qualified** (≥15 is an ILWIR internal heuristic, not a Google required number). No auto-enable ad script or fabricated Google approval.
- [x] R34-S5 [PREVIEW ONLY] Source-backed cross-sport How to Join guide preview returned 48/block due inapplicable city/sport and broken root-link counting; **no CMS write/publish**. The new explicit Guide classification and public-link parser address this structural blocker, pending deployment.
- [ ] R34-D1 [RELEASE] Protected push, Lovable production import and live staff MCP readiness re-preview under guide category.
- [ ] R34-D2 [CONTENT] Persist only reviewed, sourced evergreen guide via preview+confirm, followed by separate SEO publish gates, public links/OG/mobile and GSC inspection; no false daily output count.

### R35 (10 Nov 2026) — live public Blog Hub quality and release-state verification
Full QA/evidence: `specs/036-storefront-admin-confidence/r35-blog-hub-live-qa-20261110.md`. Reusable `qa-tools/036-blog-guest-qa.cjs`. **48 owner screenshots unchanged**.
- [x] R35-Q1 [LIVE] Chrome at 320/375/768/1280: 17 public Blog Hub cards, filters All17 / Session0 / Store1 / Guides16 correctly update, zero JS exceptions/overflow, all **17/17 links HTTP200**.
- [x] R35-Q2 [LIVE+STAFF AUDIT] Obsidian article mobile 1 H1/7 H2/24 paragraphs/24 list items, no overflow/exception, **3 explicit /product/ilwir-obsidian-energy CTAs**, verified product and article both HTTP200, canonical, schema.
- [x] R35-Q3 [LIVE DB] 50 existing session story rows, 0 updated for >20 minutes while every-10-minute cron continued; no-op SEO timestamp fix behavior supported, but don't backdate historical lastmod.
- [x] R35-Q4 [GIT+LOVABLE SOURCE] Commit 4e872e4de protected main guard passed, Lovable source import completed. **Live** article tool still served old readiness schema (guide treated as sport), so deployment remains **pending**, NOT PASS.
- [ ] R35-Q5 [RELEASE] Lovable build receipt or real deployed guide-specific staff MCP preview; only then submit or publish reviewed draft. `deploy_project` returned pending deployment `081d8827-1594-450e-b84c-da7ede40ee9e`.
- [ ] R35-Q6 [EXTERNAL] Admin SEO five tabs and branding authenticated QA, dispatcher stale repo/401/missing key, GSC coverage and AdSense, store seller files and checkout/paid-free session joining, review XP migration P0.

### R36 (10 Nov 2026) — Search Console daily performance aggregates correction
Evidence: `specs/036-storefront-admin-confidence/r36-gsc-accurate-totals-20261110.md`. **48 owner screenshots unchanged**.
- [x] R36-S1 [SOURCE] Fixed GSC daily cron's limited page sample being summed as whole-site clicks/impressions and its unweighted average CTR/position. Separate exact byProperty site aggregates from up to 500 page rows for top pages/city/sport.
- [x] R36-S2 [SOURCE+TEST] Connector HTTP failures, malformed rows, invalid origin and inconsistent property/page data now stop before DB upsert with 502, rather than writing a misleading zero. Official no-result 200 remains a true observed empty date.
- [x] R36-S3 [TEST] **16/16** scoped Search Console tests pass (three suites including new GSC aggregate guard); 15-second request bounds; zero secrets exposed.
- [ ] R36-L1 [PROVIDER] Protected GitHub push, Lovable build/import and next authenticated successful GSC cron receipt; then compare exact Google metrics with persisted snapshot. Historical zeros not retroactively rewritten.
- [ ] R36-L2 [EXTERNAL] Admin analytics + GSC regional view, GA4 consented attribution, Google indexing and mobile browser/provider acceptance unverified.

### R37 — 10 Nov 2026: guest WhatsApp session-preview loading recovery (related S01/N01, not a new screenshot)

**Defect evidence:** Fresh read-only Chrome 375px /join/rsx-9pm-to-11pm stayed on Loading session during first 1+4 seconds, then showed true Futsal/Wangsa Walk Mall/MYR5 details after an additional 8 seconds. HTTP200, zero 5xx or page JS errors. Slow preview is not a failed join. SSR loader already obtained safe public title/sport/venue/time, but the guest component hid it while client query loaded.
- [x] R37-A [SOURCE] Public join and session slug routes pass safe SSR-loader preview to PublicSessionPreview, showing only verified title/sport/venue/date during query/auth delay; unknown fee, capacity, host, lineup and attendance remain unknown.
- [x] R37-B [UNIT] 27/27 focused 023-lineup-pitch tests including verified SSR-fallback and negative unknown-loading case; 39/39 disposable session-core SQL assertions; git diff --check clean.
- [ ] R37-C [RELEASE] 8GB TypeScript, guarded review/push, Lovable exact-source import, build/deploy and served SHA.
- [ ] R37-D [PHASE D] Fresh signed-out invite at 320/375/768/desktop displays verified initial heading and correct updated data, preserves auth redirect; isolated signup, free/paid join E2E remains unverified. No bookings, attendance or payments altered.

### R38 — 10 November 2026: review feedback vs attendance communication P0 (derived issue, not screenshot #49)

**Production defect reproduced read-only:** host/participant `get_session_review_link` for the ended 8 Nov football session emitted a WhatsApp message claiming reviewing marks a player as played and earns attendance XP. Installed `public.apply_review_attendance(uuid)` still writes review-derived attendance claims and its existing 40 XP path; safe migration `20261109110000_spec036_review_feedback_safety.sql` remains unapplied. Do NOT treat code-copy changes as fixing the live DB.
- [x] R38-A [SOURCE] Replace misleading review-as-attendance/XP promises across server-generated WhatsApp, MCP host reminder response, in-app/push/email copy, seven review-nudge locales, member-status/legacy labels, and sample email previews. Confirm legitimate reviewed +10 feedback XP is conceptually separate from QR/host attendance XP.
- [x] R38-B [UNIT] Focused review reminder, i18n, member-card, component and MCP-read contracts passed after updating assertions to positive truth/negative false claims. No actual production review/XP rows written.
- [ ] R38-C [P0 DB GATE] Independently review installed functions/grants, preserve both submit_review overloads, stage forward-only attendance safety migration including idempotence, host/private/guest/no-show, verify lock safety, then apply with coordinator/owner approval. Do not issue high-risk production DDL automatically.
- [ ] R38-D [RELEASE] Complete 8GB TS and guarded push after DB review dependency, Lovable sync/deploy, check live MCP WhatsApp copy and seven locales plus actual attendance/XP states.
- [ ] R38-E [PROVIDER] QA real host reminders and verified/unverified review with isolated test identities, no false attendance XP or duplicate awards; preserve existing 48 screenshot matrix statuses until all gates pass.

### R38 test addendum — isolated source quality evidence
- [x] R38-T1 [UNIT] 95/95 focused review nudge, authoring copy, member card, i18n and label tests passed; both MCP-related review tests later passed 19/19 after replacing outdated XP promises.
- [x] R38-T2 [PGLITE] 52/52 disposal-schema tests across review feedback safety, old attendance claims and review XP passed; they deliberately do NOT prove live DB migration is applied.
- [x] R38-T3 [TYPE] Full 8GB TypeScript --noEmit passed with exit code 0. No new dependency or migration file touched.
- [ ] R38-T4 [LIVE] Production review message still falsely reports attendance/XP; this branch is staged source only and must not be deployed before the accepted DB migration + live check.

## R40 / 2026-11-11 MYT ΓÇö owner screenshots A49ΓÇôA60 added (60 total, prior numbering untouched)

- [x] R40-01 (TRACE) Copy direct new A49ΓÇôA59 owner comments into `owner-59-acceptance-20261111.md`, maintain original 48 owner acceptance register and no fake PASS.
- [x] R40-02 (TRACE) Append newly received A60 7:00 Arena screenshot and one-minute / thirty-second voice thresholds into `owner-60-acceptance-20261111.md`; no dropped annotations.
- [x] R40-03 (SOURCE) Arena 0:30 ΓåÆ 0:20 ΓåÆ 0:10 stepper and minimum, optional on-device announcer, five-pillar Start and midpoint, local last 10ΓåÆ1 countdown, final buzzer/win or draw caption, fifth synthetic sound and test control, expand/collapse, confirmed local delete with active-game suppression and computed standings, hardened offline cache-ack readiness. No official session/payment/customer writes.
- [x] R40-04 (SOURCE) A60 one-minute brief per-game rotating pillar line and 30-second brief cue, timed threshold crossing, foreground/resume duplicate suppression, background jump priority, short-game guard, on-screen accessibility caption and local-voice/mute controls. MDN confirms `localService` and click-to-unlock Web Audio behavior.
- [x] R40-05 (UNIT) `src/test/036-arena-60-milestone.test.ts` 6/6 and `036-arena-59-controls.test.ts` 9/9; combined five-suite Arena 36/36 passed, including a four-case runtime-in-VM service worker offline-cache simulation; diff review 0 findings and SW syntax check valid. TSC/ESLint detailed results recorded separately; do not call browser/device PASS from unit tests.
- [x] R40-06 (AUTHOR) Correct only Obsidian Energy DB author record to Yusuf Kilany, audit before/after, `metadata.auto=false`; preserve body and verified founder profile. Draft PR #28 (commit `8e81d789a`) fixes visible alias conversion, author regression 11/11, 8GB TSC exit0. Live currently renders canonical Yusuf Hatem until source is deployed.
- [ ] R40-07 (RELEASE) Full protected main guard and exact source synchronization: GitHub main `ee0cd8ab0` vs older Lovable source `cf4f48e` under blocker #26. Never deploy old source or force-push main. New Arena branch remains isolated; protected review and PR before release.
- [ ] R40-08 (DEVICE) Source-matched /arena 320/375/768/1280 screen recordings, real phone/desktop local-voice 60s/30s/10s/mute/buzzer, network offline reload/standings/deletion/finalize persistence, accessibility/reduced-motion, no 5xx/JS errors. Verify speaker output, especially where no local voice exists; caption is fallback.
- [ ] R40-09 (PRODUCT) A50/A51 dynamic global+play OG/PWA image upload/publish/rollback, A52 staff error details/article-agent dashboard + quality-gated SEO pipeline, unchanged previous 48 owners: not marked done.

### R39 ΓÇö 10 Nov 2026: MCP admin error-group drilldown fails (N12/A44 derived, not screenshot #49)

**Read-only actual failure:** staff `admin_errors` overview returns 234 `client_errors` group rows and source/route safe groups; following a returned group fingerprint fails twice with `error_report_read_failed` (MCP transport surfaces tool failure). Live `client_error_occurrences` has 366 rows, all linked to existing dedupe keys. Existing MCP implementation invoked a cookie-authenticated TanStack `getErrorOccurrences` server function from inside the bearer-authenticated MCP context; this crosses authentication paths.
- [x] R39-A [SOURCE] Following the existing request-bound `requireAdmin(ctx)` guard, query the service-role `client_error_occurrences` table directly by trusted selected dedupe keys, exact bounded per-key count, sort and limit. Read only route/source/message/timestamp and user_id for a boolean actor classification; never return raw user id, IP, contact, context, user agent or stack. Reuse safe route/source/error redaction.
- [x] R39-B [UNIT] 11/11 scoped MCP admin errors and activity tests pass; negative control fails closed on database rejection without leaking details; roles and request-context mismatch deny before query.
- [ ] R39-C [RELEASE] Complete 8GB TypeScript, diff review and protected main release, Lovable exact-SHA synchronized/deployed; no unverified live claims.
- [ ] R39-D [PHASE D] Recheck actual returned group id through staff MCP: non-empty redacted occurrences, total/limit/freshness, sensitive fields withheld, failure and non-admin negative controls; preserve other error groups and no production data writes.

## R42 / A52 ΓÇö Staff Lens error truth and Article Agent day pulse (11 Nov 2026 MYT)
- [x] [TRACE] Recover A52 browser comment and distinguish current live DB article cadence from desired 5ΓÇô10 posts/day; read-only cron.job and run receipts verified.
- [x] [SOURCE] Use per-occurrence error timestamps for 2d/7d distinct known users; omit user IDs from generic staff response; staff-only admin link and explicit anonymous exclusion.
- [x] [SOURCE] Admin error page bounded profile name lookup using authenticated server function, role before DB, 80 UUID cap, only public-safe name fields.
- [x] [SOURCE] Admin-only home Article Agent card: actual MYT-day published count (all authors), separate run receipts and stored Google snapshot with independent failures, links to existing detailed admin page; no publication side effects.
- [x] [UNIT] 33/33 four focused suites passed; source role/data negative tests and UI gating.
- [ ] [RELEASE] Full 8GB TypeScript, scoped lint/format, repo review and draft PR before protected merging; exact Lovable SHA and hosted CI blocked #26/#30.
- [ ] [LIVE] Admin/non-admin mobile viewport, real profile name/anonymous privacy, signed-in occurrence time drilldown, actual published/agent counts, GSC snapshot, no console errors and source SHA match.
- [ ] [GROWTH] Real high-quality sustainable article pipeline and indexing/conversion measurement. Never mass publish spam, invent backlinks, or override owner authored content to hit a daily count.

## R41 / A50ΓÇôA51 ΓÇö public branding rollout (11 Nov 2026 MYT)
- [x] Recover exact A50ΓÇôA51 owner screenshot requirements; no implied instant installed-icon guarantee; examine live branding SSR hardcoded OG/manifest conflict.
- [x] Create isolated worktree; implement public-only branding projection, dynamic original-location manifest, exact root and independent /play SSR metadata; four versioned upload slots, rollback/history UI, content-addressed immutable uploads.
- [x] Stage forward-only admin-guarded atomic SQL publication + permissions (not applied), storage object existence check, read-only production bucket/policy inspection.
- [x] 27/27 four-suite focused tests after stable original manifest URL correction, nine disposable PGlite SQL cases including auditable publication/rollback and non-admin denial; full TypeScript exit0, scoped semantic ESLint 0 errors/3 baseline warnings.
- [ ] Final branch review/push and protected main CI/release; full TypeScript, scoped semantic lint, bundled 036 branding/analytics/head regression suite and local diff review passed.
- [ ] Independently review SQL schema and apply under Γëñ8s lock limit when schema/traffic plan permits; verify target RPC RLS and atomic publish/rollback on isolated owner test assets.
- [ ] PR draft, CI hosted pipeline, exact Lovable SHA sync #26, build in Lovable, controlled publish, version.json and 10├ù production route probes; verify live 320ΓÇô1280px, image/icon headers, /play vs default OG, cached social preview platform behavior. CI startup issue #30 unresolved.
- [ ] Mark owner A50/A51 PASS only after above browser and deployment evidence; do not change others.

### R45 — 11 November MYT: guest invite hydration timezone, derived defect (not owner #61)
- [x] Reproduced React text hydration error #418 on live 1280px guest /join link despite HTTP200; traced to default timezone in PublicSessionPreview date label.
- [x] Pure deterministic MYT display helper with explicit zone and invalid fallback; 30/30 focused tests including multiple TZs and SSR/client source usage.
- [ ] Full typecheck, release review, main merge and exact Lovable deployed build; live 375/1280px hydration negative regression and authenticated join E2E.
- [x] Repeated Arena 375px real Chrome offline reload after SW cache warm: HTTP200, cached anonymous HTML + 23 assets, game history visible; immediate pre-cache offline reload correctly remains unsupported.
Evidence: `r45-guest-invite-timezone-hydration-20261111.md`.
## Spec036 A83 MVP review + Arena sound hardening — 12 Nov 2026
- Reconciled all A70–A82 annotations; **only A83 is new** for MVP on the dedicated review page. A79/75 XP messaging and A82 audio are amendments, not duplicate IDs.
- Source: reuses existing MVP vote card on the dedicated post-session review before the review form; guest has no nominee roster. Existing MVP window 48h, vote XP5, winner XP25; do not silently change to requested XP100 without verified data-policy approval.
- Source: server rejects pre-open MVP voting, unverified voter/nominee, unrelated open requests, authenticated cron impersonation, nonhost resolution and ineligible chosen winner. Roster/tally/profile IDs redacted to unrelated signed-in viewers. Keep cron-only resolver path.
- Source: member review UX explains +10 review versus +40 accepted-attendance proof and host scanning the player's QR from 30 minutes before kickoff until session end. Dedicated review form omits duplicate prompt only when embedded.
- Source: reusable offline WebAudio presence EQ + compressor for synthesized buzzer/final-ten-second beep, best-effort locally installed masculine named voice, volume capped at 1. No OS speaker override or guaranteed gender; no remote TTS calls.
- Verification before release: 43/43 focused tests across six suites passed; diff review 0 findings. Full TypeScript/guard, release build, GitHub push, Lovable sync and mobile/offline acceptance still pending at this checkpoint.
- Acceptance ledger: specs/036-storefront-admin-confidence/owner-83-mvp-review-20261112.md. Open carryovers: winner public article/private identity consent, actual FCM/email notification transport, MVP XP100 policy, cron closure reliability, A69 offline browser and P0 preview-auth regeneration.
## 12 Nov 2026 — A70–A74 source facts (phase B)
- Public session review now enriches the matchday journal with **aggregate-only** counts: current joined places (not attendance), latest accepted QR/check-in proof count (actual verification), completed public sessions hosted, and earlier completed public sessions at a stable venue ID. Unknown/error/no venue ID is rendered as an em dash, never invented zero. Public host display name and HTTPS avatar are shown ONLY if profiles.is_public = true. No participant names/emails/photos are disclosed.
- Session-specific fee/currency/description are rendered as escaped plaintext and link back to original session host instructions; no hardcoded DuitNow QR. A75 QR window -30m through session end, review XP and verified attendance remain separate. The manually authored article body is preserved without auto-fixes or publishing.
- Source: src/lib/session-review/public-matchday-facts.server.ts, pure type in public-matchday-facts.ts, SSR getRecapPublicData integration with 1200ms bounded optional stats fallback, public-review reader's premium card. Public data is only loaded after checking sessions.visibility = public.
- Five new tests in src/test/036-review-public-matchday-facts.test.ts cover host privacy, no service client no data, downgraded attendance proof, real count semantics and non-mutating article. 24/24 focused tests green before type-only import fix; diff review initially blocked server import from client, refactored to browser-safe shared type then review 0 findings. Full guard/push/live QA pending.
- A70 participant photos/names remain explicitly OPEN pending per-session opt-in; booking alone is not consent. A71 host-only public profile is source-complete, A72/A73 dynamic counts source-complete, A74 host fee/guidance source-complete. Historic authored prose may still say "Who is coming" until explicit editorial revision; do not silently overwrite it.
## 12 Nov 2026 — A84/A85 delta, no duplicate owner tasks
Nine new screenshots de-duplicated against A01–A83. Details: specs/036-storefront-admin-confidence/owner-85-review-privacy-offline-20261112.md. Only A84 (review-based attendance/validation policy awaiting independent proof authority) and A85 (broken trophy glyph) are new. A70–A79 and A69/A82 remain amendments. No review auto-awards attendance XP. A69 offline root recovery is under verification. All release statuses require verified GitHub and Lovable evidence.


## R46 / A70 — archived FAQ booking-language correction (12 Nov 2026 MYT)
- [x] [PHASE A] Verified actual production Chrome 390/1280px mismatch: `Who joined` and MVP fixed, but FAQ still shows obsolete `2 booked; 28 spots left`.
- [x] [PHASE B] Red regression then exact generated-FAQ display projection; author-written copy, stored article, payment, attendance and XP unchanged; focused tests 19/19 pass.
- [ ] [PHASE C] Recheck current origin/main, full TypeScript + mandatory pre-push guard, non-force fast-forward main push and Lovable exact source sync.
- [ ] [PHASE D] Confirm Lovable deployment and custom-domain 390/1280px updated FAQ, no console/overflow/5xx errors; maintain independent attendance proof and author preservation.


## R47 / A86–A87 — MVP ballot, review claim and Arena full-time (12 Nov 2026 MYT)
- [x] [PHASE A] Recovered both owner screenshot comments and existing 85-annotation ledger; confirmed production vote expression-unique index, previous attended-only RLS, joined-player sessions, and separate review/attendance XP authority. Article Brain counts and cron verified read-only.
- [x] [PHASE B] Source: authenticated public MVP voting independent of QR scan with per-session dedupe, nominee truth and private profile masking; explicit joined-player self-attested attendance claim from review, pending independent check; guest Turnstile-backed pending review route; shared 3 × 1.2s full-time buzzer with 0.35s gaps and separate announcer cue.
- [x] [TESTS focused] 138/138 tests across eleven suites, 39/39 disposable session-core SQL assertions, then 83/83 scoped follow-up tests including updated Spec015 hooks; diff review 0 blocking findings, diff --check clean.
- [ ] [TESTS protected] Repeat 8GB TypeScript and guard after final committed source; no local production build per owner release rule.
- [ ] [PHASE C] Review and commit scoped diff; current main fast-forward check, full mandatory `pre-push-main-guard` and non-force push; Lovable exact-SHA synced and deploy accepted.
- [ ] [PHASE D] Confirm custom-domain served SHA; live 390px/1280px MVP signup/auth/one vote/nominee privacy, guest moderation/Turnstile, joined-player attendance claim without automatic XP, final game audio 3 long blasts + offline persistence/mute/volume, no console/overflow errors.
- [ ] [AUTHORITY] Independent host/staff attendance proof workflow for review claims and +40 XP validated end-to-end; never auto-grant attendance or claim real QR scan by submitting feedback.
- [ ] [SEO] Repeat Article Brain production job receipts, source-backed auto-repair attempts, Google Search Console index coverage; retain quality and manual content guards. An active scheduler cannot guarantee indexing or unlimited publish volume.
Evidence: `owner-87-mvp-vote-arena-20261112.md`; do not mark the entire Spec036 complete while its other unchecked tasks remain.


### R48 / A70 — escaped completed-session FAQ marker (12 Nov 2026 MYT)
- [x] [SOURCE] Confirmed live published RSX 11 Nov 2026 ended story still rendered `How many places remain? 2 booked; 28 spots left\\.` inside a generated `session-facts` section, despite earlier source fix. No duplicate owner annotation created.
- [x] [FIX] `src/lib/session-review/historical-article.ts` now scopes stock-vacancy rewrite to the generated marked FAQ block; safely transforms to verified, sourced joined count. Unmarked/manual FAQ remains unchanged; no persisted CMS edit or attendance mutation.
- [x] [FOCUSED] `src/test/036-review-a84-a85-gateway.test.ts`: exact production closing-marker/escaped-period regression plus negative manual control; 8/8 PASS.
- [ ] [PHASE C] Full protected TypeScript/main guard, fast-forward commit and Lovable source sync/publish; never bypass main hook or build locally.
- [ ] [PHASE D] Verify latest /version.json matches new commit and 390/1280 hydrated ended-story FAQ no longer contains spots-left, original body remains byte-for-byte unchanged, no JS errors or overflow.


## R49 / Spec036 owner annotations A88–A91 (12 Nov 2026 MYT)
- [x] R49-A A88–A91 reconciled against A70/A75/A79/A82/A84 and current source; detailed `owner-91-annotations-20261112.md`. No guessed attendance.
- [x] R49-B1 A88 source: direct premium slug review link on History, host ready-to-send invitation with clipboard fallback, joined player direct review, move Use again into document flow and prevent overlay interception.
- [x] R49-B2 A88 focused History/reuse tests 13/13 PASS, session-core policy PGlite 39 assertions PASS, git diff --check PASS; not production evidence.
- [ ] R49-C1 8 GB TypeScript, diff review, guarded main fast-forward, Lovable import/publish, real authenticated 375/472/1280px tap/copy/slug review link QA.
- [ ] R49-B3 A89 independently moderated actual joined-member review may confirm community feedback; maintain separate physical attendance check-in and XP proof.
- [ ] R49-B4 A90 truthful Home /play shared stats predicates and labels (hosted vs reviewed vs verified); never relabel 48 hosted as 48 validated without evidence.
- [ ] R49-D1 A91 distinct real MVP count 1 source+DB, verify /play and leaderboard parity in live role/device QA.
- [ ] R49-D2 A82 standalone Arena sound offline physical-device audibility and headphone safety; browser cannot override hardware/OS volume caps.
- [ ] R49-D3 AdSense independent approval, Article Brain source-backed original public guides, GA4/GSC monitoring; zero ranking/indexing promises.

## R50 A92–A95 (13 Nov MYT)
- [x] A: confirmed owner RSX correction, real joined review, +40 attendance XP, +10 review XP, attendance board readback.
- [x] B: public Pro ring, five/day MCP, Gold global GPS fallback and review-based eligibility; 19 focused tests PASS.
- [ ] C: 8GB TypeScript, migration, review, protected merge/push, Lovable publish.
- [ ] D: version SHA, authenticated live UI, cron per-region picks, Gold rewards and moderation reversal, mobile and reduced motion.
- [ ] Backlog A01–A91 remains in previous tracker; do not mark all done.

## R51 Arena A82 / Review A89 / rollout (13 Nov MYT)
- [x] [A] Identified old muted single-tone countdown and nine-language QR-only review copy; source-backed ISO/IEC/MDN/NIOSH sound guidance.
- [x] [B] Shared two-tone midrange 10–1 countdown, removed extra standalone volume reduction, explicit Test final ×3, honest external-speaker note; corrected 27 review strings and old policy tests; focused audio tests 16/16 green.
- [ ] [C] R51 TypeScript/guard, non-force GitHub push, Lovable release, source fingerprint; R50 Lovable deployment pending despite source import.
- [ ] [D] Actual noisy-court hardware audibility and 3×1.2s tests, offline Chrome/local voice, mobile 390/853 UI, review ring, Golden cron receipt and review moderation reversal.
- [ ] [R51-F1] Reproduce one observed /store 390px React hydration error #418 from 15-route public smoke; no claimed fix until isolated.

## R52 A90 validated-session parity (13 Nov MYT)
- [x] [A] Production observed 2 genuinely validated public ended sessions, against 56 public noncancelled and 48 public ended; current Home hosted metric and /play open metric disagree by definition.
- [x] [B] Service-only read-only count by QR or joined nonhost member review with QA regex, shared Home and /play snapshot and clear Open vs Verified labels, seven-language guide update; targeted tests.
- [ ] [C] Full guard, migration dry-run/apply, protected GitHub main push, Lovable import and deploy.
- [ ] [D] Live anonymous/member parity, no guest/host/QA inflation, verified after moderation and no stale/fake zero.

## R53 / A96 — MVP voter truth and History host review invitation (13 Nov 2026 MYT)
- [x] [A] Reconciled new History host-copy comment with existing A86 QR-free voting and A89 joined-review attendance policy. Found public outsider voting bug.
- [x] [B] Isolated joined non-host voter/nominee server gates, coherent MVP UI and appended invitation text. Three focused test suites 17/17 passed. Evidence: owner-96-mvp-review-invitation-20261113.md.
- [x] [C] TypeScript 0, session-core 39/39, diff review 0, mandatory guard twice passed, non-force main push 2e3de0f19, Lovable exact import and public _tabs.sessions-kNihzA5A.js fingerprint on both domains. Phase D signed-in vote remains open.
- [ ] [D] Real authenticated 375px/desktop joined voter and host/outsider/guest denial, 48-hour close, clipboard, one ballot and XP/idempotence readback, production SHA.

## R54 / existing A91 — Home MVP aggregate uses server authorization (13 Nov 2026 MYT)
- [x] [A] Live Home MVP tile was unknown despite 1 real MVP award; DB anon SELECT is denied on private MVP awards while service role is permitted. Root cause: public feed passed anon client to countMvpPlayers.
- [x] [B] Changed only server-side count call to existing supabaseAdmin, kept private award identities internal, unknown-on-error fallback and dedupe. Four focused suites 35/35 PASS. Evidence: r54-a91-mvp-public-counter-20261113.md.
- [x] [C] TypeScript/guard passed, normal main commit e94efe608 and Lovable exact import; custom domain rollout verified in R54/R59.
- [x] [D] Live Home 375px/1280px MVP count=1, no console/overflow errors or privacy regression in 9/9 R59 public Chrome checks.
- [x] [A90 browser partial] Home 2 attendance-verified equals /play 2 verified at 375px/1280px; /play shows 7 open separately, 0 JS errors and no overflow. A90 moderation revocation/negative cases still open.

## R55 / Owner annotations A97–A101 (13 Nov 2026 MYT)
- [x] [A] New five screenshots deduplicated against A96 (new owner edits to ballot, tier ring, host WhatsApp, host attendance and Article Brain). Live cron and award constraints, host XP, GSC status grounded. Evidence owner-101-mvp-seo-20261113.md.
- [x] [B] Host and genuine joined non-host MVP votes; guest/outsider denied; system-only 48h cron auto-open/close; rank/podium/tier/secure nominee UI; five-pillar host WhatsApp invitation; distinct XP ref types, pref-aware winner notifications. IndexNow key file for 15 new guides.
- [x] [C] Full TypeScript, focused regressions, protected code review/GitHub main through 5c9d7218c, Lovable import and live custom-domain MVP assets/IndexNow key verified; public QA 9/9 and 27/27.
- [ ] [D] Real QA player+host+outsider/guest, one vote, 48h settled, in-app/FCM/email and leaderboard/XP readback, clipboard/tier rings/ranking mobile and reduced-motion.
- [x] [AUTHORITY] Existing authenticated award RPC cannot write MVP due enabled award trigger; direct ballot writes denied; sessions MVP fields protected by enabled trigger. Other honours unaffected. Verified DB grants/triggers under R56–R58.
- [x] [RELIABILITY] Service-only settle_session_mvp_atomic commits winner award + resolved flag in one SQL transaction; failed award rolls both back for cron retry. No existing MVP records changed.
- [ ] [FOLLOW-UP] Independent downstream winner XP/push/email failure reconciliation and authorized 48h live settlement acceptance remain open.
- [ ] [HOST ATTENDANCE] Host earns separate +80 session_hosted XP; verified session and blue tick are not physical host attendance evidence. No automatic +40 attended XP without independent host proof/approved policy.
- [x] [SEO DISCOVERY] Live public IndexNow key HTTP 200/exact on both domains; 15/15 independent guides submitted; GSC monitor manual secure cron HTTP 200, 8/8 observations saved, Google PASS 1/8; retain justified noindex.
- [ ] [SEO INDEXING] Google still reports recently published guides unknown or discovered-not-indexed; monitor results over time; no indexing guarantee or mass noindex removal.

## R59 / A101 — public MVP rollout and Google index-monitor fairness (13 Nov MYT)
- [x] A97–A99 [C] GitHub main protected release through 5c9d7218c; Lovable imported exact revision and deployed; custom-domain new Sessions bundle verified.
- [x] A97–A99 [D public] Mobile/tablet/desktop review and reduced-motion + guest privacy 6/6; Home correct MVP aggregate 2/2; IndexNow key 1/1; full guest Chrome smoke 27/27.
- [ ] A97–A99 [D auth] Host and joined non-host cast exactly one real allowed ballot; guest/unjoined cannot; automatic winner, tie, celebration/push/email and XP consistency verified through an authorized non-production QA fixture. Do NOT fabricate production awards.
- [x] A101 [INDEXNOW] Verification key reachable on both public domains, 15 independent guides successfully submitted to participating engines.
- [x] A101 [GSC MONITOR] Manual secure cron invocation returned HTTP 200, 375 eligible URLs, 8/8 observations, 1 indexed and 7 not-confirmed, zero errors; stored inspections updated.
- [x] A101 [SEO SOURCE] Smart bounded daily inspection prioritization implemented with 7/30-day cooldown and 15/15 focused tests; avoids publishing or editing authored article bodies.
- [x] A101 [SEO LIVE] Lovable imported 11ff99961 and served new GSC priority code. Initial eight-observation batch encountered blog-only storage CHECK, which was corrected by R61 migration; next secure cron HTTP 200 returned inspection_selection=uninspected_articles_first, featured 16 public articles, 8/8 observations saved including club URLs, no errors.
- [ ] A101 [GOOGLE INDEXING] Eight latest observations not indexed/confirmed; continue scheduled Google URL Inspection and useful, source-backed internal linking. Search inclusion is outside publisher control.
- [ ] A100 [HOST ATTENDANCE] Hosting XP +80 established, physical host attendance +40 cannot be inferred from another player's review; require independent attendance provenance for any additional attendance award.

- [ ] A101 [CTR OPPORTUNITY] Assess GSC-backed `/futsal-kuala-lumpur` and `/blog/best-futsal-courts-kuala-lumpur` titles/snippets against owned article meaning, preserve manual authorship and seek measurable CTR lift without invented claims.

## R61 / A101 — GSC multi-family storage repair (13 Nov MYT)
- [x] [A] Isolated live 503 to stale blog-only `seo_index_inspections_url_check` after expanding monitor to eight public sitemap families; not a Google quota or publishing failure.
- [x] [B] Applied and validated transactional allowlist widening in production; source migration + tests preserve service-only storage, public-only URL shapes and restricted-route/QA/foreign-origin exclusions.
- [x] [D READ] Live secure cron follow-up HTTP 200, new priority selection mode, 375 canonical pages, 16 article candidates, 8/8 observations persisted including club and blog pages, zero inspection errors.
- [x] [C] Migration, SQL allowlist regression test and ledger committed and passed full protected GitHub main push as 2ff2b2cd2; production DB constraint already installed and verified. Lovable import of the exact source revision is tracked independently.
- [ ] [GOOGLE] Latest 8 observed pages still reported unknown/discovered, not indexed; continue GSC monitoring, quality review and publisher-safe indexing diagnostics.

## R62 / A97–A100 — host MVP production acceptance deepening (13 Nov MYT)
- [x] [SOURCE/DB] Seven disposable PGlite integration tests execute real three production MVP migrations; rollback, dedupe, service-only authority, host/waitlist nominee rejection, manual/REST bypass denial all PASS.
- [x] [LIVE READ-ONLY] Authorized QA admin and two outsider player states refresh correctly; 3/3 live 375px MVP public reviews show no unauthorized voting controls, no errors, no overflow. Did not use user-owned identities or cast votes.
- [ ] [LEGACY BALLOT] Joined player previously voted for host on RSX; filtered from current tally but unique constraint can block legitimate recast. Define audited invalid-ballot replacement policy, test race/idempotence, preserve original evidence, then deploy without arbitrary user-data mutation.
- [ ] [D AUTH] Genuine joined nonhost and host cast in permitted window; readback votes/XP, notifications and automatic deadline winner after 48h; safe nonproduction fixture required, do not fabricate production XP.
- [ ] [HOST XP] Existing host +80 session_hosted award is real; attendee +40 requires independent physical attendance provenance, not mere session validation. Preserve payout and leaderboard fairness.

## R63 / A97 — winner recognition resilience (13 Nov MYT)
- [x] [A] Diagnosed best-effort winner bell/FCM/email side effects after atomic MVP settlement; permanent missed-bell risk. Found no recent resolved winners and zero existing official winner bell records, so no data correction needed.
- [x] [B DB] Installed and verified MVP-only unique (user_id,type,link) index for durable once-only in-app winner celebration. Existing notification RLS/grants unchanged.
- [x] [B SOURCE] Cron reconciles recent resolved winners (7d/100), read-checks missing bells, races safely on uniqueness, uses notification_history dedupe for preference-aware FCM/email retries, reports HTTP 503 on genuine errors. Resolver restricts reveal recipients to joined/attended.
- [x] [C TEST] 18/18 focused tests including disposable PostgreSQL unique-index and source recovery checks PASS.
- [ ] [C RELEASE] TypeScript + protected GitHub main push, Lovable exact import/deploy and verified production cron response with `bellsRestored` and `reconciliationFailed` metrics.
- [ ] [D ACTUAL] A genuine MVP winner's award, bell, opt-in push/email, celebration and leaderboard counter readback; test missing bell recovery in isolated QA fixture without fabricating production awards.

## A102 — Split-Halves / Pay-as-you-play (new Football/Futsal sessions only; release blocked, 13 Nov 2026)
- [x] A102-A/B1 Source-only split model and gated host creation controls: 2/3/4 segments, count +/- stepper, per-tier MYR cents, optional minutes note, Football/Futsal sport-only; legacy OFF unchanged. Verified 10/10 focused tests and 0 TypeScript errors.
- [x] A102-B2 Server fail-closed refusal before database mutations for any premature split create intent; old session and join RPCs remain unchanged.
- [ ] A102-B3/B4 Additive secure DB persistence, atomic per-player package selection inside Pick Your Spot after Dua, exact receipt/OCR/host payment amount, lineup badge/bench and card tier prices, future-series handling and MCP parity. Do not turn on feature or migrate existing sessions until acceptance.
- [ ] A102-C/D Signed-in QA (new vs existing; weekly; free and paid; phone and gender), PGlite 2..4 segments/receipt race, Chrome mobile, protected GitHub/Lovable deployment and post-publish release proof. Do not modify current paid or live sessions.
- Source/spec acceptance: `a102-split-halves-spec-kit.md`. **FEATURE FLAG OFF — NOT PRODUCTION READY.**

## A102 source integration checkpoint — 2026-11-13, NOT LIVE
- [x] A102-B3-local: additive `20261113194000_spec036_split_halves_new_only.sql` drafted and executed in **disposable PGlite only**; no existing session updates/backfills; host full-match snapshot; atomic per-player selected-package join/claim; direct legacy join into opt-in mode denied; payment amount trigger uses immutable snapshot. 6/6 disposable SQL tests passed. **NOT APPLIED TO PRODUCTION**.
- [x] A102-B4-local: existing host QR image reused; opt-in player amount banner above QR, selected-package display inside Pick Your Spot AFTER Dua, guarded session-detail amount read, host payment console package+expected-fee badge, OCR expected price from package. All behind `SPLIT_HALVES_RELEASE_ENABLED=false`; old session fee/QR paths stay unchanged. 24/24 focused A102 tests passed (local only).
- [x] A102-C-unit: older session lifecycle hooks 17/17 and MCP host-confirm 7/7 green after preserving `supabase.rpc("join_session", ...)` literal for standard joins.
- [ ] A102-B5: host edit/on-off of new configurations with joining/payment lock; safe recurring series inheritance; roster chip on pitch/bench, full-match preference without moving current players; session-list tier chips; guided MCP end-to-end create/edit/join. New mode MUST remain OFF until all are implemented and tested.
- [ ] A102-C-integration: real authenticated end-to-end mobile browser, gender/phone profile resume, waitlist/paid/free QR host console, fixed-amount QR warnings, transaction races, team bench swap, 320px fit, existing session 100% parity, full release guard.
- [ ] A102-D: apply migration after independent review, release exact SHA to GitHub/Lovable, custom-domain live proof. No production session or payment created in this checkpoint.

## A102 review addendum — one QR / PayNet static-QR restriction, 13 Nov 2026
- [x] PayNet primary specification: Static DuitNow (EMVCo initiation tag 01 = 11) with **no amount field tag 54** permits players to enter their own fee; dynamic (method 12) or fixed-amount QR cannot safely show different payable tiers. Sources: https://docs.paynet.my/docs/duitnow-qr/merchant-presented-qr/qr-data-object and https://knowledgebase.paynet.my/hc/en-us/articles/49585989620633-How-Do-I-Use-DuitNow-QR.
- [x] Added opt-in-only host-upload validator `verifyReusableSplitHalvesQr`; requires EMVCo static QR, MY/458, no embedded amount, refuses unknown payment URLs and fixed-price dynamic QRs. Toggling ON clears an unverified preexisting flat-fee QR and requests one static QR upload. Existing standard payment upload remains unmodified.
- [x] Restricted new joined-player badge RPC to participating users or hosts/admins; anonymous/public passers-by cannot obtain joined roster identities. Added disposable PostgreSQL regression.
- [ ] SECURITY BLOCKER: Browser QR preflight is NOT server-side attestation. Before flipping release flag, bind verified static QR payload/hash to the uploaded object via authenticated server verification so a forged `payment_qr_verified` boolean cannot bypass the one-QR rule; check changes after host edits/recurrence. **Feature stays OFF** until end-to-end secure verification.

## A102 third checkpoint — server-owned static QR attestation (NOT DEPLOYED)
- [x] A102-C QR ownership: `ownedSplitHalvesQrPath` extracts only the same signed Supabase storage origin + current authenticated host folder + canonical `qr-*.png/jpg/webp`; rejects foreign owners, URL spoofing, path traversal, public bucket and arbitrary URLs. New 3 focused tests pass.
- [x] A102-C QR content: for paid opt-in creates only, `assertOwnedStaticDuitNowQr` uses the existing service-side pixel QR decoder `verifyPaymentQrBytes` on the private host file and `verifyReusableSplitHalvesQr` to reject fixed-amount/dynamic and foreign QR **before any session DB write**. Standard creation is unchanged; feature remains OFF.
- [ ] A102-C integration: actual private bucket download/service-role behavior on a QA host account and scanned real/static dynamic QR images, invalid tokens, signed URL reuse, transaction failure rollback, host payment console. Simulated test does not establish real asset eligibility.
- [ ] A102-D is still blocked: host edit and recurrence, lineup/session list chips, MCP parity and live authenticated two-account QA. NEVER merge/deploy yet.

## R64 / A102 — 7 owner screenshot annotations (13 Nov MYT, SOURCE ONLY)
- [x] [SPEC] Seven annotated 492×814 mobile screenshots mapped to concrete picker, price, QR, payment, lineup/bench, card, admin-host-edit and MCP tasks. Crosswalk: `a102-owner-annotations-20261113.md`.
- [x] [SOURCE] Independent admin availability policy `split_halves_hosting` is OFF by default, surfaced at /admin/features, and excluded from bulk module toggles. Server and direct-create RPC fail closed when admin row is OFF. The separate `SPLIT_HALVES_RELEASE_ENABLED=false` remains unchanged.
- [x] [SOURCE] New host-edit control path supports OFF/ON and 2..4 tiers on unused existing Football/Futsal sessions only, with optional minutes note. SQL transaction locks repricing and disabling after participant history or payment, but allows minutes-only note. Rejects direct fee and QR editor bypasses for split mode.
- [x] [SOURCE] Player picker moved directly below chosen position/question and above Confirm, with waitlist tier choice preserved. Opt-in session cards show clean 1H/2H/FULL MYR tier row; lineup portraits and bench get compact badges for authorized participants/host, protecting guest identities.
- [x] [SQL] PGlite executed source migration (not production). Admin OFF denial, unused existing-session edits, immutable price after join/payment, generic fee/QR edit bypass all tested. Earlier amount/OCR/QR verification preserved.
- [ ] [QA] Re-run focused and full TS on the final post-movement revision, diff review, commit and GitHub draft PR update.
- [ ] [PRODUCT] Exact H1/H2/H3 selection rather than just count, roster fairness/rotation when slots are full, batch card performance, precise "which half" copy.
- [ ] [MCP] Real host create/edit/join selector and administrative Staff Lens switch parity; current MCP opt-in create remains deliberately refused to avoid accidental flat-fee sessions.
- [ ] [INTEGRATION] Future recurring/reuse handling, genuine authenticated two-account browser + 320px mobile, payment receipts, QR at venue, host moderation, private/guest, no duplicate charge, gender/phone onboarding, finished sessions.
- [ ] [RELEASE] No production migration, Lovable publish, PR merge or live session mutations until all A102 gates have passed independently.

- [x] [SECURITY HOLD] Discovered that raw authenticated create/edit RPC grants would bypass server static-QR image attestation. Migration now revokes CREATE, EDIT, JOIN RPC execution from direct authenticated clients; only private badge read remains granted. This intentionally keeps A102 unusable even if an admin toggles availability ON prematurely; compile RELEASE flag also stays OFF. Add audited server-only attestation-bound RPC authority before enabling.
- [ ] [RELEASE BLOCKER] Both signed payment QR attestation and atomic join/lineup require secure server credentials or DB-verifiable signed claims that cannot be forged by authenticated clients. Simulated local success does NOT imply production bookability.

## R65 / A102 — Phase A→B security and MCP convergence (13 Nov MYT; DRAFT / NOT LIVE)
- [x] [A SPEC-KIT] Reviewed complete 7-owner-screenshot crosswalk and Spec 036 ledger with installed spec-kit, no-AI-slop, security-review, database-migrations, and MCP skills. Kept `.specify/feature.json` pointing at its unrelated existing Spec033 feature (do not silently overwrite).
- [x] [A RESEARCH] PayNet static merchant-presented QR: same QR may be reused only if amount is entered separately; a QR with fixed amount cannot silently represent several tier prices. Reference PayNet merchant-presented QR spec: point-of-initiation tag 01=11, amount tag 54 omitted for customer-entered amount.
- [x] [B DB] Proposed second additive migration `20261113230000_spec036_split_halves_trusted_qr_attestation.sql`: server-only private attestation records, 2-minute expiry, single-use, actor/action/session/private QR URL/full fee AND **complete JSONB request** identity. Raw unaudited create/edit functions remain revoked; attested wrappers consume certificate atomically. No production migration.
- [x] [B SERVER] Service-only issuer downloads host-owned QR bytes, checks static DuitNow via PayNet parser, hashes image SHA-256, and records exact create/edit arguments. Valid JSONB arguments are checked inside SQL; unrelated field or package price tampering cannot redeem the certificate. Current release remains `false`.
- [x] [B MCP] Guided host-create source now supports explicit tier MYR prices/count/minutes after release; no default silent fee. New `host_set_split_halves` MCP preview→confirm controls existing sessions via one guarded host edit core, already registered. Player MCP preview can list tier prices and requires explicit halves_selected for atomic join. Existing standard join source remains unchanged.
- [x] [B UI] Picker copy no longer promises priority or a specific H1/H2/H3 schedule; badges show total halves, and host manages actual rotation. Existing selected position and confirmation placement retained.
- [x] [C DISPOSABLE DB] Postgres PGlite tests cover wrong actor, URL, amount, exact create payload, expiration, replay, failed canonical transaction rollback, direct-grant denial, host edit guard, snapshot amount. Data is synthetic and no real member/payment altered.
- [ ] [C COMPLETE] Final TypeScript/build, full legacy regression, lint/diff review, real private QR object test, two-account authenticated 320/375/1280 px browser joining and payment moderation across paid/free/bench/waitlist/gender/phone. Source-level checks cannot substitute live QA.
- [ ] [B/D SECURITY BLOCKER] Private QR upload object may be overwritten after verification; server must pin immutable content/version or otherwise guarantee pixel bytes cannot change before clients scan. Do not release a mutable host QR based only on its signed URL/hash certificate.
- [ ] [B/D FEATURE BLOCKER] The new SQL join and join-and-claim RPCs remain revoked from direct authenticated clients by design until genuine joined-player and secure rollout acceptance. Current runtime compile flag and admin availability flag remain OFF. UI/MCP flows must not be enabled prematurely.
- [ ] [C/D PRODUCT] A package records *quantity* of halves only; host manually handles exact H1/H2/H3 scheduling and shared-position capacity. If explicit half assignment is added, design race-safe per-segment occupancy, bench and substitutions before promising automatic rotation.
- [ ] [D RELEASE] Independent security/SQL review, controlled migration, protected PR merge, Lovable import/deploy SHA, real mobile/desktop smoke and payment read-back. No Laravel artifact exists in this TanStack/Supabase repository.

## R66 / A102 — immutable host QR protection and final source regression (13 Nov MYT; NOT DEPLOYED)
- [x] [SQL STORAGE SOURCE] Confirmed existing manual-payments Supabase storage RLS explicitly allows authenticated owner UPDATE/DELETE of host QR paths. Added narrow RESTRICTIVE UPDATE/DELETE policies in second proposed migration to prevent overwriting/deleting an image during active server QR attestation (2min) or while referenced by a live session_split_halves row. Existing standard session receipt and QR paths retain current access. SECURITY DEFINER helper checks exact canonical private file path; restricted policies and helper tested against disposable PGlite.
- [x] [QA SOURCE] 16/16 disposable SQL tests after adding storage protection. Previously 93/93 targeted A102/legacy regression cases passed with one existing TODO; full TypeScript typecheck on same TS sources passed with zero errors.
- [ ] [DB PRODUCTION QA] Independent reviewer must validate actual Supabase Storage RLS execution for authenticated host UPDATE/DELETE against real private QR while pending/live, and normal receipt upload, read, and update when no package mode. PGlite cannot simulate Supabase Storage service end-to-end, so this remains a release blocker.
- [ ] [QA AUTH] Real two-account host/player preview, paid/free package/bench/join/waitlist/receipt and 320px/375px premium UI verification. Keep release OFF, no production migrations.

## R71 / A102 new WhatsApp lineup owner annotation (14 Nov 2026 MYT, DRAFT ONLY)
- [x] [A] Captured owner screenshot: with 1H/2H/FULL split mode ON, WhatsApp share and teams should indicate purchased half count, exact selected H1/H2/H3 when supported, player position/bench and names subject to roster privacy; mode OFF keeps existing share wording.
- [x] [C FOCUSED] 26/26 PGlite/attestation/MCP/card tests PASS across 3 test files; static diff review 0 blocking/non-blocking, diff whitespace clean. No production database, QA payment, or session mutations.
- [ ] [B PRODUCT] Exact segment occupancy/assignment, player substitutions and position per half remain unimplemented; never label a player H1/H2/H3 based on count alone or expose guest roster private names.
- [ ] [C FINAL] Full 8GB TypeScript, authenticated host/player browser QA with real QR byte access and Supabase Storage policy; full protected main guard after rebasing on latest main.
- [ ] [D RELEASE] Draft PR #43 update only; all release/availability flags remain OFF and SQL migration is NOT for production deployment. Do not merge until joined-player grants and full payment QA pass.

## R73 / A102 owner WhatsApp share screenshot #2 (14 Nov 2026 MYT, DRAFT ONLY)
- [x] [B COPY] For an opt-in split session, outgoing WhatsApp lineup appends factual count/pricing from the saved tiers (1H/2H/FULL). Explicitly says exact H1/H2/H3 assignment/position must be confirmed by host. Shares no new identities; calls existing viewer-scoped lineup builder.
- [x] [B LEGACY] Split mode OFF/null preserves exactly the original WhatsApp payload, CTA heading and subtitle. No release flag change.
- [x] [C focused] 10/10 focused WhatsApp/card tests passed in 2 suites (4 new WhatsApp assertions), diff review zero findings and whitespace clean.
- [ ] [C full] Post-share-change 8 GB TypeScript compile and push new draft-only PR43 branch checkpoint.
- [ ] [D BLOCKED] Exact segment allocations/position bench privacy joins/QR paid-flow QA remain unimplemented. No production release or migration.

## R75 / A102 14 Nov owner paid mode security-convergence checkpoint (source-only)
- [x] [A] Reconciled original seven A102 screenshots with new five owner screenshots: #1/#2 club addressed by R74, #3 picker, #4 QR price, #5 host payment console are existing A102 scope, no fake new count. See r75-a102-authorized-player-join-20261114.md.
- [x] [A] Verified source host console already reads `halves_selected` and `amount_cents_snapshot`, renders 1H/2H/FULL chip and checks OCR expected amount; single static host QR; no new real session mutation.
- [x] [B] SQL after QR-attested CREATE/EDIT now GRANTs authenticated player JOIN and JOIN+claim (uses own JWT, canonical join, price lock); keeps unauthenticated/anon and all raw unverified CREATE/EDIT restricted. Does not enable global compile flag.
- [x] [C focused] Disposable PGlite actual authenticated ROLE join+1H price snapshot and rejected anon privilege; existing wrong-actor/replay/payment/roster tests included. 31/31 pass across four suites.
- [ ] [C final] Full protected 8GB TypeScript and branch code review, push draft PR #43, rebase on latest main only after verifying no conflicts; no silent local build.
- [ ] [D auth/payment QA] Real Supabase Storage RLS/token/QR handling, two-account join/position/payment/host console/receipt/venue testing at 320/375/491; app legacy OFF and staff ON/OFF across new and edited sessions.
- [ ] [D release] PR #43 merge/main deployment only once all financial and source security acceptance passes. Exact H1/H2/H3 per-segment assignments and count/rotation still require explicit UX/data decisions before automatic labeling.

## R67 / existing R36-A101 — Finalized Google Search Console snapshots (13 Nov 2026)
- [x] [PHASE A] Reconciled genuine connected GSC performance with misleading internal zero snapshot; date lag documented. Derived defect, not a new owner annotation.
- [x] [PHASE B] Finalized date discovery (10 Pacific days), genuine property totals, no synthetic zero, cron auth unchanged; isolated from A102.
- [x] [PHASE C focused] Initial 14/14 GSC/Article Brain MCP tests passed; diff whitespace check clean. Details: `r67-gsc-finalized-snapshot-20261113.md`.
- [x] [PHASE C release] 8 GB protected guard and diff review passed; PR #44 merged to main e772437ee; Lovable imported matching source and deployed f1f4fba6; public release checked. Hosted GitHub CI remained pre-runner-unavailable (issue #30), not a code failure.
- [ ] [PHASE D] Authenticated cron receipt and independently identical-day GSC totals, admin/mobile views, historical false-zero backfill policy, GA4/AdSense indexing checks.

## R68 / existing A101 AdSense approval flow — owner activation (14 Nov 2026 MYT)
- [x] [A] Read latest real AdSense account email (25 Oct 2026; publisher pub-8601180242474373); email confirms corrections needed but no specific issue.
- [x] [B] Production-default review-only loader, shared SSR/client route exclusions, no paid ad units or approval claim; corrected admin scanner/default verification URLs.
- [x] [C focused] 54/54 AdSense/GSC/Article Agent focused tests passed and diff whitespace clean. Spec: r68-adsense-review-only-loader-20261114.md.
- [x] [C release] Full 8 GB protected guard, PR #44 main integration, exact Lovable source import/deploy f1f4fba6; public AdSense loader verified on /, /blog, /about and absent from sessions, /deen, /checkout, /store and /settings/adsense-review.
- [x] [D owner action] Owner screenshot proves site ownership verified and review requested 2026-11-14 01:12 MYT; Google Sites status now Getting ready, payments information present.
- [ ] [D Google] Approval decision and specific Policy Center status remain external/unverified. The owner's Sites list reports ads.txt Not found even though live /ads.txt is HTTP200 with correct pub-ID; allow Google recrawl, do not reapply.

## R69 / existing SEO/Article Brain annotation — public crawler-health 500 (14 Nov 2026 MYT)
- [x] [A] Captured live GET /api/crawler-health 500 "Server function info not found" after real Lovable release; deduplicated into existing SEO-health group.
- [x] [B] Split server-side computation from RPC wrapper; public HTTP route now directly executes diagnostic; sanitize unexpected error response.
- [x] [C focused] 21/21 crawler-health regression/contract tests PASS, diff review 0 findings. Spec: r69-crawler-health-500-20261114.md.
- [x] [C release] Full protected 8 GB guard PASS; PR #45 merged to main 8d7ccdc21; Lovable imported identical SHA and published deployment 3ed6ca3f; independent x-deployment-id verified.
- [x] [D live] Public GET /api/crawler-health HTTP200, ok=true with four checks passing (ads.txt, 378 sitemap URLs, thin hubs, canonical origin). Sensitive routes exclude executable AdSense script; no approval claim.

## R70 / existing A101 SEO content quality — club directory substantiation (14 Nov 2026 MYT)
- [x] [A] Connected OpenSEO 50-page audit: 28 thin-content club/home warnings; production SQL confirms 112 public, unverified directory listings, largely one-member stock or empty pages.
- [x] [B] Prepared shared pure quality gate for canonical and locale club pages plus sitemap; single-owner directory rows are noindex unless independent meaningful first-party content/verification/activity. No club, payment, session, or article record altered. Spec: r70-directory-club-substance-20261114.md.
- [x] [C focused] 18/18 focused Vitest cases across two suites pass; diff review 0 findings; whitespace check clean.
- [x] [C full] Full 8 GB protected guard TypeScript and committed-closure PASS; see PR #46 and GitHub SEO issue #33 evidence.
- [x] [C release] PR #46 merged main c29646da2; Lovable matching SHA published deployment 88c0fe78, exact live x-deployment-id verified.
- [x] [D live] Thin Jakarta badminton and KL basketball noindex,follow, excluded from club sitemap; genuine ilwirsports indexable and retained; crawler-health 4/4, checkout no AdSense loader.

## R71 / six owner club and Ask ILWIR annotations (14 Nov 2026 MYT)
- [x] [A] Audited screenshot #1 photo guide / real AvatarCropModal and #6 tab overflow; audited malformed club SQL, duplicate swimming club, PR43 hold and 112 public directory rows. See r71-six-club-ask-and-a102-annotations-20261114.md.
- [x] [D DB #4] Suspended malformed KLllllllll listing through confirmed audited ILWIR staff action; membership preserved; permanent delete requires safe retention review.
- [x] [D DB #5] Reclassified two-member Kuala Lumpur Swimming Club from community to directory via audited staff action. Duplicate same-name one-member hub still open to reconcile.
- [x] [B UI #1/#6] Prepared direct localized photo guide and mobile club tab swipe/focus/hit-area improvement, isolated from A102.
- [x] [C focused UI] 21/21 photo-guide/club mobile/deep walkthrough tests passed. Static diff review 0 findings, whitespace clean.
- [x] [C UI full/release] 8 GB TypeScript + protected PRE-PUSH GUARD: OK; PR #47 merged main 1923cedeb; Lovable exact source SHA matched; deployment f6a08587 live HTTP200.
- [x] [D source/public] New deployment verified on homepage, club, authenticated photo-editor shell, crawler-health 4/4 and checkout no AdSense loader; new guides and tab code verified in Lovable read_file by main SHA.
- [ ] [D mobile interaction] Authenticated 375/491px real device QA for photo crop and horizontal tab interactions remains open; public HTTP and code tests cannot replace user gestures.
- [ ] [A102 #2] Exact half H1/H2/H3, positions/bench per segment, WhatsApp share mode copy; server QR attestation, DB joins, two-player paid tests; draft PR43 release flag OFF.
- [ ] [Public hubs #3] Source-backed individualized useful world hubs; ownerless moderation and chats; club content+join CTA; privacy, spam controls; article Agent Brain gated auto-publishing, Search Console live receipts, AdSense approval still external.

## R72 / owner public hub annotation #3 — honest open-join copy (14 Nov 2026 MYT)
- [x] [A] Verified 112 active open public directory hubs in production and hardcoded private/founder-led copy on all public club SSR pages; 2-member swimming club now public hub, malformed hub suspended.
- [x] [B] Source change: real join_policy + listing_kind drive both public CTAs and accurate public hub/chapter copy without fabricated attendance, chapters or articles. Spec: r72-public-hub-true-join-copy-20261114.md.
- [x] [C focused] 28/28 unit + legacy public club tests PASS across four suites, review-diff 0 findings, git diff --check clean.
- [ ] [C full] 8 GB TypeScript and full protected guard; GitHub PR main merge.
- [ ] [D] Lovable matching source SHA deployment and public SSR confirmation for directory/community, crawler-health and no AdSense serving on restricted pages.
- [ ] [INDEX/ARTICLE] 112 unique location-specific articles require actual distinct facts/events/links and agent provenance; no forced auto-indexing or mass generation. GSC review receipts and Google AdSense still external.

## R74 / owner five new 14 Nov 2026 screenshots — club overlap + A102 mode (not duplicate A01–A102)
- [x] [A] Owner club mobile/lineup/payment annotated crosswalk and root source audit; header -mt-12 overlays title on busy banner; About truncated even with R71 swipe hint; session abb1... shows existing MYR 5 price (not split proof). See r74-club-header-annotated-20261114.md.
- [x] [B CLUB] Opaque elevated club identity card, reduced overlap, wrapped mobile tabs without clipped About; preserve keyboard and club membership controls.
- [x] [C CLUB focused] 41/41 focused+legacy club/Ask tests PASSED in five suites; review-diff 0 findings, git diff whitespace clean. One harmless mocked-router warning.
- [ ] [C CLUB full/release] 8GB guard; PR review, merge, Lovable exact SHA.
- [ ] [D CLUB] Lovable matching SHA, public HTTP and authenticated 491/375px true mobile club header/keyboard/touch acceptance.
- [ ] [A102] Reconcile new owner screenshots with A102 7 original; host staff ON/OFF, existing empty-session edit, 1H/2H/FULL selection, proper per-player QR price and host payment console, QR provenance, segment identity/rotation, real two-account paid/free auth QA. Preserve legacy OFF mode. PR43 remains separate.
- [ ] [ADSENSE] Connected readiness heuristic does not confirm Google approval; review specific AdSense Sites status/payment steps; no ads turned on.

## R76 / existing A102 — staff-controlled Step 2 and source-to-live schema parity, 14 Nov MYT
- [x] [B UX] Step 2 Format staff policy visibility only; OFF by default per session; ON explains tiers, player-selected price, static QR, host moderation and manual rotation. Keep free/legacy unchanged.
- [x] [B pricing review] Fixed Free label on Review/Access when opt-in price selected; added reusable mixed free/paid detection and accessible inline alert; prevent mismatched create/edit before database write.
- [x] [DB] Applied 20261113194000 + 20261113230000 forward-only in single lock-timed transaction after 0-waiting-lock rollback dryrun; 3 schema tables and scoped RPC privileges independently verified, 0 split sessions/payments, staff hosting default OFF. Registered both Supabase migration versions.
- [x] [C focused] After latest main merge: 39 canonical contract assertions PASS + 51 focused/legacy cases across 7 suites PASS; targeted review-diff 0 findings (prior to final changes). Code review used installed Kim/Spec Kit checklists; independent PC Codex network unavailable, not claimed.
- [ ] [C release] Final diff review, 8GB TypeScript/pre-push guard on committed source, GitHub PR #43 review/merge and Lovable exact-source deployment.
- [ ] [D read-only] Production QA staff OFF hides Step2 toggle for nonstaff and shows normal old session payment, no console errors, mobile 320/375/491; app contains released code on actual deployment ID.
- [ ] [D end-to-end] Real authorized host/player paid and free split joins, QR static receiver/amount, receipt/pay-at-venue host approval, phone+gender gate, waitlist, session edit/disable after participation, roster badges/WhatsApp, replay/refund and private guest denial; no synthetic payments.
- [ ] [H1 identity] Actual H1/H2/H3 segment scheduling is separate from count (1H/2H/FULL). Do not silently imply automatic half assignment or enable recurring inheritance.

## R77 / existing A102 owner clarification — entirely FREE split games (14 Nov 2026 MYT)
- [x] [A] Interpreted owner free-mode request against live PostgreSQL + prior 1H/2H/FULL screenshot set: all-free and all-paid allowed; mixed fee classes explicitly unsupported until payment-state redesign.
- [x] [B UX] Added Make all free one-tap preset, obvious Free / Paid statuses and contextual QR/receipt/venue guidance; preserving halves count and manually assigned rotations; no QR for free.
- [x] [B tests] Corrected stale config-test assumption requiring global release OFF even after DB/schema release; 44/44 focused tests pass on five suites including paid/QR/PGlite.
- [x] [C] Revalidate session core, full protected guard, push code via PR, exact Lovable publish; PR #50 merged, source included in GitHub/Lovable main 4be603c9a, live deployment 7f04c793 on both domains (2026-11-14).
- [ ] [D] Authenticated QA in Chrome (staff OFF/ON, host Step2 free vs paid, two player accounts 1H/2H/FULL, free no QR, paid static QR, host moderation, mobile 320/375/491), no fake production payments.
- [ ] [MIXED] All-free/ all-paid are supported; one free package among paid packages needs transaction-safe per-player fee-state rules across SQL, check-in, host moderation, mobile join and MCP before releasing. Do not change DB validator without complete Phase C and D.

## R78 — Auth-preview concurrency and QA cleanup 14 Nov 2026 MYT
- [x] [A] Verified bot-main regression by real 3/5 failures in existing previewAuthStorage race tests (late logout/login and A-B-A).
- [x] [B] Restored previously reviewed per-key revision guard only; preserve latest bot WASM/build changes. Focused 5/5 auth tests PASS.
- [x] [QA] Counted 161 auth users, 61 explicit and 64 broad QA suspects, 41 stale low-core-activity candidates, and 107 auth.users FK references. Preserved qa-admin and qa-member; audited two-stage reclassification real->test 2/2 verified; no user deletion.
- [x] [C] Protected 8GB guard, zero diff findings, GitHub PR merge, exact Lovable SHA and observed new x-deployment-id. PR #51 merged; source included in GitHub/Lovable 4be603c9a, production deployment 7f04c793 on both domains.
- [ ] [D] Real QA browser split-mode staff OFF/ON, free vs paid 1H/2H/FULL, fixed QR/OCR/venue review, lineup, phone/gender, mobile and legacy parity; no fake payment records.
- [ ] [QA deletion] Individually review all relation/storage/security dependencies and ensure account retention before guarded auth admin deletion; never bulk delete by QA email match.
- [ ] [Legacy] Separate 021 CI guard baseline and 022 external links tests failed in unrelated combined run; resolve without conflating with R78 pass.
## R79 — Fix Lovable publishing failed on Photon raw WASM in Vite client graph, Nov14 MYT
- [x] [A] Inspected user Lovable screenshot failure and source `photon-runtime.server.ts` import; confirmed package `workerd.js` raw photon_rs_bg.wasm load.
- [x] [B] Removed conditional workerd entry and unified Photon init via explicit `?url` bytes; preserved secure QR decoder, no payment/host/data behavior change.
- [x] [B] Added focused runtime boundary test using Cloudflare Worker navigator, real `?url` import shape and once-only initialization. First three-suite run 11/11 PASS, rest tests follow.
- [x] [C] Full focused QR/A102 test, 39 contract assertions, protected 8GB guard, GitHub code review PR merge, Lovable exact source import and publish. R79 PR #52 merged, Photon QR decoder verified, published as ancestor of production source 4be603c9a (deployment 7f04c793).
- [ ] [D] Prove actual deployment-id on BOTH domains and authenticated host/member UI/QA for free and paid mode plus true QR processing. Do not label merged code as live without header.
- [x] [Branch audit] PR25, PR28 and PR34 already merged (checked through GitHub); their old nonancestor refs are not missing PRs. A89 uniquely unmerged 9 commits and a review-as-attendance XP migration: recorded safe nonmerge in issue #24.
- [ ] [A89] Reconcile joined review / validated attendance / XP truth, PGlite and two-account QA before considering migration/merge.
- [x] [R79 real WASM] Verified installed Photon 0.3.6 initializer rejects stale `{module: bytes}`, accepts `{module_or_path: bytes}` and decodes a generated PNG in real WASM (not a mocked ABI). Added real decoder regression test; updated runtime and mock contract. Focused new tests 12/12 PASS.

## R80 — Latest Lovable-bot auth regression plus Split-Halves live acceptance, 14 Nov 2026
- [x] [A] Inspected latest GitHub+Lovable source 7c0e462f, two-domain live deployment ebe98940, A102 source/host editor/flags and actual zero Split-Halves production records.
- [x] [A] Reproduced preview-auth broker regression 3/5 tests FAILED, stale post-logout, stale post-login tombstone and A→B→A response after Lovable bot re-sync.
- [x] [B] Reinstated only trusted per-key revision safety from PR52 merge 636465c; kept new A102 server-only QR code. Auth, QR boundary, wizard and MCP tests 22/22 PASS.
- [x] [D discovery] Confirmed compiled mode release true, **no** split_halves_hosting feature flag row, staff_lens_enabled true; UI in create Step 2 conditional on staff global permission; 0 split config and 0 split bookings; no live member-flow acceptance is claimed.
- [x] [C] Protected 8GB pre-push guard, branch PR, review/merge, matching Lovable source SHA and new live x-deployment-id. R80 PR #53 merged at 49b7f5153; live production header first bd605585, then 7f04c793 on both domains.
- [ ] [D A102] Staff-authorized global toggle, controlled real QA host/member create+edit, all-free and all-paid tiers, QR/receipt/pay-venue, roster and permission-negative cases in actual mobile browser. Keep permission OFF until reviewed controlled test window.
- [ ] [D reporting] Group and reconcile all owner annotations into G1-G8 with distinct verified merge/publish/test receipts; 100% only when every owner acceptance row has proof.
## R81 / Existing A102 — anonymous Split-Halves policy must not execute restricted helper (14 Nov MYT)
- [x] [A] Real 375px guest /sessions reproduced HTTP200 error boundary and split config 401; exact PostgreSQL can_view_session SECURITY DEFINER ACL and RLS OR branch inspected (r81-guest-split-policy-20261114.md).
- [x] [B] Forward-only, role-split public/authorized SELECT policies; original booking, money, QR, session privacy and can_view_session function grants preserved. 3/3 real PGlite regression and 39/39 session-core contract pass.
- [x] [C] Protected guard, independent SQL review, source commit and normal GitHub PR merge; migration rollback-only preflight + apply/tracking; Lovable deploy only matching commit. R81 3/3 PGlite + 39/39 core; PR #54 merged at 4be603c9a; live migration tracked 20261114093000; 7f04c793 deployment confirmed on both domains.
- [ ] [D] Real guest 320/375/491 /sessions no forbidden function error, anon only public config, authenticated host/member negative roles, source/live deployment proof, no fake payment actions.

- [x] [R81 D guest] Real Chrome after SQL fix: signed-out /sessions and /join/rsx-9pm-to-11pm at 320/375/491/1280 8/8 passed, 375px guest full smoke 27/27, 0 restricted-function errors, 0 client JavaScript exceptions, no horizontal overflow; two domains served 7f04c793 deployment ID. Source 4be603c9a. No real booking/payment mutation.
- [ ] [R81 D authenticated] Complete actual host/player split session QA, including free and paid 1/2/full packages, per-player QR/receipt/payment state, sign-up phone/category gate, negative authorization cases, two-account mobile and venue attendance. Feature flag not activated; no synthetic paid receipts.

## R82 — HitPay health must report settings-first runtime rather than ambient env (14 Nov MYT)
- [x] [A] Reproduced contradictory MCP sandbox top-level versus live settings+vault runtime, independently verified live PostgreSQL hitpay_runtime_mode() returns live.
- [x] [B] Health-mode source fix isolated without money writes, two regression assertions and existing full MCP payment flow 13/13 pass.
- [x] [C] R82 PR #56 GitHub merge 5dac1dba5, protected TypeScript/guard, Lovable exact source, both-domain deployment proof.
- [x] [D] R82 production read-only MCP reports effective live mode matching settings/Vault, clearly distinguishes environment-only diagnostics and fails closed. No secret value or transaction exposed. Actual paid checkout QA remains under A102.

## A103–A109 — 14 Nov 2026 browser screenshot annotations (7 distinct; see owner-a103-a109-20261114.md)
- [x] [A103/A107 discovery] Global split_halves_hosting is currently ON; release flag true; real authenticated 320/375/491 wizard shows host setup. Host opt-in defaults OFF, staff OFF must hide without erasing existing config.
- [ ] [A104] Community fee UI follows host package prices, blocks misleading fixed-price controls, respects single verified QR (or free no-QR) and server authority.
- [x] [A105] Full-title slug deployed with transaction and alias; old/new /join, /session, /session/{slug}/review routes 200 and correct canonical in Chrome; unique collision checks passed; original old -foo URL preserved.
- [ ] [A106] Tier price chips and fee labels only when a real split session is enabled; flat sessions preserve original amounts; responsive.
- [ ] [A107] Live staff flip -> new host availability without manual reload, while off hides option, server authority consistent.
- [ ] [A108] Admin can grant by exact unique friendly user handle with UUID confirmation, no ambiguous display-name matches and no accidental grants.
- [x] [A109] Root cause fixed for future automatic handles; exact 42 historical first-initial-loss accounts repaired via permanent aliases R83; one final NULL handle fixed R84; zero NULL/short/duplicates across 170 preserved profile UUIDs; Chrome old/new links and admin lookup passed.
- [x] [C] A103–A109 source PR #57 merged, Lovable exact source/deployment verified on two domains; R83 PR #58 and R84 PR #59 follow-up identity patches also released. Other D payment and flag-off gates remain separately OPEN.
- [ ] [D] Browser mobile/admin and auth/payment/privacy proof; no synthetic payments, membership grants or customer identity rewrites.

## A103–A109 Phase B checkpoint — 14 Nov 2026 19:06 MYT
- [x] [B A103] Staff ON, host default OFF with opt-in in new Football/Futsal Step2; active host wizard refreshes flags every 15 sec/focus; newly disabled staff policy prevents create with stale split draft.
- [x] [B A104] Tier fee review in Step4 displays individual packages and full MYR amounts. Existing price editor in Step2, one static DuitNow QR for paid; all-free omits QR, legacy fixed fee shows only when host OFF. No payment state or production session row mutated.
- [x] [B A105] 180-character session-only full-title slug grammar, collision-aware, old alias preserved by DB trigger; existing products and clubs retain max48. Transactional migration for one annotated Sunday football session staged, not yet applied.
- [x] [B A106] Existing package price hook and badge fallback confirmed in source; no live split session config, so card tier UI live acceptance remains OPEN.
- [x] [B A107] Staff ON checked in MCP/Chrome and wizard local refetch; staff OFF controlled end-to-end switch remains OPEN and not turned off in this release.
- [x] [B A108] Exact unique admin handle/UUID lookup, account identity confirmation and UUID copy; existing audited grant path untouched.
- [x] [B A109] Auto-assigned future handles lowercase before ASCII regex, collision-serialized, authenticated profile edits blocked in DB, signup/profile UI read-only, immutable auth UUID unchanged. Existing broken historic handles deliberately NOT bulk-renamed.
- [x] [B TESTS] 9 relevant test files / 70 tests PASS (A102 fee/wizard, slug alias, A105 and A109 real PGlite, edit-profile privacy). TypeScript noEmit and full protected pre-push guard PASS; diff security reviewer zero findings. Old 48-char session test updated to session-specific 180 and reran 70/70.
- [ ] [C] Normal PR GitHub merge + exact Lovable source, then authenticated browser and migration rollback-only preflight, transactional apply/tracking and two-domain deployment proof.
- [ ] [D] Real non-mutating staff/member QA at 320/375/491, old/new slug and review routes, fee preview, no unauthorized grant, no fake live payments. Historic username alias repair requires separate authority and preservation of existing links.

## R83 / A109 — repair 42 proven historical missing-first-letter player IDs while preserving old profile links
- [x] [A] Database original-name provenance confirms 42 exact historical auto-generator failures, 42 distinct corrected handles, zero active collisions; no customer mutation during discovery.
- [x] [B] Additive non-enumerable profile_username_aliases RLS/guards plus exact-match public RPC, staff-only rename archive trigger, old-handle profile and membership resolution, public canonical link. 4/4 PostgreSQL PGlite positive+negative and future-generator regressions.
- [x] [C] R83 PR #58 merged e0c8299, protected guard, both-domain Lovable f0512c20, rollback-only preflight, atomic migration 20261114193000 + receipt, 42 aliases.
- [x] [D] R83 /u/ayan+zayan and /u/hmed+ahmed 320/375/491 HTTP200 + proper canonical; admin old/new exact handles same UUID, no grant; direct anon alias table enumeration revoked and three DB guards active; no alias takeover.

## Spec036 R84 / A109 — one final NULL historical player ID (no new annotation)
- [x] 2026-11-14 production read-only audit: after 42 R83 corrected handles, zero remaining <3-character username, one historical NULL username with active auth and unchanged original display name. Proposed automatic lowercase handle has no current or retired collision; all 170 auth/profile UUIDs preserved.
- [x] R84 PR #59 merged f959c857; Lovable both-domain deployment 4cad7795, rollback-only preflight, atomic data-only migration 20261114200500 and receipt. Real Chrome /u/yahia HTTP200 correct canonical at 320/375/491. 170 profiles same UUID checksum, 42 aliases, zero NULL/short/duplicate handles. No membership/payment/customer UUID changes.

## R85 / G3 — Search Console observed-truth reporting (A38/A39/A52/A101, 14 Nov 2026 MYT)
- [x] [A] OpenSEO FINAL property Nov 9: 51 impressions, Nov 10: 49; DB still saved Nov 11/12 premature 0/0 before R67. Latest-by-date status misleading; no automatic backfill or Google indexing guarantee.
- [x] [B] Admin home/article page, weekly report and two Article Brain MCP responses use shared last-positive observed snapshot and warn on newer zero-only rows; raw history preserved. 18/18 focused tests pass.
- [x] [C] R85 PR #60 GitHub SHA 486ca263, full protected guard, exact Lovable source and both domains HTTP200 with deployment ID 6e508769.
- [x] [D] R85 MCP Nov10 49 impressions and 2 zero-only newer rows; Chrome staff 375/491/853 admin Article Agent passed, guest redaction passed; live guest smoke 27/27.
- [ ] [G3 external] Google finalized daily cron/write receipts, historical premature zero backfill policy, Article Brain editorial quality, provider indexing and AdSense decision require separately verifiable evidence.

## R86 / G1 / existing A106 — hide contradictory legacy price when public split tiers exist
- [x] [A] Source SessionChips always showed flat fee and PremiumSessionCard separately showed tier amounts; zero live opted-in config rows, so no legitimate published tier-card fixture yet.
- [x] [B] Fee source resolver distinguishes normal flat, checking, validated split, invalid/unavailable; hides legacy money chip on split/pending/error, keeps normal fees unchanged. 18/18 focused tests pass.
- [x] [C] R86 PR #61 merged SHA e95cd3077c11896b1454e660106b7405fb6a789d; full TypeScript and protected prepush guard passed, Lovable exact imported source and deployment 6a10c3f6 on BOTH domains (HTTP200).
- [x] [D source/browser] 320/375/491 guest real flat session cards show original fees, 2 cards, no split strips/overflow/JS errors; Chrome-only intercepted 375px opt-in fixture displays 1H RM7, 2H RM13, FULL RM18 with flat-money chip count ZERO, 0 JS errors, no database or payment mutation.
- [ ] [D real end-to-end] No real public opted-in split config exists yet, so host/player real QR/payment entitlement acceptance remains OPEN; do not fabricate paid bookings or toggle global flag.

## R87 / G4 — existing A40/A42/A43 Firecrawl + rights-safe import (14 Nov MYT)
- [x] [A] Original Nov10 comments reopened; Firecrawl is A40, related A42/A43 (A41 seller export remains separate); repo had direct/reader/Apify adapters, no Firecrawl implementation. Workspace connector enabled does not prove project runtime linked, owner screenshot showed 0 Projects.
- [x] [B] Server-only opt-in Firecrawl v2 product extractor with product/variant/currency/stock/photo provenance; admin and MCP preview preference, real URL SSRF guard, no automatic provider credits and no writes on preview; photo reuse/ILWIR-branded media now requires separate rights checkbox for URL and Apify dataset batch; new safe import skill. 34/34 focused tests PASS.
- [x] [C] R87 PR #62 merged GitHub main cd8934c829e6bd7737db9c0efaff0535d2a4b326, full TS/prepush guard, 34/34 focused tests; Lovable imported exact merge SHA and deployed cbf7c5ee-d283-4261-b506-02d7accb8fba both domains HTTP200.
- [x] [D browser/UI only] Authenticated admin /admin/store/products shows Firecrawl opt-in button 320/375/491/853, disabled without URL, HTTP200 no horizontal overflow/JS errors; guest redirected to /admin/login and private importer hidden.
- [ ] [D provider] Firecrawl project linkage/private server credential + permitted real source extraction, MCP confirm/inactive draft and licensed image rights proof remain BLOCKED_EXTERNAL; no fake supplier prices.
- [ ] [G4 carryovers] A41 current MY TikTok/Shopee templates accepted by Seller Centre; A43 multichannel end-to-end/provider anti-bot/variant-stock/media-rights parity not yet proven. Do NOT mark A40/A42/A43 fully PASS.

## R88 / G1 — A110+A111 one failed session-create incident (14 Nov MYT)
- [x] [A] Owner screenshots verbatim (two comments one incident); production 69 historical sessions, 0 created in preceding 24h, historic "Run It Back 5s" only May/July; session-create client error log had no matching recent row, so exact root HTTP failure is UNKNOWN. Authenticated create RPC exists, matches signature and is granted. No synthetic write.
- [x] [B] Added authenticated RLS-scoped read-only exact owner/title/start/attempt-window reconciliation when create POST result is unconfirmed; no second create POST; success only when ONE recent matching saved UUID. Recovery CTA navigates /sessions?tab=mine (not Nearby), safe code/transport diagnostics, known split pre-write refusals, unknown scene calm (no looping celebratory particles) and narrow horizontal-overflow guard.
- [x] [B tests] 42/42 focused session wizard/split/FCM tests passed incl lost-response successful reconciliation, uncertain invalid ID, one-create-only, draft retention, correct My Sessions tab; TypeScript + complete protected prepush guard OK, diff review zero findings.
- [x] [C] R88 PR #63 merged GitHub main 750c7e1a2a7aa5e31ac4a11741bed9d58b353aed, TypeScript + protected guard and 42/42 focused tests passed, merged latest five Lovable bot commits while restoring preview auth ABA race guard (11/11 tests). Lovable imported exact SHA, deployment eeee9c9f-7514-4f14-bc5f-b075e80d7370 live BOTH domains HTTP200.
- [x] [D browser read-only] Authenticated wizard /sessions/new and My Sessions /sessions?tab=mine 320/375/491/853 all HTTP200, no JS errors or horizontal overflow. Guest smoke 27/27 PASS. Source recovery tests pass. A separately detected guest SSR-hydration wizard display issue is tracked under R89 without inventing new owner screenshot ID.
- [ ] [D actual create] A legitimate new host create confirmation and original failed-request HTTP/validation origin still unavailable: no proof all hosts can create. No synthetic production sessions/paid receipts made.
- [ ] [G2/G8 FCM follow-up] Firebase worker+FCM code already present; staff SW health 48h zero reported errors, but real Android installed PWA background/lockscreen token and delivery proof still OPEN. Do not silently overwrite connection config.

## R89 / G1 — guest wizard hydration auth gate (R88 Phase D negative case; NO new owner screenshot)
- [x] [A] 375px signed-out direct /sessions/new retained visible wizard despite top-level beforeLoad, which is SSR-safe and may not rerun during hydration. Backend create still auth guarded, but guest UI should not expose host editor.
- [x] [B] NewSessionPage wrapper renders a neutral auth check until authBoot.authConfirmed (not 900ms boot timeout) proves signed-in; confirmed guest routes /login?redirect=/sessions/new; unconfirmed slow session never falsely redirects, manual sign-in fallback. Editor/fee/QR and server create unchanged. 24/24 updated wizard-focused tests PASS incl guest/no-redirect-while-pending and signed-in editor. 29/29 initial recovery+CI tests PASS before the extra slow-auth case.
- [ ] [C] Protected TypeScript + guard, normal PR, exact Lovable source and two-domain deployment.
- [ ] [D] Signed-out Chrome 375+ direct /sessions/new goes to login without revealing wizard, signed-in 320/375/491/853 still opens creation; live 27 guest smoke, actual host create remains independent OPEN.

## R90 / G1+G5 — 15 Nov owner screenshots A112–A120 (120 immutable IDs)
- [x] [A] Preserved nine new owner screenshots as A112–A120 in owner-a112-a120-20261115.md; A112–A115 are G1 creator/recovery (including repeated original P0), A116–A120 G5 homepage map/discovery. No double counting of earlier A110/A111. Official Supabase error-code, MapLibre, obra/superpowers and ponytail references reviewed without installing unaudited code.
- [x] [P0 diagnostics] R88 live client error at 2026-11-15 00:28:42 MYT: sessions.create.unconfirmed error_name=Error, transport=other, code unknown. Same actor/window 0 session inserts, 0 split attestation. Host active membership, split_halves_hosting enabled; at least one recent owner private manual-payments JPEG with accepted filename pattern, QR *contents* not verified. Root exact pre-create refusal still OPEN.
- [x] [B source] Read-only authenticated host-paid split QR preflight BEFORE creation animation/optimistic row. Server rechecks before actual create; no mutation/QR disclosure. Known SPLIT_HALVES_QR_*/ATTESTATION_* prewrite errors now actionable rather than mislabeled as network unknown; transport/unknown still duplicate-safe. 1H/FULL package tier prices full width and clear; Step-5 review typography/seat-count copy improved; CompletionScene portaled to body with scroll lock.
- [x] [B tests] 34/34 focused wizard/split model tests passed including paid QR preflight refusal, order-before-create, existing late response and draft retention; further 320/375/491 UI/TS/full guard pending.
- [ ] [C] Full TypeScript + protected prepush, source review, PR/merge with any new Lovable bot commits, exact Lovable publish both domains.
- [ ] [D] Real signed-in free/paid split session creation and sharing to eligible non-host, join, edit/reuse/payment QR and after-game review; no synthetic live payments or unauthorized customer operations. Completion overlay viewport/scroll mobile and Step-5 tier legibility QA. Exact owner error code remains OPEN until observed.
- [ ] [G5 A116–A120] Home discovery CTA duplication, map blank/tiles, pin/bottom sheet and GPS-off honest labels, reduced-motion polished pulse & responsive UX, MapLibre evaluation, source/browser QA. Do NOT label current blank map world-map complete.

## 15 Nov R90 test and baseline classification
- [x] [C preview] Full protected `tsc --noEmit`, security/guard tests and diff review **PASS**, 0 blockers. Focused 3-file R90 suite **41/41 PASS** (027 wizard paid split QR, 036 split model, CompletionScene including body portal/scroll).
- [x] [Expanded source regression] Additional 8 suites excluding old failing join tests: 7 suites passed, 1 stale `completion-scene-pending` static source expectation that referred to pre-R88 pending formula; confirmed this exact failure on untouched R89 baseline. Updated assertion to actual R88 state gate and added portal test, now 41/41 focus PASS.
- [ ] [Join matrix baseline] R90 broad 10-suite run 116 pass / 22 fail; untouched R89 baseline selected 3 suites already 50 pass / 21 fail. Source changed by newer Lovable join-after-phone flow while old T14 tests still expect two-arg callback; these 21 join failures are NOT evidenced as new R90 regressions and MUST remain tracked in G1 separately until tests are reconciled with actual behavior. Do not mark all join journeys perfect.

## R91 / A121–A124 — 15 Nov location/GPS-versus-region conflict and Sessions false-zero (4 new owner comments)
- [x] [A] Screenshot complaint and duplicate region-control markers preserved verbatim in owner-a121-a124-20261115.md; source mismatch established: ecosystem manual MY did not control GPS discovery, seven-day cached positions and geocoder stale area could still point at Jakarta.
- [x] [B] Single origin resolver for Home radar, Home recommendations, Sessions and Map; fresh authorized GPS first unless user explicitly chose region, deliberate Use GPS restores device-first search, stale/denied coords never treated as live, Malaysian city fallback checked against selected country, accurate regional label and All sessions control. Region sheet now explains how discovery works.
- [x] [B tests] Pure origin tests cover fresh GPS, saved MY against cached Jakarta, denied permissions, wrong-city lookup, unknown regions, explicit Indonesia and switching back to GPS. New UI contract tests ensure typed map cities never become saved device GPS and Home/Sessions share origin. Focused tests: 61/61 initial 7-suite; 48/48 follow-up 5-suite; session-core PGlite 39/39 and Vitest 9/9.
- [ ] [C] Confirm guard and source review, preserve concurrent upstream bots, normal protected PR merge, exact Lovable source then live deployment proof.
- [ ] [D] Signed-in and guest browser at 320/375/505/desktop; Malaysia granted GPS, denied, stale Jakarta, manual region switch, map and all sessions parity, zero JS exceptions/overflow; confirm real session results and no false distances. Do NOT mark A121–A124 complete until live checks.

## Spec036 R92 — 15 Nov Step4 QR + distance owner annotations A125–A129
- [x] [A] Preserve five owner comments/screenshots in owner-a125-a129-20261115.md; diagnose clickable package summaries nested in HTML label; distinguish browser-only QR verification from server attestation and GPS capital-centre fallback.
- [x] [B] Change multi-control fields to accessible div role=group, one reusable QR; normalize/rescan stored image, verify object with server before green badge, recheck restored signed QR; use authenticated folder; GPS same-country location source and accuracy/focus freshness.
- [ ] [C] Focused tests, session-core and TypeScript, protected prepush, PR merge and exact Lovable SHA/deploy.
- [ ] [D] Real paid/free create, join, edit/reuse/receipts and mobile GPS browser QA; no customer data or money mutation without appropriate authorization. All A125–A129 acceptance remains OPEN.

## R93 — /sessions en-US SSR/browser locale mismatch (15 Nov MYT; not owner annotation)
- [x] [A] Reproduced React #418 on current live R92 clean en-US 375px; en-MY/ms-MY clean; browser origin New York vs SSR Malaysia. Live guest smoke 25/27 (2 same hydration consequence), old user-auth guard and public routes otherwise passed.
- [x] [B] Hydration-neutral initial RegionProvider and URL/default filter state; post-mount locale+cache+manual restore and persisted filters with URL precedence. 42/42 focused tests initially PASS.
- [ ] [C] Full protected guard, normal PR/merge, exact Lovable and production deployment ID.
- [ ] [D] Real Chrome en-US/en-MY/ms-MY, persisted filter and manual region, /sessions guest mobile 320/375/505, live smoke 27/27. QR paid and real player journeys remain separately open.

## R94 owner A130–A131 — repeated false QR image rejection (15 Nov MYT)
- [x] [A] Screenshot and toast evidence, exact generic server code path reviewed, client/server PNG decoder mismatch identified. Do NOT claim the private QR truly invalid or WASM outage definitively proven.
- [x] [B] JS-only bounded PNG decoder with strict existing DuitNow EMV+CRC policy; actionable stage-specific server failure code and frontend Retry check preserving draft/signed QR.
- [ ] [C] 8GB TS/QR/flow focused tests, protected guard, GitHub PR merge, exact Lovable import + production UUID.
- [ ] [D] Affected signed-in host QR verified on production without reupload; full host-create/edit/reuse, paid/free join, payment moderation, WhatsApp link, GPS and browser acceptance. All A130/A131 stay OPEN.

## R95 owner A132–A146 — session-detail 15 annotations (15 Nov MYT)
- [x] [A] All 15 source references/screenshots mapped and feature contracts documented in `r95-owner-15-annotations-20261115.md`.
- [x] [B] Compact gold split card, session-details configured tier chips, opt-in legacy parity, isolated host error sections, pending icon+bench tick, forecast horizon, dynamic duration and tiers, compact QR line, leave/rejoin cache + background badge refetch, package-aware private WhatsApp lineup and separate Builder referral CTA.
- [x] [C] 39/39 focused tests, including 9 new R95 assertions (at first pass); further typecheck/guard and normal release tracked in R95 evidence.
- [ ] [D] Live host/private paid join/leave/payment moderation, future forecast source, WhatsApp share+referral, physical device GPS and mobile session UI require independently verified acceptance. Root host-control exception not captured.

## R96 owner A147–A156 — 10 new session, home discovery and map annotations (15 Nov MYT)
- [x] [A] All 10 screenshot owner comments mapped with financial/privacy constraints; R96 dossier above.
- [x] [B] Pending payment re-choice without clearing approved/refunded; mobile QR expand/save, standalone confirmed tick, shorter package copy, premium home discovery & action hierarchy, map filter disclosure/manual city/contrast, WhatsApp five-pillars language.
- [x] [C] Focused 9-suite 63/63 tests and 8GB TypeScript pass as of first run; final full pre-push guard still to execute after final commit.
- [ ] [D] Authenticated two-role paid lifecycle/host payments and map; guest cross-width browser, actual live Lovable SHA/UUID.

## R97 new owner annotations A157–A158 (15 Nov MYT)
- [x] [A157][Group 1] Fix hosting map to query authenticated, host-owned upcoming/in-progress rows independently of nearby discovery; all locations + private; gold crown/host label, fit bounds, explicit missing-coordinates and empty states; source test coverage added.
- [x] [A158][Group 2] Add motion-safe radar sweep to homepage Selected Region card icon only, pause offscreen and honor reduced-motion; source test coverage added.
- [x] [R97 release] Protected guard passed; PR #71 merged SHA 608549b8ba38460b35eb192e488b200a83e9e208; Lovable imported exact SHA and custom-domain HTTP 200 x-deployment-id stable UUID 4fb3ae1c-8ec2-4c79-a8e7-f789ef877929. See PR #71 QA closeout.
- [ ] [R97 D authenticated] Actual host-owned rows/pins and signed-in home radar visual QA still require role-specific browser access.

## R98 — post-R97 remaining groups G1/G5 (15 Nov MYT)
- [x] [G1 source] Auth-confirmed Hosting map UI; never show '0 hosted' for guests/unknown, preserve Discover guest, sign-in deep-link and real host-only query. 14 new assertions.
- [x] [G5 source] Reject invalid / nonfinite lat/lng before Leaflet marker construction; preserve coordinate-free host list. 60/60 targeted tests (6 suites) first pass.
- [x] [R98 release/guest] Protected full guard and 60/60 tests; PR #72 merged SHA db70f64412552d7e06c4fdeb8e29b317ca2b80de; Lovable imported exact SHA, HTTP200 stable deployment 87131b6b-fa3b-4b18-b30f-769788e4597a; guest Chrome Hosting sign-in/deep-link and Discover parity on 320/375/535/768px passed.
- [ ] [R98 D authenticated] Real host-owned rows/private pins and signed-in radar/account-restore remain unverified because connected host query failed internally.
- [ ] [OTHER OWNER GROUPS] Outstanding real host/player paid/free joining and payment moderation, phone/gender onboarding, forecast/provider, 48h FCM, GSC/AdSense, attendance/XP migration remain open; external review/credentials required, no synthetic production writes.

## R99 G1 — joined-player T14 regression harness recovery (15 Nov MYT)
- [x] Legacy `023-join-pick-confirm.test.tsx` baseline independently reproduced 31 passed / 20 failed on R98 main; root cause absent split-halves mock export and outdated 2-arg onProfileRequired assertion. Test-only repair returns 51/51 PASS without touching live join logic.
- [x] [R99 test-only release] Protected guard PASS and 82/82 combined tests; PR #73 merged SHA 8e8f3962dfdbd27f43a81589551dbe766386cfa3, Lovable imported exact SHA. No redundant standalone app publish; subsequent R100 deployment includes R99 test fixes.
- [ ] [G1 authenticated] New-player phone/category, free/paid 1H/FULL, waitlist, join/leave/rejoin, host QR/receipt moderation and private/guest two-account mobile E2E still require authorized role identities; no real payment or attendance claims from Vitest.

## R100 G5 — show genuine discovery and hosted markers above mobile bottom sheet (15 Nov MYT)
- [x] R98 live guest Chrome: Discover 2 sessions returned with valid 9.2/9.5km distances, 320/375/535 px 0 visible pins after 7.5s; 768 px 2 pins. Reproduced viewport-framing gap, no JS error. Official Leaflet fitBounds API researched.
- [x] R100 source: include actual region/GPS origin and marker coords in Discover bounds, only hosted venues in Hosting bounds, reserve top overlays/bottom mid-sheet and fit even one hosted pin, preserve selected focus; 11 focused unit checks.
- [x] [R100 release/guest] Full guard PASS and 88/88 tests; PR #74 merged SHA a61d65b4f0ff87336f7240dbf310fced1ae6a086, Lovable imported exact SHA, production HTTP200 deployment 41c2fe9c-920d-47d2-b964-8a6048604e52; real Chrome 320/375/535/768px, 2 list sessions and 2 actual pins above bottom sheet each, no errors/overflow, 4/4 PASS.
- [ ] [R100 D authenticated/device] Signed-in host pins, real GPS on physical phone, true touch/gesture acceptance still require approved account/device QA.

## R101 G5 — city/manual browse controls remain honest with GPS granted (15 Nov MYT)
- [x] [A] Live Chrome permission-denied and synthetic GPS-granted: selecting Singapore updated nearby query but stale origin pill still said Kuala Lumpur; while GPS granted, no Choose city control. Pin preview backdrop closes normally on unobscured tap.
- [x] [B] Public Discover always permits city selection; correct browse label, active-GPS vs manual override, conditional Location is off text, hide cached GPS refresh badge during manual browse. No device GPS or session coordinate mutations.
- [ ] [C] Focused regression and protected full guard; normal PR + Lovable exact SHA.
- [ ] [D] Actual custom-domain deployment UUID and clean Chrome 320/375/535/768 GPS denied/granted/manual city controls. Physical device and signed-in host remain independent open.

## R102-H / A159 — non-host participant review-invitation sharing (15 Nov MYT)
- [x] [A] Owner History screenshot /sessions?tab=mine&sub=history and Comment 1: host has Copy player review invitation; joined non-host must retain Review session · Check XP AND gain the exact same copy invitation button/message. No new message wording, attendance/review eligibility or XP changes.
- [x] [B] History SessionRow now renders one shared invitation button for both roles, conditionally retains non-host review link, and leaves host's separate Use again link alone. Existing clipboard fallback and premium review link shared unchanged.
- [x] [B tests] Review-route and MVP invitation focused suites 10/10 PASS, including new one-copy-button/one-nonhost-link regression; no database/migration dependency.
- [x] [C] 8GB TypeScript, focused review/MVP 10/10, all guard tests, 162-migration safety scan, frozen bun.lock and diff review passed `PRE-PUSH GUARD: OK`. Feature commit 604ed1f77 pushed non-force, PR #76 merged main at 15fde0206eb2eb60699a79871fca591053d88f02; Lovable imported exact SHA and published deployment 391a722a-478e-484a-a36d-08d557ff9589.
- [x] [D scoped live] Post-publish exact x-deployment-id verified on custom domain, /sessions HTTP200, read-only authenticated Chrome observed one 505px host History action (copy=1, review link=0) and one 505px joined non-host History action (copy=1, review link=1). Both clipboard checks confirmed UI success, ILWIR brand and review URL. Pre-deploy non-host `copy=0` reproduced; after deployment `copy=1`, 0/2 role-card failures. Final cross-account 375/505 script 0 total failures, 0 JS exceptions/5xx/overflow, no live writes. Required public smoke 27/27 PASS.
- [ ] [D extended device/route] 320/375/desktop direct non-host visible History row on each width and actual review-link click/return-to-session proof remain open; sampled 375px view had no matching non-host row, not a passing control test. `/version.json` build=unknown so exact commit is evidenced by Lovable source and matching deploy ID/behavior, not version endpoint. Other G1 joining/payment and XP/MVP backend are separate owner tasks.

## R160 — A160 playing host visible and awardable on MVP ballot (15 Nov 2026)
- [x] [A/B] Owner request and exact game verified: host was joined/attended member (1 host roster row, 14 total). Fix both TypeScript nomination exclusion and service-only PostgreSQL settlement host exclusion; host can be nominated only while joined/attended, self-votes still forbidden and one vote/player maintained. See owner-a160-playing-host-mvp-20261115.md.
- [x] [B tests] Initial three-suite 19/19 PASS incl actual disposable PostgreSQL joined host winner/organizer-only denial; no production ballots or session edits.
- [x] [C] TypeScript + protected pre-push guard passed, 19/19 focused MVP/PGlite tests, 23/23 additional MVP/session tests and 39 disposable session-core assertions; PR #78 merged GitHub main d85025618c959a08cc67fc42770e1622fe1afdf7, Lovable imported exact SHA and deployed 5cef3632-85cc-4f22-af75-0df82c161d86 (verified production x-deployment-id).
- [x] [DB] Rollback-only live SQL preflight passed, migration paused when 2 idle-in-transaction sessions appeared, later retried only at 0 idle/0 lock waiters with 8s lock timeout; forward-only 20261115173000 recorded. Verified host exclusion removed, joined/attended winner eligibility preserved, service_role can execute and authenticated cannot; no voter/session/XP records were touched.
- [x] [D infra] Read-only target roster: 14 joined/attended nominees including 1 host row. Public production smoke 27/27 PASS, 12 signed-in 375/505 session review page reads without JS/5xx/overflow; no test vote cast.
- [ ] [D joined-player UI] None of 6 available QA accounts were a joined voter in the exact Nov 15 fixture (all returned 0 private candidate cards), so real eligible non-host seeing host card, clicking vote, and 48h actual cron/XP outcomes remain NOT VERIFIED. Do not claim live candidate acceptance solely from source/SQL.

## R161 — derived G4 Pinduoduo and Temu import URL routing (16 Nov MYT)
- [x] [A/B] Exact source-host detection for pinduoduo.com, yangkeduo.com, temu.com and temu.to; preserve goods_id query and classify protected so direct HTML is not tried first. No default unverified Apify actor and no provider credentials changed. See g4-pinduoduo-temu-import-routing-20261116.md.
- [x] [B tests] 7 import-related suites 47/47 PASS, including Firecrawl preview, Apify truth, media rights, draft idempotence, URL source routing and variant honesty.
- [x] [C] 8 GB TypeScript + complete protected guard PASS (163 migrations, auth, lockfile, guard tests), 7 suites 47/47 PASS, diff review zero issues; PR #79 merged main 45460089ace8cdd17e730146ef9579a3cfd550fe, Lovable imported exact source and deployed 3e4e5189-20f5-4237-bb60-0811f16a4b73 (production header verified).
- [x] [D scoped live UI] Admin Chrome 320/375/505/768 4/4 PASS, PDD/Temu query text preserved in input, Fetch enabled when filled / disabled empty, Firecrawl CTA present; guest redirected to /admin/login and importer hidden. No JS errors/5xx/overflow, external provider calls or DB writes; post-deploy public smoke 27/27 PASS.
- [ ] [D real provider] PDD/Temu licensed supplier link preview, actual provider data/actor input contract, identity/variant/price/currency, source-image rights and safe inactive draft remain UNVERIFIED; no paid actor call or unlicensed scrape performed.

## G3 verification note — GSC daily snapshot freshness (16 Nov 2026; not a new annotation)
- [x] Read-only live source comparison: production gsc_snapshots most recent captured_for is 2026-11-12 (49 impressions, 0 clicks); saved 2026-11-11=0 while connected Search Console provider confirms Nov11=5 clicks/49 impressions; provider also reports Nov13=1 click/61 impressions, not yet present in snapshots. Keep historical raw rows auditable; never declare saved zero to mean Google indexed nothing.
- [x] cron.job ilwir-gsc-daily-snapshot active 03:15 UTC; pg_cron job_run_details reported succeeded/1 row through Nov15, which proves HTTP request enqueue only, NOT API handler execution. Both production and project hook endpoints reject unauthorized POST with HTTP401; cron output and provider response require separate investigation. No credentials or data were changed.
- [ ] Diagnose actual scheduled HTTP response and GSC connector result at next approved cron execution; correct/fill only with verified source data, no guessed indexing or page clicks. Existing separate GSC snapshot monitoring automation should remain intact.

## R162 — A161–A166 linked recap, MVP, review, article, XP owner annotations (16 Nov MYT)
- [x] [A] Read-only exact session source: one member review **pending** (not QR verified), 0 public approved reviews; 14 joined, 2 left, one attendance claim, 6 MVP votes, zero official MVP awards, deadline 2026-11-17 16:00 MYT, session still status scheduled although end_at past. Actual XP ledger 24 events/440 XP (16 joins/320, host/80, 6 ballot/30, review submitted/10). One public album/photo, no per-review attachment relation. See owner-a161-a166-recap-security-20261116.md.
- [x] [B] Recap source patch: canonical title slug with UUID legacy redirect and slug sitemap; public visible+consented guest/member/verified reviews (pending excluded), QR-verified-only SEO rating; same protected voting component and truthful 48h deadline; official MVP honours separated from authenticated aggregate XP ledger; public gallery photos on recap and related session article without false reviewer attribution; no customer data mutation.
- [x] [B tests initial] Recap SEO and URL/XP 22/22 passed before final gallery changes; retest pending.
- [ ] [C] Final focused tests, 8GB TypeScript, pre-push guard, protected PR & merge, Lovable source/deploy.
- [ ] [D] Public and signed-in recap/article 320/375/505/768 Chrome, actual host/participant MVP roster, guest privacy, pending review unchanged, public gallery, actual XP 440, UUID redirect slug, post-release 27/27 smoke.
- [ ] [S separate] Lovable 5-warning manual triage: test push token and call number arbitrary client input need binding to current admin's verified device/phone; test marketing email path already own email and opt-in; SQL has_session_invite already rejects revoked/expired, need independent participant/RLS access review; CSV/venues scanner location unconfirmed, audit spreadsheet output/sanitize as OWASP. **Do not auto-fix all** or mark warnings resolved.

## R163 — Lovable warning remediation: admin email, push & paid test call (16 Nov MYT)
- [x] [A/B] Live code audit confirmed 3 actionable paths: wishlist email sample accepted arbitrary recipient; deep-link test push arbitrary token; Bland test call arbitrary number. Corrected to caller's **own verified admin email**, **own current fcm_tokens token**, **own verified profile phone** respectively before any provider calls or audit/notification writes. Read-only phone/email controls in admin UI. Admin role checks and 5/day call cap preserved.
- [x] [B tests] Focused regression/deep-link tests 12/12 PASS after fixing test-runner file URL issue; no real communications or customer data writes.
- [ ] [C] Final TypeScript and prepush guard, reviewed protected PR/merge, exact Lovable import and live deployment.
- [ ] [D] Admin 320/375/505 mobile read-only UI, unauthorised refusal and real token/phone/email ownership test with approved fixtures; no paid test message/call without explicit owner approval.
- [ ] [Security remaining] Revoked invite semantics: live has_session_invite checks revoked/expiry; joined membership/access requests grant separate session read rights. Review business intent before revoking legitimate joined members. CSV/venues warning: no direct export in venues.functions.ts; shared csvSafeCell exists but wider spreadsheet injection/Unicode re-open QA remains open. See security-r163-admin-test-communications-20261116.md.

## R165 — derived authenticated Gallery private-storage media fix (16 Nov MYT)
- [x] [A] Read-only production: gallery-media bucket private, public-style links stored in gallery_items.url / cover_url; photo existed, legacy recap/article naturalWidth=0 in 8/8 baseline browser checks. Gallery upload code already accepts validated video and returns an unusable public-style link on private bucket.
- [x] [B] Added authenticated RLS-bound short-lived batch signing for Gallery list, album cover, photo/video media and new upload outputs; never makes private bucket public and never persists signed token in cover_url. See r165-gallery-private-bucket-browser-signing-20261116.md.
- [x] [B focused] R165 pure source/path/RLS-fail-closed suite 6/6 PASS.
- [x] [B integrity] Lovable R164 import removed previewAuthStorage per-key A-B-A revision guard; restored known-good guard from 976e0d in 53b5f7e4d.
- [ ] [C] Combined protected TypeScript + full pre-push security/lockfile/guard, safe PR merge onto latest Lovable bot SHA d56136f, exact Lovable import, publish and live deployment ID.
- [ ] [D] Authenticated Gallery photo/video at 375/505, mobile upload using approved fixture, public recap and article new signed image loads, guest privacy, video controls, article full slug old->new verified post migration, sessions 27/27 smoke. No fake media or user writes in tests.

## R166 safe public review/gallery Realtime (derived R164, 16 Nov 2026)
- [x] [A] Confirm R164/R165 deployment and public signed photo HTTP 200 real pixels; 12/12 live Chrome guest/admin 375/536 PASS.
- [x] [A] Article old short slug -> full premium-title 301, canonical 200, old alias in DB metadata.
- [x] [B] Discover inactive Postgres Changes and restricted session_reviews SELECT privileges; choose sanitized Broadcast, no raw table publication or GRANT SELECT.
- [x] [B] Implement scoped after-triggers for approved review public visibility changes and public album/item changes, content-free signal, client subscribe + automatic refresh/fallback/throttle.
- [x] [B] Disposable PGlite security test and React-hook coverage.
- [x] [C] R166 8GB TypeScript/security PRE-PUSH GUARD, rollback-only DDL preflight, PR #84 merge and migration apply verified (2 functions/3 triggers).
- [x] [D] R166 Lovable exact-source import/deploy, DB migration applied, staff-approved genuine review appeared on already-open recap/article via 20s automatic refetch.
- [ ] [D] WebSocket Broadcast frame delivery still unproven; do not claim instant push. Physical video upload/QR paid/free acceptance remains separate.

## R167 current client-error crash fix (16 Nov 2026)
- [x] Read ILWIR admin error telemetry fallback from production client_errors after MCP diagnostic internally failed; identify own_review_unavailable and older homepage SSR issues.
- [x] Confirm authenticated/anon SELECT revoked despite own-row RLS, and direct client own review status throws.
- [x] Narrow server-role personal review lookup after auth; result discriminated found/none/unavailable; UI never crashes parent and can retry; do not grant browser SELECT.
- [x] Source and error-handling security tests pass 5/5, adjacent regression checks pass.
- [x] R167 8GB protected gate PASS, PR #85 merge, matching Lovable deployment 71e4992d live, 12/12 guest/admin/player browser acceptance, zero immediate fresh client errors, real review moderated/visible.

## R168 derived visual refinement (16 Nov MYT)
- [x] Reuse existing AvatarTier holographic/gold tier ring around public player photos in recap XP/reviews/article; remove visible free/pro membership words.
- [x] Prioritize first public session media image as eager; rest remain lazy with video controls and retry.
- [x] Rename MVP honours; read existing review_attendance +40 XP linked via metadata.session_id, dedupe by event ID; recap should show +480 across 25 events and Yusuf +75 while retaining non-QR label.
- [x] 36/36 focused tier-ring, gallery, XP metadata merge/duplicate prevention, crash/privacy and previous-regression tests PASS; full guard still required.
- [ ] Protected guard, PR/merge, Lovable exact-source deploy, mobile guest/admin photo/tier/XP acceptance.

## R168 source/live closeout and R169 security CSV group (16 Nov MYT)
- [x] R168 8GB TypeScript/protected guard passed, PR #86 merged main at 84a6b6728, exact Lovable import and custom-domain x-deployment-id 4102ea4f verified. Production guest/admin/player 375/505 browser 12/12 PASS, no JS/5xx/overflow; live XP 25 events/+480 total, Yusuf +75 including +40 non-QR review-attendance, genuine review/ring/720px gallery OK.
- [x] R101 city clarity, R162 recap, R163 admin test communication source branches already ancestors of current main; do not repeat code implementation. Their distinct external/physical client tests remain unverified where noted above.
- [x] [R169 A/B] Mapped R163 spreadsheet warning to true venue-coverage and host poll CSV injection paths; implemented Excel-oriented per-cell protection shared with existing admin serializer, preserves marketplace machine feeds. Focused 43/43 PASS.
- [ ] [R169 C] Full guard, reviewed PR, merge, exact Lovable import & deployment.
- [ ] [R169 D] Live admin/host export read-only source and full signed-in UX, real Excel/LibreOffice open-save-reopen with safe fixture. Security scanner finding not closed based on code alone.
- [ ] [GSC G3] Nov13 scheduled source row now exists (1 click/61 impressions), Nov11 zero-only saved row still requires provider-backed reconciliation. Do not overwrite guessed values.

## R170 production article crash hardening (16 Nov MYT)
- [x] [A] Read-only client_errors/occurrences: one public article fatal at 14:23:33 MYT `Cannot read properties of undefined (reading 'stars')`. Minified stack; specific root cause unproven. Chat unread query-cache reports separate.
- [x] [B] Optional OwnSessionReview now checks found review object/stars/status before dereferencing, keeps malformed state as inline retry without blocking public page; eight new React runtime test cases, adjust R167 stale source assertion.
- [ ] [C] Protected tests/TS/guard, PR review/merge.
- [ ] [D] Sequential exact-source Lovable deploy after R169 verified live, guest/admin/player mobile browser QA, future telemetry comparison.

## R171 — store-analytics source authority and spreadsheet export (16 Nov MYT)
- [x] [A] Reproduced 3 regression failures on current main: server event cap loses some payment rows; client-event MCP disagrees with server-ledger UI; Store Analytics CSV fails spreadsheet-formula source guard. See `r171-store-analytics-ledger-parity-20261116.md`.
- [x] [B] Paginated and stably ordered shared server checkout/payment ledger for UI+MCP; live and preview funnels separated, client counts remain directional; hardened CSV using existing `csvSpreadsheetCell`. 5 relevant suites 56/56 pass after TDD failures.
- [ ] [C] 8 GB TypeScript, complete source review and guarded PR/merge, exact Lovable source import.
- [ ] [D] Custom-domain deployment verification, live staff UI/MCP/CSV parity and 320/375/505/desktop acceptance, spreadsheet-client reopen proof. No real order/payment changes.
## R172 — seven new owner annotations A167–A173 (16 Nov MYT, Store Products)
- [x] [A] Captured all 7 owner screenshot comments, researched authorized open-source import paths, checked native Firecrawl connector availability, inspected actual Windows TikTok/Shopee templates, generated rejects and production catalog. Dossier: `r172-seven-store-annotations-20261116.md`.
- [x] [A167] Copy prompt: source-backed ChatGPT/Gemini/Antigravity structured JSON schema, evidence/missing/rights, established two-step `store_import_marketplace_product` MCP tool instructions. No invented product facts.
- [x] [A168] Keep Apify optional, add agent JSON offline fallback with 250KB/60-item limits, preview and explicit inactive draft import; preserve variant options only in draft review metadata.
- [x] [A169] Single public URL primary UI; Firecrawl opt-in and login/CAPTCHA/429 recovery; no automatic live publishing.
- [x] [A170 connector] Lovable bot reported project-linked Managed-by-Lovable Firecrawl connection in main commit `4f49365b8` (16 Nov); no scrape credits used in code QA. [ ] Runtime adapter still requires the server-side import flag and credential integration; no authenticated one-link Firecrawl extraction verified.
- [x] [A171] Privileged export/preflight scoped to public active published physical/digital only, no XP power-ups, [QA] test products, draft, archive, scheduled, inactive or hidden. Channel-restricted digital always rejected with reason.
- [x] [A172/A173] Original owner TikTok 2026-10-24 and Shopee 2026-10-29 seller templates byte-identical to bundled repo, generated 4KB exports lacked seller metadata. New web export fills original template through browser asset; no made-up categories, parcel data or seller-upload claims.
- [x] [R172 B focused] Six relevant suites 51/51 PASS, including agent JSON, seller template preservation, current live-catalog scope, security/source, parcel eligibility and existing regression paths. Full release guard still required.
- [x] [R172 C] Final 8GB TypeScript, 51/51 focused tests, diff review 0 findings, protected PRE-PUSH GUARD OK, reviewed PR #90 merged into GitHub main as d4ae1f8db. Historical R172 source release complete.
- [x] [R172 D source/deploy] Lovable imported exact d4ae1f8db and custom domain returned HTTP 200 with psr2.0f48d65b deployment ID. [ ] 320/375/505/desktop staff+guest import/export acceptance, Firecrawl runtime extraction, seller upload and real parcel/category/media ownership remain NOT VERIFIED.
## R173 — public lineup commitment visibility A174/A175 + Lovable security triage (16 Nov MYT)
- [x] [A174] Verified host/non-host public lineup tick divergence root cause: public projection dropped payment confirmation and member read relied on caller RLS for others. Sanitized trusted public-only tick now returned for all roles; private sessions keep confidentiality. No phone, payer, receipt, amount or other payment private fields returned.
- [x] [A175] Free/approved/host = green confirmation; receipt OCR without host approval = amber pending; rejected/left = not confirmed. Automatic 10-second visible-tab reconciliation plus authorized Realtime invalidations / focus refresh; no manual reload needed, no zero-latency guarantee. Real session aggregate 3 confirmed active/1 pending/1 inactive. Seven targeted suites 152/152 PASS, including security regression.
- [x] [Security critical source + live] Email-based auto-admin trigger/function traced to 20260519 migration and removed via audited idempotent R173 SQL on live database. Post-apply read-only counts: 0 triggers, 0 functions; existing admin roles unchanged. Scanner rescan still required to close external finding.
- [ ] [Security external] Scanner still shows 1 critical and 5 warnings: old auto-admin (needs migration proof/rescan), 2 CSV formula cases (source escaped already, needs scanner and Excel proof), revoked private-session access, short-invite details, store URL fetch/SSRF. Also 2 ignored and 148 package alerts; investigate individually rather than using blind auto-fix. Dossier: `r173-public-lineup-ticks-security-20261116.md`.
- [x] [R173 C] 8GB TS PASS, guard tests and PRE-PUSH GUARD OK, 152/152 focused tests, diff review zero findings, PR #91 merged as GitHub main a3278c56c4d7dae27f00779893a3b7710d981525.
- [x] [R173 D source/live guest] Lovable imported exact a3278c56, deployment request 5964a05b-dd82-4025-8ad2-0d958f5fff19 was observed as `psr2.5964a05b...` HTTP 200 on custom domain. Guest Playwright at 320/375/505/1280: 3 green + 1 pending across actual team tabs, zero JS errors or horizontal overflow. No real payments/roster changed. [ ] Authenticated host/non-host production browser, moderation-state transition, and Lovable scanner revalidation remain outstanding; ILWIR MCP read-only tool failed internally.
## R174 — 16 Nov Lovable bot “Fixed 9 security findings” audit + auth A→B→A gate
- [x] [Source evidence] Reviewed bot commits f39619adf → 64ee0a6d7, 13 touched files; differentiated useful invite/CSV/URL hardening from a broken preview-auth race guard. Full G1–G8 ledger in `r174-bot-security-and-open-groups-20261116.md`. No new owner annotation numbers.
- [x] [P0 auth regression] Bot removed `revisions` and `revision(key) !== startedAt` in `previewAuthStorage.ts`. **3/5 actual race tests failed on bot main**. Reinstated exact known-good guarded revision semantics from aaa658eb7 in isolated branch. Retest: **16/16** across preview-auth, public lineup security and invite parser.
- [ ] [R174 C] Full 8GB TS, diff review, affected bot security tests, protected prepush, reviewed PR & merge onto latest main. Do not deploy bot directly before auth repaired.
- [ ] [R174 D] Lovable exact restored SHA/deploy/live domain, guest/auth QA. Private invite permission/participant/read rights and 60-min previously signed media URLs are not automatically revoked by the bot's invite trigger; source/manual security validation OPEN.
- [ ] [Group priority] G1 authorized paid/free member/host end-to-end and private-session revoke; G2 real joined XP/MVP; G3 finalized GSC/AdSense external; G4 real Seller Centre/media/category/parcel+Firecrawl runtime; G5 A116–A120 truly missing premium map UX; G6 Arena actual offline/device; G7 authorized membership mutation; G8 admin responsive/auth/CI/security scanner. Never mark incomplete source or external acceptance green.
## R175 — G5 source slice for existing A116 (16 Nov MYT)
- [x] [A116 A] Confirmed / home hero maps to two different URLs but abstract duplicate discovery labels in all 7 locales; original owner comment in `owner-a112-a120-20261115.md`.
- [x] [A116 B] Distinct purpose labels `Explore Session Map` / `Browse Sports & Clubs`, emerald Radar vs gold Compass, seven localized strings, unchanged URLs, aria labels, roles and fees. Regression test `036-r175-home-discovery-cta-purpose.test.ts`.
- [ ] [A116 C/D] Focused tests/TypeScript/guard, reviewed PR after R174 auth, Lovable exact source+live mobile guest evidence and actual navigation. Do not mark fully done until real UX acceptance.
- [ ] [G5 remaining] A117 blank map/tile provider/pin/card/bottom-sheet and OSM policy/attribution/caching; A118 homepage discovery stats card clarity; A119 state-aware reduced-motion pulse; A120 GPS-off actionable controls and true proximity. Existing R100/R101 map/city source coverage is not equivalent to full acceptance.
## R177 — G1/G8 private-session permission hardening (16 Nov MYT)
- [x] [Security read-only] Live policies allow requester to insert/update own access status without approved-only constraints, invited user to insert/update personal grants and join records; `can_view_session` treats pending as access. Two nonpublic sessions exist, no pending private requests or revoked private invites at snapshot. No customer writes or exploit attempt.
- [x] [Source] Transaction-only R177 SQL narrows request insert to pending; requester update to pending/cancelled, host/admin decisions; invite insert/update host/admin only, direct join INSERT denied; pending no longer private read, real members/approved/valid token remain.
- [x] [PGlite] Eight role/negative tests 8/8 passed, including valid token redemption through modeled SECURITY DEFINER path. Details: `r177-private-invite-rls-20261116.md`.
- [ ] [R177 C] Full 8 GB TypeScript and guard, PR/merge onto current main (including R176), exact Lovable source. [ ] [R177 D] SQL live apply readback, authorized private host/participant browser, deployment ID, Lovable security scanner rescan. Revoked-link versus real joined-member entitlement remains a distinct product/host decision.
## R176 — G5 existing A117/A120 map zero-state truth (16 Nov MYT)
- [x] [A117 source + live diagnosis] Guest 375 Chrome: 8/8 OSM tiles 200 and no JS errors/overflow while fallback New York had 0 pins; Choose city → Kuala Lumpur loaded 12 tiles, 2 real map pins and 2 actual sessions, no JS errors. A117 empty map is not evidence tile engine is absent.
- [x] [A117/A120 source slice] Replace misleading "Your city is quiet"/unsupported evening assertion with selected browsing area and honest non-GPS wording; accessible Choose city in zero/GPS-denied empty state opens city selector and collapses bottom sheet; no external provider changes. Source regression in `036-r176-map-empty-location-truth.test.ts`.
- [ ] [R176 C/D] Protected TypeScript/guard, reviewed PR and merge, exact Lovable import/publish/live guest 320/375/505/desktop city-selection acceptance. Full GPS grant/denial, provider scale/attribution and A117/A120 interaction remain OPEN. Public Nominatim geocoding needs aggregate application-wide throttle/cache/proxy before high traffic; no API expansion without policy acceptance.
## R178 — seven NEW Chats & Membership annotations A176–A182 (17 Nov MYT)
- [x] [A176] DM screenshot root cause: global SSR SEO footer rendered beside fixed private chat viewport. R178 `isChatSurface` excludes DM, Chats, session chat/DM, club room/chat from global footer & Playbook pill; DM scroll area gets `min-h-0 overscroll-contain`. Public SEO footer retained elsewhere. [ ] Live signed-in mobile/keyboard acceptance.
- [x] [A177 local reminder] Playbook X persists per-user browser reminder opt-out independently of completion and across membership cycles; no chip overlay on chats or before authenticated uid. [ ] Cross-device server completion, membership matrix/paid-postpurchase lifecycle still OPEN.
- [x] [A178] Verified one original RSX weekly series with seven future `parent_session_id` child sessions; inbox now tags caller-visible explicit series metadata, showing one active/next row, leaving all history/messages untouched. [ ] Authenticated 375/mobile/date rollover/unread test OPEN.
- [x] [A179 source audit] Existing member ILWIR Support Official → `/settings/support/contact`, admin Support Inbox → `/chats/admin-support` or `/admin/support`. [ ] Two-account routing/RLS/delivery acceptance OPEN.
- [x] [A180 source/UI audit] Production support: 16 open threads, 0 unread admin; 45 FCM accepted, 2 email accepted, 0 undelivered jobs. Admin inbox now defaults to all `open` rather than empty `waiting` segment; pinned row distinguishes unread vs open counts and read error. [ ] Actual out-of-app FCM/email reception, device tokens, staff fanout OPEN.
- [ ] [A181] Search/friend Requests/PeopleYouMightKnow source already exists; verified two-account request/accept/reject/unfriend/block search UX and real-time badge OPEN.
- [ ] [A182] Complete responsive WhatsApp-quality Chats/DM/session/club UX, keyboard, screen readers, source performance, notifications, dark/light accessibility and real devices OPEN; R178 is scoped progress, not blanket closure.
- [ ] [R178 C/D] Focused/protected tests, 8GB TS, reviewed PR merge, Lovable exact SHA and publish, production mobile authenticated QA. Dossier `r178-seven-chat-annotations-20261117.md`. Preserve A001–A175 and G1–G8 statuses; owner count now 182.
- [x] [R178 bot security triage] Reviewed three post-PR96 Lovable bot commits ending 633bafea2; only version.json and previously-removed previewAuthStorage revision guard touched. Restored trusted 31f84 source into R178 branch, preserve after rebase. [ ] Full guard/release before deployment.

## R179 — A178 recurring live inbox auto-advance at real fixture end (17 Nov MYT)
- [x] [A178 follow-up] Next/current series inbox row now advances at actual `sessions.end_at` (even while old chat still has its independent 3h read/reply grace), via one-shot bounded browser timer and visibility resume. Never delete the old session chat, collapse unrelated equal titles or use elevated DB reads; docs `r179-recurring-chat-end-boundary-20261117.md`.
- [x] [R178 release] PR #97 merged at `c1c28e75485261a35f58670cdb7e0320a99a3141`, Lovable imported exact commit and deployed request `82fc4dc2-87c3-4d50-b24a-58cf857b27f6`, live `x-deployment-id` matched at 00:xx MYT; previously passed protected R178 131/131 chat/support/auth tests and full guard. Live authenticated keyboard/push and cross-device playbook remain OPEN.
- [ ] [R179 C/D] Protected TS/tests, security regression, PR merge, source-sync and deploy header, authenticated rollover QA. Existing A181 friend requests, A180 end-to-end staff notification, A177 server-backed membership completion still OPEN.

## R180 — A181 social account-aware cache and friend-request targets (17 Nov MYT)
- [x] [A181 identity] Replace unscoped suggestions cache with member uid key; keyed rail remount on account switch, no anonymous suggestions, strict actor-race check for reads/connect mutation; 44px accept/decline and individual accessible labels; friend response invalidates current member's suggestion cache. See `r180-social-identity-20261117.md`.
- [x] [A181 platform audit] Production `friendships` table is in ZERO Realtime publications; a client `postgres_changes` subscription alone cannot provide immediate cross-device updates. Avoid risky replication/authorization changes in R180. [ ] Design and test private Realtime + auth permission/fallback and real two-account request accept/reject/block before marking complete.
- [ ] [R180 C/D] Guard, PR merge, Lovable exact-source deploy, signed-in mobile /chats acceptance. All prior A176–A182 tracked separately; no new annotation number.
- [x] [A181 request outcome truth] Existing incoming friend request accepted by `requestFriend` displays `Connected`; only confirmed pending returns `Sent`. Unknown/error-shaped responses do not falsely mark success; client protects actor switch.

## R181 — A181 friend request realtime source follow-up (17 Nov MYT)
- [x] Replaced nonpublished `friendships` postgres_changes listener with published RLS-owned `notifications` INSERT for current uid, type `friend_request`, 5s debounced query invalidation; request count RPC includes pending friendship rows; no private table publication. 18/18 focused including account-switch and unrelated event negative. Dossier `r181-friend-request-notification-realtime-20261117.md`.
- [x] [A181 SOURCE MERGED] PR #100 SHA 49344cc820d69d239d3bf0230082c5726023b932 merged; do not redo friend-request notification wiring. [ ] Actual two-account incoming/acceptance receipt, auth switching, push proof and matching live release are still OPEN; no false 100% completion.

## R182 — 7 new support/Chats annotations A183–A189 (17 Nov MYT)
- [x] [A183–A185] Source role distinction: member Official Support vs staff Inbox; existing contact support remains in Help; Open/Waiting/Resolved/All semantics and 44px focusable filters, accurate unread vs last-activity labels. [ ] Live role QA OPEN.
- [x] [A186–A187] Admin mobile inbox is one-panel thread list OR conversation with Back/focus; desktop split view. Staff/customer support Realtime uses published RLS-owned notifications with 15s/20s foreground/focus recovery because support tables not published; no private table publications or data writes. [ ] Live real-user/device QA OPEN.
- [ ] [A188–A189] Preserve approved Chats list appearance; still validate end-to-end support message delivery and all views. 31 focused tests plus 2 real-hook mocked tests passed; do not call mobile visual or FCM/email verified. Dossier `r182-seven-support-annotations-20261117.md`.
- [x] [R182 SOURCE MERGED] PR #101 SHA dbb6a6715fb688271232a4e92415ce6656c67afc merged (staff support inbox mobile + owned notifications); do not redo it. Read-only prod 17 Nov: 16 open support threads, three messages in last 7d, only notifications in Realtime publication. [ ] Exact deployment mapping, two authorized admin/member account send/reply/filter/resolution, mobile keyboard and device FCM/email still OPEN. 189 total annotations before A190.

## R183 — NEW A190 club chat mobile composer and verified roles (17 Nov MYT)
- [x] [A190 source] Hide global BottomNav on /clubs/:clubId/chat (same as club room/session DMs), preserve full-screen viewport, scroll transcript independently with min-h-0, composer visible above mobile safe area. No changes to chat permissions, mute, 90-day retention, real customer messages, sessions or payment data.
- [x] [A190 source] Replace squeezed header with club name, readable retention notice and optional member-count/roles drawer. Member identity and owner/admin/member badges come only from caller-scoped getClubDetail membership data when sections.members is ready and chat status is ok. Existing RLS remains the authority; no invented roles.
- [x] [A190 source] Empty-state composer guidance and touch-accessible message actions. Read-only production: this club has 1 owner, 6 members, 1 enabled channel, 0 messages. Empty feed expected; overlay defect real. 50/50 focused club test suite passed before rebase.
- [x] [R183 SOURCE MERGED] PR #102 SHA 2b1975c3f0c0c963f59b23e5551ad11644bdfc10 merged; existing A190 club chat mobile source and account-scoped roles must NOT be regenerated. [ ] Authenticated 320/375/414/490 keyboard + roles, two-account delivery and exact live release verification OPEN. Dossier `r183-club-chat-owner-annotation-20261117.md`; A001–A190 earlier items preserved.
- [x] [A190 auth hardening] Account-scoped club detail/chat query keys and actor-guarded reads; old roster/drafts never reused for a second signed-in account on shared browser. Generated getClubDetail name/owner type validated at runtime; focused 56/56 after update. [ ] Re-run full protected pre-push gate.

## R184–R185 — Seven new Golden and Payments annotations A191–A197 (17 Nov MYT)
- [x] [A191 source + guest-live] Real Golden feed projection and honest count; verified RSX is 1 PICKED across 375/490/1280px on public /sessions, no fabricated picks or false NONE LIVE.
- [x] [A192 source + guest-live] Real is_golden card receives metallic treatment in live discovery on 375/490/1280px, with source reduced-motion/one-shot guard. [ ] Actual forced reduced-motion device check.
- [x] [A193 display + guest-live] Real Golden detail shows accurate +60 XP after verified nonhost attendance and +30 eligible tier bonus, observed live on 375/490px. [ ] Do NOT certify real XP payout until eligible RSX attendance post 18 Nov and award-worker ledger.
- [x] [A194 source + guest-live] Brushed gold hero and truthful verified-region description visible on 375/490px. [ ] Authenticated 320px review.
- [x] [A195 source + guest-live] Golden header badge has metal treatment and accessible +60 XP condition; guest detail / discovery present, no JS errors in tested viewports. [ ] Signed-in device/accessibility QA.
- [x] [A196 source] Muhtadi joined without payment is shown as Joined · no payment submitted (not falsely approved); host excluded from missing-payment list. 21/21 focused tests; full R184 guard/deploy/open QA pending.
- [x] [A197 source] Khyou status left with pending venue attempt: excluded from actionable queue and counts, retained under read-only history; active membership check prevents host approve/venue-confirm for departures. Production read-only confirmed. Full guard/deploy and real host acceptance pending.
- [ ] [A196/A197] Audit leave→rejoin, refund/cancellation and live cross-device flow separately; no financial records deleted or reconciled automatically. Dossier `r184-payments-live-roster-20261117.md`.

## R185 — A191–A195 Golden Week real pick and truthful reward display (17 Nov MYT)
- [x] [A191] Nearby-session projection now includes existing `is_golden,golden_source` for actual public sessions; previous NEVER selected fields produced false "None live" even though RSX is golden. Teaser text now distinguishes upcoming picked sessions from games in progress; reflects current filters, not global absence. [ ] Live QA.
- [x] [A192] Real `is_golden=true` discovery card gets tasteful amber-metal highlight and one-shot shimmer (off for reduced motion); no auto-gold inferred from AI picks. [ ] Mobile/device motion review.
- [x] [A193] Golden detail explicitly explains base +60 XP for verified nonhost attendance by QR or eligible joined-player review after game; Plus/Pro/Elite can earn +30 extra; service-only award logic unchanged. [ ] Future worker delivery audit.
- [x] [A194/A195] Premium brushed metal hero/banner and badge, accessible contrast/label, honest regional auto-pick text. Golden source 15 focused tests PASS. [ ] Protected guard/PR/deploy/mobile QA.
- [x] R185 SOURCE + GUEST LIVE: protected tsc/guard and focused tests passed, reviewed PR #104 merged SHA 76127fc0c30b; Lovable source SHA matches; deployment requested 1c605bb6-b027-42d8-8744-fbfbde93c818; public /sessions + RSX detail HTTP 200 and live UI verified on 375/490/1280px guest Playwright, zero browser JS exceptions or horizontal overflow, '1 PICKED' real RSX. [ ] Separate exact deployment-request-to-header mapping, signed-in 320–490px and real reduced-motion, Golden payout post-match, and A196/A197 host payment lifecycle acceptance. Hosted GitHub workflows reported failures with no retrievable job logs; do not call hosted CI passed. See r185-golden-week-truth-20261117.md + r185-live-acceptance-20261117.md. Total annotations A001–A197; prior unresolved groups stay open.

## R186 — 3–5/day original editorial guide autopilot and SEO conversion (17 Nov MYT)
- [x] [SOURCE] Audit showed hourly product-only agent, 15 existing owner-managed Nov12 guides metadata.auto=false and no new editorial publications after; preserve all manual bodies and existing source ownership.
- [x] [SOURCE] New isolated quality-gated hub writer: curated unique topics, verified links, AI-assisted byline disclosure, bounded 3 attempts/day (config 0–5), durable hub budget, insert-only drafts, CMS readiness>=80 with CAS, source + originality + manual locks; no schema/cron change. See r186-editorial-autopilot-20261117.md.
- [x] [UNIT] R186 dedicated 6/6 first full pass after test fixture correction; rejected hallucinated URLs and firsthand claims and SEO padding. [ ] Actual production content quality, indexability and organic conversions remain OPEN.
- [x] [C] R186 PR #106 merged SHA 6e787afc02122ecfe6657405954b1d5495119dfc after local 8GB protected TypeScript, security/diff/lockfile and 9/9 focused tests passed. GitHub-hosted checks showed no-job-log failures; no claim those passed.
- [x] [D CMS + public SSR] Lovable request 7c65ed40-9cec-4071-954f-833e01edbeb0 reached live x-deployment-id. The 17 Nov 11:17, 12:17 and 13:17 MYT worker runs each POST HTTP200 and persisted three agent-owned published guides 2,765/2,791/2,334 words, readiness 100/91/100; later worker says daily_budget_full. Chrome 375/1280 all three HTTP200/canonical/mobile fit/no JS errors. [ ] Found serious false robots=noindex on those three despite metadata.indexable=true — bounded R188 correction OPEN. [ ] Google indexing and next-day quality remain unverified.
- [ ] [SEO] GSC 3-month opportunities already saved in OpenSEO. Still need GA4 confirmed session-join/host creation key events and measuring link click -> signed-in confirmed join; A183–A189 live two-account support/contact QA and A196/A197 real host payments remain separately open.

## R187 — Session join and host GA4 verified conversion measurement (17 Nov MYT)
- [x] [SOURCE] Current GA4 has only purchase/lead conversions; internal join_success includes waitlist and cannot be blindly counted as booked players. No prior GA4 confirmed join/host bridge was implemented.
- [x] [SOURCE] R187 privacy-safe GA4 event bridge emits only paid/free + fixed verified source for joined seats and persisted host-created sessions, without identifiers, consent bypass, private data or payment mutations. See r187-ga4-session-conversions-20261117.md.
- [x] [SOURCE + MERGED + RELEASE] R187 PR #107 merged SHA 1973d1100c8b9f39ba4433eb02a896c8098e43d8; guarded local TS/tests reported passed; Lovable imported matching source and public x-deployment-id matched request 921a9b1d-99d4-486d-ab5c-761459524034. [ ] Authorized GA4 real paid/free joins/hosts, Google Analytics Admin key-event activation and organic conversion attribution remain OPEN.
- [ ] [GA4 ADMIN] Set session_join_confirmed and host_session_created as GA4 key events after receiving actual events, then measure organic landing pages -> successful joins; Windsor has no analytics admin write actions. Do not fabricate conversions.

## R188 — Indexed editorial hub classification and preview-auth safety (17 Nov MYT)
- [x] [REPRO] Three new R186 AI-assisted published guides (2,334–2,791 words; 91–100 CMS readiness) were all publicly accessible, canonical, 375/1280px responsive, but falsely showed robots=noindex,follow. Root cause: getPublicArticle auto=true && enriched!==true classified ANY auto guide as unfinished product.
- [x] [SOURCE] Exempt only article_agent=hub with metadata.indexable===true and no product FK/session marker, preserving fail-closed product and private session restrictions. No CMS mutation.
- [x] [SAFETY] Revert Lovable bot commit 06cdcdf1e (only previewAuthStorage) that removed monotonic broker storage revision guard, preserving login/logout A→B→A race protection. Never force push.
- [x] [UNIT] Corrected source passed 12/12 focused public metadata/product tests; intentionally broader legacy 023-session-article-page suite failed on missing createServerOnlyFn mock (independent test scaffold, not source runtime) — keep legacy issue separate.
- [ ] [RELEASE] Protected 8GB TypeScript/main guard, code review, GitHub PR/merge, Lovable exact SHA and actual live robots meta **absent** for all 3 links on 375/1280; verify legacy product and private session still noindex.
- [ ] [GOOGLE] Search Console URL inspection/crawl after deployment; do not claim Google indexing or AI citation merely because meta robots was corrected. Future content factual assertions need a separate source-backed accuracy gate.
