# lane-SEO-v4 — Phase D v4 live acceptance (O1–O6)
Target: https://ilwirsports.app · Run window: 2026-10-08 MYT · Read-only (no sign-in, no writes)
Evidence dir: evidence/store-first/phase-d-v4/seo/

## DID
- O1 robots.txt — fetched + parsed (200, groups, sitemap ref).
- O2 sitemap.xml — fetched index + all 7 children; XML well-formedness checked; URL count computed.
- O3 canonical — checked `/`, `/store`, PDP, `/session/<slug>`, `/club/<slug>`, `/login`, plus `/leagues/<id>` and `/sessions/<id>`.
- O4 OG — re-fetched session/PDP/league with `-A facebookexternalhit/1.1`; parsed og:title/description/image.
- O5 JSON-LD on PDP — parsed both `application/ld+json` blocks, validated Product + offers fields.
- O6 hreflang — parsed every `rel="alternate" hrefLang`; checked the 7 required languages, reciprocity, code form; verified all 35 targets resolve 200.
- O7 llms.txt — fetched (200, 3209 bytes).
- Extra: build provenance (`version.json`), `/leagues` + `/sessions` soft-404 negative controls, sitemap-uk.xml, locale route map, source tracing against the live build commit `a809e5c`.

## EVIDENCE
### O1 robots.txt — PASS
`HTTP=200`, `Content-Type: text/plain; charset=utf-8`, size 4636. `User-agent: * / Allow: /` with private disallows (`/admin`, `/api/`, `/auth/`, `/checkout`, `/cart`, `/settings`, `/orders`, `/gallery`, …). Explicit AEO groups for GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-Web, PerplexityBot, Google-Extended, Applebot-Extended (each `Allow: /` + same disallows). Ends `Sitemap: https://ilwirsports.app/sitemap.xml`. → `robots.txt`, `robots.headers.txt`

### O2 sitemap.xml — PASS (valid, 359 URLs)
`HTTP=200`, `Content-Type: application/xml`. Root is a `<sitemapindex>` listing 7 children, each `lastmod 2026-10-08`. All 8 files parse as well-formed XML. **Total `<loc>` count = 359**:
pages=31 · clubs=105 · sessions=12 · blog=17 · sports=113 · products=6 · venues=75.
Note: `/sitemap-uk.xml` exists but is **empty** (`<urlset>` with 0 URLs) and is **not** referenced by the index. → `sitemap.xml`, `sitemap-*.xml`, `matrix.json`

### O3 canonical — PASS for the 6 named surfaces, FAIL for `/leagues/<id>` and `/sessions/<id>`
Self-referencing + absolute on all six:
- `/` → `https://ilwirsports.app/`
- `/store` → `https://ilwirsports.app/store`
- `/product/ilwir-obsidian-energy` → same URL
- `/session/sunday-kickabout` → same URL
- `/club/ilwirsports` → same URL
- `/login` → `https://ilwirsports.app/login`
Negative control (grep `canonical` present) passed. → `home.html`, `store.html`, `pdp.html`, `session.html`, `club.html`, `login.html`

### O4 OG — PASS (real content, not placeholder)
`curl -A facebookexternalhit/1.1`, all HTTP 200:
- session: og:title=`Football · Bukit Jalil National Stadium · 10 Sept`, og:description=`Join Football at … hosted by Tariq Ibrahim…`, og:image=`…/og-default.jpg?v=3`
- PDP: og:title=`Muslim Football & Futsal Kit — ILWIR Obsidian Energy · Sizes XS–6XL`, og:description present, og:image=`…/store/ilwir-home-kit/home-kit-poster.webp`
- league(club): og:title=`ilwirsports — Football Club in Wangsa Maju | ILWIR SPORTS`, og:description present, og:image=Supabase club banner PNG
og-default.jpg → 200 image/jpeg 223810 B; poster webp → 200 image/webp. → `og_session.html`, `og_pdp.html`, `og_league.html`

### O5 JSON-LD on PDP — PASS
2 blocks: (0) `Organization`+`SportsOrganization` site-wide; (1) `@graph` with `Product`. Product has name, image, description, sku, brand, and `offers`=`AggregateOffer` (priceCurrency=MYR, lowPrice=79.00, highPrice=149.00, offerCount=30, availability=`PreOrder`). → `pdp.html`

### O6 hreflang — PARTIAL (see FAILED). All 35 alternate targets on a locale page resolve 200; reciprocity spot-checked on ar-AE/ur-PK/fr-FR/id-ID/tr-TR (each emits the full set).
7 required languages, as emitted on locale-prefixed pages: en→en-MY/en-SG/en-ID/en-AE/en-SA/en-TR/en-EG/en-QA/en-KW/en-GB/en-US/en-JP/en-FR/en-DE/en-AU/en-CA/en-PK; ms→ms-MY/ms-SG; ar→ar-AE/ar-SA/ar-EG/ar-QA/ar-KW; id→id-ID; tr→tr-TR; ur→ur-PK; fr→fr-FR/fr-CA. Codes are region-qualified BCP-47 (no bare `ar`; no `ar-MY` exists because Malaysia supports only en/ms). → `loc-en-my.html`, `matrix.json`

### O7 llms.txt — PASS
`HTTP=200`, `text/plain`, 3209 bytes, non-empty (brand blurb, markets, pages, store, pillars). → `llms.txt`, `llms.headers.txt`

### Provenance (lead's caveat confirmed)
`version.json` → `{"build":"unknown","branch":"edit/edt-91a590ce-…"}`. The live build commit `a809e5c745ee7916d994d8192f22c66374d08f0d` **is not an ancestor of the local HEAD** (`8bc6043`), and the local tree does **not** contain the `__root.tsx` hreflang injector that the live site uses. So the domain is serving a build whose source is not the checked-out tree. Canonical/sitemap/hreflang output is therefore attributable to the *deployed* build, not HEAD. → `version.json`, `git merge-base` check

## FAILED
- **D-335 · P1 · lane-SEO · hreflang incomplete on canonical (un-prefixed) pages**
  - steps: `curl https://ilwirsports.app/`, `/session/sunday-kickabout`, `/club/ilwirsports`; extract `rel="alternate" hrefLang`.
  - expected: hreflang for the 7 required languages (en, ms, ar, id, tr, ur, fr), reciprocal.
  - actual: only 3 alternates emitted — `en-MY`, `ms-MY`, `x-default`. ar/id/tr/ur/fr are **absent** on the canonical URL. The full 35-entry set only appears on locale-prefixed duplicates.
  - evidence: `home.html`, `session.html`, `club.html`, `matrix.json` (HL column = 3).
  - suspected file:line: `src/routes/__root.tsx:307-312` (live build `a809e5c`) — `alternateLinks` hardcodes only en-MY/ms-MY/x-default.

- **D-336 · P1 · lane-SEO · hreflang non-reciprocal + conflicting x-default**
  - steps: compare default `/session/sunday-kickabout` alternates vs locale `/en-my/session/sunday-kickabout` alternates.
  - expected: reciprocal cluster; single x-default for the cluster.
  - actual: default page advertises en-MY→`/en-my/session/sunday-kickabout` and x-default→`/session/sunday-kickabout`; the locale page advertises the same en-MY plus its own x-default→`/en-my/session/sunday-kickabout`. The locale page does **not** list the un-prefixed `/session/sunday-kickabout` at all. Two different x-default targets for the same cluster.
  - evidence: `session.html` (x-default=`…/session/sunday-kickabout`), `loc-en-my.html` (x-default=`…/en-my/session/sunday-kickabout`, 35 alts, no bare URL).
  - suspected file:line: `src/routes/__root.tsx:307-312` (root injector) vs `src/routes/$locale.session.$slug.tsx:23-35` (leaf `hreflangLinks` uses `DEFAULT_LOCALE`=en-MY as x-default).

- **D-337 · P2 · lane-SEO · zero hreflang on `/store`, PDP, `/login`**
  - steps: fetch each; count `rel="alternate"`.
  - expected: hreflang alternates (at least en-MY/ms-MY/x-default) if locale twins exist.
  - actual: 0 alternates on `/store`, `/product/ilwir-obsidian-energy`, `/login`.
  - evidence: `store.html`, `pdp.html`, `login.html`, `matrix.json`.
  - suspected file:line: `src/routes/__root.tsx:305` — gated by `hasLocaleTwin(canonPath)`, and `src/lib/seo-i18n.ts:337-344` returns false for `/store` `/login` `/product/*`.

- **D-338 · P1 · lane-SEO · `/leagues/<id>` has no canonical and is a soft-404**
  - steps: `curl /leagues/ilwirsports` and `/leagues/zzz-does-not-exist-999`.
  - expected: self-referencing canonical; HTTP 404 for a non-existent league.
  - actual: both return **HTTP 200**; no `<link rel="canonical">`; no `noindex`; generic `<title>League — ILWIR</title>`; og:title falls back to site default.
  - evidence: `leagues.html`, negative-control run (HTTP=200).
  - suspected file:line: `src/routes/leagues.$leagueId.tsx:44` — `head: () => ({ meta: [{ title: "League — ILWIR" }] })` (no canonical, no loader `notFound()`).

- **D-339 · P2 · lane-SEO · `/sessions/<id>` (UUID) has no canonical**
  - steps: `curl /sessions/00000000-0000-0000-0000-000000000000`.
  - expected: canonical to the session's public URL.
  - actual: HTTP 200, no canonical tag.
  - evidence: inline check in run log.
  - suspected file:line: `src/routes/sessions.$sessionId.tsx` (no `links: [{rel:"canonical"}]` in `head`).

- **D-340 · P2 · lane-SEO · `/session/<nonexistent>` soft-404 (HTTP 200, no noindex)**
  - steps: `curl /session/zzz-does-not-exist-999`.
  - expected: HTTP 404 (or 200 + `noindex`).
  - actual: HTTP 200, `<title>Session — ILWIR SPORTS</title>`, canonical points at the bogus slug, no robots meta. Negative control `/totally-made-up-path-xyz` correctly 404s.
  - evidence: run log + `tmp.html`.
  - suspected file:line: `src/routes/session.$slug.tsx:35` — `if (!res?.found) return { preview: null }` (renders shell, no `notFound()`).

- **D-341 · P3 · lane-SEO · PDP `og:image:type` contradicts `og:image`**
  - steps: parse PDP og:image and og:image:type.
  - expected: type matches the actual asset.
  - actual: `og:image` = `…/home-kit-poster.webp` but `og:image:type` = `image/jpeg`.
  - evidence: `pdp.html`.
  - suspected file:line: `src/lib/seo-public-meta.ts:49-55` (`isOgCardPath`-gated jpeg constants) applied while a webp image is set.

- **D-342 · P3 · lane-SEO · locale-prefixed URLs absent from all sitemaps**
  - steps: grep every sitemap child for `/[a-z]{2}-[a-z]{2}/`.
  - expected: at least the priority locale surfaces discoverable via sitemap.
  - actual: 0 locale-prefixed URLs across all 7 children (the 34 locale variants are orphaned from sitemaps).
  - evidence: `sitemap-*.xml` grep count = 0.
  - suspected file:line: `src/routes/sitemap-pages[.]xml.ts` et al. (emit only un-prefixed URLs).

- **D-343 · P3 · lane-SEO · `/sitemap-uk.xml` is empty**
  - steps: fetch `/sitemap-uk.xml`.
  - expected: either populated or absent.
  - actual: HTTP 200 `application/xml`, 109 bytes, `<urlset>` with 0 URLs (not in index either).
  - evidence: `sitemap-uk.xml`.
  - suspected file:line: `src/routes/sitemap-uk[.]xml.ts`.

- **D-344 · P3 · lane-SEO · production build provenance unknown**
  - steps: fetch `/version.json`; check live commit ancestry.
  - expected: identifiable published build.
  - actual: `build:"unknown"`, branch `edit/edt-91a590ce-…`; commit `a809e5c` is not an ancestor of local HEAD `8bc6043`. Served source cannot be reproduced from this checkout → all above SEO output is un-versioned.
  - evidence: `version.json`, `git merge-base --is-ancestor` = NO.
  - suspected file:line: build/publish pipeline (version.json generator).

- **D-345 · P4 · lane-SEO · region-qualified-only hreflang (no language-only codes)**
  - steps: list distinct hreflang codes on a locale page.
  - expected (task hint "ar vs ar-MY"): confirm correct code form.
  - actual: every code is region-qualified (`ar-AE`, `id-ID`, `tr-TR`, `ur-PK`, `fr-FR`, `en-MY`…). There is no bare `ar`/`id`/`tr`/`ur`/`fr` and no `ar-MY`. This is valid BCP-47 and matches the registry; recorded as informational (no `ar-MY` because Malaysia supports only en/ms).
  - evidence: `loc-en-my.html`, `src/lib/locales.ts:90-275`.

## BLOCKED
- None. All probes were public and read-only.

## NOT DONE
- No `curl` of Bing/Google rich-results validators (external, not in lane scope).
- `/admin/store/jsonld-check` is an admin SPA shell (HTTP 200, client-rendered) — I validated the PDP JSON-LD by parsing the raw block instead, as permitted.
- No locale coverage for `store`/`login`/`product` locale twins — they 404 (`/en-my/store` → 404), consistent with `hasLocaleTwin` excluding them.

## NEXT
1. Fix D-338/D-340: return real 404 (or 200+`noindex`) for `/leagues/<bad>` and `/session/<bad>`; add self-canonical to `/leagues/<id>` and `/sessions/<id>`.
2. Fix D-335/D-336: emit the full 7-language hreflang cluster on the canonical un-prefixed pages, and make x-default identical across default and locale pages (root injector vs leaf `hreflangLinks` disagree).
3. Fix D-337: decide store/PDP/login locale strategy — either add twins + hreflang or document them as intentionally single-locale.
4. Fix D-341: derive `og:image:type` from the actual asset (webp vs jpeg).
5. Add priority locale URLs to sitemaps (D-342) and either populate or delete `sitemap-uk.xml` (D-343).
6. Publish a versioned build so `version.json` is meaningful (D-344) — currently `build:"unknown"`.

## SKILLS TABLE
| Check | Result | Evidence |
|---|---|---|
| O1 robots.txt | PASS | `robots.txt`, `robots.headers.txt` |
| O2 sitemap.xml (+count) | PASS (359 URLs) | `sitemap.xml`, `sitemap-*.xml` |
| O3 canonical | PASS ×6 / FAIL `/leagues/<id>`, `/sessions/<id>` | `*.html`, `leagues.html` |
| O4 OG (facebookexternalhit) | PASS | `og_session.html`, `og_pdp.html`, `og_league.html` |
| O5 JSON-LD PDP | PASS | `pdp.html` |
| O6 hreflang (7 locales) | PARTIAL | `loc-en-my.html`, `matrix.json` |
| O7 llms.txt | PASS | `llms.txt` |

## self-score: 6/10
Core static SEO (robots, sitemap validity, canonical on the 6 named surfaces, OG, PDP JSON-LD, llms.txt) is solid and fully evidenced; the score is capped by the hreflang cluster being incomplete/non-reciprocal on canonical pages (D-335/D-336), zero hreflang on store/PDP/login (D-337), two soft-404 surfaces with missing canonicals (D-338/D-339/D-340), and un-versioned build provenance (D-344) which makes all output non-reproducible from source.
