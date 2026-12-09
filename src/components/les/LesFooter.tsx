// LES footer: shop info plus footer links (language sheet, shipping &
// delivery, my orders, WhatsApp). Delivery/returns questions route to
// WhatsApp until the owner supplies written terms.
import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { lesWhatsAppLink } from "@/lib/les/catalog";
import { LesLangSelect } from "@/components/les/LesLangSelect";

export function LesFooter() {
  const { t } = useI18n();
  return (
    <footer className="les-footer">
      <img src="/les/main-logo.webp" alt="" className="les-footer-crest" width="72" height="72" loading="lazy" />
      <p>{t("les.storeHours")}</p>
      <p>{t("les.visitUs")}</p>
      <nav className="les-footer-links" aria-label={t("les.eyebrow")}>
        <LesLangSelect variant="link" />
        <Link to="/littleegyptshop/shipping" className="les-footer-link">{t("les.footer.shipping")}</Link>
        <Link to="/littleegyptshop/orders" className="les-footer-link">{t("les.orders.title")}</Link>
        <a className="les-footer-link" href={lesWhatsAppLink([t("les.orderGreeting")])} target="_blank" rel="noreferrer">
          {t("les.whatsapp")}
        </a>
      </nav>
    </footer>
  );
}
