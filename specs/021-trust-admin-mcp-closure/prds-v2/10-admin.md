# PRD 10 — Admin (BRD + PRD)
Version 2.0 · 2026-10-17 · Status: partial · Owning specs: 004, 005, 006, 007, 009, 012, 016, 018, 020, 021 · Owner gates: ADM-G1–G8
Live baseline: e9d1a328 (recorded by brief; current runtime unverified) · Supersedes: older Admin draft only after re-verification below.
Evidence root: D:/app/ilwirsports2/_codex_work/phase-c-0929/. No application, migration, role, production data or git edits occur in this analyst task.

## 0. TL;DR (5 lines max)
- Make super_admin inherit admin everywhere while store_manager/moderator/tournament_manager remain scoped.
- Replace capped aggregate calculations with exact server totals and pageable lists; honest KPI auth/error/empty states are mandatory.
- Extend the existing partial multi-source activity view into a complete authorized journey; do not claim no merged view exists.
- Journey uses a global deterministic source-aware cursor across all sources, not a top-N slice or fixed per-source lifetime cap.
- Preserve current policy, current privacy grants and existing working recipient dedupe; one durable audit per actual changed mutation, none new for no-op/retry.

## 1. Business context (BRD)
### 1.1 Problem statement
- Owner ORL G1 says admin “feels like dead tabs”; G2/G3/G4 request actual user activity, repeated geographic-dashboard verification and Spec Kit discipline.
- R1:485–529 records role lockout, sampled KPIs, incomplete journey and historic signed-in QA blockers.
- Incorrect totals and silent access failures affect support decisions even when the underlying records are intact.
- There is no measured operator population, support handling baseline or financial impact in this task; all remain UNVERIFIED.
### 1.2 Business objectives
- Proposed authority objective: 100% admin-only operations permit admin-only and super_admin-only actors equivalently while denying scoped non-admin actors.
- Proposed truth objective: zero displayed totals derived from capped samples; every pageable list exposes exact filter-matching total and reachable older records.
- Proposed support objective: authorized operator locates the latest five cross-source actions in <30s during a controlled acceptance task, without private contact fields.
### 1.3 Why now / unlock / cost of not doing
- 021 admits canonical admin authority, recipients, exact counts/paging, KPI states and merged journey.
- Repeating the whole historical admin audit without reconciling source would rebuild existing functionality and misstate progress.
- A sample presented as a total makes growth appear flat and operational work disappear after the cap is reached.
### 1.4 Constraints
- Constitution I/IV/XV: current source, applied SQL, published browser and external delivery remain independent proof: .specify/memory/constitution.md:35–48,85–96,257–273.
- Constitution III/V: RLS/column grants remain the boundary, permission-filtered emptiness is not genuine absence: constitution.md:65–116.
- Constitution VI/VIII/XIII: owner gates, owning-record authority and sensitive action reason/identity/audit: constitution.md:118–151,227–244.
- Constitution XIV: every view explains status, next action, what is received and why unavailable: constitution.md:246–255.
- Preserve privacy/minimization and scoped staff powers; a staff-visible shell does not grant admin-only server access.

## 2. Users & jobs-to-be-done
| Persona | JTBD | Pains | Trust needs |
|---|---|---|---|
| Founder super_admin | Operate all admin-authorized functions | Literal admin checks deny top role | Equal admin authority across SQL/TS/UI/server |
| Admin support operator | Reconstruct one user's actual journey | Records spread across tabs and capped feeds | Global complete ordering, source links and audit |
| Store manager | Fulfil/refund within approved scope | Shell visibility mistaken for admin permission | Scoped catalogue/order access without private platform analytics |
| Moderator/tournament manager | Perform own domain operations | Overbroad shared staff checks | Correct owning-record permission, no full admin escalation |
| Independent QA/auditor | Prove real totals and denied-side safety | Green tests mask runtime RLS/caps | Exact-SHA/actor/schema evidence and explicit blockers |

## 3. Current state
| Observation | Source evidence | Disposition |
|---|---|---|
| Admin shell waits for browser session then staff check | src/routes/admin.tsx:49–94 | Source verified; shell is not admin-only server authorization |
| Existing canonical server helper expands admin to super_admin | src/lib/staff-guard.server.ts:55–70 | Source verified; reuse rather than invent another helper |
| UI hook checks literal allowed role membership | src/lib/use-is-admin.ts:18–40 | Source gap for super_admin-only actor verified |
| Truth helper rejects roles lacking literal admin | src/lib/admin-truth.functions.ts:22–44 | Source gap verified; live actor roles unverified |
| Original SQL has_role exact matches requested role | supabase/migrations/20260510100008_38c3c6cc-1060-4223-9939-275b12961428.sql:44–51 | Migration text verified; live function body requires owner readback |
| Canonical notifyAdmins already includes/dedupes both roles | src/lib/notify-admins.server.ts:31–40 | Preserve working source; do not report all recipients broken |
| Separate refund-reversal alert still selects literal admin | src/lib/admin.functions.ts:3761–3777 | Remaining fan-out gap verified |
| Mission Control has actual counts plus sampled GMV | src/lib/admin.functions.ts:2993–3043 | Not every KPI is sampled; targeted aggregate repair required |
| Orders list caps at 200 without paging input | src/lib/admin.functions.ts:2318–2334 | Source verified; current row count unverified |
| Engagement profiles cap at 2000 | src/lib/admin-user-engagement.functions.ts:36–56 | Source verified; downstream fan-out errors also need explicit handling |
| Accounts truth caps profiles at 5000/events at 10000 | src/lib/admin-truth.functions.ts:117–158 | Source verified; sample sizes are not exact business totals |
| MCP store overview refuses truncated orders but still uses sample | src/lib/mcp/tools/admin-store-overview.ts:63–90 | Partial safety exists; exact aggregate still needed |
| Existing Activity already merges several operational sources | src/lib/admin-player-command.functions.ts:35–49,74–129,319–326 | R1 “no merged journey” too broad; current partial merge source verified |
| Activity UI displays latest 200 with warning | src/components/admin/PlayerCommandSheetTabs.tsx:49–54,98–108 | Honest partial warning exists, no older cursor path in this view |
| Recent user dashboard feed is analytics-only | src/lib/admin-user-activity.functions.ts:73–94 | Preserve; not a complete journey |
| KPI fallback can yield no cards | src/routes/admin.index.tsx:127–135,156–217,242–249 | Need explicit lapsed/failed/empty distinction |
| Operational registry already holds provenance/states | src/lib/admin-operations-registry.ts:1–15,80–118 | Extend canonical registry, no second admin inventory backend |
- Negative controls: Grep getUserJourney/user_journey/mergedJourney/journeyCursor in src/lib and getPlayerJourney/userJourney/journey_cursor/global_cursor/source_cursor in src found no full-journey cursor seam.
- This does not claim all activity merging is absent: getPlayerActivity is the inspected capped partial implementation.
- R1 F-001 later render pass and F-002 slowness are historical; this task did not run signed-in admin browser checks.

## 4. Competitive & best-practice benchmark
Legend: documented/source present, partial/unverified, unknown; no fabricated competitor scores.
| Product or reference | Verified benchmark | ILWIR comparison | Adopt / avoid |
|---|---|---|---|
| Shopify fulfillment API [1] | Supported actions depend on current record state | partial: existing order actions/state seams | Action availability must reflect authority and owning state |
| WooCommerce order documentation [5] | Payment/processing/completed differ; manual Refunded status need not mean funds returned | partial: financial status and provider evidence distinct | Do not treat local label as provider settlement/refund proof |
| Medusa Admin products [6] | Product/variant/collection organization with search/filter/sort | present source navigation; runtime usability unverified | Clear entity-oriented navigation and current filter context |
| Supabase authorization [2] | Grants/RLS/service-role distinctions | partial canonical helper plus literal copies | Server authority before elevation; no widened privacy policy to repair views |
| MCP tools [3] | Schemas/access controls/confirmation; annotations untrusted | partial connected admin tools | Preview isn't permission; tool telemetry isn't changed-operation success |
| Baymard checkout [4] | Errors and hidden costs are documented trust friction | admin affects buyer money truth | State financial outcomes and uncertainty clearly, no invented revenue uplift |
| Stripe subscriptions [8] | Payment/invoice/subscription/entitlement and cancellation have distinct states | partial: membership support reads multiple records | Retain independent billing evidence and avoid equating local active status with every invoice paid |
- Four commerce product benchmarks are Shopify, WooCommerce, Medusa and Stripe; Supabase/MCP/Baymard add three practices, not claimed identical competitors.
- This research does not prove admin geography rendering or any vendor's exact counter implementation.
- Anti-patterns: fake KPI zero, closed-source sample totals, a broad staff shell treated as authorization, arbitrary props/contact data in a journey.

## 5. Scope
### 5.1 In scope: 021
- SQL admin inheritance without signature/security/search_path/grant drift; canonical TypeScript helper use and scoped staff isolation.
- Admin recipient parity/deduplication where missing; retain working notifyAdmins implementation.
- Exact server aggregates, explicit paging/counts, KPI auth-expired/error/empty/loaded/offline states.
- Complete admin-only source-labeled user journey with safe field projection, read audit and global cursor.
- Shared neutral location labeling and per-request locale regression within admitted trust slice.
### 5.2 Next: proposed 025-admin-operations-quality
- Broad per-tab guide/redesign, navigation cleanup, richer support workflow and geographic-dashboard product acceptance beyond existing role/count fixes.
- This proposed future label is not an approved spec or permission to implement every inventoried route.
### 5.3 Non-goals
- New surveillance/contact directory, private chat content in journey, raw provider payload exposure, automated sanctions or role escalation.
- Deleting orphans/test users, paid-order history cleanup, mass messaging, production key rotation or changing payment/refund policy.
### 5.4 Parking lot
- Historical event reconstruction where source has only mutable snapshots requires a separate event/audit design, never fabricated timestamps.
- Map visualization changes are explicitly not designed/generated here; geographic-tab behavior beyond non-map role/count/state fixes requires separate acceptance and applicable compliance review.

## 6. Key features
- One authority: all admin-only TypeScript checks use one canonical capability meaning {admin,super_admin}; role unions remain explicit for scoped endpoints.
- SQL parity: has_role(uid,'admin') accepts either admin role while other requested-role semantics remain unchanged.
- Exact metrics: aggregate over eligible filtered records on server, independent of current list page; label source/timezone/payment-mode/exclusion definitions.
- Complete lists: visible “Showing X–Y of Z”, stable order and reachable continuation; count failure does not fall back to page length.
- Honest dashboard: auth lapse names sign-in recovery, genuine zero says no data yet, one failed KPI is unknown rather than a green zero.
- Full journey: extend/reuse safe operational adapters but include orders, memberships, onboarding and analytics under admin-only authority, no contact/private content.
- Stable traversal: global ordering over normalized event identities supports source-aware cursor to oldest retained eligible event without lifetime caps.
- Traceable operations: read-access audit for sensitive journey is distinct from mutation-success audit; actual changed mutations have one durable result, retries/no-ops none new.

## 7. User flows
### Flow A: admin authority and dashboard
1. Open intended admin route; session restore completes, current roles resolve and exact endpoint policy is enforced.
2. Admin or super_admin reads Mission Control; KPI data states and freshness appear, with direct links to owning records.
3. Alternate: scoped staff sees only permitted domain operations; full admin server reads remain forbidden.
4. Failure: session expires/refetch fails; show sign-in/retry, do not erase values into false zero or silently downgrade authority.
### Flow B: exact list and detail
1. Select filter/date/payment-mode/account-classification scope and see exact server count plus first page.
2. Open record, perform only currently authorized existing action, then return with filters/position intact.
3. Continue pages until server reports exhaustion; no silent API default limit or duplicate/missing tie rows.
4. Failure: total/read mismatch or source failure yields explicit error/partial status and recovery; not an apparently complete sample.
### Flow C: user's global journey
1. From /admin/users open target sheet and Journey; server reauthorizes admin-only, records access and creates traversal context.
2. Return normalized source events newest-first with owning link and actual event provenance, excluding phone/email/DOB/private message content.
3. Request Older using global source-aware cursor; all sources are considered on every continuation without fixed lifetime caps.
4. Alternate: deleted/suspended target retains allowed history and explicit status; missing source timestamps display snapshot/unknown, not fictional historical transitions.
5. Failure: source unavailable returns source-specific incomplete/error, does not advance cursor past possibly missing events; role lapse denies without data.

## 8. Screen-by-screen UX spec
- Normative for EVERY inventoried route below: 375px title/purpose → authority/status → filters → cards/internally scrolling table → one primary action; ≥1024px sidebar plus list/detail.
- Normative six states per route: loading reserves actual content; authorized empty names entity/next allowed action; error names failed read + Retry; restricted/lapsed explains access/sign-in; success shows source/freshness; offline marks stale read-only and disables mutations.
- Normative i18n/a11y per route: seven locales en/ms/id/tr/fr/ar/ur; SSR request direction where SSR applies, logical spacing and LTR-isolated references; 44px targets, visible-text labels, AA themes, focus restoration and reduced motion.
- Route inventory is verified declaration/navigation evidence, not a claim each implementation currently meets the proposed screen contract.
### /admin and Mission Control — src/routes/admin.tsx:49–94; src/routes/admin.index.tsx:40–48,127–249
- Entry: admin login or sidebar; purpose: operational truth; primary Open highest-priority work; secondary refresh KPIs, source drilldown and domain navigation.
- 375px: purpose/account-role status, KPI states, urgent work, recent user/admin feeds; desktop: KPI grid with domain/work panels.
- Components: AdminSurfaceGuide, ThirdPartyVisibilityCard, existing KPI cards and user/admin feed seams.
- Loading: real skeleton; empty: “No data yet” only after authorized successful read; error: card-specific unknown/retry; restricted: “Session expired — sign in again”.
- Success: exact definitions and refreshed time; offline: last-known badge; never empty cards[] with no explanation after auth fallback.
- Trust/copy: “Today (MYT)” rather than asserting user's city is Kuala Lumpur; no sampled GMV masquerading as total.
### /admin/users and all contextual sheets — src/routes/admin.users.tsx:69–90,101–130
- Entry: People or user link; primary Open selected user / selected sheet action; secondary filters, tabs, classification and authorized support actions.
- 375px: purpose/scope, filters, cards, full-height sheet; desktop: table + side sheet; table scrolls internally, filters round-trip URL.
- Existing components: PlayerCommandSheetTabs, PccLifecycleTab, UsersAnalytics, LivePlayerPulse, GrowthAtlas; geographic view remains existing, not newly specified visualization.
- Loading: directory/sheet skeleton; empty: authorized filtered zero with Clear filters; error: retry selected read; restricted: correct endpoint role, not silent empty sheet.
- Success: actual names/role/status and exact total; offline: stale read-only; returning from detail preserves user/tab/filter context.
- Trust/copy: orphans remain distinct from Test/Internal and are not deleted or relabeled; includeInternalTest is an explicit visible scope change.
### Journey tab on /admin/users — existing seam src/components/admin/PlayerCommandSheetTabs.tsx:49–121
- Purpose: complete chronology; primary Load older events; secondary source filters, owning links and close sheet; proposed Journey tab is not falsely claimed shipped.
- 375px: target/status, source health, filter context, vertical timeline, Older action; desktop: source legend beside chronology.
- Loading: timeline skeleton without “no events” flash; empty: “No retained events in this scope”; error: specific unavailable source and Retry; restricted: admin-only/lapsed denial.
- Success: stable event identity/time/source/kind and cursor continuation; offline: stale read label, no implicit new audited fetch or unsafe cached contact fields.
- Trust/copy: “Snapshot observed” where only mutable state exists; never “Left at joined_at” or “onboarded at updated_at” without true event provenance.
- Accessibility: ordered list and source labels announced; load older retains current focus/anchor; screen reader receives loaded-row count, not a whole repeated timeline.
### /admin/analytics — src/routes/admin.analytics.tsx:151
- Entry: Overview; purpose: exact source-based metrics; primary Apply period/scope; secondary drilldown/export after authority.
- 375px: scope, source/freshness, metric cards then charts/tables; desktop: multi-panel view with same definitions.
- Six states apply per metric/source; missing aggregate is unknown, zero only after successful authorized query; offline prohibits export as fresh.
- Trust/i18n/a11y: explicit business day/timezone/payment-mode/account exclusions, chart text alternatives and no fake trend data.
### /admin/orders, Store and memberships cross-area routes
- /admin/orders and /admin/orders/$id/slip source route declarations are documented in PRD 08; /admin/memberships and /admin/store/boosts in PRD 09.
- Primary actions stay their domain-specific actions; Admin adds exact filtered counts, stable continuation, canonical authority and honest KPI states.
- Six states, 375px/desktop, seven locales/RTL and accessibility contracts apply independently to every cross-area route.
- Product deletion, signed-upload creation, refunds and grants remain side effects requiring their own confirmation/gates; a dashboard preview never authorizes them.
### /admin/login, /admin/forgot-password, /admin/reset-password
- Files: src/routes/admin.login.tsx:15–31; src/routes/admin.forgot-password.tsx:10; src/routes/admin.reset-password.tsx:10.
- Entry: explicit sign-in or auth lapse; primary Sign in / Send recovery / Set password respectively; secondary safe Back/retry and allowed recovery navigation.
- 375px: heading, state, labeled required fields, primary action, recovery; desktop: bounded form, never unnecessary admin sidebar.
- Loading: bounded restore/submit; empty: ready form; error: plain retry-safe message; restricted: wrong/nonstaff account denial; success: verified role then safe admin return.
- Offline: no queued credential submission; trust/i18n/a11y: safe redirect allowlist, generic account recovery, no secrets in logs or rendered errors; public auth routes remain unguarded by shell.
### Complete remaining non-Store admin route inventory and required primary action
| Route | File:line | Purpose / primary action / trust cue |
|---|---|---|
| /admin/roles | src/routes/admin.roles.tsx:29 | Review roles / inspect actor assignment / no automatic self-elevation |
| /admin/audit-log | src/routes/admin.audit-log.tsx:9 | Mutation audit / open event / immutable correlated before-after |
| /admin/audit | src/routes/admin.audit.tsx:11 | Operations audit / inspect finding / real source not placeholder |
| /admin/operations-coverage | src/routes/admin.operations-coverage.tsx:22 | Registry coverage / inspect route / needs_live_proof remains visible |
| /admin/authorization-outcomes | src/routes/admin.authorization-outcomes.tsx:9 | Access outcomes / inspect denial / never grant permission from telemetry |
| /admin/permission-denied-analytics | src/routes/admin.permission-denied-analytics.tsx:9 | Denial telemetry / apply filter / separate errors from forbidden |
| /admin/permissions-test | src/routes/admin.permissions-test.tsx:7 | Permission diagnostics / run approved read probe / no privilege mutation |
| /admin/users?tab=directory | src/routes/admin.users.tsx:108–130 | Player directory / open user / exact eligible total |
| /admin/users?sheet=overview | src/routes/admin.users.tsx:111–115 | Contextual sheet / inspect selected user / no sheet without valid target |
| /admin/reports | src/routes/admin.reports.tsx:28 | Safety cases / open selected report / minimize private content |
| /admin/support | src/routes/admin.support.tsx:12 | Support queue / open thread / human display names |
| /admin/support/$threadId | src/routes/admin.support_.$threadId.tsx:4 | Thread detail / perform explicitly authorized response / no inferred send |
| /admin/organizers | src/routes/admin.organizers.tsx:20 | Organizer applications / inspect application / owning-record authority |
| /admin/clubs | src/routes/admin.clubs.tsx:9 | Club operations / inspect club / deletion stays owner-gated |
| /admin/leagues | src/routes/admin.leagues.tsx:3 | League shell / open league / scoped competition authority |
| /admin/leagues/ | src/routes/admin.leagues.index.tsx:17 | League list / select league / no sample-only total |
| /admin/leagues/$leagueId | src/routes/admin.leagues.$leagueId.tsx:33 | League detail / inspect current operation / audited sensitive changes |
| /admin/competitions | src/routes/admin.competitions.tsx:12 | Competition hub / open selected record / state-aware operations |
| /admin/competitions/new | src/routes/admin.competitions.new.tsx:54 | Competition setup / preview valid draft / no implicit publish |
| /admin/competitions-queue | src/routes/admin.competitions-queue.tsx:26 | Approval queue / review selected item / reason/actor before action |
| /admin/flex-disputes/ | src/routes/admin.flex-disputes.index.tsx:13 | Flex disputes / open case / no unapproved result change |
| /admin/flex-disputes/$matchId | src/routes/admin.flex-disputes.$matchId.tsx:23 | Match dispute / inspect evidence / confirmed authority and audit |
| /admin/attendance-anomalies | src/routes/admin.attendance-anomalies.tsx:12 | Attendance anomalies / inspect record / avoid fabricated no-show facts |
| /admin/mvp | src/routes/admin.mvp.tsx:9 | MVP audit / inspect award / verified sporting provenance |
| /admin/xp-audit | src/routes/admin.xp-audit.tsx:17 | XP history / apply filter / exact aggregate, locked engine |
| /admin/payments | src/routes/admin.payments.tsx:18 | Payment operations / inspect transaction / provider versus local truth |
| /admin/payments-health | src/routes/admin.payments-health.tsx:15 | Payment diagnostics / run approved check / sandbox/live explicit |
| /admin/payouts | src/routes/admin.payouts.tsx:39 | Payout inspection / open selected batch / no unapproved transfer |
| /admin/shipping | src/routes/admin.shipping.tsx:9 | Delivery configuration / preview approved edit / immutable order snapshots |
| /admin/qr | src/routes/admin.qr.tsx:13 | Existing payment QR settings / inspect configuration / no invented recurring rail |
| /admin/webhook-logs | src/routes/admin.webhook-logs.tsx:10 | Provider deliveries / inspect event / no raw secret payload |
| /admin/sandbox-checklist | src/routes/admin.sandbox-checklist.tsx:33 | Sandbox readiness / inspect unmet gate / simulator explicitly labeled |
| /admin/notifications | src/routes/admin.notifications.tsx:24 | Notification hub / open approved campaign / no bypass of campaign policy |
| /admin/notifications/campaigns | src/routes/admin.notifications.campaigns.tsx:32 | Campaign list / open draft / exact scoped total |
| /admin/notifications/campaigns/$campaignId | src/routes/admin.notifications.campaigns.$campaignId.tsx:16 | Campaign detail / preview audience / send requires separate confirmation |
| /admin/notifications/campaigns/status | src/routes/admin.notifications.campaigns.status.tsx:14 | Campaign outcomes / inspect run / queued ≠ received |
| /admin/notifications/audit | src/routes/admin.notifications.audit.tsx:10 | Delivery audit / inspect event / independent recipient outcomes |
| /admin/notifications/monitoring | src/routes/admin.notifications.monitoring.tsx:20 | Notification health / inspect failure / no fake zero backlog |
| /admin/notifications/deep-link-tester | src/routes/admin.notifications.deep-link-tester.tsx:22 | Link diagnostic / test approved route / no message sent by link preview |
| /admin/notifications/sw-failures | src/routes/admin.notifications.sw-failures.tsx:15 | Service-worker failures / inspect record / preserve real error |
| /admin/push-diagnostics | src/routes/admin.push-diagnostics.tsx:46 | Push diagnostics / inspect configured state / delivery requires real device proof |
| /admin/session-edit-emails | src/routes/admin.session-edit-emails.tsx:10 | Session email operations / inspect job / no mass send from read |
| /admin/announcements | src/routes/admin.announcements.tsx:26 | Public messages / preview draft / publish/send owner confirmation |
| /admin/funnel | src/routes/admin.funnel.tsx:23 | Join funnel / apply period / telemetry not account truth |
| /admin/installs | src/routes/admin.installs.tsx:6 | Install telemetry / apply scope / exact count and unknown failures |
| /admin/invite-analytics | src/routes/admin.invite-analytics.tsx:6 | Invite reporting / inspect referral scope / no fabricated conversion |
| /admin/invite-tokens | src/routes/admin.invite-tokens.tsx:16 | Invite access / inspect token metadata / redact raw capability |
| /admin/invite/$token | src/routes/admin.invite.$token.tsx:10 | Invite redemption / confirm permitted join / token possession not full admin |
| /admin/features | src/routes/admin.features.tsx:26 | Feature control / preview approved setting / no accidental first-paint advertisement |
| /admin/perf | src/routes/admin.perf.tsx:20 | Performance telemetry / inspect route cohort / real p75 with sample size |
| /admin/pwa | src/routes/admin.pwa.tsx:19 | PWA diagnostics / inspect state / source worker versus deployed state |
| /admin/diagnostics | src/routes/admin.diagnostics.tsx:15 | Platform diagnostics / run authorized read / redact credentials |
| /admin/debug | src/routes/admin.debug.tsx:11 | Debug read / inspect authorized evidence / no production repair shortcut |
| /admin/security-findings | src/routes/admin.security-findings.tsx:61 | Security findings / inspect documented issue / ignored status needs reason |
| /admin/dm-security | src/routes/admin.dm-security.tsx:17 | Messaging security diagnostics / inspect policy result / no private chat body |
| /admin/errors | src/routes/admin.errors.tsx:27 | Runtime failures / open error / sanitized real stack/context |
| /admin/personal-motivation-errors | src/routes/admin.personal-motivation-errors.tsx:8 | Motivation feature errors / inspect failure / no inferred faith behavior |
| /admin/ai-calls | src/routes/admin.ai-calls.tsx:60 | AI operations telemetry / inspect request metadata / no prompt secrets |
| /admin/auth-emails | src/routes/admin.auth-emails.tsx:5 | Auth email jobs / inspect delivery / dispatch ≠ inbox |
| /admin/auth-email-diagnostics | src/routes/admin.auth-email-diagnostics.tsx:9 | Auth delivery diagnostic / inspect source / no password/token exposure |
| /admin/email-health | src/routes/admin.email-health.tsx:17 | Mail health / inspect provider status / DNS alone not delivery proof |
| /admin/email-domains | src/routes/admin.email-domains.tsx:8 | Sender configuration / inspect domain / no secret material |
| /admin/entity-backfill | src/routes/admin.entity-backfill.tsx:48 | Existing backfill diagnostic / preview only / actual backfill owner-approved |
| /admin/branding | src/routes/admin.branding.tsx:10 | Brand configuration / preview asset / licensed modest imagery |
| /admin/splash | src/routes/admin.splash.tsx:12 | Splash content / preview change / no implicit deploy |
| /admin/sponsors | src/routes/admin.sponsors.tsx:55 | Sponsor operations / inspect placement / truthful sponsored labels |
| /admin/play-page-audit | src/routes/admin.play-page-audit.tsx:6 | Public trust audit / inspect source / no fake counters |
| /admin/articles | src/routes/admin.articles.tsx:17 | Article list / open draft / no invented article metrics |
| /admin/articles/$id | src/routes/admin.articles.$id.tsx:18 | Article editing / preview reviewed copy / publication owner-gated |
| /admin/article-clusters | src/routes/admin.article-clusters.tsx:18 | Content organization / inspect cluster / real linked content |
| /admin/seo-findings | src/routes/admin.seo-findings.tsx:75 | SEO findings / inspect evidence / no source-only live claim |
| /admin/seo-audit | src/routes/admin.seo-audit.tsx:7 | SEO audit / run approved read / nonsense-path negative control |
| /admin/seo-scan | src/routes/admin.seo-scan.tsx:27 | Crawl diagnostics / inspect run / exact deployed identity |
| /admin/seo-dispatch | src/routes/admin.seo-dispatch.tsx:18 | Content dispatch / preview proposal / no unauthorized agent execution |
| /admin/seo-hub-qa | src/routes/admin.seo-hub-qa.tsx:37 | Hub checks / inspect route / provenance-aware pass/fail |
| /admin/seo-insights | src/routes/admin.seo-insights.tsx:292 | SEO trends / apply scope / baseline not fabricated |
| /admin/import-audit | src/routes/admin.import-audit.tsx:15 | Import trace / open import / source content untrusted |
| /admin/import-verify | src/routes/admin.import-verify.tsx:6 | Import validation / inspect result / do not rebuild importer |
| /admin/wishlist-alerts-preview | src/routes/admin.wishlist-alerts-preview.tsx:16 | Alert preview / inspect audience/copy / no send side effect |
| /admin/venues | src/routes/admin.venues.tsx:24 | Existing venue records / inspect selected record / no invented address or venue claim |
| /admin/venue-signals | src/routes/admin.venue-signals.tsx:39 | Existing venue signals / inspect evidence / new visualization deferred |
| /admin/venue-coverage | src/routes/admin.venue-coverage.tsx:38 | Existing coverage diagnostics / inspect source / no fabricated geographic completeness |
| /admin/venue-coverage-reports | src/routes/admin.venue-coverage-reports.tsx:34 | Existing coverage reports / inspect report / new location service out of scope |
| /admin/mosque-metrics | src/routes/admin.mosque-metrics.tsx:10 | Existing aggregate diagnostics / inspect source / no worship inference or fabricated claims |
| /admin/prayer-tz-debug | src/routes/admin.prayer-tz-debug.tsx:24 | Existing time diagnostic / inspect configured instant / worship authority outside Admin slice |
| /admin/debug-clubs | src/routes/_authenticated/admin.debug-clubs.tsx:7 | Existing club debug / inspect projection / no unauthorized data correction |
| /admin/debug-serverfn | src/routes/_authenticated/admin.debug-serverfn.tsx:7 | Server function diagnostic / inspect allowed call / server authorization retained |
| /admin/rpc-errors | src/routes/_authenticated/admin.rpc-errors.tsx:19 | RPC failures / inspect error code / SQL grant error not empty success |
| /admin/sw-errors | src/routes/_authenticated/admin.sw-errors.tsx:19 | Worker failures / inspect sanitized error / no source≠live shortcut |
| /admin/uk-seo | src/routes/_authenticated/admin.uk-seo.tsx:18 | Existing SEO diagnostics / inspect record / no hardcoded user location claim |
| /admin/notifications/hitpay-simulator | src/routes/_authenticated/admin.notifications.hitpay-simulator.tsx:8 | Simulator / preview approved sandbox test / never genuine provider evidence |
- For every inventory row, secondary actions are its allowed filters, parent Back and owning-record drilldown; sensitive writes require explicit current policy/confirmation, not implied by the primary label.
- Store routes listed individually in PRD 08 §8 and membership routes in PRD 09 §8 are incorporated screen-by-screen, including preview, health, analytics, products and order details/slip.
- Exact public URL strips TanStack route-only `_authenticated`/`orders_`/`support_` segments; verify generated route mapping read-only before live acceptance, never hand-edit generated tree.
- Broad inventory applies states/authority/count contracts to all routes; implementing a new primary action or redesign not already present is next, not silently 021.

## 9. Design preferences
- Luxury obsidian/gold/emerald with disciplined typography, 4/8px spacing and ≤200ms motion; data readability beats decorative glow.
- One primary action per view; dangerous operations state reason, consequences and record scope; no money-flow marketing pop-ups.
- Minimum 44px controls, AA light/dark contrast, internal table scroll and clear keyboard focus; no page-wide horizontal scroll at 375px.
- Imagery remains licensed and modest with knees covered; no invented avatars/activity to fill a sparse dashboard.

## 10. Functional requirements
| ID | Requirement (MUST/SHOULD) | Priority | Source (ledger/finding) | Acceptance (Given/When/Then) | Release |
|---|---|---|---|---|---|
| ADM-FR-01 | MUST make SQL admin test include super_admin without changing other role semantics/signature/security/search_path/grants | P0 | 021 FR-011; C6; OL L065 | Given super_admin-only/admin-only/scoped actors, When has_role(uid,'admin') runs, Then first two true and scoped false with catalog contract unchanged | 021 |
| ADM-FR-02 | MUST use canonical admin authority in TS/UI/server and preserve unknown role state | P0 | 021 FR-012/014; REQ-ADM-04 | Given role-only fixtures or failed role read, When any admin-only endpoint/UI gate resolves, Then admin/super_admin equal, scoped denied and unknown not confidently downgraded | 021 |
| ADM-FR-03 | MUST include/dedupe both admin roles in every admin recipient path | P0 | 021 FR-013; C5 | Given one user has both roles and another only super_admin, When approved admin event fans out, Then each eligible user gets one event under existing preference policy | 021 |
| ADM-FR-04 | MUST compute filtered KPIs/exact totals on server, never capped sample | P0 | 021 FR-015; REQ-STR-10; OL L112/L113 | Given more than former caps/API row limit, When KPI computes, Then independent DB aggregate agrees and excluded cohorts/modes are disclosed | 021 |
| ADM-FR-05 | MUST page every row list with stable order and exact matching total | P0 | 021 FR-016; OL L152 | Given >one page/equal timestamps, When all pages traverse, Then all eligible IDs appear once and Showing X–Y of Z is accurate | 021 |
| ADM-FR-06 | MUST distinguish KPI loading/empty/error/auth-lapse/success/offline | P0 | 021 FR-017; OL L148 | Given expired token or failed read, When refetch settles, Then explicit sign-in/retry state renders, not zero/blank cards | 021 |
| ADM-FR-07 | MUST provide admin-only complete source-labeled journey | P0 | 021 FR-018; ORL G2 | Given records across all required sources, When Journey opens, Then real normalized events appear with safe owning links and no private contact/body fields | 021 |
| ADM-FR-08 | MUST use global deterministic source-aware cursor with no lifetime source cap | P0 | 021 FR-019; user clarification | Given 2000+ events in one source plus equal-time others, When cursor exhausts, Then oldest eligible event is reached once with correct cross-source ordering | 021 |
| ADM-FR-09 | MUST audit authorized journey reads and denied attempts distinctly | P0 | 021 FR-019; Constitution III | Given admin or denied actor, When journey is requested, Then access/denial audit records actor/target/scope/outcome without contact data and denied response contains no events | 021 |
| ADM-FR-10 | MUST preserve real account classification and orphan semantics | P0 | OL L112/L113 | Given orphan/test/internal/real records, When growth totals run, Then exclude configured ineligible records without deleting/relabeling orphans; classification change is reversible/audited | 021 totals correctness; full tooling next |
| ADM-FR-11 | MUST retain contextual URL/filter/guide provenance contracts | P1 | OL L106–L110; REQ-ADM-01 | Given fresh URL context or unknown route, When guide/filter resolves, Then exact child/parent/fallback is correct and no invented seven-clause filler appears | next regression verification |
| ADM-FR-12 | MUST keep sensitive changed-action audit durable and idempotent | P0 | Constitution XIII; REQ-ADM-04; OL L150/L151 | Given changed staff mutation then no-op/retry, When repeated, Then one durable success audit exists; no-op adds no fresh success and denied action changes nothing | 021 changed paths; broad audit next |
| ADM-FR-13 | SHOULD verify every tab purpose/action and remove fake/dead controls | P1 | ORL G1/G4; OL L148–L154 | Given each registered route, When audit runs, Then source/status/action/next step is explained or honest blocker shown, never invented data | next except admitted 021 trust fixes |
| ADM-FR-14 | MUST label business timezone neutrally and retain accessible locale states | P0 | 021 FR-005; PHD5-003; ORL J1/J3 | Given no user city and each locale/theme, When Today/affected views render, Then no hardcoded user-city claim, readable labels/direction and 44px controls | 021 label/locale; broad redesign next |

## 11. Non-functional requirements
- Authorization: recheck current role on every read/mutation page request; shell route is not enough and cached preview/cursor cannot authorize future access [2][3].
- Privacy: journey excludes phone/email/DOB, address, raw provider payload, private messages, prayer/worship activity and capability tokens; allowlist event labels/props.
- Exactness: large datasets require indexed database aggregation, not giant service-client fetches with hidden PostgREST defaults; count/read snapshot semantics disclosed.
- Proposed performance: p75 KPI/read response ≤1.5s, journey page ≤2s and p95 ≤3s on approved representative fixture; no measured current baseline.
- Proposed usability: latest-five-actions lookup <30s in controlled acceptance; not a claim about actual support staff behavior today.
- SSR: admin shell intentionally ssr:false in src/routes/admin.tsx:49–51; do not claim full admin SSR or remove that safeguard without evidence.
- Shared locale still must be request-safe for public/auth/content paths and deterministic initial client state; PHD5-003 unit tests alone insufficient.
- Audit: durable changed-operation success once; journey read access logs and denied-security diagnostics remain separate categories, not duplicate domain success.
- Observability: source health, exact count, filters, as_of and query duration without secret fields; count failure must not use rows.length fallback.
- Accessibility: WCAG 2.2 AA and manual keyboard/screen-reader; preserve current filter/focus on continuation, plain understandable errors.

## 12. Data & technical design
### 12.1 Existing data contracts
- analytics_events has id/created_at/name/path/props/user_id at src/integrations/supabase/types.ts:424–433; props must be allowlisted, not passed through.
- admin_audit_log has actor_id/action/resource_id/before/after/metadata at types.ts:92–106; actor_email exists but is excluded from journey projection.
- membership_billing_events has stable id/event_id/processed_at/provider_time/tier/user_id at types.ts:4655–4668; raw payload is excluded.
- session_participants has stable id/joined_at/attended_at/moderated_at/current status at types.ts:9477–9499; no invented left_at from joined_at.
- Other inspected type block locations: participant_payments:5706, reports:7995, sessions:9989, support_threads:11378, user_roles:12155, user_suspensions:12280.
- Store orders/immutable item snapshots and membership fields are detailed in PRDs 07/09; live applied schemas still need catalog readback.
### 12.2 Journey source and timestamp contract
- Account creation uses actual profile created_at; onboarding uses real completion event if retained, otherwise clearly labeled current onboarding snapshot with no invented completion time.
- Participation join/check-in uses joined_at/attended_at; leave/hosted-history transitions appear only with real event/audit timestamp, not current status restamped as original join/start time.
- Hosted scheduled session uses correctly labeled scheduled start_at; do not present a future scheduled start as an already-performed user action.
- Participant payment submitted/approved/refunded uses corresponding real timestamps; status without transition time is a current snapshot, not a fabricated dated event.
- Orders and memberships use durable financial/lifecycle events when available; mutable order/membership rows are labeled snapshots if event history is not available.
- Club join, support opened/resolved, reports and suspensions use actual owning timestamps and stable IDs; missing/deleted related record gets safe unavailable link label.
- Analytics page events remain telemetry, not proof a payment/attendance/membership transition happened; exclude sensitive props.
### 12.3 Cap-less global cursor
- Proposed normalized event: event_key, occurred_at, recorded_at, source, source_rank, source_pk, kind, label, status, ref_table/ref_id and safe link.
- event_key must distinguish multiple kinds emitted from the same row, e.g. participant:<id>:joined versus participant:<id>:attended.
- Total order is occurred_at DESC, source_rank ASC, source_pk ASC, kind ASC; fixed versioned source_rank and normalized key collation make ties deterministic.
- Cursor is opaque/server-validated and binds actor scope, target user, filters, schema/order version, as_of/recording watermark and last total-order tuple.
- A single authorized UNION ALL read model or equivalent correct k-way merge must apply eligibility/event expansion and tuple predicate before global ORDER BY/LIMIT page_size+1.
- No fixed .limit(200/500/1000) per source for lifetime history, no “fetch top N each once then slice”, and no timestamp-only cursor.
- Bounded page fetch is allowed only when all normalized streams are considered and continuation can reach every older event; never advance past unreturned pending ties.
- Source-aware predicate handles ASC source/key ties under DESC time correctly; cursor tests compare concatenated pages against a full independently sorted fixture.
- Use a stable traversal watermark for immutable recorded events so new inserts appear on Refresh, not injected into an old traversal.
- as_of alone does not freeze mutable rows; require immutable ordering keys or detect relevant source version change and invalidate/restart cursor rather than silently omit/reorder history.
- Backdated late ingestion uses recorded_at cutoff in addition to occurred_at; if source lacks stable recording provenance, disclose snapshot limitation and gate completeness instead of claiming an impossible frozen history.
- Source failure yields incomplete/error with retriable same cursor and named failed source; do not report exhaustion or skip potentially missing records.
- Cursor contains no contact data or authority token; every page reauthorizes actual current admin status, including role revocation after first page.
- No stored journey table is presumed necessary; choose minimal indexed read projection, adding materialized/event model only with performance/correctness evidence and owner approval.
### 12.4 Aggregates and role migration
- Canonical helper is staff-guard.server.ts, not a new parallel role authority; UI pure predicate may share role meaning without importing server secrets.
- SQL change preserves has_role argument signature/security/search_path/grants and broadens only requested admin capability; anon EXECUTE decision stays owner-gated OL L066.
- Existing head exact counts can stay; replace GMV and capped reductions with filtered server SUM/COUNT grouping and explicit sandbox/test/orphan definitions.
- Page totals and rows should share filter/snapshot contract; exact count is not page length and not a cache value from another scope.
- New migrations/RPCs are proposed only, forward-only/idempotent with lock_timeout ≤8s and owner apply; this document modifies none.

## 13. Edge cases & alternative scenarios
1. Actor holds only super_admin: admin-only SQL/TS/server/UI all accept; no requirement to add redundant admin row.
2. Actor holds only store_manager/moderator/tournament_manager: no general admin access even if shell is visible.
3. User has both admin roles: admin fan-out includes once, including email and in-app dedupe.
4. Role revoked after journey page one: next cursor call denied without event payload; cached cursor does not authorize.
5. Role lookup errors: unavailable/indeterminate, not confident nonstaff or fake zero KPIs.
6. Orders exceed 200 and account set exceeds 5000: exact totals remain correct and every eligible row reachable.
7. Same timestamp in multiple sources and multiple events per row: tuple/source/kind keys avoid duplication/omission.
8. One source has 2000+ older events: global continuation reaches oldest; low-volume sources do not vanish behind a fixed cap.
9. Source returns network/SQL failure during page two: show incomplete/retry same cursor, not end of journey.
10. Late backdated analytics event arrives after traversal watermark: appears after Refresh, not destabilizing old cursor.
11. Mutable timestamp/order key changes mid-traversal: detect invalidation or use immutable event model, never silently skip.
12. Deleted user/profile with surviving orders/events: show authorized retained history with deleted status and safe owning links.
13. Orphan profile: excluded from real-player growth scope, not auto-deleted or relabeled Test/Internal.
14. Sandbox/free/unknown payment_mode: revenue definitions explicitly distinguish; never count all paid-looking rows as live GMV.
15. Day changes in Asia/Kuala_Lumpur: inclusive/exclusive business interval documented, UTC comparisons avoid browser timezone drift.
16. Attendance row is status=left but only joined_at known: show current snapshot, not fictional leave event at join timestamp.
17. Future hosted start_at: label scheduled, not accomplished host action; filter future planned records separately if needed.
18. Auth lapses while KPI refresh runs: explicit Session expired with sign-in action; no blank cards/zeros.
19. Read/audit logging fails: do not claim audit succeeded; sensitive journey access fails closed or explicit approved degraded policy, not silent unaudited full data.
20. Mutation repeated with same operation or no-op patch: return original/unchanged result, no fresh mutation-success event; read/denial logs remain separate.
21. Contact-bearing analytics props/report reason: allowlist/sanitize short labels; do not expose private payloads just because actor is admin.
22. Offline admin page: stale read-only display, no queued sanctions/refunds/campaign sends or role changes.

## 14. Dependencies
- PRD 07 provides immutable order/quote/financial truth; admin cannot infer genuine paid/refund from simulator or local label.
- PRD 08 owns MCP safety, atomic product delete/all-variant history and durable changed-operation audit; admin product UI must share authority.
- PRD 09 provides membership price/optional recurring rail truth; admin NULL plan IDs alone are not billing blocker.
- Shared release/i18n lane owns build identity, CI markers, per-request locale and owner Publish; no source-only closure.
- Owner catalog role/grant readbacks OL L065/L066/L067 and approved super_admin/scoped-role QA sessions are dependencies, not presumed present.
- Any new geographic visualization/routing/location-service work is deferred and must load applicable compliance guidance before implementation.

## 15. Metrics
| Metric | Existing source / missing instrumentation | Proposed target |
|---|---|---|
| North Star: trustworthy operational decision | source KPIs at admin.functions.ts:2993–3043; handling baseline UNVERIFIED | 100% admitted KPI/role/list/journey acceptance cases reflect independent source truth |
| Admin-role equivalence | helper at staff-guard.server.ts:55–70; SQL original at migration:44–51 | 100% admin-only inventory equivalent for admin/super_admin; 0 scoped-role escalation |
| Exact aggregate agreement | capped truth source at admin-truth.functions.ts:117–158 | 0 discrepancy against independent DB aggregate over >former-cap fixtures |
| Complete traversal | current activity sort/slice at admin-player-command.functions.ts:319–326 | Every retained eligible event once across pages; oldest >2000-event source reached |
| Latest-five lookup | no measured operator timing event established | Controlled acceptance <30s, capture actor/scope and result correctness |
| KPI state correctness | admin.index.tsx:127–249 | 0 lapsed/failed reads shown as genuine zero or unexplained blank |
| Admin event recipients | notify-admins.server.ts:31–40,87–88 | Exactly one logical event per eligible recipient; queued acceptance ≠ device receipt |
| Journey audit/privacy | admin_audit_log type at types.ts:92–106; new access events not established | 100% successful sensitive reads attributed; 0 forbidden contact/body/token fields |
| Mutation audit guardrail | current broad action evidence not complete | 1 durable success per actual changed mutation, 0 new success audits per no-op/retry |
- Baselines are UNVERIFIED; proposed targets are acceptance criteria, not fabricated live analytics.

## 16. Risks
| Risk | Likelihood × impact | Mitigation |
|---|---|---|
| Role inheritance accidentally broadens scoped roles | Medium × High | Positive/negative matrix for every role and requested capability |
| Exact-looking totals still computed under API default cap | High × High | DB aggregate, large-fixture controls and explicit count error state |
| Journey “complete” built on per-source top-N | High × High | Global tuple cursor and independent full-fixture concatenation test |
| Mutable snapshots fabricated as history | High × High | Timestamp provenance contract, snapshot labels and completeness gates |
| Existing working helper rewritten needlessly | Medium × Medium | Preserve notifyAdmins dedupe and canonical staff guard, fix literal callers only |
| Read audit leaks private data or masks failure | Medium × High | Minimal fields and durable access logging/denied-side evidence |
| Overbroad route redesign expands 021 | High × Medium | Inventory contracts now; new workflow/redesign next unless admitted P0 |

## 17. Open questions / owner decisions
- ADM-G1: owner returns current has_role definition/security/search_path/grants and role counts for C6/OL L065/L067; source migration is not runtime proof.
- ADM-G2: decide anon EXECUTE separately under OL L066; preserve grants in inheritance patch, no automatic revoke.
- ADM-G3: approve actual admin-only, super_admin-only and each scoped-role fixture; no automatic account grants or password changes.
- ADM-G4: approve source timestamp/snapshot-completeness contract where leave/onboarding/renewal event history is not retained; never invent history to fill gaps.
- ADM-G5: approve new aggregate/journey/audit migration/application with query budget and lock_timeout ≤8s.
- ADM-G6: owner confirms real-player revenue/classification definitions only where unresolved; orphans are not deleted or relabeled per OL L112.
- ADM-G7: define acceptance for existing geographic-dashboard repeat R1 in future work; no new map generation/routing design in this slice.
- ADM-G8: owner Publishes exact candidate and approves any sensitive mutation test individually; production deletes/mass sends/live-key switch remain out of scope.
- C6 role identity/counts remain runtime questions; C5 delivery proof not satisfied by recipient set; C12/C14 require published identity/locale evidence.
- R1's “no merged journey” is corrected to partial capped operational merge; R1/R2 repeat requests stay open until live acceptance, not source checkboxes.

## 18. Ledger traceability
| Ledger row(s) / finding | FR or explicit disposition |
|---|---|
| ORL G1 | ADM-FR-06/13; R2 repeat, 021 truth fixes only, broad tab audit next |
| ORL G2 | ADM-FR-07/08; existing recent analytics feed and partial merge preserved, complete journey added |
| ORL G3 | ADM-G7 and ADM-FR-04/06; geographic source DONE is live UNVERIFIED, future acceptance required |
| ORL G4 | ADM-FR-13/PIP phases; maintain Spec Kit gates, no source-only completion |
| ORL G5/G6 | ADM-FR-05/06; existing order pending/urgency source preserved, domain UX PRD 08 |
| ORL D1; ORL:205 | ADM-FR-11; R11 admin Back hierarchy next, not presumed DONE |
| ORL J1/J3 | ADM-FR-14; R6 contrast and affected state accessibility, broad redesign next |
| REQ-ADM-01 | ADM-FR-11/13; canonical registry/navigation, real purpose statements |
| REQ-ADM-02 | ADM-FR-07/13; human support names, privacy-safe journey links |
| REQ-ADM-03 | ADM-FR-06; real health states, PRD 08 owns Store diagnostics |
| REQ-ADM-04 | ADM-FR-01/02/12; C6 source/runtime role reconciliation |
| REQ-STR-08/09/10 | ADM-FR-04/05/06/13; snapshots, real tabs and sandbox-excluded revenue |
| REQ-STR-12/13/15 | ADM-FR-12; PRD 08 owns unchanged printing/refund/fulfilment policies |
| REQ-MEM-06 | ADM-FR-02/12; PRD 09 owns test-reset semantics, no purchase-proof substitution |
| REQ-NOT-01/02/03 | ADM-FR-03; C5 recipient pipeline and independent inbox/device proof |
| REQ-UUX-01/02/03/04 | ADM-FR-11/14 and per-route contract; no false global visual certification |
| REQ-PRC-01/02/03/04 | All gates; no Lovable invocation, empirical claims only, preserve ledger, sandbox |
| OL L064 | ADM-FR-02; real denied-side server probe; no temporary role grant without approval |
| OL L065 | ADM-FR-01 / ADM-G1; current has_role source owner readback |
| OL L066 | ADM-G2; explicit grant policy decision, not silently part of inheritance patch |
| OL L067 | ADM-G1/G3; current role counts and actual fixture roles |
| OL L106 | ADM-FR-11; contextual URL must beat parent registry match |
| OL L107 | ADM-FR-11; sheet without valid target safe parent, nonsense path no entry |
| OL L108 | ADM-FR-11; fresh URL filter round-trip, not living component state |
| OL L109 | ADM-FR-11/13; guide source/freshness/action/audit/empty/warning/next clauses |
| OL L110 | ADM-FR-11; seven clauses specific, no generic filler |
| OL L111 | ADM-FR-02/12; sponsor/FCM/campaign/legacy bypass verification, no unapproved broadcast |
| OL L112 | ADM-FR-04/10; exclude orphans from real metrics without delete/relabel |
| OL L113 | ADM-FR-04/10/12; test/internal exclusions and reversible audited classification |
| OL L148 | ADM-FR-06/13; honest empty instead of placeholder values |
| OL L149 | ADM-FR-04/05/13; class-B real read proof, broad tab repairs next |
| OL L150 | ADM-FR-12/13; class-C actions work or are honestly removed, no pretend success |
| OL L151 | ADM-FR-02/09; runtime nonadmin denial, correct SQL/HTTP evidence |
| OL L152 | ADM-FR-05/14; 375px internally scrolling tables and reachable paging |
| OL L153 | ADM-FR-14; AA/minimum targets, affected controls now, broad theme pass next |
| OL L154 | ADM-FR-13; each registered tab has specific one-line purpose |
| OL L155 | PIP release gate; frozen published SHA observations, not source-only pass |
| OL L156 | ADM-G8; owner-gated W0 restamp, actual release identity |
| OL L157 | ADM-FR-14; residual hydration re-probe after clean candidate |
| OL L122/L123 | ADM-G1/G5; owner security-definer catalog sweep/code mapping, no grant guessing |
| OL L049/L050/L051 | ADM-FR-02/12 dependencies; unrelated season-job RLS/SSRF/ignored findings need domain owners, no blanket closure |
| OL L052 | ADM-FR-07/08; timestamp trust is source provenance, don't fabricate future/backdated events |
| OL L053/L147/L166/L167/L181/L182/L183 | Owner release identity and six-claim report; no git/Publish action authorized here |
| OL L177/L179 | Screen and journey acceptance matrix with explicit blockers |
| 021 FR-011/012/013/014 | ADM-FR-01/02/03 |
| 021 FR-015/016/017 | ADM-FR-04/05/06 |
| 021 FR-018/019 | ADM-FR-07/08/09; complete global cursor with provenance and privacy |
| PHD5-003; F-001/002/006/010 | ADM-FR-02/06/14 and owner credential/security follow-up; historical fixes and current runtime kept separate |
| C5/C6/C12/C14/C18 | Delivery/role/build/locale/taxonomy contradictions recorded, no unsupported status consolidation |
| R1/R2/R6/R11/R13 | Geographic repeat, real tabs, contrast, Back hierarchy and approved QA cleanup remain explicit, not implied authorization |

## 19. Sources
- [1] Shopify official developer guide, verified WebFetch passages on 2026-10-17: https://shopify.dev/docs/apps/build/orders-fulfillment/order-management-apps/build-fulfillment-solutions . Supported actions/state constraints only.
- [2] Supabase official RLS documentation, verified WebFetch passages on 2026-10-17: https://supabase.com/docs/guides/database/postgres/row-level-security . Grants, auth and service-role boundaries.
- [3] MCP official versioned tools specification, fetched 2026-10-17: https://modelcontextprotocol.io/specification/2025-06-18/server/tools . Page labels version older; confirmation/input/access-control guidance.
- [4] Baymard official research, fetched 2026-10-17: https://baymard.com/lists/cart-abandonment-rate . Qualitative trust friction only, no ILWIR baseline.
- [5] WooCommerce official order documentation, fetched 2026-10-17: https://woocommerce.com/document/managing-orders/order-statuses/ . Payment/fulfilment status and manual-refund caveat verified.
- [6] Medusa official Admin product guide, fetched 2026-10-17: https://docs.medusajs.com/user-guide/products . Product/variant/collection/search/filter/sort documented; no unsupported delete/archive claim.
- [7] Supabase pagination reference attempted 2026-10-17: https://supabase.com/docs/reference/javascript/range . PARTIAL RETRIEVAL FAILURE: extraction supported default row limit/pagination/count-over-filter behavior but did not return range/order/exact-count option sections. No vendor-specific cursor or boundary guarantee is inferred.
- [8] Stripe official subscription lifecycle, fetched/re-fetched for exact passages 2026-10-17: https://docs.stripe.com/billing/subscriptions/overview . Billing/payment/entitlement distinctions; no claim ILWIR uses Stripe or its status timing.
- research/R1-user-evidence.md:485–529,641–693 provides owner requests/status/contradictions; current source inspection narrows its no-merged-view claim.
- OWNER_REQUEST_LEDGER.md:65–72,93–95,165–168,201–206; evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md:145–159 supply owner ledgers.
- specs/020-release-journey-closure/open-ledger.json:795–822,1205–1282,1625–1723 supplies role/navigation/classification/tab rows; unchecked claims are not defects by themselves.
- research/R3-commerce-admin-mcp.md not found in research inventory; no missing research text fabricated.
- All cited src/SQL/type facts are desk evidence. No current user-role DB, geographic map rendering, private account records, live provider action or published browser session was inspected during authorship.
