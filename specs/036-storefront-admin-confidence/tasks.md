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
- [ ] R036-RELEASE-SYNC [P0] Official Lovable GitHub sync guidance documents that a missed GitHub webhook requires a fresh commit/push to synced main to trigger pull. Append this scoped checkpoint in source ledger, create guarded fast-forward docs commit, push, verify Lovable latest SHA == GitHub HEAD before deploy. Do not disconnect or overwrite workspace edits.
- [ ] R036-RELEASE-E2E [P0] Once synced, explicit Lovable publish then custom-domain authenticated Users tab (DAU/WAU/MAU), staff roster with approved/refund requested money-warning, non-admin denial; recheck 24-hour client error occurrence groups, no real writes.
