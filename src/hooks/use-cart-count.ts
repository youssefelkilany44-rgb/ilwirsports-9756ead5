import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCart } from "@/lib/cart.functions";
import { getPreviewCart } from "@/lib/store-preview.functions";
import { useAuth } from "@/lib/auth";

/**
 * Single source of truth for the cart item count, used by every badge
 * (bottom-nav Store tab, Storefront header, PDP header). It reads the SAME
 * ["cart"] / ["preview-cart"] key + RAW getCart shape that the Cart and
 * Checkout pages use, so React Query dedupes into ONE request and the badge can
 * NEVER disagree with the cart contents (the old bug used a separate
 * ["cart","count"] key that drifted out of sync). Count is summed from
 * it.quantity, which exists on the raw cart rows. Guests (live, no user) get 0.
 */
export function useCartCount(source: "live" | "preview" = "live"): number {
  const { user } = useAuth();
  const getLive = useServerFn(getCart);
  const getPreview = useServerFn(getPreviewCart);
  const isPreview = source === "preview";
  const { data } = useQuery<any>({
    queryKey: isPreview ? ["preview-cart"] : ["cart"],
    queryFn: async (): Promise<any> => {
      try {
        return ((isPreview ? await getPreview() : await getLive()) ?? {}) as any;
      } catch {
        return {};
      }
    },
    // Live cart requires auth; preview cart is available in the admin sandbox.
    enabled: isPreview || !!user,
    staleTime: 15_000,
  });
  const items: any[] = (data?.items ?? []) as any[];
  return items.reduce((acc: number, it: any) => acc + (it?.quantity ?? 1), 0);
}
