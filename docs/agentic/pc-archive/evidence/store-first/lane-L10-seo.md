# Lane L10 — SEO / AEO / GEO (Phase D v2 live acceptance)

- **Target:** https://ilwirsports.app — live, build SHA `57b536b9c…` (Spec 016 tip)
- **Mode:** all checks signed-out (no cookies, no auth). UA `Mozilla/5.0 (compatible; SEOQA/1.0)`
- **Date:** 2026-10-06
- **Method:** `curl -sL` against SSR HTML (no JS execution); local JSON-LD parse + structural validation; `npx lighthouse --only-categories=seo` (headless Chrome). Raw captures: `evidence/store-first/raw-l10/`
- **Hub pages:** `/`, `/sessions`, `/clubs`, `/deen`
- **Child pages:** `/session/friday-night-futsal-2ifl` (from `sitemap-sessions.xml`), `/club/ilwirsports` and `/club/kuala-lumpur-football-club` (from `sitemap-clubs.xml`)

---

## DID

- Curled and archived SSR HTML for 4 hubs + 1 session + 2 club pages (all HTTP 200).
- Fetched `robots.txt` (200), `llms.txt` (200), `llms-full.txt` (404), `sitemap.xml` (200) + `sitemap-pages.xml`, `sitemap-clubs.xml`, `sitemap-sessions.xml` (all 200).
- Extracted & compared title / meta description / canonical / og:* / twitter:* / hreflang (`hrefLang`) on all 7 pages via a local Python parser.
- Parsed every `application/ld+json` block and validated it as JSON; enumerated `@type` graph per page (Organization/SportsOrganization, WebSite, Event, SportsClub, PostalAddress, BreadcrumbList, FAQPage).
- Negative-control greps for every reported absence: `hrefLang`, `rel="alternate"`, `noindex`, `nofollow`, `FAQPage`, `SearchAction`, `prayer_log`/`prayer-log`, and literal `/session/` + `/club/` link substrings.
- Ran Lighthouse SEO on all four hubs (`lh-root/sessions/clubs/deen.json`).

## EVIDENCE

### O1 — head meta on 6 pages — **FAIL (3/6 pages missing hreflang)**
| Page | title | description | canonical | og:* | twitter:* | hreflang |
|---|---|---|---|---|---|---|
| `/` | ✅ | ✅ | ✅ `https://ilwirsports.app/` | ✅ (og:locale en_MY) | ✅ | ✅ 3 (en-MY→`/en-my`, ms-MY→`/ms-my`, x-default→`/`) |
| `/sessions` | ✅ | ✅ | ✅ `/sessions` | ✅ | ✅ | ❌ **0** |
| `/clubs` | ✅ | ✅ | ✅ `/clubs` | ✅ | ✅ | ❌ **0** |
| `/deen` | ✅ | ✅ | ✅ `/deen` | ✅ (og:locale **empty**) | ✅ | ❌ **0** |
| `/session/friday-night-futsal-2ifl` | ✅ | ✅ (thin) | ✅ self | ✅ | ✅ | ✅ 3 |
| `/club/ilwirsports` | ✅ | ✅ | ✅ self | ✅ | ✅ | ✅ 3 |

- Exact values (samples): `/` title `ILWIR Sports — Malaysia's Muslim Sports Community App`; `/sessions` title `Sports sessions near you — ILWIR`; `/deen` title `Deen — prayer times, sports duas & Quran reflections | ILWIR`; session title `Futsal · Sports Arena Setia Alam · 1 Oct — ILWIR SPORTS`, desc `Fun training 5 v 5 futsal game `; club title `ilwirsports — Football Club in Wangsa Maju | ILWIR SPORTS`.
- **Negative control:** `hrefLang` = 0 and `rel="alternate"` = 0 in `hub-sessions.html`, `hub-clubs.html`, `hub-deen.html` (attribute is camelCase `hrefLang`; both spellings checked). Root/session/club files each contain exactly 3.
- **Root cause (verified):** locale tab routes do **not** exist — `/en-my/sessions` → 404, `/ms-my/clubs` → 404, `/en-my/deen` → 404, while `/en-my/session/…` → 200. So the 3 tab hubs have no real alternates to advertise and emit none (not even a self `x-default`).

### O2 — JSON-LD — **FAIL (root hub has no FAQPage; Event is generic)**
- **Organization/SportsOrganization site-wide:** ✅ present on all 7 pages (block 0 identical everywhere): `@id https://ilwirsports.app#organization`, `legalName`, `logo`, `sameAs`, `areaServed` = 4× `Country`.
- **Event on session page:** ✅ present — but generic `@type=Event` with `name/startDate/endDate/eventStatus/eventAttendanceMode/description/location/organizer/url/image`; `location` is `Place{name}` only (no address/geo). Recommend `SportsEvent` + `Place.address`/`geo`.
- **Club entity on club pages:** ✅ `SportsClub` + `PostalAddress` + `BreadcrumbList` + `FAQPage` (both `/club/ilwirsports` and `/club/kuala-lumpur-football-club`).
- **FAQPage on hubs:** `/sessions` ✅ (`@id …/sessions#faq`, 3 Q&A), `/clubs` ✅, `/deen` ✅ (4 Q&A) — but `/` ❌: root emits only `Organization/SportsOrganization` + `WebSite`; **FAQPage = 0, BreadcrumbList = 0, SearchAction = 0** (negative control).
- **Validation:** every JSON-LD block parsed as valid JSON with no errors (local structural validation; Google Rich Results Test UI is not reachable from this sandbox).

### O3 — robots / llms / sitemap — **PASS**
- `robots.txt` 200: `User-agent: *` `Allow: /`; explicit groups all `Allow: /` for **GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-Web, PerplexityBot, Google-Extended, Applebot-Extended**. Only private surfaces disallowed (`/admin`, `/api/`, `/auth/`, `/checkout`, `/cart`, `/settings`, `/onboarding`, `/notifications`, `/orders`, `/gallery`, …). Public tabs `/`, `/sessions`, `/clubs`, `/deen` are **not** blocked. `Sitemap: https://ilwirsports.app/sitemap.xml` declared.
- `llms.txt` 200 (3,209 bytes) ✅ (`llms-full.txt` 404 — optional, not required).
- `sitemap.xml` 200 → 7 children. **`sitemap-pages.xml` includes `/`, `/sessions`, `/clubs`, `/deen`, `/store`** ✅ (prior gap fixed). `sitemap-sessions.xml` = 4 session URLs; `sitemap-clubs.xml` = many club URLs ✅.

### O4 — signed-out `/deen` — **PASS (one AEO note)**
- `data-testid="deen-public"` ✅ present (1 element; also `h2#deen-public-duas`).
- **No `noindex`** ✅ — `noindex` = 0, `nofollow` = 0 (no robots meta emitted at all).
- **No user worship data in SSR HTML** ✅ — `prayer_log` = 0, `prayer-log` = 0. The 4×`streak` / 2×`dhikr` / 1×`salah` hits are all static copy or FAQ answers, e.g. *"Your prayer log, streak and bookmarks are private to you"*, *"Is my prayer tracking private? Yes… visible only to you"*, tagline *"Deen: play hard, keep your salah"* — **no numeric/user values**.
- Note: the public duas library renders as `Sports Duas Loading…` in SSR (client-only); the FAQ block **is** SSR-rendered.

### O5 — Lighthouse SEO ≥ 95 on 4 hubs — **PASS**
- `/` = **100**, `/sessions` = **100**, `/clubs` = **100**, `/deen` = **100** — zero failing audits in all four reports.

### O6 — AI answer test — **BLOCKED**
- No access to ChatGPT / Perplexity / Gemini (all require authenticated sessions; hard rules forbid touching secrets and mandate signed-out checks). Cannot record citations.
- **Supplementary proxy only (not the required test):** WebSearch for *"ILWIR Sports futsal sessions Kuala Lumpur Muslim prayer-aware sports app"* returns `ilwirsports.app/` (#1) and `ilwirsports.app/futsal-kuala-lumpur` (#2) — i.e. indexable and surfacing in classic search, but this does **not** substitute for the LLM citation baseline.

### Cross-cutting AEO defects (not tied to a single case)
- **P1 — hubs are internal-link dead ends:** SSR HTML contains **0** `href="/session/…"` on `/sessions`, **0** `href="/club/…"` on `/clubs`, and **0** child links on `/` (negative control: literal `/session/` and `/club/` substrings = 0). Session/club discovery depends entirely on sitemaps.
- **P1 — client-only lists:** `/sessions` and `/clubs` bodies render no SSR list items; `/deen` duas list is client-only (`Loading…`). AI crawlers that don't execute JS see shells.
- **P2 — metadata gaps:** `/deen` and session pages emit an **empty `og:locale`** (other hubs emit `en_MY`); session meta description is thin (`Fun training 5 v 5 futsal game `).
- **P2 — root hub** has no FAQPage and `WebSite` has no `SearchAction`.
- **GEO note:** Organization `areaServed` lists only **4** countries while `llms.txt` claims **16+** markets — entity inconsistency.

## FAILED
- **O1:** `/sessions`, `/clubs`, `/deen` have **no hreflang** (0 `hrefLang`); `/deen` + session pages have empty `og:locale`.
- **O2:** `/` has **no FAQPage** (and no BreadcrumbList/SearchAction); session `Event` is generic `Event`, `location` lacks address/geo.

## BLOCKED
- **O6:** ChatGPT / Perplexity / Gemini answer test — no access to those tools; BLOCKED (WebSearch proxy recorded separately, explicitly not a substitute).

## NOT DONE
- Google Rich Results Test (external UI unreachable) → substituted with local JSON-LD structural validation.
- Full internal-link crawl / index-coverage in Search Console (out of scope / no access).

## NEXT
1. **P1:** Add SSR-rendered, crawlable child links on hubs (server-render the sessions/clubs lists or a static "featured sessions/clubs" block with real `href`s).
2. **P2:** Emit `hreflang` on `/sessions`, `/clubs`, `/deen` — either build the `/en-my/*`,`/ms-my/*` tab routes (currently 404) or emit a self-referencing `x-default` only.
3. **P2:** Add FAQPage (+ optional SearchAction) to `/`; set `og:locale` on `/deen` + session pages; enrich the session meta description.
4. **P2:** Upgrade session JSON-LD to `SportsEvent` with `Place.address`/`geo`.
5. **P2:** Reconcile `Organization.areaServed` with the markets listed in `llms.txt`.
6. Re-run O6 once ChatGPT/Perplexity/Gemini access is available (baseline citation capture).

## SKILLS TABLE
| Skill | Loaded | Applied to |
|---|---|---|
| `seo` | ✅ | crawlability/indexability/structured-data checklist; negative-control method; per-page audit output |
| `marketing-aeo-foundations` | ✅ | Discovery layer (robots AI-crawler rules, llms.txt, sitemaps), Parsability layer (SSR vs JS-rendered, FAQ schema), AI-crawler taxonomy |
| `marketing-seo-specialist` | ✅ | Technical SEO audit template, structured-data validation, hreflang/indexation checks, prioritization (P0/P1/P2) |

## self-score: 8.5/10
O1–O5 fully executed with live evidence and negative controls; O5 obtained real Lighthouse numbers (100×4) despite an environment hang (stray headless Chrome) that I diagnosed and worked around. −1.5 because O6 is BLOCKED (no AI-tool access) and the Rich Results Test was substituted locally.
