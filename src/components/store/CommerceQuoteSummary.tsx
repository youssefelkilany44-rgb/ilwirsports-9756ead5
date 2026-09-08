import type { HashedCommerceQuote, QuoteDiscount } from "@/lib/commerce-quote";
import { formatPriceCents } from "@/lib/store-pricing";
import { useI18n } from "@/lib/i18n";

const labels: Record<QuoteDiscount["source"], string> = {
  volume: "commerce.quote.volume", bundle: "checkout.bundleDiscount", member: "commerce.quote.member",
  welcome: "commerce.quote.welcome", promo: "commerce.quote.promo", threshold: "checkout.freeShipping",
};

/** Presentation only: every displayed amount comes from the server quote. */
export function CommerceQuoteSummary({ quote }: { quote: HashedCommerceQuote }) {
  const { t } = useI18n();
  const money = (value: number) => formatPriceCents(value, quote.currency);
  return <dl className="space-y-2 text-sm" data-testid="commerce-quote-summary" data-quote-hash={quote.quote_hash}>
    <div className="flex justify-between gap-4"><dt>{t("cart.subtotal")}</dt><dd className="shrink-0 tabular-nums">{money(quote.base_subtotal_cents)}</dd></div>
    {[...quote.product_discounts, ...quote.order_discounts].map((discount, index) =>
      <div className="flex justify-between gap-4" key={`${discount.rule_id}:${index}`}>
        <dt className="min-w-0 break-words">{t(labels[discount.source])}</dt><dd className="shrink-0 tabular-nums">-{money(discount.amount_cents)}</dd>
      </div>)}
    {quote.shipping_region && <div className="flex justify-between gap-4"><dt>{t("cart.shipping")}</dt><dd className="shrink-0 tabular-nums">{money(quote.payable_shipping_cents)}</dd></div>}
    <div className="flex justify-between gap-4"><dt>{t("commerce.quote.tax")}</dt><dd className="shrink-0 tabular-nums">{money(quote.tax_cents)}</dd></div>
    <div className="flex justify-between gap-4 border-t border-border pt-3 font-semibold"><dt>{t("cart.total")}</dt><dd className="shrink-0 tabular-nums" data-testid="commerce-grand-total">{money(quote.grand_total_cents)}</dd></div>
  </dl>;
}
