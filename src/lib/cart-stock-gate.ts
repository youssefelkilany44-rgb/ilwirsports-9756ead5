/**
 * Cart quantity / sellability gate.
 *
 * The bag is not the money authority — `resolveCommerceQuote` is. This module
 * exists so add-to-cart and quantity steppers refuse the same unpublished and
 * oversold lines the quote would refuse, instead of letting the shopper build a
 * bag that dies at checkout.
 *
 * Inventory math is owned by `availableUnits` (stock - reserved). Do not re-derive
 * availability here. Power-ups and preorders are not reservation-managed; the
 * quote engine skips their stock check, and so does this gate.
 */
import { availableUnits, type AvailabilityInput } from "@/lib/store-availability";

/** Paid-history statuses used by the quote engine for welcome eligibility. */
export const CART_PAID_HISTORY_STATUSES = [
  "paid",
  "packed",
  "shipped",
  "delivered",
  "refund_requested",
  "refunded",
] as const;

export type CartProductGate = {
  product_kind?: string | null;
  preorder?: boolean | null;
  is_active?: boolean | null;
  status?: string | null;
  archived_at?: string | null;
  draft_of?: string | null;
  catalog_visible?: boolean | null;
};

export type CartStockGateInput = {
  quantity: number;
  alreadyInCart?: number;
  variant: AvailabilityInput | null | undefined;
  product: CartProductGate | null | undefined;
};

export type CartStockGateResult =
  | { ok: true }
  | { ok: false; code: "UNAVAILABLE" | "INSUFFICIENT_STOCK"; message: string };

/** Unwrap a PostgREST embed that may arrive as an object or a one-row array. */
export function asCartProduct(value: unknown): CartProductGate | null {
  if (Array.isArray(value)) {
    const first = value[0];
    return first && typeof first === "object" ? (first as CartProductGate) : null;
  }
  if (value && typeof value === "object") return value as CartProductGate;
  return null;
}

function isSellableProduct(product: CartProductGate): boolean {
  if (product.is_active !== true) return false;
  if (product.status !== "published") return false;
  if (product.archived_at) return false;
  if (product.draft_of) return false;
  if (product.product_kind === "power_up") return true;
  return product.catalog_visible === true;
}

/**
 * Decide whether `quantity` units of this variant may sit in a bag.
 *
 * Physical non-preorder lines are gated on sellable units (stock - reserved).
 * `power_up` and preorder skip the stock gate, matching `resolveCommerceQuote`.
 * Unknown kinds are refused rather than guessed.
 */
export function evaluateCartStockGate(input: CartStockGateInput): CartStockGateResult {
  const product = input.product;
  if (!product || !isSellableProduct(product)) {
    return { ok: false, code: "UNAVAILABLE", message: "This item is no longer available." };
  }

  const quantity = input.quantity;
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    return { ok: false, code: "UNAVAILABLE", message: "This item is no longer available." };
  }

  const kind = product.product_kind;
  if (kind === "power_up" || product.preorder === true) return { ok: true };
  if (kind != null && kind !== "physical") {
    return { ok: false, code: "UNAVAILABLE", message: "This item is no longer available." };
  }

  const available = availableUnits(input.variant);
  if (available < quantity) {
    const already = input.alreadyInCart ?? 0;
    return {
      ok: false,
      code: "INSUFFICIENT_STOCK",
      message:
        available <= 0
          ? "This item is out of stock."
          : already > 0
            ? `Only ${available} left in stock — you already have ${already} in your bag.`
            : `Only ${available} left in stock.`,
    };
  }
  return { ok: true };
}

export function assertCartStockGate(input: CartStockGateInput): void {
  const result = evaluateCartStockGate(input);
  if (!result.ok) throw new Error(result.message);
}
