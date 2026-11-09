/**
 * Spec 036 / FR036-41: non-destructive article auto-fix.
 * Suggestions are local editor values only. The caller must never persist
 * or publish them without an explicit editor Save/Publish action.
 */
export type EditorialFaq = { q: string; a: string };
export type EditorialFields = {
  title: string;
  slug: string | null;
  excerpt: string | null;
  body_md: string;
  seo_title: string | null;
  meta_description: string | null;
  faq: EditorialFaq[] | null;
};

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function hasAuthoredArticleBody(form: Pick<EditorialFields, "body_md">): boolean {
  return form.body_md.trim().length > 0;
}

/** Never replaces authored title, prose, FAQs, or any nonblank metadata. */
export function fillEmptyArticleMetadata<T extends EditorialFields>(form: T): T {
  return {
    ...form,
    slug: form.slug?.trim() || (form.title.trim() ? slugify(form.title) : form.slug),
    seo_title: form.seo_title?.trim() || form.title.trim().slice(0, 60),
    meta_description: form.meta_description?.trim() || (form.excerpt ?? "").trim().slice(0, 155),
  };
}

/** Fill only blank fields when the article has no author-written body. */
export function mergeGeneratedIntoBlankArticle<T extends EditorialFields>(
  original: T,
  suggestion: EditorialFields,
): T {
  if (hasAuthoredArticleBody(original)) {
    // Defensive guard: callers must never replace existing prose, even when
    // a future UI mistakenly invokes generation on an existing article.
    return fillEmptyArticleMetadata(original);
  }
  const next: T = {
    ...original,
    title: original.title.trim() ? original.title : suggestion.title,
    slug: original.slug?.trim()
      ? original.slug
      : original.title.trim()
        ? slugify(original.title)
        : suggestion.slug,
    excerpt: original.excerpt?.trim() ? original.excerpt : suggestion.excerpt,
    body_md: suggestion.body_md,
    seo_title: original.seo_title?.trim()
      ? original.seo_title
      : original.title.trim()
        ? original.title.slice(0, 60)
        : suggestion.seo_title,
    meta_description: original.meta_description?.trim()
      ? original.meta_description
      : original.excerpt?.trim()
        ? original.excerpt.slice(0, 155)
        : suggestion.meta_description,
    faq: original.faq?.length ? original.faq : (suggestion.faq ?? []).map((x) => ({ ...x })),
  };
  return fillEmptyArticleMetadata(next);
}
