// LES product detail: breadcrumb + back, gallery + lightbox, finish/size/
// custom dimensions, live delivery quote, per-rail CTAs, WhatsApp concierge
// box and trust panel.
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { lesSandBurst } from "./LesSand";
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
import { addToLesCart, lesCartCount, readLesCart, readLesCountry, writeLesCountry, type LesCustomSize } from "@/lib/les/cart";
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
  const [country, setCountry] = useState(() => readLesCountry());
  const [added, setAdded] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cartCount, setCartCount] = useState(() => lesCartCount(readLesCart()));

  const carouselRef = useRef<HTMLDivElement | null>(null);
  const btnrowRef = useRef<HTMLDivElement | null>(null);
  const [showStickyCart, setShowStickyCart] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const meta = product ? lesMeta(product) : ({} as ReturnType<typeof lesMeta>);
  const images = (Array.isArray(meta.images) ? meta.images.filter((u): u is string => typeof u === "string") : []);
  const gallery = images.length > 0 ? images : product && product.thumb_url ? [product.thumb_url] : [];
  const scrollToSlide = (i: number) => {
    const el = carouselRef.current;
    if (!el) return;
    const next = Math.max(0, Math.min(gallery.length - 1, i));
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
  };
  const stepLightbox = (d: number) => {
    setImgIndex((i) => (i + d + gallery.length) % gallery.length);
  };

  useEffect(() => {
    const el = btnrowRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(([entry]) => setShowStickyCart(!entry.isIntersecting && entry.boundingClientRect.top < 0), { threshold: 0 });
    obs.observe(el);
    return () => obs.disconnect();
  }, [product?.id]);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightbox(false);
      if (e.key === "ArrowLeft") stepLightbox(-1);
      if (e.key === "ArrowRight") stepLightbox(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox, gallery.length]);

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

  // A made-to-order piece cannot be ordered without both dimensions: an empty
  // pair used to reach the order as "custom / cm" with no measurements at all.
  const customIncomplete = size === "custom" && (!custom.width.trim() || !custom.height.trim());

  const orderLines = [
    t("les.orderGreeting"),
    `${product.title}${finish ? ` - ${t(`les.finish.${finish}`)}` : ""}${size ? ` - ${t(`les.size.${size}`)}` : ""}${customText}${lesHasPrice(product) ? ` - ${formatLesPrice(unitPrice, product.currency)}` : ""}`,
    `https://ilwirsports.app/littleegyptshop/product/${product.slug}`,
  ];

  const add = (ev?: { currentTarget?: EventTarget | null }) => {
    if (customIncomplete) return;
    lesSandBurst((ev?.currentTarget as Element) ?? null);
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
          <div className="les-gallery les-gallery-desktop">
            <button type="button" className="les-gallery-main" onClick={() => setLightbox(true)} aria-label={t("les.viewDetails")}>
              <img src={gallery[Math.min(imgIndex, gallery.length - 1)]} alt={product.title} className="les-pdp-img" width={900} height={1125} fetchPriority="high" decoding="async" />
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

        {gallery.length > 0 && (
          <div className="les-gallery-mobile">
            <div
              ref={carouselRef}
              className="les-carousel les-pdp-carousel"
              role="group"
              aria-roledescription="carousel"
              aria-label={product.title}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") { e.preventDefault(); scrollToSlide(imgIndex - 1); }
                if (e.key === "ArrowRight") { e.preventDefault(); scrollToSlide(imgIndex + 1); }
              }}
              onScroll={(e) => {
                const el = e.currentTarget;
                const i = Math.round(el.scrollLeft / el.clientWidth);
                if (i !== imgIndex) setImgIndex(i);
              }}
            >
              {gallery.map((src, i) => (
                <button
                  key={src}
                  type="button"
                  className="les-carousel-slide les-pdp-slide"
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`Image ${i + 1} of ${gallery.length}`}
                  onClick={() => setLightbox(true)}
                >
                  <img
                    src={src}
                    alt={i === 0 ? product.title : ""}
                    className="les-pdp-img"
                    width={900}
                    height={1125}
                    loading={i === 0 ? "eager" : "lazy"}
                    fetchPriority={i === 0 ? "high" : "auto"}
                    decoding="async"
                    draggable={false}
                  />
                </button>
              ))}
            </div>
            {gallery.length > 1 && (
              <div className="les-pdp-carousel-meta">
                <div className="les-carousel-dots" aria-hidden="true">
                  {gallery.map((src, i) => (
                    <button
                      key={src}
                      type="button"
                      tabIndex={-1}
                      className={i === imgIndex ? "les-carousel-dot on" : "les-carousel-dot"}
                      onClick={() => scrollToSlide(i)}
                    />
                  ))}
                </div>
                <span className="les-carousel-counter">{imgIndex + 1} / {gallery.length}</span>
              </div>
            )}
          </div>
        )}

        <div className="les-buyblock">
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
            {customIncomplete && (
              <p className="les-error" role="alert">
                Enter {t("les.custom.width")} and {t("les.custom.height")} to continue.
              </p>
            )}
            <label className="les-custom-note">
              <span>{t("les.custom.note")}</span>
              <input value={custom.note} placeholder={t("les.custom.noteHint")} onChange={(e) => setCustom({ ...custom, note: e.target.value })} />
            </label>
          </div>
        )}

        {shippingRates.length > 0 && (
          <div className="les-shipping">
            <label className="les-filter-label" htmlFor="les-country">{t("les.pdp.country")}</label>
            <select id="les-country" value={country} onChange={(e) => { setCountry(e.target.value); writeLesCountry(e.target.value); }} className="les-select">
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
            disabled={customIncomplete}
            onClick={() => {
              if (customIncomplete) return;
              add();
              navigate({ to: "/littleegyptshop/checkout" });
            }}
          >
            {t("les.buyNow")} <span aria-hidden="true">→</span>
          </button>
        )}

        <div className="les-btnrow" ref={btnrowRef}>
          {(rails.whatsapp || rails.hitpay || rails.duitnow) && (
            <button type="button" className="les-addcart" disabled={customIncomplete} onClick={(e) => add(e)}>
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

        {showStickyCart && lesHasPrice(product) && (
          <div className="les-stickybar" role="region" aria-label={t("les.addToCart")}>
            <span className="les-stickybar-price">{formatLesPrice(unitPrice, product.currency)}</span>
            <button type="button" className="les-addcart" disabled={customIncomplete} onClick={(e) => add(e)}>
              {added ? t("les.addedToCart") : t("les.addToCart")}
            </button>
          </div>
        )}

        <div className="les-trust">
          <p className="les-trust-title">{t("les.pdp.trustTitle")}</p>
          <ul>
            <li>{t("les.pdp.trustShowroom")}</li>
            <li>{t("les.pdp.trustPackaging")}</li>
            <li>{t("les.pdp.trustDelivery")}</li>
          </ul>
        </div>
        </div>

        <Link to="/littleegyptshop" className="les-details">{t("les.backToShop")}</Link>
      </section>

      {lightbox && gallery.length > 0 && (
        <div
          className="les-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={product.title}
          onClick={() => setLightbox(false)}
          onTouchStart={(e) => { touchStartX.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            if (touchStartX.current == null) return;
            const dx = e.changedTouches[0].clientX - touchStartX.current;
            touchStartX.current = null;
            if (Math.abs(dx) > 40) stepLightbox(dx < 0 ? 1 : -1);
          }}
        >
          <img src={gallery[Math.min(imgIndex, gallery.length - 1)]} alt={product.title} onClick={(e) => e.stopPropagation()} />
          {gallery.length > 1 && (
            <>
              <button type="button" className="les-imgnav les-imgnav-prev les-lightbox-nav" aria-label="Previous image" onClick={(e) => { e.stopPropagation(); stepLightbox(-1); }}>‹</button>
              <button type="button" className="les-imgnav les-imgnav-next les-lightbox-nav" aria-label="Next image" onClick={(e) => { e.stopPropagation(); stepLightbox(1); }}>›</button>
            </>
          )}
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
