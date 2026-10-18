/**
 * 021 T040 / FR-022 / FR-023 — capability fields checked against merged catalogue truth before a patch can expose a product.
 * Owner decision 2026-10-19: the capability fields are the ones validateProductCatalogTruth already checks. The cross-field
 * rule is billing_model against price_cents, and it applies to LIVE products only. A draft cannot yet be exposed.
 */
import { priceMatchesBilling } from "@/lib/store-product-truth";

export const CAPABILITY_FIELDS = ["billing_model", "price_cents"] as const;

export type CapabilityState = {
  is_active?: unknown;
  status?: unknown;
  billing_model?: unknown;
  price_cents?: unknown;
};

/** Returns the stable conflict codes for a merged product (current row with the patch applied). Empty when consistent. */
export function capabilityConflicts(merged: CapabilityState): string[] {
  const live = merged.is_active === true || merged.status === "published";
  if (!live) return [];
  const billing = typeof merged.billing_model === "string" ? merged.billing_model : null;
  const price = typeof merged.price_cents === "number" ? merged.price_cents : null;
  return priceMatchesBilling(billing, price) ? [] : ["price_must_match_billing"];
}
