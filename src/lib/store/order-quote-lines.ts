/**
 * Phase E Task 2 — review round 1, finding MINOR D.
 *
 * The ONE reduction applied to `orders.commerce_quote` before a customer's
 * order list leaves the server.
 *
 * `getMyOrders` is UNPAGINATED: it returns every order a customer has ever
 * placed. Shipping the whole quote snapshot therefore multiplies the full money
 * record — quote hash, per-line pricing, personalisation values, totals,
 * currency, shipping arithmetic — by their order history, to answer a question
 * that needs exactly two fields per line.
 *
 * It lives in its own module, with NO server imports, for two reasons:
 *   1. `orders.functions.ts` pulls in `createServerFn` / `createMiddleware`,
 *      which cannot be imported under happy-dom — so a test that mocks that
 *      module could never reach the real reducer.
 *   2. The seam between "what the server emits" and "what the card reads" is
 *      the thing most likely to rot. Because this module is importable from
 *      both sides, the order-card test builds its fixtures by running the real
 *      reducer over a full snapshot, so renaming a key on either side breaks a
 *      test instead of shipping a blank status track.
 *
 * It is deliberately NOT in `order-fulfilment.ts`: that module answers what a
 * line MEANS, this one only narrows what travels. (It is also Task 1's file.)
 */
import { lineDelivery, type LineDelivery, type QuoteLineLike } from "@/lib/store/order-fulfilment";

/** The two fields, and only the two fields, the customer order card reads. */
export type CardQuoteLine = {
  product_kind: string | null;
  delivery_method: string | null;
};

/**
 * Narrow a persisted quote snapshot to the card's two fields.
 *
 * `delivery_method` is normalised to `null` when absent rather than defaulted:
 * `order-fulfilment.ts` owns the legacy fallback for a pre-015 line that
 * carries no atom, and this reducer must not pre-empt it with a guess.
 *
 * `[]` is preserved as `[]` and never collapsed into `null`, because
 * `mayMentionShipping` treats "a quote exists and lists nothing shippable"
 * and "there is no quote at all" differently — collapsing them would flip the
 * legacy parcel fallback for a real digital order.
 */
export function quoteLinesForCard(commerceQuote: unknown): CardQuoteLine[] | null {
  if (!commerceQuote || typeof commerceQuote !== "object") return null;
  const lines = (commerceQuote as { lines?: unknown }).lines;
  if (!Array.isArray(lines)) return null;
  return lines
    .filter((line): line is Record<string, unknown> => !!line && typeof line === "object")
    .map((line) => ({
      product_kind: typeof line.product_kind === "string" ? line.product_kind : null,
      delivery_method: typeof line.delivery_method === "string" ? line.delivery_method : null,
    }));
}

/** An order item as the card reads it: no variant id, plus the delivery of its own line. */
export type CardOrderItem = Record<string, unknown> & { fulfilment: LineDelivery | null };

/**
 * Give each order line its own delivery, read from the quote line with the same
 * variant, and drop `variant_id` so the card never receives it. An item with no
 * matching quote line (free claims, legacy rows) gets `null`, which the card
 * treats as "no shipping or download claim".
 */
export function cardOrderItems(
  items: readonly Record<string, unknown>[] | null | undefined,
  commerceQuote: unknown,
): CardOrderItem[] {
  if (!Array.isArray(items)) return [];
  const quoteLines =
    commerceQuote && typeof commerceQuote === "object"
      ? (commerceQuote as { lines?: unknown }).lines
      : null;
  const deliveryByVariant = new Map<string, LineDelivery>();
  if (Array.isArray(quoteLines)) {
    for (const line of quoteLines) {
      if (!line || typeof line !== "object") continue;
      const variantId = (line as { variant_id?: unknown }).variant_id;
      if (typeof variantId !== "string" || deliveryByVariant.has(variantId)) continue;
      deliveryByVariant.set(variantId, lineDelivery(line as QuoteLineLike));
    }
  }
  return items.map(({ variant_id, ...item }) => ({
    ...item,
    fulfilment: typeof variant_id === "string" ? (deliveryByVariant.get(variant_id) ?? null) : null,
  }));
}
