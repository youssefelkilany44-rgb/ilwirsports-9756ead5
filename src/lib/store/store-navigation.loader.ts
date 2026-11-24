import { getStoreNavigationSnapshotFn } from "./store-navigation.functions";
import { emptyNavigation, type StoreNavigationSnapshot } from "./store-navigation";
import { withDeadline } from "@/lib/ssr-deadline";

/** One serialized snapshot feeds both placements and the first hydration.
 * Start alongside existing route reads; navigation never extends their budget. */
export async function loadStoreNavigation(): Promise<StoreNavigationSnapshot> {
  const fallback: StoreNavigationSnapshot = {
    revision: null,
    navigation: emptyNavigation(),
    checkedAt: 0,
  };
  return withDeadline(
    getStoreNavigationSnapshotFn(),
    typeof window === "undefined" ? 1_500 : 500,
    fallback,
    "released-store-navigation",
  ).catch(() => fallback);
}
