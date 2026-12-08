import { useI18n } from "@/lib/i18n";
import type { ResolvedQuantityBreakTier } from "@/lib/store/quantity-breaks";

// Reusable quantity-break block ("1 / 2 / 3 piece") shown above the buy box.
// Purely presentational: the parent resolves tiers against real variants, so
// every price and saving shown here is the price checkout actually charges.
export function QuantityBreaks({
  tiers,
  selectedVariantId,
  onSelect,
  formatPrice,
}: {
  tiers: ResolvedQuantityBreakTier[];
  selectedVariantId: string | null;
  onSelect: (variantId: string) => void;
  formatPrice: (cents: number) => string;
}) {
  const { t } = useI18n();
  const hasBadge = tiers.some((x) => !!x.badge);
  // "Was" price = the single-piece price x quantity, the same baseline the
  // Save line is computed from. Never an invented compare-at.
  const unit = tiers.find((x) => x.qty === 1)?.priceCents ?? null;
  return (
    <div className="mb-5">
      <p className="text-[11px] uppercase tracking-[0.25em] text-mist">{t("store.qb.heading")}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {tiers.map((tier) => {
          const active = selectedVariantId === tier.variantId;
          return (
            <button
              key={tier.variantId}
              type="button"
              aria-pressed={active}
              data-testid={`pdp-qb-tier-${tier.qty}`}
              onClick={() => onSelect(tier.variantId)}
              className={`group relative flex min-w-0 flex-col items-start justify-start overflow-hidden rounded-xl border p-3 text-left transition-all duration-300 ${
                active
                  ? "ilwir-tier-live border-amber-400/70 bg-amber-400/10 -translate-y-0.5"
                  : "border-border bg-card hover:-translate-y-0.5 hover:border-amber-400/40"
              }`}
            >
              {tier.badge ? (
                <span className="whitespace-nowrap text-[9px] font-bold uppercase tracking-[0.12em] text-amber-300">
                  {tier.badge}
                </span>
              ) : hasBadge ? (
                <span aria-hidden className="select-none text-[9px] leading-normal opacity-0">
                  &nbsp;
                </span>
              ) : null}
              <span className="mt-1 block break-words text-sm font-bold text-pearl">
                {tier.qty === 1 ? t("store.qb.qtyOne", { n: tier.qty }) : t("store.qb.qtyMany", { n: tier.qty })}
              </span>
              <span className="mt-1 block">
                {unit != null && tier.qty > 1 && unit * tier.qty > tier.priceCents && (
                  <span
                    data-testid={`pdp-qb-was-${tier.qty}`}
                    className="block whitespace-nowrap text-[11px] text-mist line-through decoration-mist/70"
                  >
                    {formatPrice(unit * tier.qty)}
                  </span>
                )}
                <span className="block whitespace-nowrap font-display text-[12px] font-bold uppercase tracking-[0.06em] text-gold">
                  {formatPrice(tier.priceCents)}
                </span>
                {tier.qty > 1 && (
                  <span className="block text-[11px] text-mist">
                    {t("store.qb.each", { price: formatPrice(tier.eachCents) })}
                  </span>
                )}
              </span>
              {tier.saveCents > 0 && (
                <span className="mt-1 block text-[10px] font-medium text-emerald-300">
                  {t("store.qb.save", { amount: formatPrice(tier.saveCents) })}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
