import { getPublicStoreClient } from "@/lib/store-public-client.server";
import {
  PUBLIC_PRODUCTS_VIEW,
  readPublicProductRows,
  hydratePublicProductChildren,
} from "@/lib/store-public-catalogue.server";

type Anchor = {
  id: string;
  collection_id?: string | null;
  club_id?: string | null;
  product_kind?: string | null;
};
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

/** At most four real public products. Preserve their existing price/availability data. */
export async function readRelatedProducts(
  publicClient: ReturnType<typeof getPublicStoreClient>,
  source: Anchor,
): Promise<Record<string, unknown>[]> {
  if (!uuid.test(source.id)) return [];
  const filters: Array<["collection_id" | "club_id" | "product_kind", string]> = [];
  if (source.collection_id && uuid.test(source.collection_id))
    filters.push(["collection_id", source.collection_id]);
  if (source.club_id && uuid.test(source.club_id)) filters.push(["club_id", source.club_id]);
  if (source.product_kind) filters.push(["product_kind", source.product_kind]);
  const chosen = new Map<string, Record<string, unknown>>();
  for (const [column, value] of filters) {
    const candidates = await readPublicProductRows<Record<string, unknown>>((columns) =>
      publicClient
        .from(PUBLIC_PRODUCTS_VIEW)
        .select(columns)
        .neq("id", source.id)
        .eq(column, value)
        .order("sort", { ascending: true })
        .order("id", { ascending: true })
        .limit(8),
    );
    for (const product of candidates) {
      if (
        typeof product.id !== "string" ||
        product.id === source.id ||
        typeof product.slug !== "string" ||
        !product.slug ||
        chosen.has(product.id)
      )
        continue;
      chosen.set(product.id, product);
      if (chosen.size === 4) break;
    }
    if (chosen.size === 4) break;
  }
  return hydratePublicProductChildren(publicClient, [...chosen.values()]);
}
