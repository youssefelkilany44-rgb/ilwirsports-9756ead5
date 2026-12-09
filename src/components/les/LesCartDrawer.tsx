// LES slide-over cart drawer: senior-friendly cart with free-shipping
// progress, qty +/- controls, remove-with-undo, mixed-rail guard, quick-add
// empty state and dual checkout CTAs (online when rails allow, WhatsApp
// always when the whatsapp rail is on).
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import {
  lesHasPrice,
  LES_STORE_SLUG,
  type LesProduct,
} from "@/lib/les/catalog";
import {
  readLesCountry,
  clearLesCart,
  lesCartCount,
  lesCartRailSupport,
  lesCartSubtotal,
  lesFreeShippingProgress,
  readLesCart,
  removeLesCartLine,
  restoreLesCartLine,
  setLesCartQty,
  type LesCartLine,
} from "@/lib/les/cart";
import { fetchLesShippingRates } from "@/lib/les/catalog";
import { lesWhatsAppLinkWithNumber } from "@/lib/les/settings";
import { useQuery } from "@tanstack/react-query";
import { formatLesPrice } from "@/components/les/LesStorefront";

function customLabel(line: LesCartLine): string | null {
  if (!line.custom) return null;
  const dims = [line.custom.width, line.custom.height].filter(Boolean).join(" × ");
  return dims ? `${dims} ${line.custom.unit}` : null;
}

export function LesCartContents({
  cart,
  products,
  whatsappNumber,
  onChange,
  onClose,
}: {
  cart: LesCartLine[];
  products: LesProduct[];
  whatsappNumber: string;
  onChange: (lines: LesCartLine[]) => void;
  onClose?: () => void;
}) {
  const { t } = useI18n();
  const shipping = useQuery({ queryKey: ["les-shipping"], queryFn: fetchLesShippingRates, staleTime: 60_000 });
  const rates = shipping.data ?? [];
  const [undo, setUndo] = useState<{ index: number; line: LesCartLine } | null>(null);

  const subtotal = lesCartSubtotal(cart);
  const currency = cart[0]?.currency ?? "MYR";
  // The delivery country chosen on the product page is the one that matters
  // here: a Singapore order must not read "free delivery across Malaysia".
  const cartCountry = readLesCountry();
  const progress = lesFreeShippingProgress(cart, rates, cartCountry);
  const countryFree = rates.some((r) => r.region === cartCountry && r.rate_cents === 0);
  const countryRate = rates.find((r) => r.region === cartCountry);
  const rails = lesCartRailSupport(cart);
  const update = (lines: LesCartLine[]) => onChange(lines);

  useEffect(() => {
    if (!undo) return;
    const id = window.setTimeout(() => setUndo(null), 5000);
    return () => window.clearTimeout(id);
  }, [undo]);

  if (cart.length === 0) {
    const quick = products.filter((p) => lesHasPrice(p)).slice(0, 3);
    return (
      <div className="les-cartempty">
        <img src="/les/main-logo.webp" alt="" className="les-cartempty-crest" width="104" height="104" />
        <h2>{t("les.cart.empty")}</h2>
        <p>{t("les.cart.emptyHint")}</p>
        {onClose ? (
          <button type="button" className="les-buynow" onClick={onClose}>{t("les.cart.browse")}</button>
        ) : (
          <Link to="/littleegyptshop" className="les-buynow les-buynow-link">{t("les.cart.browse")}</Link>
        )}
        {quick.length > 0 && (
          <div className="les-quickadd">
            <p className="les-quickadd-label">{t("les.cart.quickAdd")}</p>
            {quick.map((p) => (
              <Link key={p.id} to="/littleegyptshop/product/$slug" params={{ slug: p.slug }} className="les-quickadd-chip" onClick={onClose}>
                {p.title}
              </Link>
            ))}
          </div>
        )}
        <a className="les-wa les-cartempty-wa" href={lesWhatsAppLinkWithNumber(whatsappNumber, [t("les.orderGreeting")])} target="_blank" rel="noreferrer">
          {t("les.cart.preferWhatsApp")}
        </a>
      </div>
    );
  }

  return (
    <div className="les-cartbody">
      {countryFree ? (
        <p className="les-freeship unlocked">
          {cartCountry === "MY"
            ? t("les.ship.freeMy")
            : `${countryRate?.label ?? cartCountry}: ${t("les.pdp.free")}`}
        </p>
      ) : progress.freeAbove != null ? (
        <p className={progress.unlocked ? "les-freeship unlocked" : "les-freeship"}>
          {progress.unlocked
            ? t("les.cart.freeUnlocked")
            : t("les.cart.addMoreForFree").replace("{amount}", formatLesPrice((progress.remaining ?? 0), currency))}
        </p>
      ) : null}
      {rails.mixed && (
        <div className="les-mixedrail" role="alert">
          <strong>{t("les.cart.mixedRailTitle")}</strong>
          <p>{t("les.cart.mixedRailBody")}</p>
        </div>
      )}
      <ul className="les-cartlines">
        {cart.map((l, i) => {
          const lineCustom = customLabel(l);
          return (
            <li key={`${l.slug}-${l.finish}-${l.size}-${i}`} className="les-cartline">
              {l.thumb_url && <img src={l.thumb_url} alt="" className="les-cartline-thumb" width="88" height="88" />}
              <div className="les-cartline-info">
                <p className="les-cartline-title">{l.title}</p>
                <p className="les-cartline-variant">
                  {[l.finish ? t(`les.finish.${l.finish}`) : null, l.size ? t(`les.size.${l.size}`) : null]
                    .filter(Boolean)
                    .join(" · ")}
                  {lineCustom ? (
                    <>
                      {" · "}
                      <bdi dir="ltr">{lineCustom}</bdi>
                    </>
                  ) : null}
                </p>
                <p className="les-cartline-price">
                  <bdi dir="ltr">
                    {formatLesPrice(l.unit_price_cents ?? 0, l.currency ?? currency)}
                    {l.qty > 1 && ` × ${l.qty} = ${formatLesPrice((l.unit_price_cents ?? 0) * l.qty, l.currency ?? currency)}`}
                  </bdi>
                </p>
                <div className="les-cartline-actions">
                  <button type="button" className="les-qtybtn" aria-label={t("les.qty") + " -"} onClick={() => update(setLesCartQty(i, l.qty - 1))}>−</button>
                  <span aria-live="polite">{l.qty}</span>
                  <button type="button" className="les-qtybtn" aria-label={t("les.qty") + " +"} onClick={() => update(setLesCartQty(i, l.qty + 1))}>+</button>
                  <button
                    type="button"
                    className="les-cartline-remove"
                    onClick={() => {
                      const { lines, removed } = removeLesCartLine(i);
                      if (removed) setUndo({ index: i, line: removed });
                      update(lines);
                    }}
                  >
                    {t("les.cart.remove")}
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {undo && (
        <button
          type="button"
          className="les-undo"
          onClick={() => {
            update(restoreLesCartLine(undo.index, undo.line));
            setUndo(null);
          }}
        >
          {t("les.cart.undo")}: {undo.line.title}
        </button>
      )}
      <p className="les-cartsubtotal">
        {t("les.checkout.subtotal")}: <strong>{formatLesPrice(subtotal, currency)}</strong>
      </p>
      <div className="les-cartctas">
        {rails.onlineAll && (
          <Link to="/littleegyptshop/checkout" className="les-buynow les-buynow-link" onClick={onClose}>
            {t("les.checkout.title")} <span aria-hidden="true">→</span>
          </Link>
        )}
        {rails.whatsappAll && (
          <Link to="/littleegyptshop/checkout" search={{ rail: "whatsapp" }} className="les-wa les-cartcheckout-wa" onClick={() => track("store_whatsapp_click", { store_slug: LES_STORE_SLUG, product: "cart" })}>
            {t("les.cart.checkoutWhatsApp")}{` (${lesCartCount(cart)})`}
          </Link>
        )}
      </div>
      <button type="button" className="les-details les-clearbtn" onClick={() => { clearLesCart(); update([]); }}>
        {t("les.cart.clear")}
      </button>
    </div>
  );
}

export function LesCartDrawer({
  open,
  onClose,
  whatsappNumber,
  products,
}: {
  open: boolean;
  onClose: () => void;
  whatsappNumber: string;
  products: LesProduct[];
}) {
  const { t } = useI18n();
  const [cart, setCart] = useState<LesCartLine[]>(() => readLesCart());

  useEffect(() => {
    if (open) setCart(readLesCart());
  }, [open]);

  if (!open) return null;
  return (
    <div className="les-drawer-overlay" role="presentation" onClick={onClose}>
      <aside className="les-drawer" role="dialog" aria-modal="true" aria-label={t("les.cart")} onClick={(e) => e.stopPropagation()}>
        <div className="les-drawer-head">
          <h2>{t("les.cart")}</h2>
          <button type="button" className="les-iconbtn" aria-label={t("les.common.close")} onClick={onClose}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <LesCartContents cart={cart} products={products} whatsappNumber={whatsappNumber} onChange={setCart} onClose={onClose} />
      </aside>
    </div>
  );
}

