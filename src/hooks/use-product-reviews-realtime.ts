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

    let disposed = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const subscribe = () => {
      if (disposed) return;
      channel = supabase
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
    };

    // Perf 2026-12-23: do not open a websocket in the first seconds of a
    // product load. The render already carries the initial reviews; subscribe
    // on the first idle slot (capped at 2s) so the channel still opens for
    // anyone who stays on the page.
    const idleWindow = window as typeof window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let timer: number | null = null;
    let idleId: number | null = null;
    if (typeof idleWindow.requestIdleCallback === "function") {
      idleId = idleWindow.requestIdleCallback(() => subscribe(), { timeout: 2_000 });
    } else {
      timer = window.setTimeout(subscribe, 2_000);
    }

    return () => {
      disposed = true;
      if (timer !== null) window.clearTimeout(timer);
      if (idleId !== null && typeof idleWindow.cancelIdleCallback === "function") {
        idleWindow.cancelIdleCallback(idleId);
      }
      if (channel) void supabase.removeChannel(channel);
    };
  }, [productId, slug, qc]);
}
