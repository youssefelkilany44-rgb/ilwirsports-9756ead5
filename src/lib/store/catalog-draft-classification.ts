/**
 * A legacy private QA/test catalog draft must not be advertised as launch-ready.
 * This is a narrow provenance convention, not a general "is QA" detector.
 * Staff must rename/recategorize intentionally before treating any such
 * product as merchant merchandise. No product is mutated by this classifier.
 */
export type CatalogDraftIdentity = {
  id?: string;
  slug?: string | null;
  title?: string | null;
};

export function isInternalQaCatalogDraft(input: CatalogDraftIdentity): boolean {
  const slug = (input.slug ?? "").trim();
  const title = (input.title ?? "").trim();
  return /^qa[-_]/i.test(slug) || /^\[qa\]/i.test(title) || /^qa\s+test\b/i.test(title);
}

export function splitCatalogDrafts(drafts: CatalogDraftIdentity[]): {
  qa: CatalogDraftIdentity[];
  merchant: CatalogDraftIdentity[];
} {
  const qa: CatalogDraftIdentity[] = [];
  const merchant: CatalogDraftIdentity[] = [];
  for (const draft of drafts) {
    (isInternalQaCatalogDraft(draft) ? qa : merchant).push(draft);
  }
  return { qa, merchant };
}
