import { useI18n } from "@/lib/i18n";

const MYR_BRANDS = [
  { file: "visa", name: "Visa" },
  { file: "mastercard", name: "Mastercard" },
  { file: "fpx", name: "FPX" },
  { file: "grabpay", name: "GrabPay" },
  { file: "shopeepay", name: "ShopeePay" },
  { file: "touchngo", name: "Touch 'n Go eWallet" },
] as const;

const CARD_BRANDS = [
  { file: "visa", name: "Visa" },
  { file: "mastercard", name: "Mastercard" },
] as const;

/**
 * Official HitPay merchant kit SVG assets.
 * - MYR (default): preserves the 6 verified Malaysian logos untouched.
 * - SGD: Visa + Mastercard + PayNow QR + UPI (SGD) badges.
 * - Other international currencies: Visa + Mastercard only (no unverified wallets).
 */
export function PaymentProviderBranding({ currency = "MYR" }: { currency?: string }) {
  const { t } = useI18n();
  const code = (currency || "MYR").trim().toUpperCase();
  const isMyr = code === "MYR";
  const isSgd = code === "SGD";
  const svgBrands = isMyr ? MYR_BRANDS : CARD_BRANDS;

  return (
    <section
      aria-label={t("checkout.paymentMethodsAria")}
      data-testid="payment-provider-branding"
      data-currency={code}
      className="space-y-2 rounded-xl border border-border bg-card/50 p-3"
    >
      <div
        className={`grid gap-1.5 ${
          isMyr ? "grid-cols-3 sm:grid-cols-6" : isSgd ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2 sm:grid-cols-4"
        }`}
      >
        {svgBrands.map(({ file, name }) => (
          <span
            key={file}
            className="flex h-9 min-w-0 items-center justify-center rounded-md bg-white px-1.5 py-1"
          >
            <img
              src={`/payment-methods/${file}.svg`}
              alt={name}
              className="max-h-7 w-full object-contain"
              width={70}
              height={28}
              loading="eager"
              decoding="sync"
            />
          </span>
        ))}
        {isSgd && (
          <>
            <span
              data-testid="payment-badge-paynow"
              className="flex h-9 min-w-0 items-center justify-center gap-1 rounded-md bg-white px-2 py-1 text-[11px] font-extrabold tracking-tight text-[#7C1D7D] notranslate"
              translate="no"
              aria-label="PayNow QR"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="3" y="3" width="7" height="7" rx="1.5" stroke="#7C1D7D" strokeWidth="2.2" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" stroke="#7C1D7D" strokeWidth="2.2" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" stroke="#7C1D7D" strokeWidth="2.2" />
                <path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 19h2v2h-2z" fill="#7C1D7D" />
              </svg>
              <span>PayNow QR</span>
            </span>
            <span
              data-testid="payment-badge-upi"
              className="flex h-9 min-w-0 items-center justify-center rounded-md bg-white px-2 py-1 text-[11px] font-extrabold tracking-wide text-[#1E3A8A] notranslate"
              translate="no"
              aria-label="UPI (SGD)"
            >
              UPI
            </span>
          </>
        )}
      </div>
      <p className="text-[11px] leading-relaxed text-mist">
        {t("checkout.hitpayBrandingNote")}{" "}
        <a
          href="https://hitpayapp.com"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2"
        >
          HitPay
        </a>
        .
      </p>
    </section>
  );
}
