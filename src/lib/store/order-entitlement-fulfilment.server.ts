/**
 * Spec 037: a competition entitlement is not a parcel, even if its basket
 * also includes physical goods. Mixed baskets require a separate reviewed
 * merchandise process; the generic order-level actions are deliberately barred.
 * This is a read-only preflight. A database trigger provides the atomic guard.
 */
export const ENTITLEMENT_ONLY_FULFILMENT_MESSAGE =
  "This league/competition entitlement-only or mixed basket cannot enter the store parcel workflow. Review the competition payment and process any physical goods separately.";

export type EntitlementOnlyFulfilmentRefusal = {
  code: "entitlement_only_not_shippable";
  message: string;
};

export async function entitlementOnlyFulfilmentRefusal(
  db: any,
  orderId: string,
): Promise<EntitlementOnlyFulfilmentRefusal | null> {
  const { data, error } = await db
    .from("order_entitlements")
    .select("id,kind")
    .eq("order_id", orderId);
  if (error || !Array.isArray(data)) {
    throw new Error(
      "[order_classification_unavailable] Could not verify competition entitlements; no fulfillment update was made.",
    );
  }
  return data.length > 0
    ? { code: "entitlement_only_not_shippable", message: ENTITLEMENT_ONLY_FULFILMENT_MESSAGE }
    : null;
}

export function isPhysicalFulfilmentAction(input: {
  status?: string | null;
  carrier?: string | null;
  tracking_number?: string | null;
  tracking_url?: string | null;
}): boolean {
  return (
    ["packed", "shipped", "delivered"].includes(input.status ?? "") ||
    Boolean(input.carrier?.trim() || input.tracking_number?.trim() || input.tracking_url?.trim())
  );
}
