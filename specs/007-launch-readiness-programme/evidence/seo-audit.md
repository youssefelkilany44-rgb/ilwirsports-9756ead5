# T062 — Structured data, sitemap and canonicals on public routes (FR-029)

Measured 2026-10-30 against the local dev server (`vite dev`, http://localhost:8080).
All probes are **GET** — a `curl -I` HEAD request misreports the sitemap content
type, so HEAD is not used anywhere in this file.

## Canonical URLs

Every public route renders its own absolute canonical against the production
origin, not the request host:

| Route | `rel="canonical"` |
|---|---|
| `/` | `https://ilwirsports.app/` |
| `/play` | `https://ilwirsports.app/play` |
| `/sessions` | `https://ilwirsports.app/sessions` |
| `/clubs` | `https://ilwirsports.app/clubs` |
| `/deen` | `https://ilwirsports.app/deen` |

A canonical pinned to the production origin while serving from localhost is the
correct behaviour: it prevents a preview host from competing with production.

## Sitemap

`GET /sitemap.xml` → **200**, `content-type: application/xml`, 940 bytes, a
`<sitemapindex>` with `<lastmod>2026-10-30</lastmod>`:

```
https://ilwirsports.app/sitemap-pages.xml
https://ilwirsports.app/sitemap-clubs.xml
... (further child sitemaps)
```

`GET /sitemap-pages.xml` → 200, a `<urlset>` carrying `/`, `/about`, `/contact`,
`/cookies`, `/disclaimer`, `/editorial-policy` with per-URL `changefreq` and
`priority`.

The index is a sitemap index, not a flat urlset, so a client that only follows one
level sees the children but no URLs. That is valid per the sitemap protocol; it is
recorded here so nobody mistakes the 940-byte index for a truncated sitemap.

## Structured data on `/play`

Parsed from the server-rendered JSON-LD blocks:

| `@type` | Present |
|---|---|
| `Organization` | yes |
| `MobileApplication` | yes |
| `Offer` | yes (`price: "0"` — the app is free) |
| `FAQPage` / `Question` / `Answer` | yes |
| `Country` | yes |

## Removing SEO surfaces that assert an unevidenced metric

Checked the rendered `/play` payload for the metric-bearing schema properties that
would require data the product cannot evidence:

| Property | Found |
|---|---|
| `aggregateRating` | **absent** |
| `ratingValue` | **absent** |
| `reviewCount` | **absent** |

No rating or review-count claim is published, so there is nothing asserting a
metric it cannot evidence. `Offer.price` is `"0"`, which is true and verifiable.

## Guarding tests

- `src/test/seo-private-routes.test.ts` — 4/4 green: pins the private-route
  `noindex` policy and the `/play` robots + canonical metadata.
- `src/test/growth-016.test.ts` — 25/25 green, including
  `FR-016-32 sitemap lists the public hubs > has /sessions, /clubs and /deen`.

## Still unverified

| Claim | Status |
|---|---|
| The deployed production sitemap serves the same content | UNVERIFIED — measured locally; no deploy in this session |
| Search Console has fetched and accepted the sitemap | UNVERIFIED — needs GSC, unreachable here |
| Rich Results Test passes `MobileApplication` / `FAQPage` | UNVERIFIED — needs Google's validator; only local shape was checked |
