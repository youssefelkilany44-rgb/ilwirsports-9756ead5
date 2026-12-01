/**
 * Spec 037 A19 — read-only order detail presentation.
 * This is NOT a monetary/order-state classifier. Every signal here comes from
 * Agent 1's authenticated order detail projection. Unsupported/unknown rows
 * deliberately cannot receive parcel UI actions.
 */
export type MerchantOrderPresentation =
  | "physical"
  | "digital"
  | "xp"
  | "external_link"
  | "membership"
  | "competition"
  | "competition_mixed"
  | "mixed_products"
  | "unclassified";

export interface MerchantOrderPresentationInput {
  business_domain?: string | null;
  order_items?: { product_kind?: string | null; product_kind_verified?: boolean; variant_id?: string | null }[] | null;
  commerce_quote?: unknown;
  order_entitlements?: { kind?: string | null; state?: string | null }[] | null;
}

const validKinds = new Set(["physical", "digital_download", "power_up", "external_link"]);
/** A persisted quote is the historical source. Conflicting or missing
 * identity cannot certify a parcel. No live catalog fallback for a broken quote. */
export function resolveMerchantOrderLineKind(item:NonNullable<MerchantOrderPresentationInput["order_items"]>[number], quote:unknown):string|null {
  if (item.product_kind_verified === false) return null;
  const catalogKind = typeof item.product_kind === "string" && validKinds.has(item.product_kind)
    ? item.product_kind : null;
  if (quote == null) return catalogKind;
  if (!quote || typeof quote !== "object" || !item.variant_id) return null;
  const lines = (quote as {lines?:unknown}).lines;
  if (!Array.isArray(lines)) return null;
  const matches = lines.filter(line => line && typeof line === "object" && line.variant_id === item.variant_id);
  if (!matches.length) return null;
  const kind = matches[0]?.product_kind;
  if (typeof kind !== "string" || !validKinds.has(kind) || matches.some(line=>line.product_kind!==kind)) return null;
  if (catalogKind && catalogKind !== kind) return null;
  return kind;
}

export function merchantOrderPresentationKind(
  order: MerchantOrderPresentationInput,
): MerchantOrderPresentation {
  const items = Array.isArray(order.order_items) ? order.order_items : [];
  const entitlements = Array.isArray(order.order_entitlements) ? order.order_entitlements : [];
  if (order.business_domain === "mixed") return "competition_mixed";
  if (
    entitlements.length &&
    items.length === 0 &&
    entitlements.every((entry) => entry.kind === "membership")
  ) {
    return "membership";
  }
  if (order.business_domain === "competition") return "competition";
  // Fail closed if the server includes an entitlement with a merchandise domain.
  // This is a display safety gate, not a payment/fulfilment transition rule.
  if (entitlements.length > 0) return items.length > 0 ? "competition_mixed" : "unclassified";
  if (order.business_domain !== "store_product" || items.length === 0) return "unclassified";
  const kinds = new Set(items.map(item => resolveMerchantOrderLineKind(item, order.commerce_quote) ?? "unknown"));
  if (kinds.size !== 1) return "mixed_products";
  if (kinds.has("physical")) return "physical";
  if (kinds.has("digital_download")) return "digital";
  if (kinds.has("power_up")) return "xp";
  if (kinds.has("external_link")) return "external_link";
  return "unclassified";
}

export const MERCHANT_ORDER_KIND_COPY: Record<
  MerchantOrderPresentation,
  { title: string; explanation: string }
> = {
  physical: {
    title: "Physical merchandise",
    explanation:
      "Parcel and manufacturing workflow applies to the verified physical items. Tracking and returns remain subject to server permissions.",
  },
  digital: {
    title: "Digital download",
    explanation:
      "Fulfilment is verified access to the digital library, not a parcel. Review the access grants and delivery status below.",
  },
  xp: {
    title: "XP / virtual benefit",
    explanation:
      "Check the account benefit grant and any expiry or usage record. No packing or shipping is appropriate.",
  },
  external_link: {
    title: "External partner checkout",
    explanation:
      "Checkout and fulfilment occur on an external merchant site. No ILWIR parcel workflow applies.",
  },
  membership: {
    title: "Membership entitlement",
    explanation:
      "Review activation, tier and billing against the authoritative membership ledger. No parcel workflow.",
  },
  competition: {
    title: "Competition entitlement",
    explanation:
      "Payment and entitlement records govern registration; manufacturing, packing and shipping are not applicable.",
  },
  competition_mixed: {
    title: "Competition and merchandise mixed",
    explanation:
      "A line-level review is required. This screen cannot safely advance the entire basket through parcel fulfilment.",
  },
  mixed_products: {
    title: "Mixed product fulfilment",
    explanation:
      "Physical and nonphysical product lines need distinct actions; whole-order parcel controls are unavailable pending a server-authorized line-level workflow.",
  },
  unclassified: {
    title: "Unclassified historical transaction",
    explanation:
      "Product kind or entitlement evidence is insufficient. Check payment and audit records before choosing a workflow.",
  },
};
