// LES shipping & delivery page: live delivery fees from les_shipping_rates,
// self-pickup info, tracking pointer, and WhatsApp lines for packaging and
// delivery/returns questions (no invented terms until the owner supplies
// written policies).
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { LesSand } from "./LesSand";
import { fetchLesShippingRates } from "@/lib/les/catalog";
import { fetchLesStoreSettings, lesSettingsWhatsAppNumber, lesWhatsAppLinkWithNumber } from "@/lib/les/settings";
import { LesLogo } from "@/components/les/LesLogo";
import { LesLangSelect, LesLangStrip } from "@/components/les/LesLangSelect";
import { LesFooter } from "@/components/les/LesFooter";
import { formatLesPrice } from "@/components/les/LesStorefront";

export function LesShipping() {
  const { t } = useI18n();
  const shipping = useQuery({ queryKey: ["les-shipping"], queryFn: fetchLesShippingRates, staleTime: 60_000 });
  const settings = useQuery({ queryKey: ["les-settings"], queryFn: fetchLesStoreSettings, staleTime: 60_000 });
  const whatsappNumber = lesSettingsWhatsAppNumber(settings.data);
  const rates = shipping.data ?? [];

  return (
    <div className="les">
      <header className="les-header">
        <Link to="/littleegyptshop" aria-label={t("les.eyebrow")}>
          <LesLogo className="les-logo" />
        </Link>
        <div className="les-headericons">
          <LesLangSelect />
          <Link to="/littleegyptshop" className="les-cartlink">{t("les.backToShop")}</Link>
        </div>
      </header>
      <LesLangStrip />

      <section className="les-shipping" id="les-main">
        <div className="les-pagehead">
          <LesSand height={120} />
          <h1>{t("les.shippingPage.title")}</h1>
        </div>
        {rates.some((r) => r.region === "MY" && r.rate_cents === 0) && (
          <p className="les-shipping-myfree">{t("les.ship.freeMy")}</p>
        )}

        {rates.length > 0 && (
          <table className="les-shipping-table">
            <thead>
              <tr>
                <th scope="col">{t("les.shippingPage.region")}</th>
                <th scope="col">{t("les.shippingPage.fee")}</th>
              </tr>
            </thead>
            <tbody>
              {rates.map((r) => (
                <tr key={r.region}>
                  <td>{r.label ?? r.region}</td>
                  <td>
                    {r.rate_cents === 0 ? t("les.pdp.free") : formatLesPrice(r.rate_cents, r.currency)}
                    {r.free_above_cents != null && (
                      <span className="les-shipping-free">
                        {" "}
                        · {t("les.shippingPage.freeAbove")} {formatLesPrice(r.free_above_cents, r.currency)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="les-shipping-block">
          <h2>{t("les.shippingPage.pickupTitle")}</h2>
          <p>{t("les.storeHours")}</p>
          <p>{t("les.visitUs")}</p>
          <p>{t("les.shippingPage.pickupNote")}</p>
        </div>

        <div className="les-shipping-block">
          <h2>{t("les.shippingPage.trackingTitle")}</h2>
          <p>{t("les.shippingPage.trackingBody")}</p>
          <Link to="/littleegyptshop/orders" search={{ order_id: undefined, token: undefined }} className="les-details">
            {t("les.orders.title")}
          </Link>
        </div>

        <div className="les-shipping-block">
          <p>{t("les.shippingPage.packagingAsk")}</p>
          <a
            className="les-wa"
            href={lesWhatsAppLinkWithNumber(whatsappNumber, [t("les.orderGreeting"), t("les.shippingPage.packagingAsk")])}
            target="_blank"
            rel="noreferrer"
          >
            {t("les.whatsapp")}
          </a>
        </div>

        <div className="les-shipping-block">
          <p>{t("les.shippingPage.termsAsk")}</p>
          <a
            className="les-wa"
            href={lesWhatsAppLinkWithNumber(whatsappNumber, [t("les.orderGreeting"), t("les.shippingPage.termsAsk")])}
            target="_blank"
            rel="noreferrer"
          >
            {t("les.whatsapp")}
          </a>
        </div>
      </section>

      <LesFooter />
    </div>
  );
}
