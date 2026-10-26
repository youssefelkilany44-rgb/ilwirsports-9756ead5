# SEO audit — T062 / FR-029

**Measured against:** `https://ilwirsports.app`, deployed build `e9d1a328a4c7cb236bc17bed8ada1d25d3c3c8fe`.
**Production only.** This is not a statement about unreleased work in this worktree.

Method: GET requests, not HEAD. A `curl -I` HEAD request misreports the sitemap content-type, so
every reading below comes from a GET body.

## Structured data

Home page `/`:

| Block | `@type` | Metric or rating claim |
|---|---|---|
| 1 | `Country` ×4 | none (`aggregateRating`, `ratingValue`, `reviewCount` absent) |
| 2 | `WebSite` | none |

Result: no aggregate rating or review count is asserted on the home page. Nothing to remove there.

## Canonical

`/` → `<link rel="canonical" href="https://ilwirsports.app/">`. Self-referential and absolute.

## Sitemap

`/sitemap.xml` is a sitemap **index** listing 7 child sitemaps:

`sitemap-pages`, `sitemap-clubs`, `sitemap-sessions`, `sitemap-blog`, `sitemap-sports`,
`sitemap-products`, `sitemap-venues`.

`sitemap-articles` is **not** advertised on the deployed build. The earlier note that
"sitemap-articles advertises only when a published article exists" is consistent with that.

NOT DONE:
- Child sitemaps were not fetched and their URLs were not validated (count and canonical match).
- Structured data on routes other than `/` was not sampled.
- The T062 instruction to "remove any SEO surface asserting a metric it cannot evidence" was checked
  on `/` only. No surface was changed.
- Spec 007 FR-029 names `src/lib/seo-public.functions.ts` as the source. It was not read in this pass.
