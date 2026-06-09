# SEO Phase 3 — Hubs, Articles CMS, GSC, JSON-LD, CI

Build on the Phase 3 foundation (taxonomy, `articles` table, sitemap, related-content) already shipped. Five focused work-streams, each independently shippable.

## 1. Sport hub routes

New public, SSR routes — content-gated so we never ship thin pages.

- `src/routes/sports.$sport.tsx` → `/sports/:sport`
  - Loader (public server fn, `supabaseAdmin`): sport meta from `seo-taxonomy`, top cities for that sport (distinct city from `clubs` + `sessions` with counts), recent published `articles` where `sport_slug = $sport`.
  - Renders: hero (sport name + country-agnostic blurb), "Cities" grid → `/sports/$sport/$city`, "Recent sessions", "Clubs", "Articles".
  - `head()`: title/description/canonical/OG + `SportsOrganization` + `BreadcrumbList` JSON-LD.
  - `notFound()` if `getSportBySlug` returns null.

- `src/routes/sports.$sport.$city.tsx` → `/sports/:sport/:city`
  - Loader: clubs, upcoming sessions, articles filtered by sport + city slug (case-insensitive). 404 when all three buckets are empty (orphan prevention).
  - Renders: hero, sessions list (links to `/sessions/$id`), clubs grid, articles, `<RelatedContent />`.
  - `head()`: includes `SportsEvent` JSON-LD array for upcoming sessions + `BreadcrumbList`.

- Wire both into `src/routes/sitemap-sports[.]xml.ts` (new), registered in `sitemap[.]xml.ts`. Only emit URLs where `hasContent(sport, city)` returns true.

## 2. Admin article CMS

- `src/routes/_authenticated/admin.articles.tsx` — list view (status filter, search by title/slug).
- `src/routes/_authenticated/admin.articles.$id.tsx` — editor: title, slug (auto from title, editable), sport_slug select (from taxonomy), country_code select, city (free text + slugified), hero_url, body_md (textarea + preview), status (draft/published/archived), published_at (datetime, supports scheduling).
- Server fns in `src/lib/admin-articles.functions.ts` with `requireSupabaseAuth` + `has_role(uid,'admin')` check: `listArticles`, `getArticle`, `upsertArticle`, `deleteArticle`. On publish, set `published_at = coalesce(published_at, now())`; `updated_at` already auto-bumps via trigger → sitemap `<lastmod>` updates for free.
- `src/routes/blog.$slug.tsx` — public reader. Loader fetches by slug + status='published' + published_at <= now(). Renders markdown (reuse existing renderer if present, else `react-markdown`). `head()` includes `Article` + `BreadcrumbList` JSON-LD, canonical, OG image = hero_url.
- Add admin nav link in existing admin shell.

## 3. GSC insights in admin dashboard

Extend `src/routes/_authenticated/admin.seo-insights.tsx`.

- New server fn `getGscMetrics` (admin-gated) using the `google_search_console` connector gateway:
  - Site URL = published origin (https://ilwirsports.app).
  - `/webmasters/v3/sites/{site}/searchAnalytics/query` for last 28d: totals (impressions/clicks/CTR/avg position) + top pages dimension.
  - `/webmasters/v3/sites/{site}/sitemaps` for indexed vs submitted counts.
  - In-memory cache 1h (module-level Map).
- New cards: "Indexed vs Sitemap", "Impressions / Clicks / CTR / Avg Position" (28d), "Top Sport Hub Pages", "Top City Hub Pages", "Top Article Pages" (filter top pages by URL prefix).
- Graceful fallback: if connector not linked → show "Connect Google Search Console" CTA.

## 4. JSON-LD coverage + tests

- Helpers in `src/lib/seo-jsonld.ts`: `buildArticleJsonLd`, `buildSportsEventJsonLd`, `buildBreadcrumbJsonLd`, `buildSportsOrganizationJsonLd`. Used by routes in §1 and §2.
- Tests:
  - `src/test/seo-jsonld-article.test.ts` — validates required `Article` fields (headline, datePublished, author, image, mainEntityOfPage).
  - `src/test/seo-jsonld-sports-event.test.ts` — validates `SportsEvent` (name, startDate, location.address, sport).
  - Extend `src/test/seo-jsonld-validate.test.ts` to walk all hub/article routes (regex over rendered head) and fail on missing/invalid `@type`.

## 5. CI workflow

`.github/workflows/seo.yml` — runs on PR:
- `bun install`
- `bunx vitest run src/test/seo-taxonomy.test.ts src/test/seo-jsonld-*.test.ts src/test/seo-sitemap.test.ts src/test/seo-orphan.test.ts`
- New `src/test/seo-sitemap.test.ts` — parses generated sitemap XML, asserts no duplicate `<loc>`, every `<loc>` has `<lastmod>`.
- New `src/test/seo-orphan.test.ts` — for each `(sport, city)` in taxonomy, asserts `hasContent` gate matches what sitemap emits (no orphan URLs, no thin pages).

## Order of implementation

1. JSON-LD helpers + Article/SportsEvent tests (§4 partial).
2. Sport hubs §1 (depends on helpers).
3. Article CMS + public blog reader §2.
4. Sitemap-sports + orphan/sitemap tests §5 partial.
5. GSC dashboard §3.
6. CI workflow §5 final.

## Out of scope

- Multi-language articles, comments, UGC.
- GSC URL Inspection API (rate-limited; revisit Phase 4).
- Any change to the 7 stable tabs.

## Technical notes

- All new public loaders call admin-elevated server fns with explicit column projection — no broad `TO anon` policies.
- `body_md` rendered with `react-markdown` + `remark-gfm` + `rehype-sanitize` (add deps if missing).
- GSC connector linked via `standard_connectors--connect` on first dashboard load if missing.
- Hub routes: `head()` reads loader data via `Route.useLoaderData()` not allowed in head — use `loader`-returned data passed through `head: ({ loaderData }) => ...`.

Ready to implement in this order, or want to defer/reorder?