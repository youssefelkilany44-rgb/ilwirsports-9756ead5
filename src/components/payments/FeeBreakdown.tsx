/**
 * <FeeBreakdown /> — the ONE renderer for a competition fee (FR-127, FR-032).
 *
 * Every fee surface — the listing card, the detail screen, team-wizard step 7,
 * and the payment summary — renders this component with a `FeeBreakdown` from
 * `competitionFee()`. Three surfaces, one number, one formatter. Nothing
 * derives a fee amount inline anywhere else.
 *
 * Rendering contract (FR-032 / FR-032a):
 *  - item · context · base price · membership discount (with the tier that
 *    earned it) · promo discount · service fee as ITS OWN line · final amount
 *    · currency · recipient · refund policy slot.
 *  - `serviceFeeCents: null` renders no line at all — never a zero.
 *  - `recipient !== "ILWIR"` renders the explicit disclosure that ILWIR is
 *    NOT the recipient and handles no remittance (FR-023, D3).
 *  - `refundPolicy` requires a stored source (FR-027 / migration M2). Until
 *    that migration lands the slot renders nothing — never an invented policy.
 */
import { useI18n } from "@/lib/i18n";
import { formatPriceCents } from "@/lib/store-pricing";
import { TIER_LABEL } from "@/lib/membership-perks";
import type { FeeBreakdown as FeeBreakdownModel } from "@/lib/competition-pricing";

interface Props {
  fee: FeeBreakdownModel;
  className?: string;
}

export function FeeBreakdown({ fee, className }: Props) {
  const { t } = useI18n();
  const hasMemberDiscount = fee.memberDiscountCents > 0;
  const hasPromoDiscount = fee.promoDiscountCents > 0;

  return (
    <div className={className} data-testid="fee-breakdown">
      <p className="font-display text-[13px] font-bold uppercase tracking-[0.18em] text-pearl">
        {formatPriceCents(fee.finalCents, fee.currency)}
      </p>

      <dl className="mt-1.5 space-y-0.5 text-[11px] text-mist/80">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="truncate">{fee.item} · {fee.context}</dt>
          <dd className="shrink-0 tabular-nums">{formatPriceCents(fee.basePriceCents, fee.currency)}</dd>
        </div>

        {hasMemberDiscount && (
          <div className="flex items-baseline justify-between gap-3 text-emerald-glow">
            <dt className="truncate">
              {t("fee.memberDiscount", { tier: TIER_LABEL[fee.tier] })}
            </dt>
            <dd className="shrink-0 tabular-nums">
              −{formatPriceCents(fee.memberDiscountCents, fee.currency)}
            </dd>
          </div>
        )}

        {hasPromoDiscount && (
          <div className="flex items-baseline justify-between gap-3">
            <dt className="truncate">{t("fee.promoDiscount")}</dt>
            <dd className="shrink-0 tabular-nums">
              −{formatPriceCents(fee.promoDiscountCents, fee.currency)}
            </dd>
          </div>
        )}

        {/* Own line, never folded into the base (FR-032a). null renders nothing. */}
        {fee.serviceFeeCents != null && fee.serviceFeeCents > 0 && (
          <div className="flex items-baseline justify-between gap-3">
            <dt className="truncate">{t("fee.serviceFee")}</dt>
            <dd className="shrink-0 tabular-nums">
              {formatPriceCents(fee.serviceFeeCents, fee.currency)}
            </dd>
          </div>
        )}

        <div className="flex items-baseline justify-between gap-3 border-t border-emerald-core/15 pt-1 font-semibold text-pearl">
          <dt>{t("fee.total")}</dt>
          <dd className="tabular-nums">{formatPriceCents(fee.finalCents, fee.currency)}</dd>
        </div>
      </dl>

      {fee.recipient !== "ILWIR" && (
        <p className="mt-1.5 rounded-lg border border-gold/20 bg-gold/5 px-2 py-1 text-[10px] leading-relaxed text-gold">
          {t("fee.recipientNotIlwir")}
        </p>
      )}
    </div>
  );
}
