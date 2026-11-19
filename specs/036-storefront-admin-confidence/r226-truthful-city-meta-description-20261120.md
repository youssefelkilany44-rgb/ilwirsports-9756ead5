# Spec036 R226 — factual city SEO descriptions from LIVE public data

## Grounded production and Search Console evidence

- First-party GSC + GA4 Nov1–19: `/futsal-kuala-lumpur`
  received 306 impressions / 6 clicks / avg position 7.72 and
  `/badminton-petaling-jaya` 116 impressions / 2 clicks /
  avg position 8.82. Core queries include "futsal near me",
  "futsal court near me", "badminton near me" and
  "badminton court near me".
- Independent 390px Windows Chrome JS-disabled on the accepted
  R224 site shows both pages are HTTP200, self canonical, 105
  visible words and accurately state **no upcoming public
  sessions currently listed**. Both pages still claim in the
  HTML meta description: "Browse current public ... listings
  and fees in [city]", which is false on the displayed evidence.
- The same hardcoded copy occurs on all seven legacy flat
  city pages. `buildDataDrivenCityLandingHead` already gets
  exact, public count-by-city and fee aggregates but ignored
  those fields for its meta description. An otherwise indexable
  city may have actual public clubs/profiles but zero sessions,
  meaning R222 noindex/sitemap gating is consistent but the
  description is still misleading.
- Google Search Central advises concise page-specific
  descriptions; it may choose a different excerpt for users,
  so no CTR gain can be promised.

## R226 implementation

1. Central `describePublicCitySessions(sport,city,summary)`
   produces concise descriptions for all seven legacy pages:
   - 0/unknown upcoming aggregate: visibly no public upcoming
     sessions shown; invitation to browse real sports guides
     or host an actual game. Does not invent listings, fees or
     court availability, even if the DB source degrades.
   - 1+ verified upcoming public sessions: exact counted
     session(s) from the **public** database aggregate.
   - mentions "listed fees" ONLY when the same aggregate
     actually includes fee ranges; does not invent prices.
2. `buildDataDrivenCityLandingHead` uses that one description
   for the existing meta name=description, OpenGraph and
   Twitter tags, preserving self-canonical, JSON-LD,
   FAQ derived only from real session/fee aggregate,
   existing R222 noindex gate and sitemap eligibility.
3. Remove the seven stale hardcoded `description` inputs
   from the legacy city routes. The shared builder no longer
   accepts a misleading static input, avoiding future drift.
4. No DB migration, venue lookup, paid AI generation,
   Google indexing request, local court fabrication, changes
   to user/session/payment state, and no change to sitemap
   eligibility or explicit noindex behavior.

## Acceptance
- New tests cover zero/unknown counts, indexed public clubs
  but zero sessions, noindex fully empty city, exact counted
  sessions with and without published fees, same OpenGraph/
  Twitter copy, retained canonical and all seven routes.
- Existing T103 city data/FAQ tests, R195 city SSR/canonical
  and R222 city sitemap-parity and R221 SEO evidence tests
  stay green.
- Full protected Windows 8GB TypeScript/security/migrations/
  frozen-lockfile/source-closure/diff guard before GitHub
  merge. Deploy exact imported Lovable commit ONCE.
- On actual live build, re-read both high-impression city
  SSR descriptions and compare to actual session count and
  fee data; verify three noindex city URLs remain absent
  from sitemap, four city URLs with real first-party
  content remain eligible (if current public data supports).
  Keep article sitemap >=29 and seven recent guides healthy;
  keep R223 policy, R224 catalog, premium session/review/
  join/auth routes unchanged.
- GSC CTR and AI-answer citations are empirical outcomes,
  not guaranteed by corrected snippets.

Source: https://developers.google.com/search/docs/appearance/snippet
