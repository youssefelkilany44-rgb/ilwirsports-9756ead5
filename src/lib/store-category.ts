/**
 * How a storefront product's CATEGORY is resolved for the filter chips.
 *
 * THE BUG THIS FIXES
 *
 * The storefront offered chips for jerseys / hoodies / shorts / socks /
 * accessories and filtered on `metadata.category` — but nothing ever WROTE that
 * key. The admin product dialog writes `product_type` and only READS `category`
 * as a legacy alias:
 *
 *     src/routes/admin.store.products/-product-dialog.tsx:153
 *     product_type: meta.product_type || meta.category || "",
 *
 * So `metadata.category` was undefined for every product created by the current
 * dialog, the comparison was `"" === "jerseys"` → false, and **every category
 * chip returned an empty set**. A filter control that cannot match is a dead
 * control — the same class of defect as the wishlist button with no onClick.
 *
 * THE FIX
 *
 * Mirror the admin's own alias resolution, in the other direction: prefer
 * `category`, fall back to `product_type`. That makes chips work for legacy rows
 * (which have `category`) AND current rows (which have `product_type`), using
 * the same precedence the writer already established.
 *
 * Comparison is also tolerant of a trailing plural "s", because the chip labels
 * are plural ("Jerseys") while a free-text `product_type` field is very often
 * singular ("Jersey"). Both sides are normalised the same way, so equality still
 * holds — this is deliberately NOT a fuzzy match.
 *
 * KNOWN RESIDUAL RISK, stated rather than hidden: `product_type` is free text
 * with no option list, so an admin who types something else entirely ("Apparel")
 * still will not match a chip. Closing that properly needs either a constrained
 * category field in the admin dialog or data-derived chips; both are product
 * decisions, not bug fixes, and neither is done here.
 */

type CategorySource = {
  metadata?: Record<string, unknown> | null;
};

/** Normalise one category token for comparison. Applied to BOTH sides. */
export function normalizeCategory(value: string): string {
  return value.trim().toLowerCase().replace(/s$/, "");
}

/**
 * The category token for a product: `category` first (legacy), then
 * `product_type` (current) — matching the admin dialog's precedence.
 * Returns "" when neither is a usable string.
 */
export function categoryOf(product: CategorySource): string {
  const meta = product.metadata ?? {};
  const raw = meta["category"] ?? meta["product_type"];
  return typeof raw === "string" ? normalizeCategory(raw) : "";
}

/** Does this product belong to the given chip? `"all"` always matches. */
export function matchesCategory(product: CategorySource, activeCategory: string): boolean {
  if (activeCategory === "all") return true;
  return categoryOf(product) === normalizeCategory(activeCategory);
}
