# R195 Google Search Console coverage recovery (2026-11-18)

## Supplied evidence
Owner-uploaded coverage export Chart.csv latest dated row is 2026-11-13: 240 indexed versus 1,244 on 2026-08-21 (-1,004 / -80.7%). Non-indexed grew from 8,052 to 9,413.
Critical issues.csv: 7,451 HTTP 404 (validation Failed); 594 excluded by noindex; 115 redirects; 1 soft 404; 840 crawled-not-indexed; 72 Google-selected canonical disagrees; 340 discovered-not-indexed.
The archive has no URL-level examples. No blanket 301 redirects or promises to recover every genuinely deleted item.

## Independently observed live before R195
sitemap-clubs.xml HTTP 200 with 2 URLs. club/badminton-akarta-club is correctly noindex,follow; Nov13 OpenSEO audit was stale on this issue.
sitemap-sports.xml HTTP 200 with 115 URLs. sports/volleyball/dubai HTTP 200 had two distinct rel=canonical links: one general sports/volleyball and one city-specific sports/volleyball/dubai.
Unknown synthetic URL correctly returned 404.
Private Google URL Inspection worker has 63 rows, latest 2026-11-17 04:35 UTC: six PASS, 44 unknown to Google, 12 discovered and one crawled-not-indexed. This is a sample, not the GSC indexing aggregate.
November 18 MYT Article Brain ledger had two original guides published and two editorial quality blocks; 5-10/day not verified.

## Source fix
The root head uses its actual active leaf match to emit the sport-only canonical only on direct sport pages. The sport parent no longer emits a canonical, and a nested city leaf exclusively owns its city canonical.
Use existing isSubstantialClub policy in both sport/city indexability and sport sitemap coverage; thin directory profiles can still be read but cannot create indexable hubs by themselves. Actual sessions and city-scoped real guides remain valid qualifiers.
Add focused tests. Preserve manual articles and existing GSC/GA4 worker credentials.

## Remaining
Tests + safe code guard; PR+merge; Lovable exact-source import and proven live deployment; collect GSC example URL export and classify historical 404s; verify next recrawl/index results; dynamic first-party search-intent publishing queue and product/session workflows; all other Spec036 annotations remain open.
Google primary sources:
https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls
https://developers.google.com/search/docs/crawling-indexing/troubleshoot-crawling-errors
