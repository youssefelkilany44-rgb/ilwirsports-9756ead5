# Spec036 R186 — Original sports guide article autopilot (17 Nov 2026 MYT)

## Why this is new work, not a duplicate
- Main through PR #105 already includes R185 Golden and R184 payment fixes. These are untouched.
- Production read-only 17 Nov: 15 original sport guides published 12 Nov, all metadata.auto=false; most lack distinct hero assets; typical ~635–1204 words. They are manual-owned and not silently rewritten, lengthened, republished or adopted by this patch.
- Existing hourly ilwir-article-autopilot is active at minute 17, but runAutopilotTick generated product-linked content and recorded GSC research, not editorial sport guides. The requested 3–5/day goal is not achieved by an active cron.

## Implementation boundaries
- Independent source-backed guide lane in src/lib/article-editorial-autopilot.server.ts, called by the existing authenticated hourly worker; no new public endpoint, schema, SQL policy or cron migration.
- One guide attempt maximum per hourly tick; durable (MY-day,kind=hub,slot) claim, default 3 attempts/day, configurable ILWIR_AGENT_EDITORIAL_DAILY_LIMIT 0–5; invalid config fails closed; ILWIR_AGENT_DRY_RUN=1 respected. This is an ATTEMPT LIMIT, not a guaranteed publication count.
- Eighteen finite, distinct curated sport-guide questions. No generated SEO doorway/localization slugs; no variant reprinting. Existing articles across all statuses checked before picking; title similarity blocks near-duplicates.
- 17 Nov HTTP proof: /sessions, /clubs, /futsal-kuala-lumpur, /badminton-petaling-jaya, /football-kuala-lumpur and relevant /og/cards/ sport card assets checked as public endpoints. No links to nonexistent /padel-kuala-lumpur, /pickleball-kuala-lumpur or /basketball-kuala-lumpur (all returned 404). Source pack includes only ILWIR public navigation, not a claim to have visited particular venues.
- Existing editorial system prompt requests natural, humanized writing. Model aims 2,100–2,600 words; hard 1,800–3,400 range with at least seven substantive sections, useful FAQ, an actionable example/checklist, verified sessions/clubs links (and verified sport hub where available), rejection of unsourced links, invented firsthand claims, repetitive padding and invalid metadata. Specific game plans are hypothetical, never source-free claims about real matches.
- Author is ILWIR Editorial with accurate AI-assistance disclosure; never invent independent reviewer, founder authorship, player testimonials or venue visits.
- The agent INSERTS its own new article as draft; independently invokes existing CMS readiness report and requires score >=80, verdict not blocked, before CAS status-only publication. No pre-existing article body is edited or adopted. Hero source uses a real hosted ILWIR sports OG card; no fictional venue photo or new image generation. Sitemap submission after confirmed publication is best-effort, not Google indexing proof.
- Durable attempt receipts distinguish failed, skipped/quality-blocked and completed/published. When sourcing, provider, budget, generated content, readiness or CAS fails, publication stops. No database migrations, payment, XP, member, role, review or customer record changes.

## SEO and conversion
- New guide intents avoid duplicating the already indexed /futsal-kuala-lumpur and /badminton-petaling-jaya primary conversion hubs.
- GSC three-month demand map is separately stored in OpenSEO. Search Console reports observed queries, not literally zero-impression keywords.
- Google Search Central has no preferred word count and warns about mass search-first publishing: https://developers.google.com/search/docs/fundamentals/creating-helpful-content. Publishing capacity must never bypass useful content checks.

## Acceptance
- [x] Source isolation and manual ownership policy.
- [x] Dedicated R186 pure policy test (6 focused checks) for topic uniqueness, no 404 city hubs, verified links, depth, no invented firsthand claims, non-repetition, insert-only/CAS wiring.
- [ ] Protected 8GB TypeScript and pre-push guard, peer-reviewed PR and merge only when green.
- [ ] Lovable exact merged source, deploy, first production hourly run receipt, real article URL HTTP 200/readability, explicit CMS published count.
- [ ] Human editorial quality and real provider facts, meaningful SEO/GEO/AEO engagement; GSC indexing and clicks are separately measured and not guaranteed.
- [ ] Authorized live staff/customer contact A183–A189, admin support inbox and paid/free host acceptance remain separately OPEN.
