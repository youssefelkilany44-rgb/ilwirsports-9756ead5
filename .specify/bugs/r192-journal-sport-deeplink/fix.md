# Spec036 R192 fix

- **Slug**: r192-journal-sport-deeplink
- **Assessment**: ./assessment.md
- **Date**: 2026-11-18 MYT
- **Status**: source applied; PR/production acceptance pending

## Changes
- src/lib/journal-sport-filter.ts: pure, safe slug parser; static known-sport classifier; stable filter.
- src/routes/blog.index.tsx: TanStack route validateSearch and useSearch, proper sport-conditioned cards/counts, view-all reset, indexable canonical remains /blog, early descriptive links to /sessions and /clubs.
- src/test/036-r192-journal-sport-routing.test.ts: route/metadata/filter regression tests.
- Spec036 tasks.md: R190–R191 verified release receipts, R192 GSC first-party observations and outstanding quality/GA4 issues.

## Verification
- R192 focused Vitest 4/4 passed; no diff whitespace issues; Git push diff review 0 findings.
- Full guarded 8GB compiler and main branch PR review pending at initial report.
- No CMS/manual article rewrite, fabricated local venue data, new money writes or indexing API requests.

## Follow-up
- Once merged, verify Lovable exact SHA and live x-deployment-id, anonymous /blog?sport=futsal and ?sport=badminton responsive, view-all works; GSC indexing and GA4 confirmed session conversions remain separate future receipts.
