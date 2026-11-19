# Spec036 R217 — evidence-backed editorials without retry spending

## Evidence: production on 19 November 2026

- Production CMS had 87 published and 12 draft articles after five new user-requested guides were published and independently checked live.
- The hub/article worker's previous Malaysia-day five slots included 1 completed article, 1 quality-blocked draft, 2 invalid JSON provider responses and 1 65-second timeout.
- cron.job calls /api/public/hooks/article-autopilot hourly on minute 17 with a 90-second HTTP timeout. The worker gives the Lovable AI provider 65 seconds inside that request.
- Daily allocation is by **paid generation attempt**: it is NOT five guaranteed published articles, and an abandoned or quality-rejected attempt is not free to retry.
- The original finite curated editorial seed bank had 18 topics, the majority already present. Unbounded AI topic cloning would not be a safe answer.
- Existing app article engine skill requires real information gain (live ILWIR data, walked app journey or attributed owner note); generic blog prose alone is not sufficient.

## R217 implementation

1. Before claiming any paid AI slot, read the actual sport ID and future scheduled, public session rows from the production database. Require an exact count and complete retrieval; 500-row pagination truncation, missing sport or source error fail closed as source_unavailable without spending.
2. Compute an aggregate by sanitized city, no player names, personal data, payment, private bookings or real-time seat claims. Embed a clearly timestamped factual markdown table, query definition and live sessions link in each future accepted guide. Record the same evidence in article provenance metadata.
3. Retain the gateway endpoint/model, 65-second timeout, five-attempt default (hard maximum 10), provider-outage circuit breaker, one article per hourly tick, strict JSON parsing and no reissue after failed provider output.
4. Prefer about 1150–1600 useful, original words over long latency-heavy output, max 8000 generated tokens. Internal depth gate 1100–2400 words (NOT a Google ranking rule). Preserve seven distinct sections, 4+ substantial FAQs, unique approved links, worked examples, anti-padding, supported factual claims, CMS readiness >=80 and CAS publication after an agent-owned draft.
5. Add ten finite, differentiated sports-guide intents for continuing work, not invented location pages or unlimited 5/day SEO quota filling. Verified first-party source links only and GSC signals remain just intent hints.
6. Do not change or publish manual/human drafts, previous guides, existing session articles, product articles, account credentials, financial state, event payments, or Google indexing status.

## Acceptance

- Verify source read uses public + scheduled + future, complete pagination and exact count. Test zero session count, invalid city text, unknown sport, missing source and database outage.
- Test source evidence is acquired before AI budget reservation, and identical enriched content reaches both initial draft and CMS readiness (no post-gate body mutation).
- All previous editorial provenance and provider-output tests pass; protected pre-push gate with tsc, tests, lockfile, security and migration checks pass.
- Deploy only from exact merged GitHub SHA after Lovable imports it. Do not use Lovable AI editing credits. Check x-deployment-id, HTTP 200, new guides unchanged and session R216 redirects intact.
- After the **next Malaysia-day** scheduler run, validate real paid-claim receipts, measured completions and whether provider failure rate changes; no success-rate claim without those observations.
- This is a reliability improvement, NOT a claim of Google indexing, AEO citation, AdSense approval or a guarantee of 5–10 daily publications.

## Source guidance

Google Search Central: https://developers.google.com/search/docs/fundamentals/creating-helpful-content
Google generative AI content guidance: https://developers.google.com/search/docs/fundamentals/using-gen-ai-content
Google AI visibility guide: https://developers.google.com/search/docs/fundamentals/ai-optimization-guide
