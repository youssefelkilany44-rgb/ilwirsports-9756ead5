# Spec 036 — owner 37-annotation acceptance matrix (9 November 2026)

**Scope:** 19 original storefront/admin observations (O01–O19), 16 later admin/analytics observations (N01–N16), and 2 subsequent session observations (S01–S02). This is **37 distinct owner annotations**, not 37 independent code tasks. Original 35 rows and statuses remain preserved; N15/N16 are the only additions. The task ledger contains finer-grained regression and release items.

**Evidence protocol:** SOURCE = owner boundary inspected, UNIT = deterministic test, DB = production role-scoped read-only SQL, HTTP = external public REST, LIVE = authenticated/guest production browser, PROVIDER = payment/seller/email/FCM provider acknowledgement. An observation is fully PASS only if its entire acceptance criteria have all required evidence; a verified subtask is not an entire annotation. Read-only QA made no order, payment, article-publication, signup, message or GPS writes. Existing 36-item Spec 036 reviewer-quality checklist still has 24 unchecked items; do not claim complete SpecKit convergence.

| # | Annotation | Evidence-backed completion | Unproven acceptance / next work | Overall |
|---|---|---|---|---|
| O01 | Buyer PDP price vs member offer | SOURCE+UNIT+LIVE selected kit/base vs verified quote; guest qty3 MYR202.50 and staff eligible member MYR182.25 | Complete guest/free/Pro/Elite/Plus/XP code + final order, shipping and receipt parity | PARTIAL |
| O02 | Sticky price parity | LIVE 320/375/536/768 regular kits MYR35/MYR75/MYR110; selected kit and sticky match | Final cart/order/payments and all buyer personas | PARTIAL |
| O03 | Player Directory mobile | SOURCE responsive tabs, search and scroll hint | 320–desktop keyboard/touch row actions and permissions | PARTIAL |
| O04 | Growth Atlas zero-city globe | SOURCE empty-city fallback; no invented coordinates | Known-data geo fixture, pan/zoom/reduced motion and real touch | PARTIAL |
| O05 | Player Command Center redesign | Existing Directory/Live/Atlas/Insights structure inspected | Full information architecture, staff workflows and mobile accessibility | PARTIAL |
| O06 | User insights accuracy | Current source and admin activity SQL bug fixed; LIVE engagement DAU loaded | Metrics/geo/dedupe SQL parity and privacy thresholds for every chart | PARTIAL |
| O07 | Shopee seller XLSX | Existing XLSX generator/preflight and provisional status identified | Current seller-download category template and Seller Centre accepted import | BLOCKED_EXTERNAL |
| O08 | TikTok Shop MY XLSX | Official per-category template guidance researched; prototype export exists | Authorized seller template, media-centre URLs and accepted import | BLOCKED_EXTERNAL |
| O09 | Apify dataset URL agent guide | SOURCE copyable operator prompt and URL guidance | Permitted actor fixture and protected MCP dataset preview/confirm test | PARTIAL |
| O10 | Any-site URL product import | Source importer preview/inactive draft pattern inspected | Permitted test fixtures, site-specific extraction, media rights/SSRF refusal | PARTIAL |
| O11 | Marketplace preflight / 22 products | Unready/rejection checks visible; no invented category IDs | Actual 22 product fixes + seller category validation and accepted upload | BLOCKED_EXTERNAL |
| O12 | Offers, stacking, promo codes | LIVE offers UI at four widths; source 160/160 money tests; guest/member qty3 server quote | Authorized disposable cart/checkout, promo+XP, gateway sandbox and receipt | PARTIAL |
| O13 | Homepage builder | Draft/snapshot/publish/rollback architecture identified | Versioned browser preview/release/rollback with staff roles | PARTIAL |
| O14 | Store analytics funnel | Re-labeled orders-created vs misleading checkout start; sources inspected | Session checkout-entry, payments/refunds, attribution and freshness E2E | PARTIAL |
| O15 | Store Brain autonomous marketing | Existing admin draft-insight capability identified | Consent-gated approve→schedule→send→unsubscribe→delivery sandbox; no blasts | BLOCKED_EXTERNAL |
| O16 | Store Health security and operations | DB+HTTP raw-table DENIAL proof 8/8, 401 vs public 206, role grants; LIVE Health had no failed checks | Webhook, payment reconciliation, messaging receipts and provider acceptance | PARTIAL |
| O17 | Feed vs Storefront parity | Variant-aware title comparator source and tests; feed diff 0/30 mismatches | Public feed ingestion/approval by external catalog platforms | PARTIAL |
| O18 | Wishlist notifications | Queue/source audit distinguished events from consented subscriber deliveries | Disposable subscribe/optout/dedupe + provider delivery acknowledgement | BLOCKED_EXTERNAL |
| O19 | Deploy Live admin action | Preserved privileged versioned publish and rollback | Contextual operator UI, confirmation/restore and role browser QA | PARTIAL |
| N01 | Session Join Funnel | LIVE 320/473/768 24 unique 30d journeys, alternative payment-state guidance, no errors | All stage SQL parity/free-paid/attendance and CSV on same timezone | PARTIAL |
| N02 | Onboarding telemetry zeros | Production profiles/event source discrepancy identified and server-admin read repaired; LIVE five widths truth labels | New onboarding event replay/version coverage and timestamp cohorts | PARTIAL |
| N03 | Debug overlay | Local toggle / instrumentation boundaries inspected | Staff-only isolation, token-safe bounded mobile diagnostics | PARTIAL |
| N04 | Users analytics failure/retry | SOURCE missing id-column queries repaired; LIVE Users metrics loaded 375/473/768, no prior SQL errors | Injected failure/retry/no-fake-zero and role-denial E2E | PARTIAL |
| N05 | Onboarding & Account Analytics IA | LIVE 320/375/473/536/768 account-created/completion-event labels loaded | All cards/CSV/chart cohort timezone, freshness/source UX convergence | PARTIAL |
| N06 | Atlas live user GPS request | Safety distinction recorded: no silent player GPS or inferred point positions | Permitted coarse user-consented geography/aggregated visitor source | NOT_PROVEN |
| N07 | PCC full information architecture | Existing four-tab source and responsive refinements | Comprehensive mobile/desktop support and role-safe navigation | PARTIAL |
| N08 | SEO articles/edit/review | LIVE editor route restored on `55f08b680`; correct draft/role check 320–768, valid JSON-LD, read-only 60/100 WARN with six failing checks, 44px authoring buttons 5/5 widths shipped in `f933e53cb` with no overflow/JS/5xx | Missing hero, verifiable sources, original reporting, internal links, truthful authorship/AI disclosure, human editorial approval, publish action and rollback not tested | PARTIAL |
| N09 | SEO nav/actions | LIVE 9/9 authorized SEO admin routes at 375px showed expected heading, HTTP200, no page errors/5xx/overflow; no jobs dispatched | Confirm each route’s dry-run, validation, audit evidence, progress/rollback/role protection without publishing/mass backfill | PARTIAL |
| N10 | App Identity | Admin branding source and storage status honesty inspected | Real upload MIME/size, role, preview vs served static identity QA | PARTIAL |
| N11 | Installed PWA icon rollout | LIVE manifest 200, six versioned PNG entries validated 6/6 against actual advertised dimensions (16/32/48/192/512/512 maskable); favicon.ico, legacy icon-192/512, apple-touch-icon and FCM worker URLs all 200 with actual bytes | Existing installed Android/iOS cache migration/identity rollback, home-screen icon and splash/login controls not yet device proven | PARTIAL |
| N12 | Client-error investigation | Live SQL last-3-hour FCM 7 registration aborts (`AbortError`, code `20`, permission granted, web, push-service registration error); no previous SQL-column recurrence in scoped window; retry model inspected | Confirm FCM worker/VAPID/push provider environment and recovery on consented disposable device; retention/alert and role-safe per-user diagnostics remain unverified | PARTIAL |
| N13 | Player journey/error history | Allowlisted 13-source staff journey adapter inspected | Real permissioned timeline with coverage/retention and no intrusive clickstream | PARTIAL |
| N14 | PCC mobile clarity | Existing responsive toolbar/layout source improvements | Full 320–desktop keyboard/screen-reader and dense-guide cleanup | PARTIAL |
| S01 | My Sessions load error | Source column allowlist repaired; LIVE two roles x active/hosting/history x 320/375/536 =18/18 HTTP200/correct tab, no hosted error, overflow, JS/5xx. Earlier 473 role & Reuse flow passed | Original affected user account failure/retry, private session isolation and role-safe follow-up still untested | PARTIAL |
| S02 | Reuse hosted session with same QR | LIVE host 9 history cards, title/setup reused, QR keep/change/restore, new date mandatory; non-host deny verified | Authorized disposable new-session create, fresh lineup/payments and resulting booking state | PARTIAL |
| N15 | AI article hero finishes or reports failure | SOURCE request-await, atomic stale lease claim and timestamp fencing; UNIT provider/configuration/storage/cancel/retry cases | Durable queue, deployed provider success, automatic quality-gated draft generation, actual image/mobile proof remain unverified | PARTIAL |
| N16 | Safe article Auto-fix | SOURCE nullable metadata and FAQ normalization, authored draft protection, proposed diff, explicit Save; UNIT nullable preservation | Disposable save/reload/readiness parity and production editor QA remain unverified | PARTIAL |

## New R10 release incident: articles editor nested-route shadow

- READ-ONLY LIVE: the specific `/admin/articles/<id>` URL returned HTTP200 but rendered **SEO Articles list**, not the editor; `routeTree.gen.ts` correctly nested `admin.articles.$id.tsx` under `admin.articles.tsx`. Parent component `ArticlesList` never rendered `<Outlet/>`; links to editor were thus shadowed (including New article).
- Local code fix in `src/routes/admin.articles.tsx`: route-shell selects list only for exact `/admin/articles[ / ]` and renders `<Outlet/>` for any nested editor route, following existing `admin.orders.tsx` and `checkout.tsx` patterns. No article/database writes; server `assertAdmin` and publish-readiness gate remain unchanged. New source regression `src/test/036-article-editor-route.test.ts`; 49/49 tests across six SEO/admin files PASS.
- Owner's current article remains **draft**. Read-only SQL showed approximately 1,646 words, five FAQs, byline and meta description present; no hero image/date; don't imply editorial approval. Google Search Central's people-first content and Article structured-data recommendations are **research guidance**, not approval signals or substitute for original content:
  - https://developers.google.com/search/docs/fundamentals/creating-helpful-content
  - https://developers.google.com/search/docs/appearance/structured-data/article
  - https://tanstack.com/router/latest/docs/guide/outlets
- Next release steps: TypeScript/review/prepush guard, protected GitHub main fast-forward push, independent Lovable source/edit completion and explicit deploy, verify exact article URL now displays **Edit article** at 320/375/473/536/768, guest/nonstaff denied, no horizontal overflow or 5xx; do not click Publish/Schedule/Generate on production without author/editor review.
- No entire owner annotation has been blanket-ticked because browser/role/permission, external provider and content review acceptance differ. Update granular `tasks.md` boxes only when that named subtask passed.

## Skills usage evidence

| Local skill / external reference | Actually consulted | Result |
|---|---|---|
| `spec-implement` | Read `.claude/skills/spec-implement/SKILL.md` and ran scoped prerequisite check for Spec036 | 24/36 requirements checklist still open; full implementation convergence NOT claimed |
| `spec-converge` | Read `.claude/skills/spec-converge/SKILL.md`, inspected current spec+plan+tasks and source | Identified unrendered editor route as new traceable acceptance gap |
| ILWIR QA | Read `skills-source/ilwir-qa/SKILL.md` | Positive/negative controls, role browser vs source/DB/SQL distinguished |
| ILWIR release convergence | Read `skills-source/ilwir-release-convergence/SKILL.md` | Keep GitHub, Lovable import, publish, custom domain and provider as independent evidence |
| TanStack Router docs | Researched `/router/latest/docs/guide/outlets` | Confirmed nested child rendering requires Outlet; modeled on current project's Orders route |
| Google Search Central | Researched people-first + Article markup | Editor review still needs true original sources, byline, relevant imagery and human approval |

## R11 evidence addendum — production SEO route + editorial/a11y

- The compiled production editor now opens the current article on 320/375/473/536/768 with draft content, correct four authoring controls, 0 JS/5xx/overflow. Guest routed to /admin/login and tested nonstaff cannot see authoring form. Publisher gate was read-only evaluated: score below 60 **blocks** publish, even though JSON-LD preview syntax is valid. Current draft remains unchanged. This completes the scoped N08 editor reachability subtask, **not** the owner’s editorial-quality request.
- SEO route-only 9/9 PASS at 375, including Article Clusters, Entity Backfill, Insights, Findings, Audit, Scan, Hub QA, Dispatch. Separate write-path and role tests remain open under N09.
- Live DOM shows 4 key authoring actions under 40px height. Local `min-h-11`/single-column date patch plus focused assertions passing, requires new GitHub/Lovable deployment and button measurements before the touch gate closes.
- FCM classification: 7 recent web AbortError/code20 events with notification permission granted and sanitized push-service registration failure; this is **not** proof the user denied permission or an admin sender incident. Firebase docs prefer the newer FID-based registration lifecycle, but ILWIR token table and server delivery need a compatibility plan before migration.

### R12 FCM integration-test fixture correction (not production device acceptance)

- Targeted test run initially 34/41 pass with seven failures and four unhandled Capacitor-plugin errors. The native permission tests had been using the web browser push API despite current Capacitor `enableNativePush` route, and the token-persist test did not model the new `claimFcmToken` API. Scoped test-only mock repair in `src/test/fcm-integration-full.test.ts` yields 41/41 passing across five FCM/notification test files (18/18 in full-integration suite). No production push registration behavior or notification policy was changed. **N12 stays PARTIAL** until consented real device registration/recovery and delivery receipt are observed; test fixture green is not FCM service availability.

### R13 article content-integrity investigation (N08 remains PARTIAL)

Source investigation found existing SEO Auto-fix treated missing \`]/(\` Markdown links alone as permission to replace complete authored article content with an AI-generated draft, and invoked save/hero/readiness against the pre-\`setForm\` React render. New \`article-autofix-safe.ts\` pure guard and editor implementation preserve any existing body, FAQs and nonblank metadata, derive empty SEO fields without fabrication, and show AI suggestions **locally** for initially blank articles only; no automatic article publish/save/hero writes. Manual Generate with AI asks before replacing a nonblank body in the editor. Six new unit/source cases, combined five-file 49/49 PASS. N08 is **still PARTIAL** because proof of live bundle/import and disposable draft persistence/approval is separate, and the real article still needs original reporting, fact checks and human review. No production article was modified in this test.

## 9 November R15 main-branch integration evidence

- **All 37 owner IDs are preserved:** O01–O19, N01–N16, S01–S02. Source/UNIT is not a full production PASS.
- **Public review as full reading page (local implementation):** The review URL now loads a public-only session recap summary, a readable matchday journal, and the *complete* linked, already-published CMS article rendered with the existing escaped Markdown renderer. Private drafts and missing content are excluded; guest and signed-in feedback remain separate. Tests: `036-review-public-reader`, `023-slug-review-route`.
- **Article Brain (local implementation):** `article-agent-system-prompt.ts` is connected to hub, product and session generation; product location defaults to Malaysia/Kuala Lumpur metadata without inventing stock or fabric facts, and session rules keep actual check-in facts distinct from joined counts. A `review` kind has prompt rules but no standalone auto-review writer. `docs/content/article-topic-candidates-50.md` now contains 50 **research-only topic ideas** while the original active publishing queue remains at 10, not 50 published articles.
- **Play Page (local implementation):** Admin sidebar adds `Play Page & Ads` linked to existing Sponsors/Play tab and no duplicate editing authority. 375px/role/browser QA is open.
- **AdSense (local policy):** Disallows ad units on review input and recap routes; a separate eligible public article remains the canonical ad-capable surface. Approval, ad-slot configuration and content quality remain unverified.
- **N15 hero:** Main source at `cd7adba55` already implements request-bound generation, persisted stale leasing and tested failure handling. We preserved that newer code rather than merging a competing generator. Actual gateway/storage/browser proof remains OPEN.
- **N16 auto-fix:** Main source already includes authored-body/FAQ protection and previewed metadata edits. Production persistence and disposable QA remain OPEN.
- **Review XP:** Main includes a reviewed-but-not-yet-applied migration `20261109110000_spec036_review_feedback_safety.sql`. We did not install the competing earlier local migration. +10 feedback XP must remain separate from verified attendance XP. All schema changes require Phase C DB review + apply + live QA.


## R19 — 10 November: Humanizer v3.1.0 + authored-draft visibility (N08/N16 partial)

- [x] SOURCE: Upgraded the pre-existing project-local `.claude/skills/humanizer/SKILL.md` from 2.1.1 to upstream `blader/humanizer` v3.1.0 (MIT), retaining the single canonical skill. This is an editorial instruction, NOT an anti-detection or factual validation guarantee.
- [x] SOURCE: Minimal additive changes to `article-agent-system-prompt.ts` and the operational autopilot prompt require mark → revise → recheck on all four kinds, including compact session-story generation. Preserve verified source facts and truthful attribution.
- [x] SOURCE: Private `/admin/article-agent` now lists product-linked authored drafts excluded from unattended autopublishing, with direct editor links, before hero diagnostics. Read-only, role-guarded; no article ownership conversion or silent publish.
- [x] UNIT/STATIC: Focused prompt, MCP, autopilot lifecycle and policy suite 29/29 passed; TypeScript (`tsc --noEmit`) passed with 8192 MB heap; `git diff --check` and quick protected pre-push review passed. This is source-level evidence.
- [ ] RELEASE: Protected full pre-push gate, GitHub main fast-forward, Lovable import/deployment, 320/375/536 authenticated staff QA and independently verified live route remain separate required gates; do not mark N08/N16 fully accepted from source tests.
- [ ] CONTENT: Obsidian draft still lacks `metadata.auto=true`/`article_agent=product` and its long form contains unsourced apparel-performance and size claims not in the live catalog. Do not silently transfer ownership or publish it to satisfy a post count. Need source-backed editorial correction and explicit ownership migration policy.
- [ ] CAPACITY/EMAIL: Current private product AI lease permits exactly one generated product article/day (not ten). Ten/day requires a quota/lease/budget migration with concurrency, cost and quality tests. Daily admin email summary/delivery receipts still need implementation and provider confirmation. Google AdSense readiness audit 48 public stories, 0 qualifying source-backed articles, not ready; no approval promise.


### 10 November R20 scoped work (additional evidence, not full 37/37 acceptance)
- SOURCE+UNIT: Introduced persistent private editorial memory, verified GSC topic observations, a bounded 10-slot daily AI product-generator budget, safe in-place legacy product-draft repairs with original-content revision snapshots, and a Monday 09:00 MYT verified-admin weekly digest with provider idempotency and hashed receipts. Added admin-only MCP planning prioritization and read-only MCP memory/digest status.
- PRODUCTION DB: Migration applied; three existing run receipts survived unchanged and the three new tables are RLS-protected against anonymous and authenticated reads. No live content/paid transaction was mutated.
- SOURCE QA: 48/48 expanded focused tests, 36/36 final MCP/prompt/policy/lifecycle tests, TypeScript success and static diff review 0 issues. The next protected main push and independent Lovable compile/import/public browser verification are not yet included in this line.
- OPEN: The owner wants ten high-quality pages/day and 50 total; these are *maximum capacity and candidate plans*, not publication receipts. Hub/review standalone generation, delivered weekly mail receipt, and complete acceptance of all 37 annotations remain open.


### R21 — 10 November 2026: concise source-backed product guide publishing

- [x] [PRODUCTION EVIDENCE] After R20 import/deploy, HTTP 200 authenticated Article Autopilot receipt: GSC 100 query rows, planning memory 18 successful writes, two admin weekly emails accepted by provider (NOT recipient-delivery proof), hero budget not charged, one existing Obsidian product-linked article repaired IN PLACE with private before-copy revision. Published zero because generic 600-word/three-section product limits and a product PDP link omitted from internal link count. Article 345 words/two substantive sections/four FAQs, real linked catalog asset; source-confirmed ten size variants, three packages, MYR 35 base price. Source still has unsupported size-chart claim that requires correction.
- [x] [SOURCE] Product-specific SEO readiness now credits the verified internal PDP link and accepts a factual, substantive 300-word buying guide; generic sport × city hub still requires 600 words/two internal navigation links. Product publisher minimum 300 words and two real sections, plus mandatory source facts, unique canonical, buyer FAQs, original photo, readiness ≥80 and unsupported-claim negative gate. Not a blanket reduction for other article kinds.
- [x] [SOURCE] Conservative automatic correction of unverified size-chart availability assertions in agent-owned unlocked product draft body/FAQ; saves an independent private pre-edit revision and uses article updated_at compare-and-swap BEFORE readiness or publication. Dry-run does not mutate. Product generator instructions prohibit inventing a chart or unverified dimensions.
- [x] [UNIT] Product readiness, concise-guide 300-word threshold, facts/author/hero/FAQ/CTA, unsupported size-chart negative control, existing manual locks and full lifecycle integration: 25/25 tests passed. Full TypeScript, protected push, Lovable import, live Obsidian publication and post-publish IndexNow/GSC checks are NOT yet marked complete.
- [ ] [ACCEPTANCE] Article must be publicly readable, indexed only when actual canonical/robots/sitemap say eligible, and visibly link to live product on both mobile/desktop. Record independently verified publication URL and Google Search Console status; no guaranteed indexing, ratings or AdSense approval.

## Follow-up owner annotation: R24 new mobile editorial reading experience (10 November 2026)

The 37-row matrix above is a historical baseline. This is a **new 38th substantive request** (new screenshot comment 1); second screenshot comment `.` identifies the same article region and adds no distinct acceptance requirement. The original rows and their PARTIAL/BLOCKED statuses are unchanged.

| New observation | Source/implementation evidence | Acceptance still required | Overall |
|---|---|---|---|
| N17 · CMS blog typography and product CTA | Owner screenshot shows tightly packed text and dash-list paragraphs. Shared safe Markdown parser, editorial typography CSS, real catalog-linked product CTA, FAQ shape fix, reduced-motion styling, new regression tests under R24. | Protected source release, Lovable import/deploy, Chrome/real-device 320–desktop and text zoom QA, CTA navigation and conversion telemetry, product unavailable negative test on production fixtures. | PARTIAL |

## Follow-up owner indexing request: R25 (10 November 2026)

The original 37-observation matrix is preserved above; N17 mobile article presentation was added in R24. This separate new explicit owner demand is tracked as **N18 · Automated Google discovery and indexing diagnostics**, not evidence that the existing 37 rows are complete.

| New observation | Verified source/evidence | Unproven acceptance | Overall |
|---|---|---|---|
| N18 · All public blogs discoverable and continuously monitored in Google | Google Search Central policy verified: sitemap submission is a hint, not forced indexing. Live robots and 8 child sitemaps 200, 1 eligible CMS article + 17 permanent public guides. Source R25 adds bounded daily Google URL Inspection, private RLS history, explicit admin reporting and separate cron schedule. | Migration application, active scheduled receipts, real GSC provider inspection statuses, Google-selected canonicals, all-URL rotation, content remediation for poor-quality session stories, and search indexing itself. Google decides inclusion. | PARTIAL |

The new index-monitor work does not make cancelled, ungrounded, QA, private or intentionally noindex material indexable. Those rows are excluded for concrete safety and quality reasons, not due to missing automation. External seller onboarding, paid checkout, device push and other earlier owner annotations remain individually PARTIAL/BLOCKED as specified above.

## 10 November 2026 production addendum: Google inspection and all-blog reading scope

- **N18 actual live Google results:** `cron.job` 364 active, first 2026-11-10 04:35 UTC receipt `succeeded`; correlated `net._http_response` HTTP200 confirms 18 eligible public blog URLs, 8 inspected with zero provider errors, 4 `PASS` and 4 `NEUTRAL`. Private persisted URL Inspection rows show 4 `Submitted and indexed` with matching Google/user canonicals, 1 `Discovered - currently not indexed`, 3 `URL is unknown to Google`. Neither Google indexing of all URLs nor AdSense approval follows from these observations. The Obsidian product article was not in this first eight-URL batch. RLS protects the inspection table.
- **N18 remaining:** daily eight-URL rotation must cover the other ten URLs, real GSC verdicts/canonical choices must be tracked and any genuine crawl/quality deficiencies repaired. Stay within the Search Console API's permitted read-only URL Inspection and sitemap PUT contracts; ordinary blogs are ineligible for Google's restricted Indexing API.
- **N17 source gap discovered (R26):** the 16 static `/blog/...` sports guides use separate shared `BlogPost` markup with 15px prose; the new CMS/review `ilwir-reading-content` class had not reached them. Source now applies the same reading hierarchy to those permanent guides, preserves authored paragraphs/CTAs, and standardizes MYT dates. 23/23 focused tests pass. Until public mobile/text-zoom and review acceptance, N17 remains PARTIAL.
- **Original 37 row-status audit:** 31 PARTIAL, 5 BLOCKED_EXTERNAL, 1 NOT_PROVEN. The 2026-10-28 master task ledger and generated 392-open-checkbox snapshot are older than this Spec 036 matrix and must not be presented as a current verified inventory.

### R27 additional N17/O01/O14 evidence (pre-order trust and measurement)

Live staff MCP reports Obsidian Energy `preorder=true`, 30 variants, zero recorded available stock, and price tiers RM35/RM75/RM110. That is *not* an in-stock buy-now offer. The source-driven article product CTA now reads this flag and prepares pre-order-specific copy/link labels while keeping checkout and stock truth solely on the PDP. The source also implements click-only, consent-gated GA4 attribution; no monetary value, user identity, purchase events or visitor tracking without consent. Last 7 days: 60 store views, 54 product views, 1 add to cart and zero recorded paid orders. All N17/O01/O14 require live/browser/provider evidence before full PASS. Existing owner rows remain historically unchanged.
