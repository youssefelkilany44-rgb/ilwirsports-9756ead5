// LES guest cart: localStorage-backed, WhatsApp checkout (the shop's real
// sales flow). No customer login, no HitPay involvement.
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { lesWhatsAppLink } from "@/lib/les/catalog";
import {
  clearLesCart,
  lesCartCount,
  readLesCart,
  setLesCartQty,
  type LesCartLine,
} from "@/lib/les/cart";
import { LesLogo } from "@/components/les/LesLogo";

export function LesCart() {
  const { t } = useI18n();
  const [cart, setCart] = useState<LesCartLine[]>(() => readLesCart());

  const update = (lines: LesCartLine[]) => setCart([...lines]);
  const orderText = [
    t("les.orderGreeting"),
    ...cart.map(
      (l) =>
        `- ${l.title}${l.finish ? ` (${t(`les.finish.${l.finish}`)})` : ""}${l.size ? ` (${t(`les.size.${l.size}`)})` : ""} x${l.qty}`,
    ),
  ];

  return (
    <div className="les">
      <header className="les-header">
        <LesLogo className="les-logo" />
        <div>
          <p className="les-eyebrow">{t("les.eyebrow")}</p>
          <p className="les-tagline">{t("les.tagline")}</p>
        </div>
      </header>

      <section className="les-pdp">
        <h1 className="les-title les-sheen">{t("les.cart")}</h1>
        {cart.length === 0 ? (
          <div className="les-empty">
            <h2>{t("les.cart.empty")}</h2>
            <p>{t("les.cart.emptyHint")}</p>
            <Link to="/littleegyptshop" className="les-cta">{t("les.cart.browse")}</Link>
          </div>
        ) : (
          <>
            <ul className="les-cartlist">
              {cart.map((l) => (
                <li key={`${l.slug}|${l.finish}|${l.size}`} className="les-cartline">
                  <span className="les-cartline-title">
                    {l.title}
                    {l.finish ? ` · ${t(`les.finish.${l.finish}`)}` : ""}
                    {l.size ? ` · ${t(`les.size.${l.size}`)}` : ""}
                  </span>
                  <span className="les-qty">
                    <button
                      type="button"
                      aria-label="-"
                      onClick={() => update(setLesCartQty(l.slug, l.finish, l.size, l.qty - 1))}
                    >
                      -
                    </button>
                    <span>{l.qty}</span>
                    <button
                      type="button"
                      aria-label="+"
                      onClick={() => update(setLesCartQty(l.slug, l.finish, l.size, l.qty + 1))}
                    >
                      +
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            <a className="les-cta les-cta-wa" href={lesWhatsAppLink(orderText)} target="_blank" rel="noreferrer">
              {t("les.cart.checkoutWhatsApp")}{` (${lesCartCount(cart)})`}
            </a>
            <p className="les-sub">{t("les.cart.whatsappHint")}</p>
            <button type="button" className="les-details les-clearbtn" onClick={() => { clearLesCart(); update([]); }}>
              {t("les.cart.clear")}
            </button>
          </>
        )}
        <Link to="/littleegyptshop" className="les-details">{t("les.backToShop")}</Link>
      </section>
    </div>
  );
}
