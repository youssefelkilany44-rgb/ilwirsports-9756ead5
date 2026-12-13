/**
 * Indexability decision for sport×city hubs.
 *
 * A city hub is worth indexing only when it carries inventory a reader can act
 * on today: a real upcoming session, or a real club. City-scoped articles used
 * to count here as well, and that kept hubs like /sports/futsal/kuala-lumpur
 * indexable while the page opened with "0 upcoming futsal sessions, 0 clubs and
 * local guides in Kuala Lumpur" — a reviewer reads the empty page first, so an
 * article further down cannot carry the URL on its own. Articles still render
 * for readers; they no longer decide the index status.
 *
 * City-less ("national") articles were never evidence of uniqueness: they
 * render on every city hub for that sport, which is exactly the near-duplicate
 * thin-page pattern we are keeping out of the index.
 *
 * Pure + framework-free so it can be unit-tested and reused by the sitemap.
 */
export function isCityHubIndexable(counts: {
  sessions: number;
  clubs: number;
  /** Kept for callers that still pass it; no longer affects the decision. */
  cityScopedArticles?: number;
}): boolean {
  // One seeded club is a directory record, not a reason to index a city page.
  // The bar is a real upcoming session or at least two substantial clubs.
  return counts.sessions > 0 || counts.clubs >= 2;
}

/** The robots meta value for a non-indexable (thin/duplicate) hub. */
export const NOINDEX_FOLLOW = "noindex, follow";
