/**
 * Staff/MCP diagnostic signals for all catalog kinds.
 *
 * A FREE digital product has a valid zero price and no physical stock concept.
 * It is not deliverable until a current private digital asset is attached.
 * These diagnostic signals do not bypass product-authority publication gates.
 */
export function productReadinessSignals(
  product: {
    product_kind?: string | null;
    billing_model?: string | null;
    price_cents?: number | null;
    currency?: string | null;
    inventory_policy?: string | null;
    preorder?: boolean | null;
  },
  stock: number,
  currentDigitalAsset: boolean,
) {
  const price = product.price_cents;
  const currencyMYR = (product.currency ?? "MYR").toUpperCase() === "MYR";
  const validPrice = currencyMYR && (
    (product.billing_model === "free" && price === 0)
    || (product.billing_model !== "free" && typeof price === "number" && price > 0)
  );
  const requiresDigitalAsset = product.product_kind === "digital_download";
  const available = requiresDigitalAsset
    ? currentDigitalAsset
    : product.inventory_policy === "unlimited"
      ? true
      : stock > 0 || product.preorder === true;
  const availabilityNote = available
    ? undefined
    : requiresDigitalAsset
      ? "No current private PDF/file attached; download unavailable"
      : "Out of stock";
  return { validPrice, available, requiresDigitalAsset, availabilityNote };
}
