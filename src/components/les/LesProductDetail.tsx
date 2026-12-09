// LES product detail: breadcrumb + back, gallery + lightbox, finish/size/
// custom dimensions, live delivery quote, per-rail CTAs, WhatsApp concierge
// box and trust panel.
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import {
  fetchLesProducts,
  fetchLesShippingRates,
  lesEffectiveUnitPrice,
  lesFinishOptions,
  lesHasPrice,
  lesMeta,
  lesRails,
  lesSizeOptions,
  lesVariantFor,
  LES_PREVIEW_PRODUCTS,
  LES_STORE_SLUG,
  type LesProduct,
} from "@/lib/les/catalog";
import { addToLesCart, lesCartCount, readLesCart, type LesCustomSize } from "@/lib/les/cart";
import { fetchLesStoreSettings, lesSettingsWhatsAppNumber, lesWhatsAppLinkWithNumber } from "@/lib/les/settings";
import { LesLogo } from "@/components/les/LesLogo";
import { LesCartDrawer } from "@/components/les/LesCartDrawer";
import { LesFooter } from "@/components/les/LesFooter";
import { LesLangSelect } from "@/components/les/LesLangSelect";
import { formatLesPrice } from "@/components/les/LesStorefront";

const FINISH_SWATCH: Record<string, string> = {
  gold: "#d79c46",
  rose_gold: "#e7b2a4",
  silver: "#c9ccd3",
};

export function LesProductDetail({ slug, preview }: { slug: string; preview: boolean }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const live = useQuery({ queryKey: ["les-products"], queryFn: fetchLesProducts, staleTime: 10_000, refetchOnWindowFocus: true });
  const shipping = useQuery({ queryKey: ["les-shipping"], queryFn: fetchLesShippingRates, staleTime: 60_000 });
  const settings = useQuery({ queryKey: ["les-settings"], queryFn: fetchLesStoreSettings, staleTime: 60_000 });
  const whatsappNumber = lesSettingsWhatsAppNumber(settings.data);
  const shippingRates = shipping.data ?? [];
  const liveProducts = live.data ?? null;
  const catalog: LesProduct[] =
    liveProducts && liveProducts.length > 0 ? liveProducts : preview ? LES_PREVIEW_PRODUCTS : [];
  const product = catalog.find((p) => p.slug === slug) ?? null;

  const finishes = useMemo(() => (product ? lesFinishOptions(product) : []), [product]);
  const sizes = useMemo(() => (product ? lesSizeOptions(product) : []), [product]);
  const [finish, setFinish] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [custom, setCustom] = useState<LesCustomSize>({ width: "", height: "", unit: "cm", note: "" });
  const [imgIndex, setImgIndex] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const [country, setCountry] = useState("MY");
  const [added, setAdded] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cartCount, setCartCount] = useState(() => lesCartCount(readLesCart()));

  useEffect(() => {
    if (product) track("product_view", { store_slug: LES_STORE_SLUG, product: product.slug });
  }, [product]);

  if (!product) {
    return (
      <div className="les">
        <header className="les-header">
          <Link to="/littleegyptshop" aria-label={t("les.eyebrow")}>
            <LesLogo className="les-logo" />
          </Link>
          <div className="les-headericons">
            <LesLangSelect />
          </div>
        </header>
        <section className="les-empty" id="les-main">
          <h2>{t("les.comingSoon")}</h2>
          <Link to="/littleegyptshop" className="les-details">{t("les.backToShop")}</Link>
        </section>
        <LesFooter />
      </div>
    );
  }

  const meta = lesMeta(product);
  const images = (Array.isArray(meta.images) ? meta.images.filter((u): u is string => typeof u === "string") : []);
  const gallery = images.length > 0 ? images : product.thumb_url ? [product.thumb_url] : [];
  const rails = lesRails(product);
  const variant = lesVariantFor(product, finish, size);
  const unitPrice = lesEffectiveUnitPrice(product, variant);
  const rate = shippingRates.find((r) => r.region === country) ?? shippingRates.find((r) => r.region === "MY");
  const shippingFee = rate
    ? rate.free_above_cents != null && lesHasPrice(product) && unitPrice >= rate.free_above_cents
      ? 0
      : rate.rate_cents
    : null;

  const customText = size === "custom" && (custom.width || custom.height)
    ? ` (${[custom.width, custom.height].filter(Boolean).join(" x ")} ${custom.unit}${custom.note ? `, ${custom.note}` : ""})`
    : "";

  const orderLines = [
    t("les.orderGreeting"),
    `${product.title}${finish ? ` - ${t(`les.finish.${finish}`)}` : ""}${size ? ` - ${t(`les.size.${size}`)}` : ""}${customText}${lesHasPrice(product) ? ` - ${formatLesPrice(unitPrice, product.currency)}` : ""}`,
  ];

  const add = () => {
    addToLesCart({
      slug: product.slug,
      title: product.title,
      finish,
      size,
      qty: 1,
      product_id: product.id,
      variant_id: variant?.id ?? null,
      unit_price_cents: unitPrice,
      currency: product.currency,
      thumb_url: product.thumb_url,
      custom: size === "custom" ? custom : null,
      rails,
    });
    track("cart_add", { store_slug: LES_STORE_SLUG, product: product.slug });
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1500);
    setCartCount(lesCartCount(readLesCart()));
    setDrawerOpen(true);
  };

  return (
    <div className="les">
      <header className="les-header">
        <Link to="/littleegyptshop" aria-label={t("les.eyebrow")}>
          <LesLogo className="les-logo" />
        </Link>
        <div className="les-headericons">
          <LesLangSelect />
          <button type="button" className="les-iconbtn les-carticon" aria-label={t("les.cart")} onClick={() => setDrawerOpen(true)}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="9" cy="20" r="1.5" />
              <circle cx="17" cy="20" r="1.5" />
              <path d="M3 3h2l2.4 12.4a1 1 0 0 0 1 .6h8.9a1 1 0 0 0 1-.8L20 8H6" />
            </svg>
            {cartCount > 0 && <span className="les-cartbadge">{cartCount}</span>}
          </button>
        </div>
      </header>

      <nav className="les-breadcrumb" aria-label="Breadcrumb">
        <Link to="/littleegyptshop" className="les-back">← {t("les.pdp.backToCollection")}</Link>
      </nav>

      <section className="les-pdp" id="les-main">
        {gallery.length > 0 && (
          <div className="les-gallery">
            <button type="button" className="les-gallery-main" onClick={() => setLightbox(true)} aria-label={t("les.viewDetails")}>
              <img src={gallery[Math.min(imgIndex, gallery.length - 1)]} alt={product.title} className="les-pdp-img" />
            </button>
            {gallery.length > 1 && (
              <div className="les-gallery-thumbs">
                {gallery.map((src, i) => (
                  <button key={src} type="button" className={i === imgIndex ? "les-gallery-thumb on" : "les-gallery-thumb"} onClick={() => setImgIndex(i)} aria-label={`Image ${i + 1}`}>
                    <img src={src} alt="" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <h1 className="les-title les-sheen">{product.title}</h1>
        {lesHasPrice(product) ? (
          <p className="les-price les-sheen">{formatLesPrice(unitPrice, product.currency)}</p>
        ) : (
          <p className="les-price-ask">{t("les.priceOnRequest")}</p>
        )}
        {product.description && <p className="les-sub">{product.description}</p>}

        {finishes.length > 0 && (
          <div className="les-optrow" role="group" aria-label={t("les.chooseFinish")}>
            <span className="les-optlabel">{t("les.chooseFinish")}</span>
            {finishes.map((f) => (
              <button key={f} type="button" className={finish === f ? "les-swatch on" : "les-swatch"} style={{ background: FINISH_SWATCH[f] ?? "#ccc" }} aria-label={t(`les.finish.${f}`)} aria-pressed={finish === f} onClick={() => setFinish(finish === f ? null : f)} />
            ))}
            <span className="les-optvalue" aria-live="polite">{finish ? t(`les.finish.${finish}`) : ""}</span>
          </div>
        )}
        {sizes.length > 0 && (
          <div className="les-optrow" role="group" aria-label={t("les.chooseSize")}>
            <span className="les-optlabel">{t("les.chooseSize")}</span>
            {sizes.map((s) => (
              <button key={s} type="button" className={size === s ? "les-sizechip on" : "les-sizechip"} aria-pressed={size === s} onClick={() => setSize(size === s ? null : s)}>
                {t(`les.size.${s}`)}
              </button>
            ))}
          </div>
        )}

        {size === "custom" && (
          <div className="les-custom">
            <p className="les-custom-title">{t("les.custom.title")}</p>
            <div className="les-custom-grid">
              <label>
                <span>{t("les.custom.width")}</span>
                <input inputMode="decimal" value={custom.width} onChange={(e) => setCustom({ ...custom, width: e.target.value })} />
              </label>
              <label>
                <span>{t("les.custom.height")}</span>
                <input inputMode="decimal" value={custom.height} onChange={(e) => setCustom({ ...custom, height: e.target.value })} />
              </label>
              <label>
                <span>{t("les.custom.unit")}</span>
                <select value={custom.unit} onChange={(e) => setCustom({ ...custom, unit: e.target.value === "ft" ? "ft" : "cm" })}>
                  <option value="cm">cm</option>
                  <option value="ft">ft</option>
                </select>
              </label>
            </div>
            <label className="les-custom-note">
              <span>{t("les.custom.note")}</span>
              <input value={custom.note} placeholder={t("les.custom.noteHint")} onChange={(e) => setCustom({ ...custom, note: e.target.value })} />
            </label>
          </div>
        )}

        {shippingRates.length > 0 && (
          <div className="les-shipping">
            <label className="les-filter-label" htmlFor="les-country">{t("les.pdp.country")}</label>
            <select id="les-country" value={country} onChange={(e) => setCountry(e.target.value)} className="les-select">
              {shippingRates.map((r) => (
                <option key={r.region} value={r.region}>{r.label ?? r.region}</option>
              ))}
            </select>
            {rate && (
              <p className="les-shipping-line">
                {rate.region === "MY" && rate.rate_cents === 0
                  ? t("les.ship.freeMy")
                  : <>
                      {t("les.pdp.deliveryQuote")}: {shippingFee === 0 ? t("les.pdp.free") : formatLesPrice(shippingFee ?? rate.rate_cents, rate.currency)}
                      {rate.free_above_cents != null ? ` · ${t("les.freeOver")} ${formatLesPrice(rate.free_above_cents, rate.currency)}` : ""}
                    </>}
              </p>
            )}
          </div>
        )}

        {(rails.hitpay || rails.duitnow) && lesHasPrice(product) && (
          <button
            type="button"
            className="les-buynow"
            onClick={() => {
              add();
              navigate({ to: "/littleegyptshop/checkout" });
            }}
          >
            {t("les.buyNow")} <span aria-hidden="true">→</span>
          </button>
        )}

        <div className="les-btnrow">
          {(rails.whatsapp || rails.hitpay || rails.duitnow) && (
            <button type="button" className="les-addcart" onClick={add}>
              {added ? t("les.addedToCart") : t("les.addToCart")}
            </button>
          )}
          {rails.whatsapp && (
            <a className="les-wa" href={lesWhatsAppLinkWithNumber(whatsappNumber, orderLines)} target="_blank" rel="noreferrer" onClick={() => track("store_whatsapp_click", { store_slug: LES_STORE_SLUG, product: product.slug })}>
              {t("les.cart.checkoutWhatsApp")}
            </a>
          )}
        </div>

        {added && <p className="les-toast" role="status">{t("les.addedToCart")}</p>}

        <div className="les-concierge">
          <p className="les-concierge-title">{t("les.pdp.conciergeTitle")}</p>
          <p className="les-concierge-body">{t("les.pdp.conciergeBody")}</p>
          <a className="les-wa" href={lesWhatsAppLinkWithNumber(whatsappNumber, [t("les.pdp.conciergeBody"), product.title])} target="_blank" rel="noreferrer" onClick={() => track("store_whatsapp_click", { store_slug: LES_STORE_SLUG, product: "concierge" })}>
            {t("les.concierge")}
          </a>
        </div>

        <div className="les-trust">
          <p className="les-trust-title">{t("les.pdp.trustTitle")}</p>
          <ul>
            <li>{t("les.pdp.trustShowroom")}</li>
            <li>{t("les.pdp.trustPackaging")}</li>
            <li>{t("les.pdp.trustDelivery")}</li>
          </ul>
        </div>

        <Link to="/littleegyptshop" className="les-details">{t("les.backToShop")}</Link>
      </section>

      {lightbox && gallery.length > 0 && (
        <div className="les-lightbox" role="dialog" aria-modal="true" aria-label={product.title} onClick={() => setLightbox(false)}>
          <img src={gallery[Math.min(imgIndex, gallery.length - 1)]} alt={product.title} />
          <button type="button" className="les-lightbox-close" aria-label={t("les.common.close")} onClick={() => setLightbox(false)}>×</button>
        </div>
      )}

      <LesCartDrawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setCartCount(lesCartCount(readLesCart()));
        }}
        whatsappNumber={whatsappNumber}
        products={catalog}
      />

      <LesFooter />
    </div>
  );
}
