## Scope

Four related tasks. They touch DB schema, server fns, one new route, and the article generator. I'll batch them in dependency order.

---

### 1. Real `country_code` on `sessions` and `clubs` (DB migration + backfill)

- Add `country_code text` (2-letter ISO, lowercase) to `public.sessions` and `public.clubs`.
- Add partial indexes: `(is_public, country_code, sport_id)` on clubs; `(visibility, country_code, sport_id)` on sessions.
- Backfill from real indexed data only — derive from existing `city` text using `COUNTRIES.primaryCities` mapping in `src/lib/seo-taxonomy.ts` (no tags, no guessing). Cities not in the taxonomy stay NULL.
- Backfill runs as a one-shot SQL `UPDATE … FROM (VALUES …)` generated from the taxonomy map.

### 2. `/discover` page rails

- Replace the current `/discover` redirect with a real page that calls the existing `getDiscoveryRails` server fn (no context = global rails).
- Render: Trending Sports, Popular Countries, Popular Cities, Latest Sessions, Trending Clubs, Latest Articles, Recently Published, Related Sports (hidden when no current sport), Around The World.
- Reuse `src/components/seo/DiscoveryRails.tsx` — no new rail component. Keep `/sessions/map` reachable via a top CTA so we don't break the prior redirect target.

### 3. Weighted popularity (70% activity, 30% recency)

- Add `scoreWeighted(activity, lastActivityAt)` helper in `src/lib/discovery-rails.functions.ts`:
  - `activityNorm = activity / maxActivity` (per rail).
  - `recencyNorm = clamp(1 - daysSince(lastActivityAt)/30, 0, 1)`.
  - `score = 0.7 * activityNorm + 0.3 * recencyNorm`.
- Apply to `trendingClubs` (member_count + most-recent session at that club's city), `popularCities` and `popularCountries` (article+session+club counts + max published_at/start_at), `trendingSports` (article count + latest published_at).
- Unit test in `src/test/discovery-weighted.test.ts` with a fixed fixture asserting expected ordering and exact scores at 3 decimals.

### 4. Strict pre-generation validator for articles

- New `src/lib/article-validator.ts` exporting `validateGroundedDraft(draft, ctx)` returning `{ ok, errors[] }`.
- Hard-blocks a draft unless ALL pass:
  - `ctx.realSessions.length >= 1` AND `ctx.realClubs.length >= 1` AND `ctx.city` truthy AND `ctx.sport` in taxonomy.
  - Body references at least one real club name and one real session title (case-insensitive substring).
  - At least 3 internal links to `/club/…`, `/session/…`, `/sports/…`, `/country/…`, or `/blog/…` paths that resolve to provided entities.
  - FAQ section: ≥ 3 Q/A pairs.
  - Author attribution: `draft.author_id` non-null OR `draft.author_name` non-empty.
  - JSON-LD: `draft.jsonld` is valid JSON, has `@context`, `@type` in {Article, NewsArticle, SportsEvent}, `headline`, `author`, `datePublished`, and `mainEntityOfPage`.
  - Generic-content guard: reject if body contains banned phrases ("as an AI", "in conclusion,", "the world of sports", "lorem ipsum") OR if body has < 400 words OR if > 30% of sentences match a generic-template regex set.
- Wire it into `src/lib/admin-article-batch.functions.ts` immediately before the existing draft insert — on failure, skip the hub, log the reason into the existing batch report payload, never write a draft.

---

### Technical details

- Migration file: `docs/db-dump/supabase/migrations/<ts>_country_code_columns.sql` (via supabase migration tool).
- City→country map source: `COUNTRIES` in `src/lib/seo-taxonomy.ts` (single source of truth).
- Discovery page: `src/routes/discover.tsx` rewritten — public route, `loader` calls `getDiscoveryRails({ data: {} })`, `head()` sets title/desc/canonical, body renders `<DiscoveryRails rails={rails} heading="DISCOVER ILWIR" />` + link to `/sessions/map`.
- Weighted score: pure function; rails re-sort after fetching, no DB change needed.
- Validator: pure TS, no network; the batch fn already has `realSessions` + `realClubs` in scope from the eligibility query — pass through.
- No edits to `client.ts`, `client.server.ts`, `auth-*.ts`, `types.ts`.

### Out of scope (explicit)

- No Home-tab rail changes.
- No taxonomy edits beyond reading `COUNTRIES`.
- No new admin UI; the validator surfaces failures through the existing batch report.
- No changes to the eligibility gate (`sessions ≥ 1 AND clubs ≥ 1` stays).