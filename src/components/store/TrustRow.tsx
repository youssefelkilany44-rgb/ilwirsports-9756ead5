import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PackageCheck, RotateCcw } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { pickLocaleText } from "@/lib/store-trust-settings";
import { getStoreTrustSettings } from "@/lib/store-trust.functions";

/**
 * Spec 015 T082 / FR-E01 — one honest delivery + returns row for the PDP
 * and the cart. Explicit props win (tests, previews); otherwise the live
 * `store_settings` text is used; when unset, the fallback copy from i18n
 * is rendered — never a blank row, never an invented time window.
 */
export function TrustRow({
  variant,
  deliveryText,
  returnsText,
  hideReturns = false,
}: {
  variant: "pdp" | "cart";
  deliveryText?: string | null;
  returnsText?: string | null;
  // Product-level opt-out (metadata.returns_promise === false): the PDP drops
  // the returns line entirely until the owner confirms a returns policy.
  hideReturns?: boolean;
}) {
  const { locale, t } = useI18n();
  const getFn = useServerFn(getStoreTrustSettings);
  const { data } = useQuery({
    queryKey: ["store-trust-settings"],
    queryFn: () => getFn(),
    staleTime: 60_000,
    retry: false,
    // Spec 016 FR-016-02: trust copy is decorative. A failed settings read
    // must fall back to the i18n copy, never take the whole PDP/cart down
    // through the global throwOnError error boundary.
    throwOnError: false,
  });

  const delivery =
    deliveryText?.trim()?.length
      ? deliveryText.trim()
      : (pickLocaleText(data?.delivery_window_text, locale) ??
        t("store.trust.deliveryFallback"));
  const returns =
    returnsText?.trim()?.length
      ? returnsText.trim()
      : (pickLocaleText(data?.returns_policy_text, locale) ??
        t("store.trust.returnsFallback"));

  return (
    <div
      data-testid={`trust-row-${variant}`}
      className="mt-3 space-y-1.5 rounded-xl border border-border/60 bg-card/60 px-3 py-2.5 text-xs text-foreground/80"
    >
      <p className="flex items-start gap-2">
        <PackageCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300/80" />
        <span>
          <b className="font-semibold">{t("store.trust.deliveryLabel")}</b>{" "}
          {delivery}
        </span>
      </p>
      {!hideReturns && (
        <p className="flex items-start gap-2">
          <RotateCcw className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300/80" />
          <span>
            <b className="font-semibold">{t("store.trust.returnsLabel")}</b>{" "}
            {returns}
          </span>
        </p>
      )}
      <Link
        to="/shipping-returns"
        className="inline-block text-[11px] font-medium text-emerald-300 hover:underline"
      >
        {t("store.trust.detailsLink")}
      </Link>
    </div>
  );
}
