# Spec036 R222 — stop advertising noindex city hubs in public sitemaps

## Live production reproduction

On 20 November 2026, independent public SSR + XML HTTP checks found:
- /football-johor returned HTTP 200, self canonical and
  robots 'noindex, follow' BUT /sitemap-pages.xml still included it.
- /football-selangor: same contradiction.
- /padel-subang: same contradiction.
- /badminton-petaling-jaya and /futsal-kuala-lumpur
  were HTTP 200 with self canonical, NO robots noindex and were in sitemap.
The older OpenSEO 18 November audit independently flagged the same 3
noindex pages, but the current live HTTP/HTML checks—not the stale audit—
are the release evidence.

The static page sitemap previously rendered STATIC_PAGE_ENTRIES with no
inspection of the site's existing hasCitySeoContent gate. That advertises
intentional noindex pages to Google even though they are not eligible for
Google search results or the Google AI features dependent on indexed pages.

## Implementation

- Keep the seven existing legacy flat sport-city routes and their real SSR
  head/noindex rules intact. Do NOT remove access or force noindex=false.
- Add a pure, finite conditional list of all seven static legacy city
  pages (futsal KL, badminton KL, football KL, football Selangor,
  football Johor, badminton Petaling Jaya, padel Subang).
- The /sitemap-pages.xml route reads actual public city data through the
  same existing getCitySeoData server function used by each page's SSR
  loader. It calls hasCitySeoContent on that result, matching the
  noindexEmptyCityPage predicate exactly, not a shortcut based on an
  unverified directory club or unrelated national article.
- Content-backed city pages stay eligible; empty city pages are excluded
  only from the sitemap. If a city gains genuine public sessions/clubs/
  tournaments/profile content in future, its URL automatically reappears
  without changing a static list.
- Source request exceptions yield renderSitemapUnavailable (503,
  non-cacheable, retry-after) instead of implying the XML was complete.
  If the route degrades to an empty public result, the city is omitted
  consistently with the SSR noindex fallback.
- Keep all noncity static entries and all seven city route names in
  STATIC_PAGE_ENTRIES for other administrative SEO audits; only sitemap
  materialization is conditional.
- No data migration, CMS article rewrite, payment/auth session mutation,
  external index request, paid AI call, or change to /sitemap-sports.xml.

## Tests/release

- Six new focused tests assert all seven conditional routes, static
  navigation preservation, source failures, noindex omission and
  automatic revival after a city gains factual backing content.
- Existing R195 city hub/indexability, sitemap registration/failure, and
  R221 article evidence tests continue to pass.
- Full 8 GB protected pre-push guard with TypeScript, security invariants,
  migrations, frozen lockfile, diff and source closure before merge.
- Use exact reviewed merge SHA, wait for Lovable import, deploy once.
- Verify new x-deployment-id; inspect actual /sitemap-pages.xml against
  the live seven city SSR noindex directives, all article sitemap URLs,
  7 published sports guides, premium join and review routes.
- Do not assert Google indexing or AI answer citations. GSC recrawl/
  eligibility is controlled by Google; sitemap correctness is just a
  discovery and technical quality signal.

Sources:
https://developers.google.com/search/docs/appearance/ai-features
https://developers.google.com/search/docs/fundamentals/ai-optimization-guide
