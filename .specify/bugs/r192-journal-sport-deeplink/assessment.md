# Spec036 R192: Journal sport deep-link does not filter

## Assessment — verified source mismatch
- Sport hub links from src/lib/sport-hub-content.ts use /blog?sport=<sport-slug>.
- src/routes/blog.index.tsx previously ignored the query string and displayed every CMS/static article, misleading readers who clicked a sport-specific link.
- Static POSTS contained all sportSlug=null despite descriptive slugs, making a naive sport filter hide relevant guides.
- GSC final Aug14–Nov14 2026 confirms organic search demand for futsal near me and badminton near me and blog index "Discovered – currently not indexed"; indexed sport hubs should link readers to relevant guides, never make an ungrounded promise of indexing.
- Original /blog SSR metadata already self-canonical and Blog JSON-LD. Do not add query-variant SEO pages or change CMS status.

## Proposed remediation
1. Validate bounded sport query at route boundary, show dynamic and explicitly known static guide cards matching sport, support view all.
2. Preserve /blog as the sole canonical and leave existing author text, article status, sitemap and publication agents intact.
3. Add visible /sessions and /clubs CTAs for all readers, linking editorial discovery to actual service.
4. Tests for query validation, classification, filtering, CTA and canonical, plus complete TS/security gate and live browser QA.

## Scope/risk
Client/SSR route presentation only; no auth, subscriptions, posts, CMS or payment records mutate. Google indexing depends on Google crawl and content quality; no guarantee.
