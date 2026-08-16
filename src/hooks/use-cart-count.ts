import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCart } from "@/lib/cart.functions";
import { useAuth } from "@/lib/auth";

/**
 * Total number of items in the live cart, for the always-visible store-tab
 * badge. Shares the ["cart","count"] key + shape with the Storefront/PDP header
 * badges, so React Query dedupes into one request and prefix-invalidation of
 * ["cart"] (on every add) keeps them all in sync. Guests (no user) get 0 — no
 * cart, no badge. NOTE: reuses getCart for now; a dedicated count-only server fn
 * would be cheaper if this ever shows up in profiling.
 */
export function useCartCount(): number {
  const { user } = useAuth();
  const getCartFn = useServerFn(getCart);
  const { data } = useQuery({
    queryKey: ["cart", "count"],
    queryFn: async (): Promise<Array<{ quantity?: number }>> => {
      const res = await getCartFn();
      return (res as any)?.items ?? [];
    },
    enabled: !!user,
    staleTime: 15_000,
  });
  return (data ?? []).reduce((acc: number, it: any) => acc + (it?.quantity ?? 1), 0);
}
