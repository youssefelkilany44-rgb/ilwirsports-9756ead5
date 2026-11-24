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
  | "membership"
  | "competition"
  | "competition_mixed"
  | "mixed_products"
  | "unclassified";

export interface MerchantOrderPresentationInput {
  business_domain?: string | null;
  order_family?: string | null;
  order_items?: { product_kind?: string | null; variant_id?: string | null }[] | null;
  commerce_quote?: unknown;
  order_entitlements?: { kind?: string | null; state?: string | null }[] | null;
}

export function merchantOrderPresentationKind(
  order: MerchantOrderPresentationInput,
): MerchantOrderPresentation {
  if (order.order_family === "review") return "unclassified";
  if (order.order_family === "mixed") return "competition_mixed";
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
  // Most persisted order_items do not contain product_kind. Only a matching
  // immutable server quote line (same variant) can backfill that display
  // classification. Never infer physical stock from a product title.
  const quoteLines =
    order.commerce_quote && typeof order.commerce_quote === "object"
      ? (order.commerce_quote as { lines?: unknown }).lines
      : null;
  const quoteKind = new Map<string, string>();
  if (Array.isArray(quoteLines)) {
    for (const line of quoteLines) {
      if (!line || typeof line !== "object") continue;
      const raw = line as { variant_id?: unknown; product_kind?: unknown };
      if (typeof raw.variant_id !== "string" || typeof raw.product_kind !== "string") continue;
      if (quoteKind.has(raw.variant_id) && quoteKind.get(raw.variant_id) !== raw.product_kind) {
        quoteKind.set(raw.variant_id, "unknown");
      } else if (!quoteKind.has(raw.variant_id)) {
        quoteKind.set(raw.variant_id, raw.product_kind);
      }
    }
  }
  const kinds = new Set(
    items.map(
      (item) =>
        item.product_kind ??
        (item.variant_id ? quoteKind.get(item.variant_id) : undefined) ??
        "unknown",
    ),
  );
  if (kinds.size !== 1) return "mixed_products";
  if (kinds.has("physical")) return "physical";
  if (kinds.has("digital_download")) return "digital";
  if (kinds.has("power_up")) return "xp";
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
