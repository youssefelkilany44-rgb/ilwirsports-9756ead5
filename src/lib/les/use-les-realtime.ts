// LES realtime: keep the public catalogue, shipping rates and settings live
// (admin edits appear without a refresh) and prune the guest cart when a
// product is archived, repriced or loses its rails.
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { readLesCart, validateLesCartAgainstLiveCatalog, writeLesCart } from "@/lib/les/cart";
import type { LesProduct } from "@/lib/les/catalog";

export function useLesRealtime(products: LesProduct[] | null, onCartChange?: (changes: string[]) => void) {
  const qc = useQueryClient();

  useEffect(() => {
    const cleanup = createSafeChannel("les-storefront", (ch) =>
      ch
        .on("postgres_changes", { event: "*", schema: "public", table: "products" }, () =>
          qc.invalidateQueries({ queryKey: ["les-products"] }),
        )
        .on("postgres_changes", { event: "*", schema: "public", table: "product_variants" }, () =>
          qc.invalidateQueries({ queryKey: ["les-products"] }),
        )
        .on("postgres_changes", { event: "*", schema: "public", table: "les_shipping_rates" }, () =>
          qc.invalidateQueries({ queryKey: ["les-shipping"] }),
        )
        .on("postgres_changes", { event: "*", schema: "public", table: "les_store_settings" }, () =>
          qc.invalidateQueries({ queryKey: ["les-settings"] }),
        ),
    );
    return cleanup;
  }, [qc]);

  // Cart live revalidation whenever fresh catalogue data arrives.
  useEffect(() => {
    if (!products) return;
    const { lines, changes } = validateLesCartAgainstLiveCatalog(readLesCart(), products);
    if (changes.length > 0) {
      writeLesCart(lines);
      onCartChange?.(changes);
    }
  }, [products, onCartChange]);
}
