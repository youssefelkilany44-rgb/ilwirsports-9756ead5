# ILWIR Content Engine V1

This is a large feature, not a TS error. Proposing a phased plan so we ship each piece reviewably.

## Phase A — AI Article Generation (priority 1)
- New server fn `generateArticleDraft({ sport_slug, country_code, city })` in `src/lib/admin-articles-ai.functions.ts`
  - Uses Lovable AI Gateway (`google/gemini-3-flash-preview`) via `@ai-sdk/openai-compatible` + `generateText` with `Output.object`
  - Returns `{ title, slug, excerpt, body_md, seo_title, meta_description, faq[], hero_prompt }`
  - Pulls context: top clubs/sessions for that sport+city from DB to ground the draft and seed internal links
- New admin UI button in `src/routes/admin.articles.$id.tsx`: "Generate with AI" — pre-fills the editor form
- Admin reviews → Save draft / Schedule / Publish (already wired)

## Phase B — Auto Hero Image
- New server route `src/routes/api/admin/generate-hero.ts` (admin-gated)
  - Calls Lovable AI Gateway `/v1/images/generations` with `openai/gpt-image-2`, non-streaming
  - Prompt template: obsidian black + emerald + gold + stadium lighting + `{sport} in {city}, {country}`
  - Uploads PNG to Supabase Storage bucket `article-hero` → returns public URL
  - Editor stores URL in `hero_url`
- New migration: create `article-hero` storage bucket (public read, admin write)

## Phase C — Author Authority + JSON-LD
- New route `src/routes/authors.$slug.tsx` rendering `/authors/ilwir-editorial`
  - Bio, expertise, sports covered, list of published articles by `author_name`
  - Emits `ProfilePage` + `Person` JSON-LD
- Extend `buildArticleJsonLd` in `src/lib/seo-jsonld.ts` to include `author.url` → `/authors/{slug}`
- Update `src/routes/blog.$slug.tsx` to include BreadcrumbList + FAQPage + Organization + Article + Author graph
- Add vitest in `src/test/seo-jsonld-article.test.ts` asserting all 5 nodes present; SEO CI fails on missing

## Phase D — Content Seeding CLI
- `scripts/seed-articles.mjs` iterates active sports × top cities, calls `generateArticleDraft` server fn through admin token, inserts as `draft`
- Idempotent (skips if slug exists). Run manually or via cron.

## Phase E — New-sport hook
- DB trigger on `sports` insert → enqueues seeding job row in new `content_seed_queue` table; cron picks it up and calls Phase D logic via `/api/public/hooks/seed-content` (HMAC-signed).

## Open questions before I start coding

1. Approve full phased plan, or ship **Phase A + B** first (highest leverage) and defer C–E?
2. Author identity: confirm `ilwir-editorial` as canonical author slug + display name "ILWIR Editorial"?
3. Hero image budget: OK to use `openai/gpt-image-2` at `quality: "low"` (fast, ~cheap) for seeded articles, `medium` for featured?

Reply with answers (or "ship A+B now") and I'll implement.
