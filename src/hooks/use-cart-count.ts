import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCart } from "@/lib/cart.functions";
import { getPreviewCart } from "@/lib/store-preview.functions";
import { useAuth } from "@/lib/auth";
import { authBoot } from "@/lib/auth-boot";
import { customerReadKey, readForCustomer } from "@/lib/store/customer-read-scope";
import { requireCartRead } from "@/lib/store/cart-edit-contract";

/** The count and bag share one actor-scoped raw server cache. Never silently
 * replace a failed read with an empty bag or show another account's items. */
export function useCartCount(source: "live" | "preview" = "live"): number {
  const { user, authConfirmed, actorRevision } = useAuth();
  const actor = authConfirmed ? user?.id ?? null : null;
  const getLive = useServerFn(getCart);
  const getPreview = useServerFn(getPreviewCart);
  const isPreview = source === "preview";
  const { data } = useQuery<any>({
    queryKey: isPreview ? ["preview-cart"] : customerReadKey("cart", actor, actorRevision, "bag"),
    queryFn: async ({ signal }) => requireCartRead(isPreview ? await getPreview() :
      await readForCustomer({ actor, revision: actorRevision, signal, current: authBoot.getState,
        read: transport => getLive(transport) })),
    enabled: isPreview || !!actor,
    staleTime: 15_000,
    throwOnError: false,
    meta: { errorHandledLocally: true },
  });
  if (!isPreview && !actor) return 0;
  return (data?.items ?? []).reduce((sum: number, row: any) => sum + (row?.quantity ?? 0), 0);
}
