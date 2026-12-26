/**
 * Public home-page store products.
 *
 * Reads the released public catalogue view (never the admin `products` table)
 * through the same reader the storefront uses, so the home section shows the
 * real names, photos, prices and availability status of the store's visible
 * products — nothing hard-coded.
 */
import { createServerFn } from "@tanstack/react-start";
import {
  HOME_STORE_PRODUCT_LIMIT,
  isHomeStoreProduct,
  orderHomeStoreProducts,
  toHomeStoreProduct,
  type HomeStoreProduct,
} from "@/lib/home-store-products";

export const getHomeStoreProducts = createServerFn({ method: "GET" }).handler(
  async (): Promise<HomeStoreProduct[]> => {
    try {
      const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
      const {
        PUBLIC_PRODUCTS_VIEW,
        readPublicProductRows,
        hydratePublicProductChildren,
      } = await import("@/lib/store-public-catalogue.server");
      const client = getPublicStoreClient();
      const rows = await readPublicProductRows<Record<string, any>>((columns) =>
        client
          .from(PUBLIC_PRODUCTS_VIEW)
          .select(columns)
          .order("created_at", { ascending: false })
          .limit(24),
      );
      const storefrontRows = orderHomeStoreProducts(
        rows.filter(isHomeStoreProduct),
      ).slice(0, HOME_STORE_PRODUCT_LIMIT);
      if (storefrontRows.length === 0) return [];
      const hydrated = await hydratePublicProductChildren(client, storefrontRows);
      return hydrated
        .map(toHomeStoreProduct)
        .filter((product): product is HomeStoreProduct => product !== null);
    } catch (error) {
      console.warn(
        "[home-store-products] public catalogue read failed:",
        (error as Error)?.message ?? error,
      );
      return [];
    }
  },
);
