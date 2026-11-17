# ILWIR SPORTS: always-on SEO / AEO / GEO editorial operating contract

**Owner:** Spec 036. **Reviewed:** 2026-11-18 (Asia/Kuala_Lumpur). **State:** R193 foundational safety; full continuous pipeline **NOT yet implemented**.
**Canonical evidence:** `specs/036-storefront-admin-confidence/tasks.md` + `HANDOFF.md`; newest GitHub `main`; Lovable exact commit; deployed `x-deployment-id`; production `article_agent_runs`, `articles`, Google Search Console and GA4. Never confuse scheduled cron success, an agent receipt, a deployed build and Google indexing.

## Goal and scope
- Editorial ambition: **5–10 qualifying published pages per Malaysia calendar day**, subject to independent source verification, distinct search intent, existing page coverage, editorial gate and an explicit AI spending budget. **Never pad low-value or duplicate pages to fill a quota**; report qualified-publish deficit and its reason. R193 raises the hub daily *attempt* default to 5 and configurable ceiling to 10; **published != attempted**.
- Product event goal: every **new, active, catalog-visible, published** product should be considered for a product-grounded guide and supporting internal links. Reuse the **existing** `runAutopilotTick` product discovery, `maybeAutoDraftProductArticle`, `repairExistingProductArticle`, existing CMS readiness, manual locks, CAS and backing revisions. Product creation is not permission to auto-publish fabricated specifications, testimonials, merchant offers or photos.
- International demand: discover demand per country/language from GSC and a verified service/fulfilment footprint; publish actual local sports/session/club pages only when an authoritative real entity/source exists. Do not manufacture dozens of city/venue doorway pages, fake Google Maps entries or unverified translations. Match currency, stock, fulfilment and `hreflang` to real offerings.
- Article Agent is already an **hourly server/pg_cron** pipeline (job 363 at minute 17), plus separate scheduled CMS publish and session article workers. The owner PC and WorkBuddy app are **not** required to stay awake for that service. WorkBuddy expert teams cannot magically run on a cloud host solely because they appear in the local desktop UI.

## Existing verified receipts — do not rebuild
- R186 hub writer: 18 **finite** curated topic definitions, AI gateway, 1 guide per hourly tick, CMS draft/readiness, unique slug/title dedup, 1800–3400-word gate, only verified public ILWIR links, original worked example, manual-lock and CAS protection, publish receipts + GSC sitemap submit. Four hub articles published; a rejected example was kept out. Finite seed inventory is the throughput ceiling; raising cron rate alone cannot create endless original topics.
- Existing product lane includes first-party product source verification, draft/repair, live product rechecks, version backups and product article publication. Do not add a second competing publisher.
- Existing GSC: 14 Aug–14 Nov real futsal/badminton search demand. R192 Journal sport deeplinks, conversion CTAs and canonical /blog have been merged; deployment request `a4861ecc-0aed-4daa-9c1b-648e422cf88b` verified by HTTP response header. Google /blog was previously Discovered-not-indexed, which is not solved merely by adding meta tags.
- GA4 currently does not list verified session join, paid booking or host-created actions as key events; these need separate properly consented, privacy-safe measurement. OpenSEO AI visibility prompts exist, but tracker had no completed run and was disabled; do not invent baseline AI citations.
- OpenSEO first-party GSC final rolling 3-month country baseline, reviewed 18 Nov: Malaysia 2,308 impressions/79 clicks; UK 96/0; Indonesia 52/0; Singapore 43/3. These small non-Malaysian samples do not justify global venue claims or fake city SEO pages. Verify sellable shipping/session footprint and country-specific conversion before international content expansion.

## Orchestrator and specialist review team (first-party role definitions)
Model these as independent **server workflows**, not clones of local proprietary agent prompts.
| Stage/role | Evidence input | Auditable output and guard |
|---|---|---|
| 1. Demand & Keyword Intelligence (OpenSEO / GSC analyst) | Actual queries/pages, trend, country, search intent, product catalog | Candidate topics with GSC evidence date, landing-page owner and negative duplicate-intent check. Never claim keyword metrics from a paid service without a receipt. |
| 2. Topic Map & Planner (SEO strategist) | Candidate queries, existing article index, product/session/club IDs | Proposed canonical target; update existing stronger page before creating a near-duplicate. Priority: purchase/join intent over unrelated generic traffic. |
| 3. Source & Local Maps Fact Checker | Server-owned product description, authorized public booking/club/venue links, event times and geo provider | Provenance pack with timestamp, URL, claim inventory and source freshness. Never invent nearby venues, current prices, review scores or opening hours. Maps are evidence/venue discovery, not an automatic ranking trick. |
| 4. Writer (original sports editor) | Approved brief plus verified fact pack | Unique body, practical worked example and FAQ, disclosed AI assistance, honest sources, descriptive internal links. No counterfeit personal experience. |
| 5. Editorial Quality Panel (SEO Content Team) | Draft, source pack, manual authorship locks | 7 roles: content strategy, keyword mapping, technical SEO, editorial/factual integrity, accessibility/readability, link review and conversion ethics. Block plagiarism, stuffing, invented claims, self-promotion, thin pages and accidental manual-body replacement. |
| 6. CMS Publishing & Security Reviewer | Agent-owned draft, CAS version, readiness score, media rights | Publish ONLY when gate passes; event receipt, no duplicate slugs, bounded image jobs, public readable page, article/schema/canonical + sitemap entries. User edits/manual_lock win races. |
| 7. Content Distribution Team | Published URL and channel permissions | On-site relevant product/session/club links first; later opt-in social/email drafts through consented channels. No unsolicited bulk spam, platform scraping or unauthorized cross-posting. |
| 8. Conversion & Closed-loop Analyst (Windsor/GA4/GSC) | Indexed pages, canonical clicks, verified join/purchase events and operational costs | Weekly organic cohorts by region/device, CTR, engagement, joins/bookings, cost/article and quality failures. Suggest revisions only after evidence; do not rewrite manually authored work. |
| 9. SRE/MCP Security | Cron invocation AND HTTP endpoint receipt, queue lag, OAuth refresh/rotation, deployment SHA | Error/retry/timeout logs, stale manifest detection, authorized echo baseline, fail-closed alerts and runbook. Never bypass MFA, revoke checks, RLS or token expiry to simulate 'forever' login. |

**WorkBuddy UI mapping (owner's screenshots, not an API integration):** SEO Content Team -> roles 1–6; Marketing Campaign Team -> demand and channel plan; Content Distribution Team -> role 7; One-Person Company Team -> budgeting and operating review; Software/Engineering teams -> role 9. They are installed desktop expert teams, NOT automatically provisioned server agents. A future integration needs a documented supported export/API, explicit licenses, secrets management, a dedicated worker and verified delivery receipts. Never copy full third-party personas/skill text or session credentials into a public repo.

**Windows skill catalog:** `C:\Users\joo\.claude\skills`, verified online on 18 Nov. Read SKILL.md for each applicable folder. Applicable: `agent-team-orchestration`, `agent-mcp-builder`, `seo`, `marketing-seo-ops`, `marketing-content-ops`, `marketing-closed-loop-analytics-upgrade`, `marketing-agentic-search-optimizer`, `marketing-aeo-foundations`, `code-review`, `spec-kit`. Some skills describe optional experimental WebMCP/llms.txt and unavailable Ahrefs credentials: do NOT assert Google ranking benefit or turn on telemetry/paid vendor calls. Follow official Google guidelines where third-party skill advice conflicts.

## End-state durable pipeline (R194+; not yet present)
```
Cron / Verified Product Published Event / Real Session or Club Update
  -> source event inbox (unique event key + replay-safe cursor)
  -> GSC + GA4 demand snapshot (server API needs its OWN approved OAuth credentials)
  -> keyword/topic map by real country, intent, existing target
  -> dedup + intent + evidence gate -> source pack + expiry/permissions
  -> limited AI write budget -> authoring -> independent fact/SEO/UX panel
  -> licensed media / CMS readiness -> CAS guarded agent-owned publish
  -> internal links to verified live sessions/products/clubs + sitemap/IndexNow
  -> after-crawl GSC + GA4 conversions + revenue review -> refresh/defer/retire
  -> weekly admin digest with every publish URL and every skipped reason
```
Each transition needs an immutable audit receipt; reserve daily capacity with an atomic DB claim. A **provider-charged** quality-blocked attempt must never be reclaimed. A pre-provider empty-scan reservation can be reclaimed only when its persisted detail proves it never incurred a model call. Cap in-flight work and ensure retries cannot double-charge or republish the same slug.

## Acceptance dashboard (always separate statuses)
- **Publishing:** today MYT: eligible candidates, generation attempts, actually published, quality blocks by reason, blocked drafts, product-trigger latency, article word count **without padding**, human corrections, provider usage/cost.
- **Organic:** valid indexed canonical URLs (not only submitted sitemaps), GSC non-brand impressions/clicks/CTR by query-to-page and country, share of relevant session/product clicks, GA4 verified funnel conversions and attributed orders. No guaranteed ranking/indexing.
- **Distribution:** active permitted channels, links sent/published, delivery receipts, unsubscribe/consent, referred qualified visits; social accounts cannot be assumed connected from the ChatGPT app.
- **Reliability/security:** scheduled vs actually completed HTTP cron, age of last successful article, rate-limit, recoverable retries, duplicate/stale job, P0 auth guard, error-free MCP echo by *connector version*, token rotation and consent status.
- **Economics:** daily/monthly maximum spend and provider-specific call counts; reserve capacity for urgent product changes before optional bulk editorial.

## Follow-up queue (not complete)
- [x] R193: reviewed live publication receipts and exact cap/slot code; identified budget re-claim risk and added code/tests; restored removed preview A->B->A auth guard in isolated branch.
- [ ] R193 protected full guard, PR/merge, Lovable import, exact live deployment fingerprint, anonymous 320/375/1280 journal tests, and production receipt proving no overspend (never run paid model QA just to test a cap).
- [ ] R194: authenticated GSC/GA4 server API integration (not ChatGPT connector permissions), duplicate-intent map, original source-backed expanding topic queue, hard cost cap, quality/recency review and target 5–10 *qualified publishes* when defensible. Until then no endless production quota claim.
- [ ] R195: product-published event inbox (or robust incremental scan), rights-safe product fact pack, product-specific articles / internal link patch with manual author and catalog state safeguards. Baseline existing hourly product scanning BEFORE altering it.
- [ ] R196: country-locale demand validation, real venue/service coverage, multilingual QA, correct region pricing/shipping, cross-border consent and hreflang where justified. No fake maps listings.
- [ ] R197: content distribution consent/auth/channel receipts and verified attribution; no silent social autopublishing.
- [ ] R198: ILWIR connector 15 internal echo error vs connector 17 healthy, OAuth metadata/refresh rotation and obsolete cached manifest, infrastructure health/retry. **No forever credential promise**.
- [ ] R199: verify Lovable Security UI latest critical host custom email and revoked digital download access. Bot source mitigation alone != closed exploit; run authorization/revocation real tests.
- [ ] All existing Spec036 A001–A197 and newer security annotations retain their own independently tested acceptance gates.

## Official references
- Google: https://developers.google.com/search/docs/fundamentals/using-gen-ai-content (scaled low-value AI content is not an SEO strategy)
- Google AI features: https://developers.google.com/search/docs/fundamentals/ai-optimization-guide (core SEO, not magical GEO markup; llms.txt not needed by Google)
- Google indexing: https://developers.google.com/search/help/crawling-index-faq (sitemap never guarantees indexed)
- OAuth security BCP: https://www.rfc-editor.org/rfc/rfc9700.html (refresh token rotation/expiry/revocation)
- MCP security: https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization (token audiences, refresh, HTTPS and PKCE)
- Competitive observations (vendor claims, not evidence of ranking lifts): https://www.tryautoseo.com/ and https://apps.shopify.com/autopilotseo — scheduled blogs, keyword planning, schema, internal links, GSC and conversion claims. Existing ILWIR product/session data can provide a more differentiated factual layer.
