/**
 * Phase E — fulfilment truth for a persisted order.
 *
 * `orders.commerce_quote.lines[].product_kind` is NOT a catalogue kind. It is
 * the INVENTORY projection written by `commerce-quote.server.ts:quoteLineKind`,
 * which collapses every non-physical catalogue kind (`power_up`,
 * `digital_download`, `external_link`, …) onto the pair `physical | power_up`
 * so the snapshot validator can derive `inventory_policy`. The real fulfilment
 * travels on the line as `delivery_method`.
 *
 * Reading `product_kind === "power_up"` as "this order contains an XP boost"
 * is therefore wrong, and it shipped: a customer who bought a PDF on the live
 * site was told "Activating your XP boost…" on the confirmation screen
 * (orders 08a3e917 paid, a099bd6d free, 2026-10-12).
 *
 * This module is the single reader of that field. It is pure (no React, no
 * Supabase) so the receipt page, the order list, the receipt email and the
 * free-claim rail all answer "does this order ship / download / unlock?" the
 * same way. `product-capabilities.ts` stays the authority for a CATALOGUE row;
 * this is the authority for a PERSISTED quote line.
 */

/** The closed delivery set, mirroring `DELIVERY_METHODS` in product-capabilities. */
export const LINE_DELIVERY_METHODS = [
  "shipping",
  "download",
  "account_unlock",
  "event_access",
  "none",
] as const;

export type LineDelivery = (typeof LINE_DELIVERY_METHODS)[number];

/**
 * The minimum shape this module reads. Deliberately loose: historical quotes
 * carry extra keys and may be missing `delivery_method` entirely.
 */
export type QuoteLineLike = {
  product_kind?: string | null;
  delivery_method?: string | null;
};

function isLineDelivery(value: unknown): value is LineDelivery {
  return typeof value === "string" && (LINE_DELIVERY_METHODS as readonly string[]).includes(value);
}

/**
 * How this line is actually delivered.
 *
 * `delivery_method` wins whenever it is one of the recognised atoms. A legacy
 * line (quoted before spec 015 attached the atom) falls back to the inventory
 * kind's default: `physical` ships, anything else is an account unlock — which
 * is what the pre-015 catalogue could only have meant. An unrecognised string
 * is not a delivery method, so it takes the same legacy fallback rather than
 * leaking a bad value into a UI branch.
 */
export function lineDelivery(line: QuoteLineLike | null | undefined): LineDelivery {
  if (isLineDelivery(line?.delivery_method)) return line.delivery_method;
  return line?.product_kind === "physical" ? "shipping" : "account_unlock";
}

function someLineDelivers(
  lines: readonly QuoteLineLike[] | null | undefined,
  delivery: LineDelivery,
): boolean {
  if (!Array.isArray(lines)) return false;
  return lines.some((line) => lineDelivery(line) === delivery);
}

/**
 * True only when the order really grants an account unlock (an XP boost /
 * Power-Up). A `digital_download` line is stored as `product_kind: "power_up"`
 * and is NOT a boost.
 */
export function orderHasBoostLine(lines: readonly QuoteLineLike[] | null | undefined): boolean {
  return someLineDelivers(lines, "account_unlock");
}

/** True when some line is delivered as a private download (the library rail). */
export function orderHasDownloadLine(lines: readonly QuoteLineLike[] | null | undefined): boolean {
  return someLineDelivers(lines, "download");
}

/** True when some line physically ships — the only reason to mention tracking. */
export function orderNeedsShipping(lines: readonly QuoteLineLike[] | null | undefined): boolean {
  return someLineDelivers(lines, "shipping");
}
