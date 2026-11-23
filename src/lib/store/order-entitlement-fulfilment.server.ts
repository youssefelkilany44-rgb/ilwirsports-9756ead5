/**
 * Spec 037 — competition entitlements do not imply a physical parcel.
 *
 * Read-only preflight, performed across all admin and MCP shipment mutation
 * paths. A database trigger is additionally required for atomic enforcement.
 * Legacy orders with neither items nor competition entitlements remain
 * accessible for manual reconciliation.
 */
export const ENTITLEMENT_ONLY_FULFILMENT_MESSAGE =
  "This league/competition entitlement-only or mixed digital-only purchase has no verified physical merchandise to ship. Production, packing, parcel delivery and tracking are unavailable. Review the competition entitlement and payment ledger instead.";

export type EntitlementOnlyFulfilmentRefusal = {
  code: "entitlement_only_not_shippable";
  message: string;
};

function classificationUnavailable(message: string): never {
  throw new Error("[order_classification_unavailable] " + message + "; no fulfillment update was made.");
}

/**
 * Unlike a count-only gate, this never assumes that a digital download,
 * power-up or placeholder line item is physical merchandise. A mixed order
 * must have an actually verified physical variant before packing is permitted.
 */
export async function entitlementOnlyFulfilmentRefusal(
  db: any,
  orderId: string,
): Promise<EntitlementOnlyFulfilmentRefusal | null> {
  const [itemsRead, entitlementsRead] = await Promise.all([
    db.from("order_items").select("id,variant_id").eq("order_id", orderId),
    db.from("order_entitlements").select("id,kind").eq("order_id", orderId),
  ]);
  if (itemsRead?.error || !Array.isArray(itemsRead?.data)) {
    classificationUnavailable("Could not verify order line items");
  }
  if (entitlementsRead?.error || !Array.isArray(entitlementsRead?.data)) {
    classificationUnavailable("Could not verify competition entitlements");
  }
  const entitlements = entitlementsRead.data as Array<Record<string, unknown>>;
  if (entitlements.length === 0) return null;

  const items = itemsRead.data as Array<Record<string, unknown>>;
  if (items.length === 0) {
    return { code: "entitlement_only_not_shippable", message: ENTITLEMENT_ONLY_FULFILMENT_MESSAGE };
  }

  const variantIds = items.map((item) => item.variant_id).filter((id): id is string =>
    typeof id === "string" && id.length > 0,
  );
  if (variantIds.length !== items.length) {
    classificationUnavailable("Competition order includes an unresolved merchandise variant");
  }
  const variantsRead = await db
    .from("product_variants")
    .select("id, products:product_id(product_kind)")
    .in("id", variantIds);
  if (variantsRead?.error || !Array.isArray(variantsRead?.data)) {
    classificationUnavailable("Could not verify the physical kind of mixed-order variants");
  }
  const kinds = new Map<string, string>();
  for (const variant of variantsRead.data) {
    if (typeof variant?.id === "string" &&
        typeof variant?.products?.product_kind === "string") {
      kinds.set(variant.id, variant.products.product_kind);
    }
  }
  if (variantIds.some((id) => !kinds.has(id))) {
    classificationUnavailable("Competition order contains a missing or untyped variant");
  }
  if (variantIds.some((id) => kinds.get(id) === "physical")) return null;
  return { code: "entitlement_only_not_shippable", message: ENTITLEMENT_ONLY_FULFILMENT_MESSAGE };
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
