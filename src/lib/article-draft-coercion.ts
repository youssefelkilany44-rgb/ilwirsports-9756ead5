/**
 * One repair pass for every AI-generated article draft.
 *
 * The admin Products page and the Article Clusters batch both died with the
 * same raw ZodError:
 *
 *   [{"code":"too_big","maximum":160,...,"path":["meta_description"]}]
 *
 * They had *separate copies* of the same schema, so fixing one left the other
 * broken — the batch run still reported `ai_error` for the only city that
 * cleared its threshold. That duplication is the actual defect; this module is
 * the single implementation both now call.
 *
 * The principle: length limits are ours to enforce, not the model's to get
 * right. A 1,000-word article is not worth discarding over five characters.
 * Only genuinely unusable output — no title, a body far under length, too few
 * FAQ entries — is left to fail validation, because there is nothing to repair.
 */

/** Character budgets per field, matching the zod schemas. */
export type ArticleFieldLimits = {
  title: number;
  excerpt: number;
  seo_title: number;
  meta_description: number;
  faqQuestion: number;
  faqAnswer: number;
  faqMax: number;
};

/** Shared by the city-hub drafter and the product drafter. */
export const DEFAULT_ARTICLE_LIMITS: ArticleFieldLimits = {
  title: 120,
  excerpt: 280,
  seo_title: 60,
  meta_description: 160,
  faqQuestion: 200,
  faqAnswer: 800,
  faqMax: 6,
};

/**
 * Trim `text` to at most `max` characters, cutting on a word boundary.
 *
 * Cuts at the last space inside the budget so a meta description never ends
 * mid-word; falls back to a hard slice when a single token is longer than the
 * budget. Trailing whitespace and dangling punctuation are stripped so the
 * result reads as a finished phrase.
 */
export function clampText(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  // Only honour the word boundary if it keeps a useful amount of the text; a
  // space at position 3 of a 160-char budget is worse than a hard cut.
  const body = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return body.replace(TRAILING_PUNCTUATION, "");
}

const TRAILING_PUNCTUATION = new RegExp("[\s,;:.\u2010-\u2015-]+$", "u");

/** URL-safe slug, matching the `^[a-z0-9-]+$` the schemas require. */
export function slugifyArticle(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(new RegExp("[\u0300-\u036f]", "g"), "")
    .replace(new RegExp("[^a-z0-9]+", "g"), "-")
    .replace(new RegExp("^-+|-+$", "g"), "")
    .slice(0, 160).replace(/-+$/g, "");
}

/**
 * Repair a raw model response so a valid schema can accept it.
 *
 * Length overruns are clamped and a malformed slug (spaces, capitals,
 * punctuation — what a model returns when it writes a headline instead of a
 * slug) is re-derived from the slug then the title.
 */
export function coerceArticleDraft(
  raw: unknown,
  limits: ArticleFieldLimits = DEFAULT_ARTICLE_LIMITS,
): unknown {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const r = { ...(raw as Record<string, unknown>) };

  const clampField = (key: keyof ArticleFieldLimits & string, max: number) => {
    if (typeof r[key] === "string") r[key] = clampText(r[key] as string, max);
  };
  clampField("title", limits.title);
  clampField("excerpt", limits.excerpt);
  clampField("seo_title", limits.seo_title);
  clampField("meta_description", limits.meta_description);

  const slugSource =
    typeof r.slug === "string" && r.slug.trim()
      ? (r.slug as string)
      : typeof r.title === "string"
        ? (r.title as string)
        : "";
  const slug = slugifyArticle(slugSource);
  if (slug) r.slug = slug;

  if (Array.isArray(r.faq)) {
    r.faq = (r.faq as unknown[]).slice(0, limits.faqMax).map((item) => {
      if (item === null || typeof item !== "object") return item;
      const f = { ...(item as Record<string, unknown>) };
      if (typeof f.q === "string") f.q = clampText(f.q, limits.faqQuestion);
      if (typeof f.a === "string") f.a = clampText(f.a, limits.faqAnswer);
      return f;
    });
  }
  return r;
}
