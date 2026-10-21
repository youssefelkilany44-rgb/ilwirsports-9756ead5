---
name: ilwir-article-engine
description: Write, humanize, fact-check, gate and schedule one ILWIR SPORTS article (blog/guide) end to end, on a cadence (default every 2 days). Use for ANY site article, blog post, guide or SEO content for ilwirsports.app — every agent, every time. Mandatory humanizer pass, real-data facts only, readiness gate >= 60, drip schedule via articles.published_at + the existing publish cron.
---

# ILWIR article engine

The goal is articles that pass **Google's people-first / helpful-content bar** and **AdSense "low value content"
review**, and that never break the ILWIR truth rules.

One run produces **one** article. The cadence comes from the scheduler (§6), never from a loop inside this skill.

## 0. Hard rules (any failure = stop and report BLOCKED, never publish)

1. **Real facts only.** Every number, price, place, time, product spec and feature claim must come from one of:
   - the live DB (SELECT via the Lovable `query_database` tool or the ilwirsports MCP read tools);
   - the brain (`brain_search` / `brain_get_current_truth`);
   - a cited public source (URL recorded).
   - **Banned:** invented fabric specs ("125–150 GSM", "UPF 50+"), unbuilt features ("Live Radar"), invented
     prices, ratings, reviews, testimonials, attendance, mosque/prayer-space claims.
   - If a fact can't be sourced, cut the sentence.
2. **Information gain.** Each article must contain at least one of these that a generic AI page could not have:
   - a table built from live ILWIR data (sessions per city, venues, price ranges *with the query date*);
   - a step-by-step section written from actually walking the flow in the app (Playwright run; screenshots optional);
   - an owner experience note from `docs/content/owner-notes.md` (quoted or paraphrased, attributed to the founder).
   - With none of the three, the verdict is BLOCKED (thin).
3. **Brand and faith.**
   - ILWIR voice: disciplined, premium, energetic, respectful. Iman, Leadership, Workrate, Ikhlas, Respect.
   - Faith content must be sincere and free. Never use worship data or analytics.
   - Modest-kit rule: any sports visual described or generated has compression bottoms fully covering the knees.
   - No fake scarcity, no dark patterns.
4. **Scaled-content safety.**
   - At most 1 article per run.
   - Unique angle per article: the near-duplicate check in `buildReadinessReport` must pass (body under 35% similar
     to any existing article).
   - No city-swap clones (same text with the city name changed).
5. **Never** push code, rebuild or deploy to publish an article. Articles are DB rows. Scheduling = `status:
   'scheduled'` + `published_at`.

## 1. Pick the topic

1. Read `docs/content/article-queue.md`. Take the first unchecked row. If it is empty, generate 10 candidates, append
   them, and take the first.
2. Candidate sources, in this order:
   - (a) sport × city clusters with real activity (`src/lib/admin-article-batch.functions.ts` logic: ≥3 sessions or
     ≥2 clubs);
   - (b) People-Also-Ask / long-tail questions (WebSearch) for Malaysia and Singapore sports;
   - (c) store products that are live and purchasable (guides that genuinely help a buyer choose);
   - (d) how-to guides for real ILWIR flows (host a session, join a flex league, register a team, check in by QR).
3. Before writing, check `store_list_articles` (or `listArticles`) so the topic is not already covered.

## 2. Gather facts → `facts` block

Run the SELECTs and tool reads first, then write a facts list. Each item is
`claim — source (table/query or URL) — date`. This list goes into `metadata.sources` on the article row.

## 3. Draft (load skills `article-writing` + `brand-voice`)

- **Structure:**
  - an H1 that matches the search intent;
  - a 2–3 sentence answer first;
  - H2/H3 sections;
  - **the core how-to / answer section written plainly and practically**, from the facts and the real flow walk;
  - a data table where possible;
  - at least 3 FAQs (they become `faq` jsonb);
  - at least 2 internal links (a session, club, sport-city hub, product or other article);
  - one honest CTA.
- 800–1 400 words. A 600-word minimum is enforced by the gate.
- `seo_title` ≤ 60 characters, `meta_description` 140–160 characters, unique slug (kebab-case).
- `sport_slug`, `country_code`, `city` set whenever they apply (they power the readiness links).

## 4. Humanize (MANDATORY)

1. Load skill **`humanizer`** (blader/humanizer, Wikipedia "Signs of AI writing" patterns) and run it on the full
   draft. Keep the meaning and the facts.
2. Then load **`no-ai-slop`** in detect mode. It must report **0** flags; otherwise fix them and re-run.
3. Read the result aloud in your head as a Malaysian futsal player. If a sentence sounds like an ad or a robot,
   rewrite it.

## 5. Gate

1. Save as **draft** through the article server path (MCP `store_create_article` once spec 022 ships it; until then
   the admin `upsertArticle` flow).
2. Run `buildReadinessReport` (`src/lib/admin-articles.functions.ts`). Score must be ≥ 60 with no `block` verdict.
   It covers sport/country/city links, internal links ≥ 2, words ≥ 600, FAQs ≥ 3, unique slug/title, under 35%
   duplicate, hero image, author.
3. **Hero image:** use the existing admin hero generator (`src/routes/api/admin/generate-hero.ts`). Follow the brand
   and modesty rules; no text baked into the image.
4. A failed gate means fix and re-gate, up to 2 times; after that, BLOCKED with the report attached.

## 6. Schedule (the drip)

- **Cadence:** default **every 2 days at 20:00 MYT**. The owner may switch it to daily 08:00 / 20:00 MYT in
  `docs/content/article-queue.md` (`cadence:` line).
- Find the latest `published_at` among scheduled or published articles. The next slot = that + cadence, never in the
  past, never two articles in the same slot.
- Set `status: 'scheduled'` and `published_at` to that slot. The existing pg_cron job
  `ilwir-publish-scheduled-articles` (every 5 min → `/api/public/hooks/publish-scheduled`) publishes it.
- Tick the queue row with the slug and slot.

## 7. Report (caveman style, one block)

```
ARTICLE <slug> — SCHEDULED <ISO MYT> | words N | readiness S/100 | humanizer pass | slop flags 0
SOURCES n | info-gain: <data table | flow walk | owner note>
BLOCKED: <none | reason>
```

## How it runs automatically

- **Option A, Claude scheduled routine (recommended):** use the `schedule` skill to create a routine with this
  prompt every 2 days:
  `Use the ilwir-article-engine skill in repo youssefelkilany44-rgb/ilwirsports-9756ead5 to write and schedule the next article. Follow every hard rule; report in the §7 format.`
- **Option B, paste into any task runner:** the same one-line prompt. The engine is idempotent: if the next slot
  already has an article, it exits with `SKIP: slot taken`.
- **Option C, batch ahead:** run it 5 times in one sitting. Each run takes the next slot, so 5 articles cover
  10 days.

## AdSense notes the engine follows

- Trust pages: about, contact, privacy, terms, cookies, disclaimer, editorial policy. Spec 022 track B adds the
  missing ones. Articles link the editorial policy.
- Aim for 15–20 strong articles live before the owner requests AdSense review. Apply once, then wait 2–4 weeks.
- Never publish batches of thin pages to hit a count. One strong article beats five weak ones.
