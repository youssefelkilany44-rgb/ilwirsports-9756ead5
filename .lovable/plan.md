Five deliverables. Using the gatekeeper skill: each ships UI + server logic + tests, no UI-only stubs.

## 1. Automatic internal linking
- New server fn `getRelatedContent({type: "session"|"club"|"article", id})` in `src/lib/related-content.functions.ts`. Returns `{ relatedSessions, relatedClubs, relatedSports, nearby }` — ~6 items each, filtered by sport + city, sorted by recency.
- New `<RelatedContent />` component in `src/components/seo/RelatedContent.tsx` rendering 4 quadrants (reuses `InternalLinkGraph` styling).
- Mounted on:
  - `src/routes/$locale.session.$slug.tsx`
  - `src/routes/$locale.club.$slug.tsx`
  - `src/routes/club.$clubId.tsx`
  - article/blog leaf (if present — verify route name first)

## 2. "Last updated" badges + sitemap lastmod
- New `<UpdatedBadge date />` in `src/components/seo/UpdatedBadge.tsx` — static (no animation, per motion policy). Shows on session, club, article cards + detail pages.
- Update `src/lib/sitemap-shared.ts` and per-entity sitemap routes to compute `lastmod` from `max(updated_at)` per row (clubs, sessions, articles).

## 3. GSC integration for SEO Insights
- Extend `getSeoInsights` server fn in `src/routes/admin.seo-insights.tsx` to call connector gateway `searchAnalytics/query` (page dimension, last 28d) when `LOVABLE_API_KEY` + `GOOGLE_SEARCH_CONSOLE_API_KEY` present.
- Surface: total impressions, total clicks, top 10 landing pages, hub-specific rows.
- Graceful fallback when secrets absent (UI shows "Connect Google Search Console").

## 4. Thin-page + orphan-page detection
- Same server fn: thin = sitemap URL where rendered `<meta description>` < 80 chars OR body word count < 300. Fetched via existing `/api/public/seo-jsonld-check` style HEAD+GET against ORIGIN, capped at 50 URLs/run, cached 1h.
- Orphan = sitemap URLs with 0 `<Link to=…>` / `href=…` references found by static scan of `src/routes/**` + `src/components/**`.
- New cards in admin UI with the URL lists.

## 5. JSON-LD validation tests
- Extend `src/test/seo-jsonld-validate.test.ts` with cases for `SportsOrganization` (on clubs route) and `SportsEvent` (on sessions route) — assert required fields (`name`, `sport`, `startDate`, `location`, `organizer`, `eventStatus`).
- Add a render-level test that mounts the club/session head() and validates emitted JSON-LD via existing `validateJsonLd()`.

## Files
- new: `src/lib/related-content.functions.ts`, `src/components/seo/RelatedContent.tsx`, `src/components/seo/UpdatedBadge.tsx`
- edit: `src/routes/admin.seo-insights.tsx`, `src/lib/sitemap-shared.ts`, session/club routes, `src/test/seo-jsonld-validate.test.ts`

## Out of scope
- Multi-language related content
- Indexed-URL count via GSC URL Inspection API (rate-limited; defer)
- Background job to cache thin-page scan results in DB (1st cut runs on-demand, cached in-memory)

Approve to build all 5, or tell me which to skip/reorder.