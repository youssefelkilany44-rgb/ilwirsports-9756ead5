/**
 * Text rules shared by the article page head and the related-articles block.
 * Pure functions, no I/O, so the behaviour is testable without a route.
 */

/** Search snippets are cut around 160 characters. */
export const META_DESCRIPTION_MAX = 160;

/**
 * The generator writes a 135-165 character meta_description per article. When
 * it is missing, the excerpt is the fallback - but a raw excerpt ran 204
 * characters on the article main checked and truncated mid-sentence in a
 * result. Trim at a word boundary instead.
 */
export function clampMetaDescription(raw: string): string {
  const text = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!text || text.length <= META_DESCRIPTION_MAX) return text;
  const cut = text.slice(0, META_DESCRIPTION_MAX);
  const atWord = cut.slice(0, cut.lastIndexOf(" "));
  return `${(atWord || cut).replace(/[,;:.\-\u2013\u2014]+$/, "")}\u2026`;
}

/**
 * A session story generated from a QA fixture ("QA Team Sheet Series Test",
 * "QA join check", "test-friday-night-futsal") is a real row on a real URL, but
 * it is not a reading recommendation and must never surface in the related
 * block. Matched on the naming habit only, so a genuine guide whose title
 * happens to contain a word like "test" is left alone.
 */
export function isQaOrTestArticle(slug: string, title: string): boolean {
  const s = (slug ?? "").toLowerCase();
  const t = title ?? "";
  if (/^(qa|qatest|test|e2e|demo|dummy|fixture)[-_]/.test(s)) return true;
  if (/-(test|qatest)$/.test(s)) return true;
  return /(^|[^a-z0-9])(qa|qatest|e2e)([^a-z0-9]|$)/i.test(t);
}
