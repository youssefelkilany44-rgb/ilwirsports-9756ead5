import { useI18n } from "@/lib/i18n";

/**
 * The 10% first-order welcome discount is account-only.
 *
 * `resolveCommerceQuote` reads first-purchase eligibility from the signed-in
 * account (`readWelcomeEligibility`: no blocking paid order and no welcome
 * claim) and the order finalizer refuses a welcome discount on a guest order
 * (`COMMERCE_WELCOME_AUTH_REQUIRED`, migration 20261127100300). A signed-out
 * bag and the guest checkout are therefore priced without it, at any quantity.
 * This note states that rule on the guest surfaces so a new customer is not
 * left wondering why no discount row appeared (23 Dec 2026 health check).
 */
export function GuestWelcomeDiscountNote() {
  const { t } = useI18n();
  return (
    <p
      data-testid="guest-welcome-discount-note"
      className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-xs leading-snug text-amber-100"
    >
      {t("commerce.welcome.accountOnly")}
    </p>
  );
}
