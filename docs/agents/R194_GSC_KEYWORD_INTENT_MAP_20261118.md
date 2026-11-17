# R194 — Google Search Console intent map & factual-publishing safeguard (18 Nov 2026 MYT)

**Evidence status:** first-party OpenSEO/GSC suggestions read 18 Nov; these are *position-based opportunities*, not verified search-volume estimates or conversion forecasts. Existing canonical owners and pages are taken from the current ILWIR SEO project, not guessed SERP positions. Do not create doorway city pages to fill quotas.

| Observed query | Search Console opportunity | Existing page owner / recommended action |
|---|---|---|
| bangsar futsal court | close to top 3 | Review the existing Kuala Lumpur futsal-court guide; add Bangsar facts only after verifying named venues and dates. Never invent local courts. |
| futsal nearby | close to top 3 | Improve /futsal-kuala-lumpur session discovery explanations, point to actual current /sessions listings. |
| near me futsal | close to top 3 | Same discovery-intent cluster as futsal nearby; **do not** make a near-duplicate page. |
| futsal court | close to page 1 | Review /blog/best-futsal-courts-kuala-lumpur, add venue-checklist utility and honest court-versus-session distinction. |
| court futsal | close to page 1 | Same court-selection cluster; update existing page, not a second variation. |
| badminton pj | close to page 1 | Improve /badminton-petaling-jaya for joining sessions; link /blog/badminton-petaling-jaya-courts for venue selection. |

**Other current evidence:** OpenSEO property is connected and saved six research seeds without paid volume research. The AI-visibility tracker has six prompts and three engines but no completed observations and is disabled; GEO citation rates cannot be inferred. ILWIR Article Brain CMS snapshot has 80 published / 90 total (62 session stories, 27 guides, one store article) as of 18 Nov; two generated draft attempts failed quality gates, one guide was successfully published. This is NOT a Google-indexed-page count.

## Agent orchestration decision

- **Rank existing page improvements before new titles.** A keyword cluster must have exactly one intended canonical page, source evidence date, search intent, content-owner/manual-lock status and a conversion goal.
- **Product trigger:** a newly published and catalog-visible product is considered by the already existing product lane. Use verified variant, image rights, physical/digital fulfillment and price evidence. Never copy product descriptions into made-up testimonials or promise a paid launch.
- **Session trigger:** only real public details may populate upcoming-event discovery; completed-session articles require verified facts and privacy-safe permissions. Preserve noindex for thin/private stories.
- **Editorial factual gate:** the first-party-only source pack does not verify medical/nutrition requirements, official sport law, or exact real venue dimensions. R194 source rejects unsourced categorical claims, while explicitly hypothetical dimensions remain allowed. CMS score is not independent factual verification.
- **Revenue/measurement:** distinguish GSC impressions and clicks, GA4 consented sessions, server-confirmed joins, paid payment receipts and purchase conversions. Do not treat click or join-intent as a paid booking.
- **Worldwide expansion:** prioritize Malaysia and verified cross-border offerings, use international GSC by country/language for research only until real availability, shipping/service scope and translation review exist. Never fabricate worldwide venue maps.
- **Distribution:** after live published receipt, update sitemap/canonical, internal links, relevant opt-in channel drafts and later scheduled publishing only with platform authorization. No bulk unsolicited messages.
- **Operational safety:** rate/credit caps, unique topic IDs, CAS manual locks, dead-letter retries, provider-failure diagnostics, live deployment fingerprint, rollback and alerts. Token expiry and refresh rotation must remain secure; no forever-valid bearer token.
- **Expert teams:** the canonical architecture and PC expert catalog already exist in `docs/agents/ILWIR_AUTOPILOT_SEO_AEO_GEO.md` and `docs/agents/PC_SKILLS_CATALOG.md`; do not mirror private vendor prompts, token files or 1,779 complete local skill bodies into a public repo.

## Honest acceptance ledger

- [x] Inspect current GitHub main, Lovable source, Article Brain private receipts and OpenSEO real GSC keyword suggestions.
- [x] Create ranked intent-to-existing-page map without fabricated search volumes.
- [ ] Run focused R194 guard and protected full TypeScript/release checks; then separate merge, Lovable sync and exact live x-deployment-id.
- [ ] Confirm no false-positive rejection for valid hypothetical examples in production, and verify factual repair of already-published AI articles.
- [ ] Integrate a durable dynamic search-intent topic queue using server-owned GSC/GA4 credentials; no API proxy from a desktop connector presumed.
- [ ] Add event-driven product marketing receipts, consented distribution, quality alerts and publisher backpressure.
- [ ] Verify MCP legacy v15 versus responding v17 issuer/audience, canonical redirect, OAuth refresh/rotation, stale client schema and actual error records without weakening authentication.
- [ ] Finish Spec 036 A001–A197 production/device/provider acceptance and Google indexing receipts; source merge alone is not acceptance.

## Windsor.ai cross-check — 23 Oct to 15 Nov 2026 (connected first-party accounts)
Source: Windsor.ai connected Search Console domain property `sc-domain:ilwirsports.app` and GA4 property `539010945`. Windsor's current trial limits historical pulls to the last 30 days; an Aug–Nov range was refused, so this is a **shorter period** than the OpenSEO 3-month baseline. GSC returned 100 query rows (returned subset, not proof of all possible queries):

| Query | Impressions | Clicks | Avg position | Decision |
|---|---:|---:|---:|---|
| futsal near me | 121 | 1 | 8.36 | Improve real session-discovery hub; intent overlaps futsal nearby |
| court futsal near me | 71 | 0 | 7.99 | Improve existing KL court-selection guide, not duplicate |
| futsal court near me | 44 | 0 | 7.41 | Same court-choice cluster, source-check any factual venues |
| badminton near me | 43 | 0 | 6.49 | Improve existing PJ badminton discovery hub |
| pj badminton court | 29 | 0 | 9.86 | Improve PJ court guide and link to sessions |
| badminton court near me | 20 | 0 | 8.35 | Same court-selection cluster, not new doorway |
| futsal court | 16 | 0 | 17.00 | Existing KL guide, keyword wording review |

GA4 sessions by channel for the same dates: Direct 2,853; AI Assistant 128; Referral 98; Organic Search **45**; Organic Social 2; Unassigned 1. Returned key-event conversion count was **0 in each channel**, not proof that real bookings or store payments never occurred. Check whether `session_join_confirmed`, `host_session_created` and actual purchase receipts are correctly instrumented and configured as GA4 key events, before making conversion claims. Do not double-count query variants or equate Search Console impressions with visits.
