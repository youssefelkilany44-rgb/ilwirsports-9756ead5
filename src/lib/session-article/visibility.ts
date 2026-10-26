/**
 * Spec 023 FR-022 / T25 — public visibility of session story pages.
 *
 * Pure helpers, no I/O. A session article is indexable ONLY when
 * metadata.indexable === true. Missing or false means noindex,follow and the
 * row must stay out of the blog index, hubs, rails, llms.txt and sitemaps.
 * Non-session articles are never affected by this rule.
 */

function asRecord(metadata: unknown): Record<string, unknown> | null {
  return metadata !== null && typeof metadata === "object" && !Array.isArray(metadata)
    ? (metadata as Record<string, unknown>)
    : null;
}

export function isSessionArticle(metadata: unknown): boolean {
  return asRecord(metadata)?.session_article === true;
}

export function isSessionArticleIndexable(metadata: unknown): boolean {
  const record = asRecord(metadata);
  return record !== null && record.session_article === true && record.indexable === true;
}

/** A session article that must be served as noindex,follow. */
export function isNoindexSessionArticle(metadata: unknown): boolean {
  return isSessionArticle(metadata) && !isSessionArticleIndexable(metadata);
}

/**
 * PostgREST `.or()` filter: keep rows that are NOT session articles
 * (session_article missing, or stored as false), OR that are indexable session
 * articles. `->>` yields text, so a JSON boolean true compares as 'true'.
 */
export const excludesNonIndexableSessionArticles =
  "metadata->>session_article.is.null,metadata->>session_article.eq.false,metadata->>indexable.eq.true";
