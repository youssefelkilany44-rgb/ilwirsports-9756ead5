## Phase 2 SEO Expansion Plan

Big scope — splitting into 6 deliverables. Confirm before I build.

### 1. Sport hub routes
New static routes, each with unique `head()` (title, description, og:*, canonical, JSON-LD `SportsActivityLocation` collection):
- `/football-malaysia`, `/futsal-malaysia`, `/badminton-malaysia`, `/pickleball-malaysia`

Driven by a shared `SportHub` component that queries `sessions`, `clubs`, `venues` filtered by sport (country = MY). Sections: intro copy, upcoming sessions, top clubs, popular venues, FAQ.

### 2. City hub routes
- `/football-kuala-lumpur`, `/football-selangor`, `/football-johor`, `/futsal-kuala-lumpur`, `/badminton-kuala-lumpur`

Shared `CityHub` component filtered by `sport + city`. Cross-links: each city page links up to its sport hub; each sport hub lists its top cities.

Both sets registered in `sitemap.xml.ts` with `lastmod` from latest session/club update in that scope.

### 3. Automatic internal linking
Add `<RelatedContent />` component used on:
- `session.$id` → related sessions (same sport+city), related clubs, sport hub link
- `clubs.$slug` → related clubs (same sport/area), upcoming sessions, sport hub link
- article pages → related articles + sport hub

Server fn `getRelatedContent({type, id})` returns ~6 items each section.

### 4. Structured data
- Clubs route: `SportsOrganization` JSON-LD (name, sport, location, member count, logo).
- Sessions route: `SportsEvent` JSON-LD (name, sport, startDate, endDate, location → `Place`, organizer, offers, attendee count).
- Sport/city hubs: `ItemList` of sessions + `BreadcrumbList`.

### 5. Content freshness
- Add `Updated <date>` line to session, club, article pages (use existing `updated_at`).
- Sitemap entries get real `lastmod` from DB max(updated_at).
- "Recent activity" badge on session/club cards when activity in last 7 days.

### 6. SEO Dashboard (admin)
New route `/admin/seo-insights` with cards:
- Indexed URLs vs sitemap URLs (call GSC `searchanalytics` + count sitemap entries)
- Thin pages (server fn: pages whose rendered description < 80 chars or body < 300 words)
- Orphan pages (sitemap URLs with 0 inbound `<Link>` references — static analysis on `src/routes/`)
- GSC impressions, clicks, top landing pages (last 28 days) via existing `google_search_console` connector

Auth-gated under existing admin guard. Uses connector gateway curl pattern.

### Technical notes
- All routes use `createFileRoute` + per-leaf `head()` (canonical only on leaf, per `head-meta` knowledge).
- Hub data fetched via `createServerFn` + `ensureQueryData` in loader; cached 5 min.
- New server fns live in `src/lib/seo-hubs.functions.ts` and `src/lib/seo-insights.functions.ts`.
- No new tables required; reuses `sessions`, `clubs`, `venues`, `user_roles`.
- GSC dashboard requires the existing Google Search Console connection — I'll verify it's linked before building section 6.

### Suggested build order
1. Sport hubs (foundation + shared components)
2. City hubs (reuse component)
3. Structured data + freshness (small additions to existing routes)
4. Related content component
5. Sitemap regeneration with lastmod
6. SEO dashboard

### Out of scope (flag if you want them)
- Copywriting the hub intro paragraphs (I'll use templated placeholders unless you provide copy).
- Generating hero images per hub (ask if you want imagegen for each).
- Multi-language hub variants.

Approve to start with step 1, or tell me which sections to skip/reorder.