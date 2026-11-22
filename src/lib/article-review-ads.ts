/**
 * Narrow AdSense eligibility for the PUBLIC ARTICLE embedded on a review link.
 * User feedback form and private/nonindex stories never request ad inventory.
 * google_ad_account_approved is an explicit verified-by-owner account state;
 * lack of this configuration fails closed rather than assuming approval.
 */
/** Both the public slug share URL and the internal UUID link render the same reader. */
export function isPublicReviewReaderPath(pathname: string): boolean {
  return /^\/(?:session|sessions)\/[^/]+\/review\/?$/.test(pathname);
}

/**
 * Third-party review placements are permitted only alongside a substantial,
 * canonical, indexed public matchday article—not on guest forms, unpublished
 * recaps, private member data, or a bare review URL.
 */
export function isEligiblePublicReviewPublisherArticle(input: {
  article?: { body_md?: string | null; is_session_article_noindex?: boolean } | null;
  story?: { article_status?: string; article_url?: string | null } | null;
}): boolean {
  const { article, story } = input;
  return Boolean(
    article?.body_md &&
    article.is_session_article_noindex === false &&
    article.body_md.split(/\s+/).filter(Boolean).length >= 600 &&
    story?.article_status === "live_indexed" &&
    story.article_url?.startsWith("https://ilwirsports.app/blog/")
  );
}

export function publicReviewArticleAdSlot(input: {
  article?: {
    body_md?: string | null;
    is_session_article_noindex?: boolean;
  } | null;
  story?: { article_status?: string; article_url?: string | null } | null;
  config?: Record<string, unknown> | null;
}): string | null {
  const { article, story, config } = input;
  if (!article?.body_md || article.is_session_article_noindex !== false) return null;
  if (story?.article_status !== "live_indexed" || !story.article_url?.startsWith("https://ilwirsports.app/blog/")) return null;
  if (article.body_md.split(/\s+/).filter(Boolean).length < 600) return null;
  if (config?.google_ad_account_approved !== true || config?.google_ad_enabled !== true) return null;
  const slot = typeof config?.google_ad_slot_id === "string" ? config.google_ad_slot_id.trim() : "";
  return /^\d{9,11}$/.test(slot) && !/^(0+|1+|9+)$/.test(slot) ? slot : null;
}
