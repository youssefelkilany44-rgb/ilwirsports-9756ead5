/**
 * Turn a thrown server-function error into a sentence a shopper may read.
 *
 * The cart server function already refuses stock-short adds with real copy
 * ("This item is out of stock.", "Only 2 left in stock."). That copy is the
 * whole point of the gate, so it is passed through. Anything that looks like
 * an internal code (CART_SHIPPING_UNAVAILABLE:…) is NOT shopper copy and is
 * replaced with a neutral fallback rather than leaking a schema detail.
 */
export function addToCartErrorMessage(error: unknown): string {
  const raw =
    error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const message = raw.replace(/^Error:\s*/i, "").trim();
  if (!message || /^[A-Z][A-Z0-9_]{3,}(:|$)/.test(message)) {
    return "Could not add this item to your bag. Please try again.";
  }
  return message;
}
