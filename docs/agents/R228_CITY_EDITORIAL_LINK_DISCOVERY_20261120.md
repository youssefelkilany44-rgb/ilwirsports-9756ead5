# Spec036 R228 — Crawlable City → Published Editorial Discovery

**20 November 2026 MYT**. Scoped branch: `fix/036-r228-city-editorial-links`.

## Production evidence before change
- The actual `https://ilwirsports.app/futsal-kuala-lumpur` SSR response (30,260 bytes at inspection) had **no** direct link to `/blog/futsal-friendly-goalkeeper-rotation-plan`, `/blog/first-social-futsal-match-preparation-malaysia` or `/blog/futsal-5-a-side-rules-malaysia-2026`.
- First-party Google URL Inspection ledger has multiple fresh `URL is unknown to Google` or `Discovered - currently not indexed` observations for newly published educational guides; this is **not** proof Google has rejected the content.
- Google Search Central advises contextual, HTML-crawlable internal links for discovery. Sitemap submission is only a hint, not a guarantee of crawling/indexing. Relevant official docs:
  - https://developers.google.com/search/docs/crawling-indexing/links-crawlable
  - https://developers.google.com/search/blog/2020/05/frequently-asked-questions-about
  - https://developers.google.com/search/docs/crawling-indexing/sitemaps/overview

## Scoped source
- The existing `getCitySeoData` reads the latest **published, metadata.indexable=true, Malaysia, matching-sport, non-session/non-product** educational CMS guides as a best-effort, 1.5-second aborted parallel query.
- A pure selector revalidates published status, country, explicit indexability, slug syntax, non-sensitive source ownership and unique titles; prefers same-city articles, limits to 3; zero links on unavailable CMS.
- All seven explicit public sport/city routes pass this real list through `LiveSportCityLanding` to `SportLanding`, which renders semantic headings and normal `<a href="/blog/<verified-slug>">` anchors in the initial SSR HTML. No imaginary city events, price claims, AI calls, new pages, changes to articles or Google Indexing API.
- No changes to existing title, canonicals, index/noindex flags, public session descriptions, payment, players, booking or Google crawlers.

## Acceptance
- [x] 20 focused source/policy tests PASS across R228 selector, existing R226 city-copy and GSC monitor tests; the attempted historic R195 file selector matched no file and is not counted.
- [x] First 8GB TypeScript check found the existing localized city route's degraded fallback omitted the newly required `editorialGuides` key. Added the same empty-array fallback to `$locale.$sportCity.tsx`, plus a regression guard. Focused tests rerun 20/20 PASS. This first compiler result was red and is not a successful release gate.
- [ ] Re-run committed full 8GB TypeScript and protected prepush security/review guard, GitHub reviewed PR and merge, exact Lovable SHA import/publish.
- [ ] Post-merge HTTP 200 + new deployment ID on live custom domain, SSR link presence on futsal, badminton and football pages; verify no draft/noindex/private links and noindex city policy remains unchanged.
- [ ] Google URL Inspection / GSC index status is independently observed **after** future crawls, never guaranteed by this link change. Article Agent provider output reliability, real natural product publication receipt, GA4 key events, GEO monitor, AdSense decision and older Spec036 owner annotations remain open.

This is a crawl-discovery repair, not a Google indexing or ranking guarantee.
