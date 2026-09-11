import type { CommerceQuote, QuoteDiscount } from "@/lib/commerce-quote";

/**
 * ONE naming authority for every applied commerce benefit.
 *
 * The quote kernel already decides which single order benefit wins
 * (member vs first-purchase welcome vs promo). Surfaces must NOT invent their
 * own label: the PDP previously hardcoded "Member price applied" while the
 * cart correctly rendered "First-purchase discount" for the same quote, which
 * told an active member two contradictory stories about the same money.
 */
export const BENEFIT_LABEL_KEYS: Record<QuoteDiscount["source"], string> = {
  volume: "commerce.quote.volume",
  bundle: "checkout.bundleDiscount",
  member: "commerce.quote.member",
  welcome: "commerce.quote.welcome",
  promo: "commerce.quote.promo",
  threshold: "checkout.freeShipping",
};

/**
 * The benefit a customer-facing summary line should name. Order-level benefits
 * (the exclusive winner) outrank product campaigns, which outrank shipping.
 */
export function dominantBenefit(
  quote: Pick<CommerceQuote, "order_discounts" | "product_discounts" | "shipping_discounts"> | null | undefined,
): QuoteDiscount | null {
  if (!quote) return null;
  const ordered = [
    ...(quote.order_discounts ?? []),
    ...(quote.product_discounts ?? []),
    ...(quote.shipping_discounts ?? []),
  ].filter((discount) => discount && discount.amount_cents > 0);
  return ordered[0] ?? null;
}

/** i18n key naming the applied benefit, or null when nothing was applied. */
export function dominantBenefitLabelKey(
  quote: Parameters<typeof dominantBenefit>[0],
): string | null {
  const benefit = dominantBenefit(quote);
  return benefit ? BENEFIT_LABEL_KEYS[benefit.source] : null;
}
