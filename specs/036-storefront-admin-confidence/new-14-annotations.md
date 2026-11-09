# 9 November 2026 — Annotation convergence register: 19 existing + 14 additional

This is a **durable evidence ledger** for SpecKit phases A/B/C/D. Screen annotations are requests and observed UI, not proof that their backend fails. All source references were inspected in the current Windows repo; live-browser/role/provider verification remains separate. Tick definitions: ✅ narrowly supported by a source fix and tests; ◐ partial; ☐ open/unverified. **Never interpret a code checkbox as end-to-end deployed verification**.

## Historical 19 — preserved crosswalk

| ID | Owner annotation | Current scoped evidence | Overall acceptance |
|---|---|---|---|
| O01 | PDP RM104.50 vs RM110.00; memberships/XP/promo | ✅ selected kit now uses same verified quote authority as sticky; price helper+tests; catalog base RM110 | ◐ buyer/cart/checkout multi-tier E2E still open |
| O02 | Sticky vs kit prices | ✅ locally implemented and pushed earlier; read-only 375/536 browser kit prices RM35/RM75/RM110 | ◐ authenticated tiers, final order receipt untested |
| O03 | Directory mobile fit | ✅ responsive tabs/search/scroll hint | ◐ all-device QA, row actions still open |
| O04 | Atlas globe | ✅ zero-city no-map fallback; current 140 unmapped claim is explicit | ◐ real source geo / touch QA unverified |
| O05 | Player Command Center redesign | ◐ responsive controls improved | ☐ wider IA, permissions, interactions, support workflow |
| O06 | Users insights accuracy | ◐ backend source discovered; no invented map cities | ☐ source SQL parity, freshness, aggregation and classification tests |
| O07 | Shopee XLSX | ◐ button wired, provisional export | ☐ current official template + seller-centre acceptance |
| O08 | TikTok XLSX | ◐ button wired, provisional export | ☐ current official template + seller-centre acceptance |
| O09 | Apify dataset URL/prompt/MCP | ✅ copyable agent prompt and admin guide | ☐ actual actor/dataset fixture and protected MCP dataset URL action |
| O10 | Any-product URL importer | ◐ public URL preview/draft pipeline inspected | ☐ platform-by-platform consented fixtures and media rights |
| O11 | Marketplace preflight | ◐ validates missing fields, rejection risk visible | ☐ 22/22 fixes + official template accepted |
| O12 | Offers and discount codes | ◐ server quote exists; MCP read/list available | ☐ guest/member/XP stacking matrix and active UI |
| O13 | Homepage draft builder | ◐ preview/deploy versioning inspected | ☐ operator release/rollback QA and clear mobile design |
| O14 | Store analytics | ✅ checkout starts relabeled as server orders created in latest source | ☐ session checkout-entry event, paid/refund attribution and freshness |
| O15 | Store Brain proactive marketing | ◐ draft insights operational | ☐ consent-driven approved send engine, suppression/delivery logs |
| O16 | Store Health privacy | ✅ production raw-catalog column SELECT grants revoked, four public views readable (Spec036 SQL); role tests pass | ◐ independent HTTP/UI health and future release regression |
| O17 | Feed vs Storefront | ✅ variant-aware title comparison fixes false red mismatch; MCP feed preview said 0/30 mismatches | ☐ live feeds and external ingestion/approval |
| O18 | Wishlist alerts | ◐ existing event/queue and admin counts visible | ☐ consenting recipients, deliverability, opt-out and dedupe |
| O19 | Global Deploy Live | ◐ source versioned draft publish/rollback preserved deliberately | ☐ scoped replacement UI; never remove only publish action |

## New 14 — source mapping, status and acceptance

| ID | Owner annotation | Current evidence / code | Next measurable acceptance | Status |
|---|---|---|---|---|
| N01 | Session Join Funnel seems inactive | `admin.funnel.tsx` calls authenticated, admin-scoped `getAdminJoinFunnelTruth` on `session_participants`, payments, attendance; screenshot shows 9 actual (user,session) journeys. Original renderer incorrectly treated mutually exclusive payment statuses as sequential drops | Separate true roster conversion from payment state distribution; validate snapshot date-window/fee classification and free vs paid SQL, unique key and CSV, mobile 320/375/536 | ◐ UI math correction local; backend source inspected; role/browser QA open |
| N02 | Onboarding per-step bars all zero | `admin.analytics.tsx` reads `analytics_events.onboarding_step_viewed` and `onboarding_completed`, not canonical profile status; screenshot 0/6 over chosen range | Explain zero events vs completed `profiles.onboarded`; verify instrumentation reaches new wizard versions, bounded date cohort, 0-row and status, multi-version/partial sessions | ◐ truthful zero-event wording local; event replay/SQL QA open |
| N03 | Analytics debug overlay/coverage gap | `DebugOverlayToggle` stores local browser preference, separate `getOnboardingFunnelHealth` compares profile truth with browser events | Staff-only debugger defaults off, no PII/token exposure; sample event IDs and delivery failures, recheck status and alert linkage; 44px touch toggle | ☐ |
| N04 | Users analytics tab error | `UsersEngagementAnalytics` queries `getAdminUserEngagement`, previous missing data rendered generic Failed to load without retry | Actionable authorization/transport error, Retry and no fake zero; contract test for engagement loading/empty/denied, mobile layout, no sends from QA | ◐ retry/error UX local; actual production error source unverified |
| N05 | Onboarding & Account Analytics confusing/non-live UI | `admin.analytics.tsx` mixes cohort browser telemetry, truth-card profile data, series, debug/filters; 0 ≠ no registrations | Redesigned overview tabs: account creation/profile completion/step telemetry/diagnostics; consistent date range and last updated, numbers dedupe, badges only when proven | ☐ |
| N06 | Atlas should automatically detect GPS, Shopify-style globe | Current city grouping lacks resolvable city for 140; Shopify Live View uses coarse visitor IP location which can be wrong; browser GPS requires an affirmative permission and is unsuitable for silent admin background tracking | Privacy-aware consented coarse city in profiles, separate short-lived aggregate visitor geography from IP where appropriate, country-level fallback, minimum privacy threshold, no background covert GPS. Map only known coordinates, never invent location | ☐ (unsafe automatic background GPS rejected; alternative scoped) |
| N07 | Whole Player Command Center redesign | `admin.users.tsx` has Directory/Live/Growth Atlas/Insights and existing `admin-user-journey.functions.ts` 13-source scoped activity model | Premium mobile first navigation and helpful empty/error/loading states; distinct athlete, account, attendance, payment, incident/audit roles; action sheet and 44px targets | ◐ earlier mobile refinement; full redesign open |
| N08 | SEO Articles, humanizer, AdSense-readiness | `admin.articles.tsx` supports 55 rows screenshot (48 published, 7 drafts); humanizer skill is editorial guidance, **not runtime proof**. Google Search people-first rules apply | Trace generation/publish backend, readiness score >=60/quality, originality, bylines, credible sourcing, thin/duplicate location articles, human review before publish, AdSense policy review (no guarantee of approval) | ☐ |
| N09 | SEO navigation/clusters/backfill/audit/scan all functional | Admin side menu routes article clusters, entity backfill, SEO Insights, Findings, Audit, Scan, Hub QA, Dispatch | Route+role+input/outputs each tab incl dry-run and safe actual job, no mass publish or destructive backfill, progress, retry, rollback, crawl metrics proof | ☐ |
| N10 | App Identity navigation works | `/admin/branding` is routed, icon generator and storage upload present | Staff access, input validation, uploaded file rights and size, error state, route load, preview/publish separation | ◐ source wiring; browser/admin upload test open |
| N11 | App Icon affects PWA/login/splash | `admin.branding.tsx` saves `branding_assets`/storage; `src/routes/__root.tsx` hardcodes `/manifest.webmanifest`, `/apple-touch-icon.png`, `/icon-512.png`. No active icon screenshot | Versioned manifest+favicon/apple touch/maskable resolution, installability/cache migration on iOS/Android/Chrome, login/splash-specific assets; no broken old installs; test before claiming published | ◐ truthful source UI copy local; actual asset routing open |
| N12 | Client Error Forensics and admin alerts | `admin.errors.tsx` grouped `client_errors`; `client_error_occurrences` for per-user attribution (group row user ID may be first reporter); errors also via MCP admin tool | Privacy-safe per-user failures/operation and auth/server client categories, route and timestamp, dedupe, threshold severity, SMTP/FCM/in-app admin notifications with opt-in, quiet hours/retention, no tokens or raw contact secrets | ☐ |
| N13 | Player Directory mobile plus complete user activity/errors | Directory responsive search and scroll hint; `admin-user-journey.functions.ts` merges 13 audited sources; not every tap and not permitted to record sensitive raw browsing | Accessible mobile staff timeline showing verified events, login failure and click outcomes only if properly consented/instrumented; per-user error occurrences, telemetry coverage, retention and strict role checks | ◐ partial mobile and server timeline; QA open |
| N14 | Full PCC premium mobile UX/IA | Root command center has multiple verbose guide cards and nested tabs; screenshot phone shows crowded headings and controls | Clear hierarchical page overview, compact guide disclosures, sticky/filter toolbar without overflow, 320/375/536 and keyboard tests, performance/rate failure, preserve action semantics | ☐ |

## Critical source distinction and safety

- Session lifecycle payment buckets are **not** an ordered funnel. Payment pending (6) may exceed payment-not-started (2) without implying negative drop-off. Attendance is a later independent outcome.
- A zero browser onboarding-step cohort with nonzero completed profiles is a telemetry gap, not evidence those users never completed.
- Shopify Live View visitor-location inference is approximate IP-based and susceptible to VPN/bot proxy imprecision; no live GPS of players in background, especially without a clear opt-in. Use coarse consented aggregates with data minimization.
- A client error is a caught frontend exception, failed promise or instrumented flow failure. Not every unsuccessful user action automatically creates a client error. User-feedback/help tickets, HTTP and auth failures are separate sources and should be linked, not misrepresented.
- The app icon admin storage preview does not prove fixed /manifest.webmanifest or public static icon assets update. PWA/browser caches add another acceptance gate.
- Humanizer can improve the quality of authored prose, but is **not** an AI authorship concealment step or permission to generate duplicate thin SEO pages. Google recommends original, helpful, accurately credited content.
- Preserve immutable purchase/attendance records, profile privacy, and admin authorization, and never send automated outreach or geolocate specific players without user consent.

## Evidence notes

Research references:
- Shopify Live View IP location limitations: https://help.shopify.com/en/manual/reports-and-analytics/shopify-reports/live-view
- GA4 recommended sign_up/tutorial_begin/tutorial_complete vs ecommerce: https://developers.google.com/analytics/devguides/collection/ga4/reference/recommended-events
- Google helpful, reliable people-first articles: https://developers.google.com/search/docs/fundamentals/creating-helpful-content

Release evidence needs **six separate columns** in Phase D: source unit tests, database/backend truth, connected MCP, deployed bundle, authorized browser (guest/staff/mobile), and provider/service delivery. A number shown in a screenshot cannot satisfy all six.

## Additional finding for N02 — production source mismatch
- **Confirmed** 9 Nov production aggregate: 196 `onboarding_step_viewed` events and 16 `onboarding_completed` events in 30d, while the screenshot displayed 0 in a materially overlapping date window.
- **Root cause**: authenticated browser SELECT RLS on `analytics_events` is `user_id=auth.uid()`; the admin dashboard was reading it with the browser Supabase credential. The query can return a successful empty dataset even when other users created events.
- **Local code correction**: admin-only server read + exact paging + limited event props, 60s refresh, explicit failure/retry, no fake events or broad RLS grants. 5 focused structural regression tests passed. **Phase D staff/browser proof remains open**.

## 9 November — two additional Sessions annotations (35 total; original 33 preserved)

| ID | New owner annotation | Source and PostgreSQL evidence | Acceptance | Status |
|---|---|---|---|---|
| S01 (34) | My Sessions tab throws `Could not load hosted sessions. Please retry.` | `sessions-mine.functions.ts` queried `sessions.*` even though PostgreSQL authenticated role has NO SELECT on `qr_token`, `payment_qr_url`, `geofence_m`, `recap_text`, `series_index`. Fixed with explicit allow-listed `SESSION_LIST_COLUMNS` in all four grouped queries and legacy list; preserved RLS and error handling | Signed-in host and joined-player My Sessions active/hosting/history; 320/375/473/536 mobile; failure/retry, private session isolation and query network SQL; no new 5xx | ✅ source correction and 22/22 focused tests; ◐ live authenticated QA/publish still open |
| S02 (35) | History cards should offer `Use again` to create a fresh session from past hosted settings | All own-hosted history visible regardless of joined-player membership history cap; host-only history card link and authenticated `getHostedSessionReuseTemplate` with id+host filter. New wizard copies sport/venue/format/capacity/fee/visibility. Verified payment QR is read only after host authorization and re-signed from private storage; default Keep same QR, optional Upload a different QR; reset date/time, recurrence, lineup, host slot, participants, payments/attendance; no auto-submit; Review reused setup fast path validates all steps | Owner signed-in history → prefilled wizard → new date required, empty lineup, no old payments, no duplication under retry; nonhost unauthorized; capacity/fee/gender validator | ✅ source behavior and 22/22 focused tests; ◐ live/new session creation untested |

**Crosscutting safeguards:** A source checkbox does not mean a live deployment. The code must pass TypeScript, pre-push guard, Lovable build and authenticated production browser QA before marking either fully accepted. This addition does not replace O01–O19 or N01–N14.

## 9 November — Phase D release and team-template refinement

- **Published source revision `c86c6ed19`**: protected GitHub main fast-forward, Lovable source and confirmed custom-domain `_tabs.sessions-C6BJPaeP.js` containing the new button. Production host mobile 473px read-only journey: 9 reusable cards, title prefilled, new dates empty, previous verified QR retained, alternative QR toggle and restore work; review disabled until new date; nonhost query denied; zero browser 5xx/JS/overflow. `qa-tools/036-my-sessions-live-readonly.mjs` and `036-reuse-flow-live-readonly.mjs` on Windows computer, no mutated rows. **Do not interpret read-only smoke as proof of successful new session creation.**
- **Follow-up local improvement**: copy only saved lineup team count, formation and team labels into the fresh wizard, keeping all player slots/IDs/captains/WhatsApp invites empty. Implemented owner-authorised `session_lineup_settings` projection and tested pure sanitization. Further production deployment and authenticated read-only lineup acceptance are separate.
- **Scope still open**: true original-user My Sessions error recovery for exact account; separate 320/375/536 checks; controlled disposable session create test; each of the 33 original annotations retains its own incomplete acceptance work. No PostgreSQL migration or live payment state changed in this repair.

## N02 additional verified source data — 9 November production and follow-up code

- Production SQL crosschecked `profiles`, `analytics_events`, `account_classifications`, and source `20261017091000_admin_aggregates_journey_audit.sql`. `observed_onboarding_users` measures `onboarding_completed` uniquely, NOT every browser step event. For the current `real` cohort of 30 accounts, 20 are onboarded; **all 20** had wizard-step events, while **14** had completion events (six-event-user difference). The prior “no event” hint misled admins.
- Scoped correction in `src/routes/admin.analytics.tsx`: distinguish completion event coverage from browser-step instrumentation and make gap diagnostics actionable. In `src/routes/onboarding.tsx`, call `flushAnalytics()` immediately after a real success event or already-onboarded resume; this reduces the normal 15-second batch delay but does **not** guarantee delivery/recover historical events. No fabricated events, account mutations or RLS grants. New source tests `036-onboarding-completion-coverage.test.ts` passed 4/4, full targeted 11/11.
- Staff read-only live QA baseline at 473px: 30 created, 10 still onboarding, 14 completion-event users, gap 6; no page errors. Longer 320/473 QA saw heading and cards within 5–9s with no horizontal overflow. Exact response timings merit performance work but were not a permanent loading failure. Full live copy verification after release is open.

## 9 November 10:54+ — additional Phase R3 evidence, 35 annotations remain distinct

**N01 / Join Funnel source parity** — 30d live admin at 320/473/768 renders 24 distinct (user,session) journeys. Independent read-only PostgreSQL reconstruction: 3 free / 21 paid, 22 roster/waitlist, 13 not started / 7 pending / 1 approved / 0 rejected / 0 attended; all live dashboard counts matched. No CSV export or paid-provider mutation executed.

**N02 / trusted completion semantics** — published version serves truthful Completion-event coverage (not all browser events); staff 320/375/473/536/768 checks passed. Real accounts in selected profile cohort 30 created / 20 onboarded / 10 pending; completion-event coverage 14 with gap six, while all 20 onboarded have step-view events. More durable receipt/acknowledgement of completion event still needed for prospective reliability.

**N04 / independent Users analytics tab** — staff mobile QA sometimes lost the entire Users tab when onboarding telemetry request failed. Source showed `if(err) return ...` and `if(!funnel) return...` before the shared tab area, a coupling bug independent of the Users Engagement API. Local patch keeps a controlled two-tab shell on error/loading with Users engagement self-contained and retry; 12/12 focused relevant source tests passed. NOT PUBLISHED YET, live negative fault test open.

**N09 / admin navigation** — 19 relevant admin surfaces at 473px loaded (no site 5xx/JS exceptions/viewport overflow); HTTP 200 and heading are route-level evidence only. Commerce/admin/SEO action outcomes and permission checks remain open. One Store overview had no h1, to be assessed for semantics.

**S02 / session reuse** — correct entry is `/sessions/new?reuse=<owner-session-id>`; `/admin?reuse=` simply opens admin. Session reuse links in history point to the correct route. Team label reuse is in the deployed bundle; a complete screen-level existing formation/team-name assertion remains NOT PROVEN. No session or payment was created during QA.

### Research audit — official sources independently checked

- TikTok Shop MY (seller academy, 27 August 2026): bulk listing requires a separate category-specific Seller Centre template, one category/template; exact rows and columns must not be added/removed; Product Media Centre provides reliable picture URLs. The current exporter is **NOT PROVEN accepted** without the authenticated seller-downloaded workbook and an authorized test upload. https://seller-my.tiktok.com/university/essay?knowledge_id=7753778887919361&lang=en
- Chrome for Developers (January 21, 2026): Chrome 144+ treats manifest icon URLs as unchanged if `icons` metadata remains the same, and updates require changing URL or metadata; app icon and name are security-sensitive and may require user review. Existing ILWIR static `?v=1780500000` URLs cannot prove a new branding upload updates installed icons. https://developer.chrome.com/blog/improvements-to-web-app-updates

### R4: live server SQL errors and scoped backend repair

- Staff client error groups under `/admin/analytics` prove missing SQL columns `user_sport_prefs.id` and `user_presence.id` during `admin-user-engagement`, not merely a noisy tab state. Production table constraints show `user_id` is PRIMARY KEY on each, so stable full pagination must order by `user_id`. Source change fixes both without relaxing permissions.
- `/admin/sessions` roster error says `session_participants.payment_status` does not exist. Existing UI only needs participant roster and `paidCount` to warn that cancelling is a refund event; canonical `participant_payments.status` rows `approved` and `refund_requested` signal money exposure. The backend now pages approved/refund-requested payments in exact stable order on `id`, counts distinct users conservatively, and refuses partial reads. Not tested as a production paid/refund operation and no customer records changed.
- New `src/test/036-admin-engagement-roster-sql-contract.test.ts` 4/4 PASS; combined 21/21 focused+session-core PASS. These are source tests; release/live acceptance still outstanding.

### R5: Storefront mobile price parity, no checkout writes

- Read-only 320px and 768px production QA of Obsidian Energy: public catalog kit Signal Jersey MYR35.00, Match Kit MYR75.00, Complete Player System MYR110.00; selected kit sticky metadata matched all three at both widths. Zero browser page errors, site HTTP5xx or document overflow; catalog authority displayed and no cart/checkout submitted. **Does not prove** membership/XP/promo stacking, order receipts or international shipping (O01/O02 overall remain partial).
- Lovable GitHub sync guard: commit `8dfe52b43` exists in GitHub main, but Lovable source still reports `dd5d8cbf5`. Current official Lovable documentation `https://docs.lovable.dev/integrations/github` describes missed GitHub push notifications, fixed by a new push to the synced branch (even empty commit). A scoped docs/evidence checkpoint commit will retrigger sync while preserving source and guarded workflow. **Do not deploy stale source**; confirm new SHA first.

### R6 — Offers O12 source and production audit

- Authorized admin at `/admin/store/offers` displayed GWP/tiers/banner/promo-code controls at widths 320,375,536,768; zero JS/5xx/overflow and no writes. The source empty-state gate had incorrectly hidden the GWP, tiers, banner *creation* forms when there were no rows; repaired to retain controls and show first-run explanation. Production currently has GWP=1, volume tiers=2, promo banner=1; zero-offer live fixture remains NOT PROVEN.
- Existing promo/quote/checkout regression: 160/160 focused tests now pass. Two older tests pinned obsolete strings: hardcoded `client.rpc("finalize_commerce_quote"` vs version-aware `finalize_personalized_commerce_quote` / base finalizer, and removed `funnel-no-orders` data-test marker vs shared `StoreAdminSurfaceState`. Updated assertions to current intended contracts; no money calculation changed, no real checkout.
- Official Shopify discount-combination documentation is *comparative guidance*, not the ILWIR stack definition: https://help.shopify.com/en/manual/discounts/discount-combinations. ILWIR's own server quote and active policy remain authoritative. Actual guest/member/XP/promo combinations still require sandbox provider and saved order evidence.
- Released backend admin SQL fix (after `a2d9ca210`) validated on custom domain: Users/engagement screens 375/473/768, staff roster 5/5 and paid-positive roster 1/1, no exceptions and no post-release SQL missing-column occurrences in the selected time window. Do not infer zero future errors.

### R7 — compiled Offers first-run release and postpublish evidence

- Published Offers asset changed from `admin.store.offers-D-8l85D8.js` to `admin.store.offers-CHNA3x94.js`; exact new first-run copy was present in the served route chunk. GitHub/Lovable source matched `66892d780`; Lovable edit import reached completed before new publication was verified. Browser: authorized admin widths 320/375/536/768 all authoring sections, zero JS/5xx/overflow; unauthenticated guest redirected `/admin/login`. Guest full smoke `27/27`, 40/40 basic domain probes <5 s each, no writes. This is product-surface release acceptance only, NOT proof of a genuinely empty production shop or campaign actions.
- Commerce source/DB observation: GWP configured=1 active=0; tiers configured=2 active=1; banner configured=1 active=0; discount codes configured=5 currently redeemable=4 (point-in-time, no changes made). Active 10% qty3 tier targets Obsidian Energy; two read-only qty3 Match Kit PDP journeys showed MYR225 catalog total and `data-price-source=catalog`. No validated quote, order or discount was observed; personalization guard or eligibility may explain this. Open source/quote/cart/checkout acceptance rather than inferring an incorrect charge.
- After publishing, `client_error_occurrences` last-30-minute query found no new occurrences. Existing 35 annotations remain distinct, and no provider, icon, SEO, customer messaging or personal-location acceptance is implied.

### R8 — Volume-tier investigation concluded for configured PDP (cart/payment still open)

- A user-controlled printing choice is mandatory on Obsidian Energy before `useCommerceQuote` enables; the product's published input schema has three fields (printing mode, conditionally printed name and number) and default unconfigured form. The prior qty3 MYR225 `catalog` result was a pre-quote state, not a failed or overcharged discount.
- After choosing **Standard** printing, read-only guest 473px **Match Kit qty3** showed `server_quote`, MYR67.50/unit and MYR202.50 merchandise total, marked Volume discount (MYR225.00 regular, 10% off). Authenticated staff role showed `server_quote`, MYR60.75/unit and MYR182.25 merchandise total, marked Member discount; source `commerce-quote.ts` applies volume product discount first and best eligible order-level benefit on remaining subtotal. No JS errors, 5xx or cart/payment writes. These are live UI+server quote proofs, not checkout/provider receipts.
- New 2-case pure engine fixture `036-volume-tier-order-benefit.test.ts` reproduced MYR202.50 guest and MYR182.25 elite, passing with new Offers first-run tests 4/4 combined. The cart, order quote hash and gateway callback acceptance remains BLOCKED/NOT PROVEN pending authorized sandbox E2E.

### R9 — Store Health source/HTTP security evidence (no schema write)

- Connected read-only production SQL: `products`, `product_variants`, `product_images`, `product_packages` have effective SELECT=false both anon and authenticated, zero available columns under each role; `store_public_*` views SELECT=true and correct public columns. Tracked forward-only migration `20261109033000_revoke_raw_catalog_column_reads.sql` exists in Git commit `6c0d7f917`. Direct anonymous REST with public key: four public views HTTP206 with exact counts (6,35,9,3), four raw tables HTTP401. SQL permission metadata + HTTP external use two independent evidence classes, so C036-09 closed; full B036-16 checkout/webhook/provider remains open.
- Authenticated live `/admin/store/health`: zero failed checks, three appropriately Unknown (webhook signature evidence, webhook deliveries, messaging), sandbox mode; zero browser exceptions, site5xx or 375px overflow. This does not prove webhook success or payment settlement.
- Source bug: `probePublicCatalogue` treats 206 as pass but reports only HTTP206 without count; missing `content-range` was indistinguishable from a genuine empty shop. Now display counts on 200/206, fail indeterminate totals honestly, and show raw HTTP206 with rows as private table READABLE. 3 additional positive/negative tests; focused suite 18/18 PASS. Not yet published until separate git/Lovable/custom-domain evidence.

**Skills actually consulted for R9**:
| Skill | Invoked how | What changed |
| --- | --- | --- |
| ILWIR QA | Read `skills-source/ilwir-qa/SKILL.md` | Kept positive public-view control, negative raw leak and role/browser evidence separate |
| ILWIR Release Convergence | Read `skills-source/ilwir-release-convergence/SKILL.md` | Preserved independent DB, REST, code, provider and deployment claims |
| SpecKit `spec-implement` & `spec-converge` | Loaded `.claude/skills/spec-implement/SKILL.md` and `spec-converge/SKILL.md`; ran `check-prerequisites.ps1` with scoped `SPECIFY_FEATURE_DIRECTORY=specs/036-storefront-admin-confidence` | Found 24/36 unchecked reviewer-quality criteria, so full implementation/convergence remains gated; did not fabricate full skill completion or silently change global active Spec033 |
