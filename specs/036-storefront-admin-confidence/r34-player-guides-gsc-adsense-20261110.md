# Spec 036 R34 — evergreen player-guide authoring + truthful GSC empty data (10 November 2026)

## Scope and owner annotations
Derived implementation lanes under original 48 owner screenshots: A39 (Article Brain/autonomous source and search), A44 (SEO Articles/Insights/Findings/Audit/Scan), earlier blog author/format asks and the AdSense readiness requirement. **No new owner screenshot number.**

## Production evidence before change
- Live Article Brain cron and GSC monitor are running. GSC `seo_index_inspections` has eight URL observations, four PASS, four unconfirmed. `gsc_snapshots` reports zero clicks/impressions. Never use this as proof of no demand on every keyword/day.
- Site AdSense read-only staff audit: `ads.txt` correctly serves publisher line, robots permits Mediapartners-Google, seven trust pages HTTP200; **49 published CMS articles but only ONE source-backed score>=60 article**, versus the site's *internal* editorial benchmark of 15. This benchmark is not Google's required article count. AdSense status remains external/unverified. The site's ad meta exists while loader/script is off.
- `readSearchSignals` classified a successful Google Search Analytics response with omitted `rows` as invalid. Google's published schema makes `rows` optional when there are zero results: https://googleapis.dev/nodejs/googleapis/latest/searchconsole/interfaces/Schema%24SearchAnalyticsQueryResponse.html and official google-api-python-client example. Returning empty query data must not be confused with HTTP401/429/connector timeouts.
- A source-backed, original evergreen "Joining an ILWIR Sports Session" guide was prepared and inspected through the staff MCP **preview only**. The preview scored **48/block** because the CMS SEO gate was designed for sport×city hubs or product pages: it required a sport, city, club and real session in that city even for general cross-sport user guidance. Its Markdown links to `/sessions`, `/about` and `/sports-malaysia` counted as zero because the old regex only counted child paths. **No draft was persisted or published from this preview.**

## Source fixes
- [x] **R34-S1** Add explicit ArticleKind `guide` sentinel (`sport_slug="guide"`) alongside existing `store` and strict `hub`. Unknown/missing kinds remain geography-gated; generic guides are not falsely labelled football, a city, or a product. UI article focus now exposes Player guide / Store / regular sports.
- [x] **R34-S2** CMS readiness has a guide-specific sessions navigation chain, factual public internal-link parser supporting section root routes, 600-word guide expectation, three FAQ entries, verified editorial author profile and originality checks. Guide hard requirements do not allow thin/unattributed posts to reach "publish" by collecting unrelated points; hero is optional and first guide need not have a sibling article.
- [x] **R34-S3** Store product gates remain product-only; sport-city hubs retain all six strict graph checks. Source-bound product hero rejects arbitrary relative or enum strings; one old test expected an unverified relative image and was corrected to assert this current safety policy (not bypassed).
- [x] **R34-S4** Real Search Console keyword response with `rows` omitted is now **available with zero observed keywords**; malformed rows and HTTP errors remain separate explicit unavailable states. This improves automated research diagnostics without fabricating traffic.
- [x] **R34-S5** AdSense readiness staff tool now labels 15 qualified articles as an **internal quality heuristic, not Google's approval rule**. No attempt to turn on ads before AdSense authorizes.
- [x] **R34-QA** Five focused suites (article-kind, GSC signals, AdSense MCP, SEO article JSON-LD, SEO tabs) **42/42 PASS**. Full protected TypeScript and production release gate pending.
- [ ] **R34-D1** Protected GitHub main push and Lovable import of guide/readiness changes; verify staff MCP preview now gives source-backed guide a correct quality score without fake sport/city.
- [ ] **R34-D2** Create and independently review/publish an original guide through staff MCP preview+confirm after new readiness code deployed, verifying its editorial source metadata, public canonical/OG, mobile readable format, no FAQ duplication, indexable eligibility and Article Brain memory. A preview token alone is not creation.
- [ ] **R34-D3** Improve site AdSense *qualified* count by truly original sourced content over time, not by altering the internal threshold, bulk generating duplicates or claiming approval. 5–10 **candidate research** daily is not a promise that every candidate deserves public publishing.
- [ ] **R34-D4** Verify admin five SEO tabs authenticated at 320/375/768 and GitHub SEO schedule/keys; ongoing external provider blockers remain.

## External official guardrails
- Google Search Analytics can legitimately return zero rows for a query: https://developers.google.com/webmaster-tools/v1/searchanalytics/query
- Google AdSense requires original helpful content, not a set post count: https://support.google.com/adsense/answer/9724
- Google scaled-content-abuse policy protects against mass thin AI SEO pages: https://developers.google.com/search/docs/essentials/spam-policies
