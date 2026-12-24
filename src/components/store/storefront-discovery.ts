/** Display-only sorting of server-published storefront items (not a checkout or quote authority). */
export type StorefrontSort = "featured" | "price_asc" | "price_desc" | "title_asc";

export interface StorefrontDisplayItem {
  id: string;
  title: string;
  price_cents: number;
}

export function sortStorefrontDisplayItems<T extends StorefrontDisplayItem>(
  items: readonly T[],
  sort: StorefrontSort,
): T[] {
  if (sort === "featured") return [...items];
  return items
    .map((item, originalIndex) => ({ item, originalIndex }))
    .sort((a, b) => {
      const comparison = sort === "title_asc"
        ? a.item.title.localeCompare(b.item.title, undefined, { sensitivity: "base" })
        : sort === "price_asc"
          ? a.item.price_cents - b.item.price_cents
          : b.item.price_cents - a.item.price_cents;
      return comparison || a.originalIndex - b.originalIndex;
    })
    .map(({ item }) => item);
}


/**
 * Products for "The Drop" rail. The fallback hero banner already features one
 * product in full, so repeating it as the first tile directly below read as a
 * duplicate card in the 24 Dec mobile QA (7 tiles for 6 products). An authored
 * hero chooses its own product, so pass heroId null there.
 */
export function storefrontDropItems<T extends { id: string }>(
  items: readonly T[],
  heroId: string | null,
  limit = 6,
): T[] {
  return items.filter((item) => item.id !== heroId).slice(0, limit);
}
