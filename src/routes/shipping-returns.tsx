import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useI18n } from "@/lib/i18n";
import { pickLocaleText } from "@/lib/store-trust-settings";
import { getStoreTrustSettings } from "@/lib/store-trust.functions";
import { shareUrl } from "@/lib/routes";

export const Route = createFileRoute("/shipping-returns")({
  head: () => ({
    meta: [
      { title: "Shipping & Returns — ILWIR SPORTS" },
      {
        name: "description",
        content:
          "How ILWIR SPORTS delivers your order and what happens if something arrives wrong — honest timelines, real contact, no fine print.",
      },
      { property: "og:title", content: "Shipping & Returns — ILWIR SPORTS" },
      { property: "og:url", content: shareUrl.shippingReturns() },
    ],
    links: [{ rel: "canonical", href: shareUrl.shippingReturns() }],
  }),
  component: ShippingReturnsPage,
});

export function ShippingReturnsPage() {
  const { locale, t } = useI18n();
  const getFn = useServerFn(getStoreTrustSettings);
  const { data, isLoading } = useQuery({
    queryKey: ["store-trust-settings"],
    queryFn: () => getFn(),
    staleTime: 60_000,
    retry: false,
  });

  const delivery =
    pickLocaleText(data?.delivery_window_text, locale) ??
    t("store.trust.deliveryFallback");
  const returns =
    pickLocaleText(data?.returns_policy_text, locale) ??
    t("store.trust.returnsFallback");

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-300/80">
        {t("store.shippingReturns.eyebrow")}
      </p>
      <h1 className="mt-2 font-display text-3xl font-bold text-foreground">
        {t("store.shippingReturns.title")}
      </h1>

      {isLoading ? (
        <p role="status" className="mt-6 text-sm text-foreground/60">
          {t("common.loading")}
        </p>
      ) : (
        <div className="mt-6 space-y-6">
          <section aria-labelledby="sr-delivery" className="rounded-2xl border border-border bg-card p-5">
            <h2 id="sr-delivery" className="font-display text-lg font-bold text-foreground">
              {t("store.shippingReturns.deliveryHeading")}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-foreground/80">{delivery}</p>
          </section>

          <section aria-labelledby="sr-returns" className="rounded-2xl border border-border bg-card p-5">
            <h2 id="sr-returns" className="font-display text-lg font-bold text-foreground">
              {t("store.shippingReturns.returnsHeading")}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-foreground/80">{returns}</p>
          </section>

          <p className="text-xs text-foreground/50">{t("store.shippingReturns.contactNote")}</p>
        </div>
      )}
    </div>
  );
}
