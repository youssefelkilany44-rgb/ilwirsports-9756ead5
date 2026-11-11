/** A small, automatically refreshed store preview for public session stories.
 * Product visibility belongs to store_public_products, never raw admin tables.
 */
export type ReviewStoreHighlight = {
  id: string;
  slug: string;
  title: string;
  imageUrl: string | null;
  kind: "physical" | "digital_download" | "external_link";
  priceCents: number | null;
  currency: string;
  preorder: boolean;
};

const SUPPORTED_KINDS = new Set(["physical", "digital_download", "external_link"]);

export function selectReviewStoreHighlights(rows: readonly any[], limit = 6): ReviewStoreHighlight[] {
  const seen = new Set<string>();
  const result: ReviewStoreHighlight[] = [];
  for (const row of rows) {
    if (!row || row.product_kind === "power_up" || row.metadata?.power_up) continue;
    const kind = row.product_kind ?? "physical";
    if (!SUPPORTED_KINDS.has(kind)) continue;
    const slug = String(row.slug ?? "");
    if (!/^[a-z0-9_-]{1,120}$/.test(slug) || seen.has(slug)) continue;
    const title = String(row.title ?? "").trim();
    if (!title) continue;
    seen.add(slug);
    const rawPrice = Number(row.price_cents);
    const image = row.thumb_url ?? null;
    result.push({
      id: String(row.id ?? slug),
      slug,
      title,
      imageUrl: typeof image === "string" && /^https:\/\//i.test(image) ? image : null,
      kind,
      priceCents: row.price_cents != null && Number.isFinite(rawPrice) && rawPrice >= 0 ? rawPrice : null,
      currency: typeof row.currency === "string" ? row.currency : "MYR",
      preorder: row.preorder === true,
    });
    if (result.length >= limit) break;
  }
  return result;
}
