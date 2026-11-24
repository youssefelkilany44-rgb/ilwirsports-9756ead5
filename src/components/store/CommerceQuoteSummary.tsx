import type { HashedCommerceQuote } from "@/lib/commerce-quote";
import { formatPriceCents } from "@/lib/store-pricing";
import { useI18n } from "@/lib/i18n";
import { BENEFIT_LABEL_KEYS as labels } from "@/lib/commerce-benefit-label";

/** Presentation only: every displayed amount comes from the server quote (Spec 028 T033). */
export function CommerceQuoteSummary({ quote }: { quote: HashedCommerceQuote }) {
  const { t } = useI18n();
  const money = (value: number) => formatPriceCents(value, quote.currency);

  // `membership_snapshot` and `QuoteDiscount` are already typed by the quote
  // contract — the member saving is the `source: "member"` discount, and no
  // points are shown because the quote carries none.
  const memberTier = quote.membership_snapshot?.tier;
  const memberDiscounts = [...quote.product_discounts, ...quote.order_discounts].filter(
    (d) => d.source === "member",
  );
  const totalMemberSavingsCents = memberDiscounts.reduce((sum, d) => sum + d.amount_cents, 0);

  return (
    <dl
      className="space-y-2 text-sm"
      data-testid="commerce-quote-summary"
      data-quote-hash={quote.quote_hash}
    >
      {memberTier && totalMemberSavingsCents > 0 && (
        <div
          data-testid="commerce-quote-tier-savings"
          className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs font-semibold text-amber-200"
        >
          {`${memberTier.charAt(0).toUpperCase() + memberTier.slice(1)} Member Savings Applied (${money(totalMemberSavingsCents)})`}
        </div>
      )}
      <div className="flex justify-between gap-4">
        <dt>{t("cart.subtotal")}</dt>
        <dd className="shrink-0 tabular-nums">{money(quote.base_subtotal_cents)}</dd>
      </div>
      {[...quote.product_discounts, ...quote.order_discounts].map((discount, index) => (
        <div className="flex justify-between gap-4" key={`${discount.rule_id}:${index}`}>
          <dt className="min-w-0 break-words">{discount.rule_id.startsWith("welcome:free-claim:") ? "Free-product account reward" : t(labels[discount.source] ?? discount.source)}</dt>
          <dd className="shrink-0 tabular-nums">-{money(discount.amount_cents)}</dd>
        </div>
      ))}
      {quote.shipping_region && (
        <div className="flex justify-between gap-4">
          <dt>{t("cart.shipping")}</dt>
          <dd className="shrink-0 tabular-nums">{money(quote.payable_shipping_cents)}</dd>
        </div>
      )}
      <div className="flex justify-between gap-4">
        <dt>{t("commerce.quote.tax")}</dt>
        <dd className="shrink-0 tabular-nums">{money(quote.tax_cents)}</dd>
      </div>
      <div className="flex justify-between gap-4 border-t border-border pt-3 font-semibold">
        <dt>{t("cart.total")}</dt>
        <dd className="shrink-0 tabular-nums" data-testid="commerce-grand-total">
          {money(quote.grand_total_cents)}
        </dd>
      </div>
    </dl>
  );
}
