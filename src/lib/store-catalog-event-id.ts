/**
 * Merchant feeds publish one item per physical product variant.
 * All browser conversion payloads must use that same catalog identifier;
 * an order-line ID or bare variant ID cannot match the public feed.
 */
export function catalogVariantItemId(
  productId: string | null | undefined,
  variantId: string | null | undefined,
): string | null {
  if (!productId?.trim() || !variantId?.trim()) return null;
  return `${productId}:${variantId}`;
}

/**
 * A signed order's immutable quote is the authority for product↔variant
 * mapping. Never guess a product from the order-line UUID.
 */
export function catalogItemIdFromQuote(
  variantId: string | null | undefined,
  lines: readonly { product_id: string; variant_id: string }[] | null | undefined,
): string | null {
  if (!variantId) return null;
  const line = lines?.find((candidate) => candidate.variant_id === variantId);
  return line ? catalogVariantItemId(line.product_id, variantId) : null;
}
