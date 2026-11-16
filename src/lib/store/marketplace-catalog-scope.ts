/**
 * Marketplace exports reflect the actual public store, never the admin's
 * complete product directory. Unpublished, archived, scheduled, test and
 * power-up records must not appear as seller-upload candidates.
 */
export type MarketplaceCatalogCandidate = {
  status?: string | null;
  is_active?: boolean | null;
  catalog_visible?: boolean | null;
  archived_at?: string | null;
  draft_of?: string | null;
  publish_at?: string | null;
  product_kind?: string | null;
  title?: string | null;
  metadata?: Record<string, unknown> | null;
};

export function isPublishedMarketplaceCandidate(
  p: MarketplaceCatalogCandidate,
  now = new Date(),
): boolean {
  if (
    p.status !== "published" ||
    p.is_active !== true ||
    p.catalog_visible !== true ||
    p.archived_at != null ||
    p.draft_of != null ||
    !["physical", "digital_download"].includes(p.product_kind ?? "")
  ) {
    return false;
  }
  if (
    typeof p.publish_at === "string" &&
    (!Number.isFinite(Date.parse(p.publish_at)) || Date.parse(p.publish_at) > now.getTime())
  ) {
    return false;
  }
  const flags = p.metadata ?? {};
  if (
    flags.is_test === true ||
    flags.qa_only === true ||
    flags.test_product === true ||
    /^\s*\[QA\]/i.test(p.title ?? "")
  ) {
    return false;
  }
  return true;
}

export function filterPublishedMarketplaceCandidates<T extends MarketplaceCatalogCandidate>(
  products: readonly T[],
  now = new Date(),
): T[] {
  return products.filter((product) => isPublishedMarketplaceCandidate(product, now));
}
