import { getPublicStoreClient } from "@/lib/store-public-client.server";
import type { Json } from "@/integrations/supabase/types";

import {
  PUBLIC_PRODUCTS_VIEW,
  readPublicProductRows,
  hydratePublicProductChildren,
} from "@/lib/store-public-catalogue.server";

// The explicit public PostgREST projection and its hydrated children are JSON.
type PublicProductJsonRow = Record<string, Json>;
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
): Promise<PublicProductJsonRow[]> {
  if (!uuid.test(source.id)) return [];
  const filters: Array<["collection_id" | "club_id" | "product_kind", string]> = [];
  if (source.collection_id && uuid.test(source.collection_id))
    filters.push(["collection_id", source.collection_id]);
  if (source.club_id && uuid.test(source.club_id)) filters.push(["club_id", source.club_id]);
  if (source.product_kind) filters.push(["product_kind", source.product_kind]);
  const chosen = new Map<string, PublicProductJsonRow>();
  for (const [column, value] of filters) {
    const candidates = await readPublicProductRows<PublicProductJsonRow>((columns) =>
      publicClient
        .from(PUBLIC_PRODUCTS_VIEW)
        .select(columns)
        .neq("id", source.id)
        .eq(column, value)
        .order("sort", { ascending: true })
        .order("id", { ascending: true })
        .limit(8)
        .overrideTypes<PublicProductJsonRow[], { merge: false }>(),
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
