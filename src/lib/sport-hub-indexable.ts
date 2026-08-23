/**
 * Indexability decision for sport×city hubs.
 *
 * A city hub is only worth indexing when it carries content that is genuinely
 * SPECIFIC to that city — real upcoming sessions, real clubs, or an article
 * scoped to the city. City-less ("national") articles legitimately render on
 * the page for readers, but they leak into EVERY city hub, so if they are the
 * only thing backing the page then `/sports/<sport>/<cityA>` and
 * `/sports/<sport>/<cityB>` are near-duplicate thin pages. Those must be
 * `noindex, follow` so crawlers never treat them as thin/duplicate content,
 * while still following the outbound links.
 *
 * Pure + framework-free so it can be unit-tested and reused by the sitemap.
 */
export function isCityHubIndexable(counts: {
  sessions: number;
  clubs: number;
  cityScopedArticles: number;
}): boolean {
  return counts.sessions > 0 || counts.clubs > 0 || counts.cityScopedArticles > 0;
}

/** The robots meta value for a non-indexable (thin/duplicate) hub. */
export const NOINDEX_FOLLOW = "noindex, follow";
