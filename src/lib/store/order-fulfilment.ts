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
 * same way.
 *
 * It does NOT hold a second opinion about what an atom means. The delivery
 * question is delegated to `resolveCapabilities` in `product-capabilities.ts`
 * — the same resolver `commerce-quote.ts:commerceLineRequiresShipping` calls,
 * and therefore the same answer the MONEY quote used when it decided whether
 * to charge shipping at all (`commerce-quote.ts:239`). Review finding MINOR 4:
 * before delegation, a line carrying an unrecognised or `indeterminate`
 * delivery atom resolved here as `shipping` while the resolver refused it, so
 * the quote charged nothing for carriage while the receipt promised a parcel.
 * One authority, one answer. What this module adds on top is only the
 * *order-level* questions (does ANY line ship / download / unlock) and the
 * legacy fallback for a pre-015 line that carries no atom at all.
 */
import { resolveCapabilities } from "@/lib/product-capabilities";

/** The closed delivery set, mirroring `DELIVERY_METHODS` in product-capabilities. */
export const LINE_DELIVERY_METHODS = [
  "shipping",
  "download",
  "account_unlock",
  "event_access",
  "none",
] as const;

/**
 * A resolved delivery atom, or `indeterminate` when the line declared an atom
 * the resolver does not recognise. `indeterminate` is deliberately NOT
 * collapsed into a default: it is the value the money quote also saw, and a
 * surface must refuse to make a promise rather than guess which one.
 */
export type LineDelivery = (typeof LINE_DELIVERY_METHODS)[number] | "indeterminate";

/**
 * The minimum shape this module reads. Deliberately loose: historical quotes
 * carry extra keys and may be missing `delivery_method` entirely.
 */
export type QuoteLineLike = {
  product_kind?: string | null;
  delivery_method?: string | null;
};

/**
 * How this line is actually delivered.
 *
 * Asked of `resolveCapabilities`, so this agrees with the money quote by
 * construction (see the module comment). The only thing decided here is the
 * fallback for a line the resolver can say nothing about: an unknown or absent
 * catalogue kind resolves on the legacy four-key path, which reports no
 * delivery atom at all. Then — and only then — the inventory kind's meaning is
 * used: `physical` ships, anything else was an account unlock, which is all the
 * pre-015 catalogue could express.
 *
 * Note this is the *absent*-atom case. A line that DECLARED an atom the
 * resolver rejected comes back `indeterminate` and keeps it.
 */
export function lineDelivery(line: QuoteLineLike | null | undefined): LineDelivery {
  const declared = line?.delivery_method;
  const caps = resolveCapabilities(
    line?.product_kind ?? null,
    declared != null ? { delivery_method: declared } : undefined,
  );
  if (typeof caps.deliveryMethod === "string") return caps.deliveryMethod as LineDelivery;
  return line?.product_kind === "physical" ? "shipping" : "account_unlock";
}

function someLineDelivers(
  lines: readonly QuoteLineLike[] | null | undefined,
  delivery: LineDelivery,
): boolean {
  if (!Array.isArray(lines)) return false;
  return lines.some((line) => lineDelivery(line) === delivery);
}

/** Does this order carry quote lines we can actually reason about? */
function hasUsableLines(lines: readonly QuoteLineLike[] | null | undefined): boolean {
  return Array.isArray(lines) && lines.length > 0;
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

/** Hide the QR only for a confirmed zero-cost, download-only claim.
 * Unknown, mixed, paid, or unsettled receipts retain existing receipt access. */
export function isSimpleFreeDownloadReceipt(isConfirmedFree: boolean, lines: readonly QuoteLineLike[] | null | undefined): boolean {
  return isConfirmedFree && Array.isArray(lines) && lines.length > 0 && lines.every(line => lineDelivery(line) === "download");
}

/** True when some line physically ships — the only reason to mention tracking. */
export function orderNeedsShipping(lines: readonly QuoteLineLike[] | null | undefined): boolean {
  return someLineDelivers(lines, "shipping");
}

/**
 * May a customer-facing surface use shipping language for this order at all?
 *
 * True when some line ships, and ALSO true when the order carries no usable
 * quote lines. That second case is a pre-quote order: those predate digital
 * products in this store, so the parcel journey is both the honest default and
 * exactly what they rendered before Phase E. The asymmetry is deliberate and
 * matches `needsShipping`'s default on the receipt email — an over-cautious
 * shipping promise is recoverable, telling a jersey buyer "nothing to ship" is
 * not.
 *
 * Note this is NOT the same question as `orderNeedsShipping`, which is about
 * money and must stay false whenever no line is proven to ship.
 */
export function mayMentionShipping(lines: readonly QuoteLineLike[] | null | undefined): boolean {
  return !hasUsableLines(lines) || orderNeedsShipping(lines);
}
