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

export type ArticleKind = "store" | "hub";

export function articleKind(sportSlug: string | null | undefined): ArticleKind {
  return (sportSlug ?? "").trim().toLowerCase() === STORE_SPORT_SLUG ? "store" : "hub";
}

/**
 * Geography checks only mean something for a hub article. Asking a product
 * article to name a city is asking it to be a different article.
 */
export function usesGeographyChecks(kind: ArticleKind): boolean {
  return kind === "hub";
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
