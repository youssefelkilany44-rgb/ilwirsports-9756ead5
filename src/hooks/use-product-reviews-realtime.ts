import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * Subscribes to live Supabase Realtime changes on `public.reviews` for a given
 * product so PDP, `/product/$slug/reviews`, and `/orders` reflect newly posted,
 * edited, replied-to, or moderated reviews without a page reload.
 */
export function useProductReviewsRealtime(productId: string | null | undefined, slug: string | null | undefined) {
  const qc = useQueryClient();

  useEffect(() => {
    if (!productId || typeof window === "undefined") return;

    const channel = supabase
      .channel(`product-reviews:${productId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "store_review_change_hints_v1",
          filter: `product_id=eq.${productId}`,
        },
        () => {
          if (slug) {
            void qc.invalidateQueries({ queryKey: ["storefront", "live", "product", slug] });
            void qc.invalidateQueries({ queryKey: ["product-reviews", slug] });
          }
          void qc.invalidateQueries({ queryKey: ["my-orders"] });
          void qc.invalidateQueries({ queryKey: ["admin-product-reviews"] });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [productId, slug, qc]);
}
