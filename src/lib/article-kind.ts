/**
 * Not every article is a city hub.
 *
 * The SEO readiness gate was written for one shape of article: a
 * sport × city hub, scored on Sport → Country → City → Club → Session edges.
 * Product articles (`sport_slug = "store"`) have none of those by definition —
 * a jersey is not played in a city — so they failed six checks worth 36 of the
 * 90 available points before anything about the writing was considered.
 *
 * A *perfect* product article therefore capped at 60/100, and the real ones
 * scored 13. They could never be published, by anyone, which is why the store
 * had an auto-drafting article engine and zero published articles.
 *
 * The gate now asks each kind of article for the evidence that kind can
 * actually provide.
 */

/** `articles.sport_slug` value that marks a product/store article. */
export const STORE_SPORT_SLUG = "store";
/** First-party, cross-sport player guidance has no sport×city or sellable PDP. */
export const GUIDE_SPORT_SLUG = "guide";

export type ArticleKind = "store" | "hub" | "guide";

export function articleKind(sportSlug: string | null | undefined): ArticleKind {
  const label = (sportSlug ?? "").trim().toLowerCase();
  if (label === STORE_SPORT_SLUG) return "store";
  if (label === GUIDE_SPORT_SLUG) return "guide";
  // An unset/unknown sport stays subject to the strict geography gate.
  return "hub";
}

/** Count distinct, public ILWIR navigation in Markdown, never private or external links. */
export function publicArticleInternalLinks(bodyMd: string | null | undefined): string[] {
  const found = new Set<string>();
  const allowed = /^\/(?:sessions|clubs|tournaments|sports|sports-malaysia|venues|blog|authors|product|about|contact|editorial-policy)(?:\/|\?|$)/;
  for (const match of (bodyMd ?? "").matchAll(/\]\((\/[a-z0-9][^\s)]*)\)/gi)) {
    const path = match[1];
    if (path.length <= 260 && allowed.test(path)) found.add(path);
  }
  return [...found];
}

/**
 * Geography checks only mean something for a hub article. Asking a product
 * or cross-sport player guide to name a single city is a misleading blocker.
 */
export function usesGeographyChecks(kind: ArticleKind): boolean {
  return kind === "hub";
}

const REQUIRED_GUIDE_CHECKS = new Set([
  "internal_links", "guide_sessions", "body_length", "faq",
  "author_profile", "duplicate_exact", "duplicate_near",
]);

/** A first-party guide cannot buy a high score with irrelevant optional fields. */
export function guidePublicationHardBlock(
  checks: ReadonlyArray<{ key: string; ok: boolean }>,
): boolean {
  return checks.some((check) => REQUIRED_GUIDE_CHECKS.has(check.key) && !check.ok);
}

/** Product-page links found in an article body, e.g. `[Shop it](/product/slug)`. */
export function pdpLinksInBody(bodyMd: string | null | undefined): string[] {
  const out: string[] = [];
  const body = bodyMd ?? "";
  const needle = "](/product/";
  let at = body.indexOf(needle);
  while (at !== -1) {
    const start = at + 2; // skip "]("
    let end = start;
    while (end < body.length && body[end] !== ")" && !/\s/.test(body[end])) end += 1;
    const path = body.slice(start, end);
    if (path.length > "/product/".length) out.push(path);
    at = body.indexOf(needle, at + 1);
  }
  return Array.from(new Set(out));
}

/** The product slug an article sells, taken from its first PDP link. */
export function primaryProductSlug(bodyMd: string | null | undefined): string | null {
  const first = pdpLinksInBody(bodyMd)[0];
  if (!first) return null;
  const slug = first.slice("/product/".length).trim();
  return slug || null;
}
