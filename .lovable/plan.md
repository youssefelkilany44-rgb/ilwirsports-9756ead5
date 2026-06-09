## ILWIR SEO Phase 3 — Plan

Scope guardrail: do NOT touch the 7 core tabs (Home, Sessions, Clubs, Chats, Deen, Store, Profile). Everything ships under `/seo/`, `/lib/seo*`, `/routes/$locale.*`, `/routes/admin.seo-insights.tsx`, sitemaps, and a new article system. No nav redesign.

Build in 6 work-streams, each shippable independently with tests + grants where applicable.

---

### 1. Sport-agnostic taxonomy + country scaffold

- New `src/lib/seo-taxonomy.ts`:
  - `SPORTS` (18 entries: football, futsal, basketball, badminton, volleyball, running, cycling, tennis, padel, pickleball, cricket, rugby, swimming, martial-arts, fitness, athletics, hiking, esports) — each `{ slug, name, synonyms, category }`.
  - `COUNTRIES` (20 entries from spec) — each `{ code, name, locale, currency, primaryCities[] }`.
  - Helpers: `getSport(slug)`, `getCountry(code)`, `sportHubPath(sport, country)`, `sportCityPath(sport, city, country)`.
- Replace the hard-coded `SPORT_HUB_PATHS` map in `src/lib/related-content.functions.ts` with the taxonomy.
- Gate page generation behind a `hasContent(sport, city)` check (clubs OR sessions OR article exists). No mass thin pages.

### 2. Content cluster routes (sport-agnostic, content-gated)

- One dynamic route family instead of per-sport files:
  - `src/routes/$sport-malaysia.tsx` → re-route to canonical hub builder.
  - New `src/routes/sports.$sport.tsx` — country/sport hub. Loader uses `hasContent`; returns `notFound()` when empty.
  - New `src/routes/sports.$sport.$city.tsx` — sport×city hub (clubs + sessions + nearby).
- Each emits: H1, intro, clubs grid, sessions grid, related articles, `BreadcrumbList` + `SportsOrganization`/`SportsEvent` JSON-LD via existing `head()` pattern.
- Reuse `<RelatedContent />` for cross-linking.

### 3. Internal-linking + freshness everywhere

- Extend `<RelatedContent />` to add **Related Articles** quadrant (new bucket in `getRelatedContent`).
- Mount `<RelatedContent />` + `<UpdatedBadge />` on:
  - Article leaf (new system, see §5)
  - Sport hub + Sport×City hub
  - Existing SEO landing pages under `src/routes/$locale.*`
- Add "Recent activity" indicator (last session start_at) on club cards using existing `clubs.updated_at` + a cheap `last_session_at` subquery cached 10m.
- Sitemap `<lastmod>` already computed from `max(updated_at)` in `sitemap-shared.ts` — add the same for the new `sitemap-sports.xml` and `sitemap-articles.xml`. New child sitemaps registered in `src/routes/sitemap[.]xml.ts`.

### 4. Article authority system

- New table `articles` (slug, sport_id nullable, country_code nullable, city nullable, title, excerpt, body_md, hero_url, author, published_at, updated_at, status). Migration includes `GRANT SELECT TO anon, authenticated` + RLS (public read where `status='published'`, admin write via `has_role`).
- New routes:
  - `src/routes/blog.tsx` — index (already exists; extend to query DB)
  - `src/routes/blog.$slug.tsx` — leaf with `Article` + `BreadcrumbList` JSON-LD, `<RelatedContent type="article">`, `<UpdatedBadge>`.
- Admin authoring screen at `src/routes/_authenticated/admin.articles.tsx` (list + editor; markdown).
- Seed 0 rows — content is human-written.

### 5. SEO Insights dashboard (GSC-backed)

Build on the existing `src/routes/admin.seo-insights.tsx`:

- New server fn `getGscMetrics({ startDate, endDate, dimensions })` calling connector gateway (`/google_search_console/webmasters/v3/sites/{siteUrl}/searchAnalytics/query`). Cached 1h in-memory.
- Add cards: Indexed vs Sitemap counts, Top Landing Pages, Top Sport Pages (filter dim=page contains `/sports/`), Top City Pages, Impressions / Clicks / CTR / Avg Position trend (28-day).
- Keep existing thin/orphan detection. Add CSV export already wired.
- Manual "Re-sync now" per hub: already in plan v2 — confirm button calls fn with `cache: 'reload'`.
- Graceful fallback when `GOOGLE_SEARCH_CONSOLE_API_KEY` missing → "Connect" CTA.

### 6. Schema validation in CI

- Extend `src/test/seo-jsonld-validate.test.ts`:
  - `SportsOrganization` on `/sports/$sport` hub
  - `SportsEvent` on session leaf (required: name, startDate, location, organizer, eventStatus)
  - `Article` on `/blog/$slug`
  - `FAQPage` on hubs that include FAQ section
  - `BreadcrumbList` everywhere with depth ≥ 2
- Add `.github/workflows/seo-schema.yml` running `bunx vitest run src/test/seo-jsonld-*`.

---

### Files (new)

```
src/lib/seo-taxonomy.ts
src/routes/sports.$sport.tsx
src/routes/sports.$sport.$city.tsx
src/routes/blog.$slug.tsx
src/routes/_authenticated/admin.articles.tsx
src/routes/sitemap-sports[.]xml.ts
src/routes/sitemap-articles[.]xml.ts
src/test/seo-jsonld-sports-event.test.ts
src/test/seo-jsonld-article.test.ts
supabase migration: articles table + RLS + GRANTs
```

### Files (edit)

```
src/lib/related-content.functions.ts   (taxonomy + articles bucket)
src/components/seo/RelatedContent.tsx  (articles quadrant)
src/routes/admin.seo-insights.tsx      (GSC cards)
src/routes/sitemap[.]xml.ts            (register new children)
src/lib/sitemap-shared.ts              (sports+articles lastmod)
src/routes/blog.tsx                    (DB-backed index)
```

### Out of scope

- Per-user generated content (UGC) for SEO pages — invites spam.
- Multi-language article translations — Phase 4.
- GSC URL Inspection API for per-URL indexed status — rate-limited; show aggregate only.
- Touching any of the 7 core tabs.

### Order of execution

1. Taxonomy (§1) — unblocks everything.
2. Articles table + routes (§4) — needed by §3 quadrant.
3. Internal linking + freshness (§3).
4. Sport/city hubs (§2).
5. GSC dashboard (§5).
6. Schema CI (§6).

Approve to build all 6, or tell me which to defer/reorder.