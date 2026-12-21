import type { HashedCommerceQuote } from "@/lib/commerce-quote";
import { formatPriceCents } from "@/lib/store-pricing";
import { useI18n } from "@/lib/i18n";
import { BENEFIT_LABEL_KEYS as labels } from "@/lib/commerce-benefit-label";
import { formatIndicativeCurrencyFromMyr } from "./DeliveryCountrySelect";
import { formatIndicativeCurrencyCodeFromMyr } from "./DigitalCurrencySelect";

/** Presentation only: every displayed amount comes from the server quote (Spec 028 T033). */
export function CommerceQuoteSummary({
  quote,
  hideShipping = false,
  displayCountry,
  displayCurrency,
}: {
  quote: HashedCommerceQuote;
  /** On `/cart`, hide shipping row & defer delivery calculation to `/checkout` where country is chosen. */
  hideShipping?: boolean;
  /** Optional selected delivery country to display an indicative multi-currency estimate alongside MYR. */
  displayCountry?: string;
  /** Optional selected currency code (used on digital-only checkout with no shipping). */
  displayCurrency?: string;
}) {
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
  const displayedTotalCents = hideShipping
    ? Math.max(0, quote.grand_total_cents - quote.payable_shipping_cents)
    : quote.grand_total_cents;
  // R170: When checkout is settled directly in a non-MYR currency, quote.currency
  // IS already the target currency and every line/total is converted server-side —
  // never render a contradictory "billed in MYR" subtitle.
  const indicativeFx =
    !hideShipping && quote.currency === "MYR" && !displayCurrency && !displayCountry
      ? null
      : !hideShipping && quote.currency === "MYR"
        ? displayCurrency && displayCurrency.toUpperCase() !== "MYR"
          ? formatIndicativeCurrencyCodeFromMyr(displayedTotalCents, displayCurrency)
          : displayCountry
            ? formatIndicativeCurrencyFromMyr(displayedTotalCents, displayCountry)
            : null
        : null;

  return (
    <dl
      className="space-y-2 text-sm"
      data-testid="commerce-quote-summary"
      data-quote-hash={quote.quote_hash}
    >
      {memberTier && totalMemberSavingsCents > 0 && (
        <div
          data-testid="commerce-quote-tier-savings"
          className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs font-semibold text-amber-800 dark:text-amber-200"
        >
          {`${memberTier.charAt(0).toUpperCase() + memberTier.slice(1)} Member Savings Applied (${money(totalMemberSavingsCents)})`}
        </div>
      )}
      <div className="flex justify-between gap-4">
        <dt>{t("cart.subtotal")}</dt>
        <dd className="shrink-0 tabular-nums notranslate" translate="no">{money(quote.base_subtotal_cents)}</dd>
      </div>
      {[...quote.product_discounts, ...quote.order_discounts].map((discount, index) => (
        <div className="flex justify-between gap-4" key={`${discount.rule_id}:${index}`}>
          <dt className="min-w-0 break-words">{discount.rule_id.startsWith("welcome:free-claim:") ? "Free-product account reward" : t(labels[discount.source] ?? discount.source)}</dt>
          <dd className="shrink-0 tabular-nums notranslate" translate="no">-{money(discount.amount_cents)}</dd>
        </div>
      ))}
      {!hideShipping && quote.shipping_region && (
        <div className="flex justify-between gap-4">
          <dt>{t("cart.shipping")}</dt>
          <dd className="shrink-0 text-right tabular-nums notranslate" translate="no">
            {quote.payable_shipping_cents === 0 && quote.shipping_region === "MY"
              ? t("cart.shippingFreeMy")
              : money(quote.payable_shipping_cents)}
          </dd>
        </div>
      )}
      {hideShipping && quote.shipping_region && (
        <div className="flex justify-between gap-4 text-xs text-muted-foreground" data-testid="cart-shipping-deferred">
          <dt>{t("cart.shipping")}</dt>
          <dd className="shrink-0 text-right">{t("cart.shippingCalculatedAtCheckout")}</dd>
        </div>
      )}
      {!hideShipping && (
        <div className="flex justify-between gap-4">
          <dt>{t("commerce.quote.tax")}</dt>
          <dd className="shrink-0 tabular-nums notranslate" translate="no">{money(quote.tax_cents)}</dd>
        </div>
      )}
      <div className="flex justify-between gap-4 border-t border-border pt-3 font-semibold">
        <dt>{hideShipping ? t("cart.estimatedTotal") : t("cart.total")}</dt>
        <dd className="shrink-0 text-right tabular-nums notranslate" translate="no" data-testid="commerce-grand-total">
          <span>{money(displayedTotalCents)}</span>
          {indicativeFx && (
            <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
              ≈ {indicativeFx.formatted} ({t("checkout.billedInMyr")})
            </span>
          )}
        </dd>
      </div>
      {!hideShipping && quote.shipping_region === "MY" && quote.payable_shipping_cents === 0 && (
        <div className="pt-1">
          <dd
            data-testid="quote-delivery-note"
            className="text-[11px] font-normal leading-snug text-muted-foreground"
          >
            {t("store.kit.deliveryNote")}
          </dd>
        </div>
      )}
    </dl>
  );
}
