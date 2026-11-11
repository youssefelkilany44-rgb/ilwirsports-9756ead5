import { createServerFn } from "@tanstack/react-start";
import { selectReviewStoreHighlights, type ReviewStoreHighlight } from "@/lib/review-store-products";

/**
 * Public, read-only, limited store highlights used by session review links.
 * Uses the same RLS-backed, published catalogue views as the Store.
 * Newly published physical/digital/free products appear on the next fetch.
 * Power-ups, unpublished products and private catalog rows are excluded.
 */
export const getReviewStoreHighlights = createServerFn({ method: "GET" }).handler(
  async (): Promise<ReviewStoreHighlight[]> => {
    const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
    const {
      PUBLIC_PRODUCTS_VIEW, PUBLIC_PRODUCT_IMAGES_VIEW, readPublicProductRows,
    } = await import("@/lib/store-public-catalogue.server");
    const client = getPublicStoreClient();

    // Do not pull power-ups into the review store. The public view also
    // enforces published, active and visible status before we receive rows.
    const rows = await readPublicProductRows<any>((columns) =>
      client.from(PUBLIC_PRODUCTS_VIEW).select(columns)
        .or("product_kind.is.null,product_kind.neq.power_up")
        .order("created_at", { ascending: false }).limit(24),
    );
    const products = selectReviewStoreHighlights(rows);
    const ids = products.filter((p) => !p.imageUrl).map((p) => p.id);
    if (!ids.length) return products;

    // Decorative media must never take down a review page or expose raw media.
    const { data: images, error } = await client.from(PUBLIC_PRODUCT_IMAGES_VIEW)
      .select("product_id,url,position").in("product_id", ids)
      .order("position", { ascending: true });
    if (error) return products;
    const imageById = new Map<string, string>();
    for (const image of images ?? []) {
      if (typeof image.product_id !== "string") continue;
      if (!imageById.has(image.product_id) && typeof image.url === "string" && /^https:\/\//i.test(image.url)) {
        imageById.set(image.product_id, image.url);
      }
    }
    return products.map((p) => p.imageUrl ? p : { ...p, imageUrl: imageById.get(p.id) ?? null });
  },
);
