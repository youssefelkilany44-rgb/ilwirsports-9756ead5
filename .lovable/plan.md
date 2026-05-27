
# ILWIR Global SEO & Localization Architecture

Goal: move from MY-only to a worldwide platform with locale-aware routing, hreflang, localized metadata, localized slugs, and AI-search readiness — without breaking any existing URLs.

## 1. Locale model (`src/lib/locales.ts` — NEW)

A single source of truth for every market.

```text
Locale = { code: "en-MY", lang: "en", country: "MY", dir: "ltr",
           currency: "MYR", ogLocale: "en_MY", hrefLang: "en-MY" }
Country = { code: "MY", name, defaultLang, supportedLangs[],
            cities[], sports[], emoji, currency, callingCode }
```

Seed markets (each ships with localized city + sport lists, written in the local language too):
- MY (en, ms) — KL, PJ, JB, Penang …
- SG (en, zh, ms, ta)
- ID (id, en) — Jakarta, Bandung, Surabaya
- AE (ar, en) — Dubai, Abu Dhabi
- SA (ar, en) — Riyadh, Jeddah
- TR (tr, en) — Istanbul, Ankara
- EG (ar, en) — Cairo, Alexandria
- GB (en) — London, Manchester
- US (en, es) — NY, LA, Chicago
- JP (ja, en) — Tokyo, Osaka
- FR (fr, en), DE (de, en), AU (en), CA (en, fr)

Default locale resolver reuses existing `inferRegionSync` / IP fallback in `src/lib/region.ts`, then negotiates language via `navigator.languages`.

## 2. URL structure — scalable subdirectory

```text
/                                  → auto-redirect to /{defaultLocale}
/{lang}-{country}/                 → market home
/{lang}-{country}/{sport}-{city}   → city × sport page (parameterized)
/{lang}-{country}/club/{slug}      → club page
/{lang}-{country}/tournament/{id}  → tournament page
/{lang}-{country}/session/{slug}   → session page
/{lang}-{country}/u/{handle}       → athlete page
/{lang}-{country}/discover/near-me → distance-sorted hub
```

Examples:
- `/en-my/futsal-kuala-lumpur`
- `/ms-my/futsal-kuala-lumpur`
- `/en-gb/football-london`
- `/ar-ae/padel-dubai`
- `/id-id/badminton-jakarta`
- `/tr-tr/futbol-istanbul`
- `/ja-jp/tennis-tokyo`

Legacy URLs (`/futsal-kuala-lumpur`, `/sports-malaysia`, `/club/$slug`, `/tournament/$id`, `/u/$handle`, `/$sportCity`) keep working via 301 to their `en-my` equivalent. No existing link breaks.

## 3. Route files (new, all parameterized — no hand-coded city files)

```text
src/routes/$locale.tsx                       → locale layout (validates, sets <html lang dir>, region store sync)
src/routes/$locale.index.tsx                 → market home
src/routes/$locale.$sportCity.tsx            → city × sport (replaces $sportCity logic, now locale-aware)
src/routes/$locale.club.$slug.tsx
src/routes/$locale.tournament.$id.tsx
src/routes/$locale.session.$slug.tsx
src/routes/$locale.u.$handle.tsx
src/routes/$locale.discover.near-me.tsx
```

Existing top-level routes are kept as thin redirects.

## 4. Localized slugs & metadata

`src/lib/seo-i18n.ts` (NEW):
- `sportSlug(sport, lang)` — `futsal/ms`→`futsal`, `football/tr`→`futbol`, `tennis/ja`→`tenisu`
- `citySlug(city, lang)` — `Tokyo/ja`→`tokyo`, `القاهرة/ar`→`al-qahirah`
- `t(key, lang)` — micro-i18n dictionary (titles, descriptions, FAQs, CTA labels)
- `localizedCurrency(country)` — picks display currency per market

`src/lib/seo-public-meta.ts` is extended:
- `buildCitySeoHead({ locale, sport, city, path, faqs })` writes
  - `<html lang>` + `og:locale` per the locale
  - `<link rel="alternate" hreflang="...">` for every supported locale of that page + `x-default`
  - canonical points at the **current** locale URL
  - JSON-LD `inLanguage` set per locale
  - `SportsActivityLocation.address.addressCountry` set to the locale's country
  - currency in offers driven by `localizedCurrency(country)`

## 5. JSON-LD localization

All schemas (`SportsClub`, `SportsEvent`, `Person`, `BreadcrumbList`, `FAQPage`) get:
- `inLanguage` per locale
- localized `name` / `description` where dictionary translations exist; original otherwise
- `addressCountry` from the locale, not hardcoded `MY`
- `priceCurrency` derived from country

Validation (`src/lib/seo-jsonld-validate.ts`) already covers these types — we add an `inLanguage` presence check and a `hreflang` cross-check in the coverage endpoint.

## 6. hreflang sitemap

`src/routes/sitemap[.]xml.ts` becomes a sitemap **index** that points at one child sitemap per locale (`sitemap-en-my.xml`, `sitemap-ms-my.xml`, …). Each child sitemap emits `<xhtml:link rel="alternate" hreflang="...">` for every URL, plus `x-default` → the canonical English version.

`public/robots.txt` keeps allow-all and lists the sitemap index.

## 7. Internal-link graph — locale aware

`InternalLinkGraph` and `buildGraphHubs` receive `locale` and emit links inside the current locale subtree. Cross-locale switching surfaces via a small `<LocaleSwitcher>` block (hreflang-friendly anchors, not JS-only).

## 8. AI-search readiness

- Server-rendered HTML for every locale page (no client-only content gates).
- `public/llms.txt` extended with one block per market + canonical URLs.
- Stable, semantic headings (`H1: {Sport} in {City}` localized) so Perplexity / Gemini / ChatGPT browsing can lift them cleanly.
- FAQ JSON-LD per page (already in place; now localized).
- `og:type=article` on blog, `event` on tournaments, `profile` on athletes — already in place; preserved.

## 9. SEO scan upgrade

`src/routes/api/public/seo-coverage.ts`:
- Discovers locale × content combinations (caps per kind so cost stays bounded).
- Reports new failure types: `MissingHreflang`, `MismatchedInLanguage`, `WrongAddressCountry`.
- `src/lib/seo-jsonld-fixes.ts` gains fix suggestions for each.

`src/routes/admin.seo-scan.tsx` groups results by locale.

## 10. Backwards compatibility

- `/futsal-kuala-lumpur` → 301 `/en-my/futsal-kuala-lumpur`
- `/sports-malaysia` → 301 `/en-my`
- `/club/$slug`, `/tournament/$id`, `/u/$handle`, `/session/$slug` → 301 to the user's resolved locale (default `en-my`)
- All existing share URLs in `src/lib/routes.ts` keep returning legacy paths until a follow-up slice swaps them — the redirects guarantee shared links continue to resolve.

## 11. Tests

`src/test/seo-i18n.test.ts` — slug round-trip per locale, hreflang completeness, canonical chosen correctly, currency mapping.
`src/test/seo-jsonld-validate.test.ts` — extended for `inLanguage` + locale-specific country.

## Out of scope (next slice)

- UI translation strings for the app shell (only SEO surfaces are localized in this slice).
- Per-country payments / KYC.
- Admin tools to bulk-author localized city dictionaries — for now we ship a hand-curated seed and the system falls back gracefully to transliterated slugs.

---

## Deliverables (this slice)

NEW
- `src/lib/locales.ts`
- `src/lib/seo-i18n.ts`
- `src/routes/$locale.tsx`
- `src/routes/$locale.index.tsx`
- `src/routes/$locale.$sportCity.tsx`
- `src/routes/$locale.club.$slug.tsx`
- `src/routes/$locale.tournament.$id.tsx`
- `src/routes/$locale.session.$slug.tsx`
- `src/routes/$locale.u.$handle.tsx`
- `src/routes/sitemap-$locale[.]xml.ts`
- `src/components/seo/LocaleSwitcher.tsx`
- `src/test/seo-i18n.test.ts`

EDIT
- `src/lib/seo-public-meta.ts` — locale-aware
- `src/lib/seo-jsonld-validate.ts` + `seo-jsonld-fixes.ts` — new checks
- `src/routes/sitemap[.]xml.ts` — sitemap index
- `src/routes/$sportCity.tsx` + other legacy routes — 301 redirects to locale equivalents
- `src/components/seo/InternalLinkGraph.tsx` — locale prop
- `src/routes/api/public/seo-coverage.ts` — crawl locale matrix
- `public/llms.txt`, `public/robots.txt`

Shall I proceed with this build?
