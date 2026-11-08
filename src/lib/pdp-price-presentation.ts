/**
 * PDP price presentation: never infer an advertised discount from the local
 * membership tier, a stale quote or a different kit/size.
 *
 * The caller must pass ONLY a quote already checked for selected variant,
 * quantity, customization and currency. The commerce kernel remains the sole
 * authority for discounts, promo codes, signup benefits and XP rewards.
 */
export type VerifiedPdpQuote = {
  merchandise_total_cents: number;
  base_subtotal_cents: number;
};

export type PdpPricePresentation = {
  unitPriceCents: number;
  regularUnitCents: number;
  savedUnitCents: number;
  source: "catalog" | "server_quote";
};

export function resolvePdpPricePresentation(
  catalogUnitCents: number,
  verifiedQuote: VerifiedPdpQuote | null,
  quantity: number,
): PdpPricePresentation {
  const regularUnitCents = Number.isFinite(catalogUnitCents)
    ? Math.max(0, Math.round(catalogUnitCents))
    : 0;
  if (
    !verifiedQuote ||
    !Number.isSafeInteger(quantity) || quantity < 1 ||
    !Number.isSafeInteger(verifiedQuote.base_subtotal_cents) ||
    !Number.isSafeInteger(verifiedQuote.merchandise_total_cents) ||
    verifiedQuote.base_subtotal_cents < 0 ||
    verifiedQuote.merchandise_total_cents < 0
  ) {
    return {
      unitPriceCents: regularUnitCents,
      regularUnitCents,
      savedUnitCents: 0,
      source: "catalog",
    };
  }
  const confirmedRegular = Math.round(verifiedQuote.base_subtotal_cents / quantity);
  const confirmedPayable = Math.round(verifiedQuote.merchandise_total_cents / quantity);
  return {
    unitPriceCents: confirmedPayable,
    regularUnitCents: confirmedRegular,
    savedUnitCents: Math.max(0, confirmedRegular - confirmedPayable),
    source: "server_quote",
  };
}
