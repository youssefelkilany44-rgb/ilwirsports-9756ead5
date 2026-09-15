/**
 * ONE definition of "can a customer buy this?".
 *
 * WHY THIS MODULE EXISTS
 *
 * The storefront used to decide availability with `(variant.stock ?? 0) > 0`
 * in six different places (grid cards, PDP, wishlist, badges, SEO). That
 * overstates availability, because the number the customer can actually buy is
 * not `stock` — it is `stock - reserved`, where `reserved` is the hold taken by
 * somebody else's pending order.
 *
 * The database already knows this. `reserve_order_stock` refuses with
 *
 *     where id = r.variant_id and (stock - reserved) >= r.quantity
 *
 * so a fully-reserved variant is genuinely unsellable. The UI said "in stock",
 * the server said no, and the shopper got a dead tap.
 *
 * The public variant view deliberately withholds `reserved` (it is an
 * operational column). So the fix is not "read reserved in the browser" — it is
 * for the server to publish the DERIVED number, `available`, and for every
 * surface to read that. This module is the one place that knows how.
 *
 * DEPLOY ORDER
 *
 * `available` only exists once migration 20260914050000 is applied. Until then
 * the column is absent and this module falls back to `stock`, which reproduces
 * today's behaviour exactly rather than throwing. The reader in
 * store-public-catalogue.server.ts additionally retries without the column if
 * PostgREST rejects it, so the app is correct before AND after the migration
 * and does not depend on anyone applying it in the right order.
 *
 * RULE: never re-derive availability anywhere else. If a new surface needs it,
 * call this module.
 */

/** The minimum shape any variant-like row must have to be judged. */
export type AvailabilityInput = {
  /** Server-derived sellable units. Absent until 20260914050000 is applied. */
  available?: number | null;
  stock?: number | null;
  reserved?: number | null;
};

const toUnits = (value: unknown): number | null => {
  // Only real numbers count as evidence. `Number(null)` is 0, which silently
  // turns an absent `available` into "sold out": the public variant view has
  // no `available` column until migration 20260914050000 lands, and
  // normalizeProduct maps the missing key to null. Null/undefined must mean
  // "unknown" and defer to stock — never a hard zero.
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.trunc(value))
    : null;
};

/**
 * Sellable units for one variant.
 *
 * Preference order, strongest evidence first:
 *   1. `available`  — the server's derived truth. Use it.
 *   2. `stock - reserved` — computable only where `reserved` is readable
 *      (service-role / server context). Still authoritative.
 *   3. `stock` — legacy fallback. Overstates availability, but it is what the
 *      surface showed before, so nothing regresses while the migration lands.
 */
export function availableUnits(variant: AvailabilityInput | null | undefined): number {
  if (!variant) return 0;

  const derived = toUnits(variant.available);
  if (derived !== null) return derived;

  const stock = toUnits(variant.stock);
  const reserved = toUnits(variant.reserved);
  if (stock !== null && reserved !== null) return Math.max(0, stock - reserved);

  return stock ?? 0;
}

/**
 * Can this variant be added to a bag?
 *
 * Preorder is intentionally always purchasable: preorder stock is
 * oversell-semantic and is never reservation-managed (see
 * 20260821140000_stock_reservation.sql, which skips preorder lines). Treating a
 * preorder as out-of-stock would be a new bug, not a fix.
 */
export function isVariantPurchasable(
  variant: AvailabilityInput | null | undefined,
  opts: { preorder?: boolean | null } = {},
): boolean {
  if (opts.preorder === true) return true;
  return availableUnits(variant) > 0;
}

/** Sellable units across a product's variants. `null` when variants are absent. */
export function sumAvailable(
  variants: Array<AvailabilityInput> | null | undefined,
): number | null {
  if (!variants) return null;
  return variants.reduce((total, variant) => total + availableUnits(variant), 0);
}

/**
 * True when nothing on the product can be bought. Mirrors the per-variant rule
 * so a product with one sellable size is not called sold out.
 */
export function isProductSoldOut(
  variants: Array<AvailabilityInput> | null | undefined,
  opts: { preorder?: boolean | null } = {},
): boolean {
  if (opts.preorder === true) return false;
  if (!variants || variants.length === 0) return true;
  return !variants.some((variant) => isVariantPurchasable(variant));
}

/** Low-stock band used by the badge layer. Kept here so it has one owner. */
export const LOW_STOCK_THRESHOLD = 5;

/**
 * Customer-facing availability state. One vocabulary for badges, labels and
 * screen readers, so a surface cannot invent a fourth state.
 */
export type AvailabilityState = "preorder" | "in_stock" | "low_stock" | "out_of_stock";

export function availabilityState(
  units: number,
  opts: { preorder?: boolean | null } = {},
): AvailabilityState {
  if (opts.preorder === true) return "preorder";
  if (units <= 0) return "out_of_stock";
  if (units < LOW_STOCK_THRESHOLD) return "low_stock";
  return "in_stock";
}
