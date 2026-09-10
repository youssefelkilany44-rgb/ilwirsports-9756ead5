---
name: ILWIR SEO and AdSense readiness 2026-07-18
description: Live Google readiness audit, sitemap quality fixes, crawler contract repair, and honest resubmit boundary
metadata:
  node_type: memory
  type: project
---

# ILWIR SEO and AdSense readiness - 2026-07-18

## Verified live before the fix

- `ads.txt`, `robots.txt`, `sitemap.xml`, home, blog, privacy, and terms returned HTTP 200 with correct content types.
- The sitemap index pointed to nine child files. The non-empty children advertised 458 URLs.
- Google already indexed ILWIR SPORTS pages. Search results still included an older homepage sign-in snapshot and many old programmatic locale pages, so recrawl and consolidation remain necessary.

## Root causes found

- A corrupted database city value created `/sports/badminton/kllllllll...` in the sports sitemap.
- The UK sitemap advertised 180 static sport-city pages even when no real sessions, clubs, hosts, or profiles backed them.
- `/sessions/map` was advertised without a canonical URL.
- Many public SEO, blog, legal, and discovery pages were absent from the centralized public-route contract. A client auth-lapse event could replace public content after JavaScript rendered.
- The runtime AdSense loader could inject a second script when the same publisher script already existed in the SSR head.

## Shipped

- Commits `ef05ce3c2` and `e1f297f10`.
- Reject suspicious/corrupted city slugs from dynamic sitemap coverage.
- Remove the UK matrix from the sitemap index and return an empty legacy UK sitemap until real content exists.
- Remove `/sessions/map` from the sitemap; add `noindex, follow` and canonicalize it to `/discover`.
- Expand the centralized public-route contract for canonical SEO/blog/legal pages.
- Reuse the existing AdSense head script instead of injecting a duplicate.
- Add public `/about` and `/contact` trust pages, canonical metadata, sitemap entries, and footer links.

## Evidence

- Direct TypeScript: clean.
- Focused SEO tests: 17/17 passed.
- New and small SEO files: ESLint clean.
- Repository-wide ESLint still has older `no-explicit-any` debt in large legacy files; this pass did not create those violations.
- Git remote parity after auto-sync: 0 ahead / 0 behind.

## Google truth

- `sitemap.xml` is a sitemap index, not a page intended to rank. Do not use URL Inspection / Request indexing on the XML file.
- Submit the sitemap index in Search Console's Sitemaps report. Use URL Inspection only for a small number of important canonical HTML pages.
- Google's normal Indexing API is restricted to `JobPosting` and livestream `BroadcastEvent` pages. Do not build a fake normal-page auto-indexing workflow.
- Google controls crawl scheduling, indexing, ranking, and AdSense approval. No implementation can honestly guarantee 100% approval or indexing.

## Resubmit gate

Wait for production deployment. Verify `/about`, `/contact`, the updated sitemap index, guest-rendered content, AdSense account meta, ads.txt, and a single AdSense script. Then confirm the AdSense policies and resubmit once. Do not repeatedly resubmit before the gate passes.

## Historical localized URL cleanup

- Commit `0ed37c69a` adds `noindex, follow` to `/{locale}/{sport-city}` pages when the live payload has no sessions, clubs, tournaments, or player profiles.
- This addresses thin localized URLs that can remain in Search Console history after leaving the current sitemap.
- Direct TypeScript stayed clean and the focused SEO/sitemap suite remained 17/17.
- Git parity after sync remained `0 0`.

## Production status at recheck

- Repository changes were synchronized to GitHub/Lovable, but production had not deployed the pass yet.
- Live `sitemap.xml` still listed `sitemap-uk.xml`, while live `/about` still redirected to `/en-my`.
- AdSense resubmission therefore remains gated on production deployment and a fresh live verification.

## Sync-report clarification

- The current `chatgpt_sync_loop.ps1` captures staged filenames before committing.
- An earlier `Files changed: 0` screenshot was an older report cycle, not evidence that the current commits failed to sync.
- No `autopilot_error.txt` existed after verification.
