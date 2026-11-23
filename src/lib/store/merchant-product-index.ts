/**
 * Spec 037 A07. Admin-only presentation filters for already-authorized
 * product summaries. This is not a publication or checkout authority.
 */
export type MerchantProductStatus = "all" | "published" | "draft" | "scheduled" | "archived";

export interface MerchantProductSummary {
  title?: string | null;
  slug?: string | null;
  status?: string | null;
  archived_at?: string | null;
  product_variants?: { sku?: string | null }[] | null;
}

export function filterMerchantProducts<T extends MerchantProductSummary>(
  products: readonly T[],
  query: string,
  status: MerchantProductStatus,
): T[] {
  const q = query.trim().toLocaleLowerCase();
  return products.filter((p) => {
    const currentStatus = p.archived_at ? "archived" : String(p.status ?? "").toLowerCase();
    if (status !== "all" && status !== currentStatus) return false;
    if (!q) return true;
    const searchable = [
      p.title ?? "", p.slug ?? "",
      ...((p.product_variants ?? []).map((variant) => variant.sku ?? "")),
    ].join(" ").toLocaleLowerCase();
    return searchable.includes(q);
  });
}
