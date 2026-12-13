// LES storefront: pixel-faithful to the owner's approved mockups (Dec 9):
// navy page, brand header (logo + search + WhatsApp concierge + orders +
// cart badge), dynamic filter pills from live products, and a stacked feed
// of gold-framed cards with finish swatches, size chips + custom WxH, and
// per-rail CTAs. Prices and ratings stay hidden until real data exists
// (LES truth rules).
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { LesSand, LesDunes, lesSandBurst } from "./LesSand";
import {
  fetchLesProducts,
  fetchLesShippingRates,
  lesCategory,
  lesEffectiveUnitPrice,
  lesFinishOptions,
  lesHasPrice,
  lesMeta,
  lesRails,
  lesSizeOptions,
  lesVariantFor,
  lesWhatsAppLink,
  LES_PREVIEW_PRODUCTS,
  LES_STORE_SLUG,
  type LesProduct,
} from "@/lib/les/catalog";
import {
  addToLesCart,
  lesCartCount,
  readLesCart,
  type LesCartLine,
} from "@/lib/les/cart";
import { fetchLesStoreSettings, lesSettingsWhatsAppNumber, lesWhatsAppLinkWithNumber } from "@/lib/les/settings";
import { readLesGuestOrders } from "@/lib/les/orders";
import { useLesRealtime } from "@/lib/les/use-les-realtime";
import { LesLogo } from "@/components/les/LesLogo";
import { LesCartDrawer } from "@/components/les/LesCartDrawer";
import { LesFooter } from "@/components/les/LesFooter";
import { LesLangSelect, LesLangStrip, LesLangSuggest } from "@/components/les/LesLangSelect";

export function formatLesPrice(cents: number, currency: string): string {
  return `${currency} ${(cents / 100).toFixed(2)}`;
}


function productImages(p: LesProduct): string[] {
  const meta = lesMeta(p);
  const imgs = Array.isArray(meta.images) ? meta.images.filter((u): u is string => typeof u === "string") : [];
  if (imgs.length > 0) return imgs;
  return p.thumb_url ? [p.thumb_url] : [];
}


function LesCard({
  product: p,
  whatsappNumber,
  onAdded,
  priority = false,
}: {
  product: LesProduct;
  whatsappNumber: string;
  onAdded: () => void;
  priority?: boolean;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const images = productImages(p);
  const [imgIndex, setImgIndex] = useState(0);
  const [justAdded, setJustAdded] = useState(false);
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const swipeStart = useRef<number | null>(null);

  const finishes = lesFinishOptions(p);
  const sizes = lesSizeOptions(p);
  const rails = lesRails(p);
  const hasOptions = finishes.length > 0 || sizes.length > 0;
  const unitPrice = lesEffectiveUnitPrice(p, lesVariantFor(p, null, null));
  const goPdp = () => navigate({ to: "/littleegyptshop/product/$slug", params: { slug: p.slug } });
  const scrollToSlide = (i: number) => {
    const el = carouselRef.current;
    if (!el) return;
    const next = (i + images.length) % images.length;
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
  };

  const waLines = [
    t("les.orderGreeting"),
    // The card message names only what the buyer actually chose: the title and the price.
    // Finish and size stay on the product page, where the made-to-order flow collects them.
    `${p.title}${lesHasPrice(p) ? ` - ${formatLesPrice(unitPrice, p.currency)}` : ""}`,
    `https://ilwirsports.app/littleegyptshop/product/${p.slug}`,
  ];

  const add = (ev?: { currentTarget?: EventTarget | null }) => {
    lesSandBurst((ev?.currentTarget as Element) ?? null);
    addToLesCart({
      slug: p.slug,
      title: p.title,
      finish: null,
      size: null,
      qty: 1,
      product_id: p.id,
      variant_id: null,
      unit_price_cents: unitPrice,
      currency: p.currency,
      thumb_url: p.thumb_url,
      custom: null,
      rails,
    });
    track("cart_add", { store_slug: LES_STORE_SLUG, product: p.slug });
    onAdded();
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1500);
  };

  return (
    <article className="les-card">
      <div className="les-card-imgwrap">
        {images.length > 0 ? (
          <>
            <div
              ref={carouselRef}
              className="les-carousel"
              role="group"
              aria-roledescription="carousel"
              aria-label={p.title}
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
              onPointerDown={(e) => { swipeStart.current = e.currentTarget.scrollLeft; }}
            >
              {images.map((src, i) => (
                <div className="les-carousel-slide" key={src} role="group" aria-roledescription="slide" aria-label={`Image ${i + 1} of ${images.length}`}>
                  <img
                    src={src}
                    alt={i === 0 ? p.title : ""}
                    className="les-card-img"
                    width={800}
                    height={1000}
                    loading={priority && i === 0 ? "eager" : "lazy"}
                    fetchPriority={priority && i === 0 ? "high" : "auto"}
                    decoding="async"
                    draggable={false}
                    onClick={() => {
                      const el = carouselRef.current;
                      if (el && swipeStart.current != null && Math.abs(el.scrollLeft - swipeStart.current) > 6) return;
                      goPdp();
                    }}
                  />
                </div>
              ))}
            </div>
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  className="les-imgnav les-imgnav-prev"
                  aria-label="Previous image"
                  onClick={() => scrollToSlide(imgIndex - 1)}
                >
                  ‹
                </button>
                <button
                  type="button"
                  className="les-imgnav les-imgnav-next"
                  aria-label="Next image"
                  onClick={() => scrollToSlide(imgIndex + 1)}
                >
                  ›
                </button>
                <div className="les-carousel-dots" aria-hidden="true">
                  {images.map((src, i) => (
                    <button
                      key={src}
                      type="button"
                      tabIndex={-1}
                      className={i === imgIndex ? "les-carousel-dot on" : "les-carousel-dot"}
                      onClick={() => scrollToSlide(i)}
                    />
                  ))}
                </div>
              </>
            )}
          </>
        ) : (
          <div className="les-card-img les-card-noimg" />
        )}
      </div>

      <div className="les-card-body">
        <h2 className="les-card-title">
          <Link to="/littleegyptshop/product/$slug" params={{ slug: p.slug }} className="les-card-titlelink">
            {p.title}
          </Link>
        </h2>

        {p.description && <p className="les-card-sub">{p.description}</p>}

        {lesHasPrice(p) ? (
          <p className="les-price">{formatLesPrice(unitPrice, p.currency)}</p>
        ) : (
          <a className="les-price-ask" href={lesWhatsAppLinkWithNumber(whatsappNumber, [t("les.orderGreeting"), p.title])} target="_blank" rel="noreferrer">
            {t("les.priceOnRequest")}
          </a>
        )}




        {(rails.hitpay || rails.duitnow) && lesHasPrice(p) && (
          <button
            type="button"
            className="les-buynow"
            onClick={() => {
              if (hasOptions) { goPdp(); return; }
              add();
              navigate({ to: "/littleegyptshop/checkout" });
            }}
          >
            {t("les.buyNow")} <span aria-hidden="true">→</span>
          </button>
        )}

        <div className="les-btnrow">
          {(rails.whatsapp || rails.hitpay || rails.duitnow) && (
            <button type="button" className="les-addcart" onClick={(e) => { if (hasOptions) { goPdp(); return; } add(e); }}>
              {justAdded ? t("les.addedToCart") : t("les.addToCart")}
            </button>
          )}
        </div>

        <a
          className="les-wa les-card-wa"
          href={lesWhatsAppLinkWithNumber(whatsappNumber, waLines)}
          target="_blank"
          rel="noreferrer"
          onClick={() => track("store_whatsapp_click", { store_slug: LES_STORE_SLUG, product: p.slug })}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
          {t("les.cart.checkoutWhatsApp")}
        </a>

      </div>
    </article>
  );
}

export function LesStorefront({ preview }: { preview: boolean }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const live = useQuery({ queryKey: ["les-products"], queryFn: fetchLesProducts, staleTime: 10_000, refetchOnWindowFocus: true });
  const settings = useQuery({ queryKey: ["les-settings"], queryFn: fetchLesStoreSettings, staleTime: 60_000 });
  const whatsappNumber = lesSettingsWhatsAppNumber(settings.data);
  const liveProducts = live.data ?? null;
  const products: LesProduct[] =
    liveProducts && liveProducts.length > 0 ? liveProducts : preview ? LES_PREVIEW_PRODUCTS : [];
  const isPreview = products.length > 0 && products[0].id.startsWith("preview-");

  const [category, setCategory] = useState<string | null>(null);
  const [finishFilter, setFinishFilter] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cartCount, setCartCount] = useState(() => lesCartCount(readLesCart()));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [ordersCount, setOrdersCount] = useState(() => readLesGuestOrders().length);

  useEffect(() => {
    track("store_view", { store_slug: LES_STORE_SLUG, mode: "live" });
  }, []);

  useLesRealtime(liveProducts, () => {
    setCartCount(lesCartCount(readLesCart()));
    qc.invalidateQueries({ queryKey: ["les-products"] });
  });

  const finishes = useMemo(
    () => Array.from(new Set(products.flatMap((p) => lesFinishOptions(p)))),
    [products],
  );
  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => lesCategory(p)).filter((c): c is string => !!c))),
    [products],
  );

  // Auto-reset filters when the live catalogue no longer matches them.
  useEffect(() => {
    if (finishFilter && !finishes.includes(finishFilter)) setFinishFilter(null);
    if (category && !categories.includes(category)) setCategory(null);
  }, [finishes, categories, finishFilter, category]);

  const visible = products.filter(
    (p) =>
      (!finishFilter || lesFinishOptions(p).includes(finishFilter)) &&
      (!category || lesCategory(p) === category) &&
      (query.trim() === "" || p.title.toLowerCase().includes(query.trim().toLowerCase())),
  );

  return (
    <div className="les">
      <header className="les-header">
        <Link to="/littleegyptshop" aria-label={t("les.eyebrow")}>
          <LesLogo className="les-logo" />
        </Link>
        <div className="les-wordmark">
          <p className="les-eyebrow">{t("les.eyebrow")}</p>
          <p className="les-tagline">{t("les.tagline")}</p>
        </div>
        <div className="les-headericons">
          <LesLangSelect />
          <button
            type="button"
            className="les-iconbtn"
            aria-label={t("les.search")}
            aria-expanded={searchOpen}
            onClick={() => setSearchOpen((v) => !v)}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.8-3.8" />
            </svg>
          </button>
          <a
            className="les-hdr-chat"
            href={lesWhatsAppLinkWithNumber(whatsappNumber, [t("les.pdp.conciergeBody")])}
            target="_blank"
            rel="noreferrer"
            aria-label={t("les.concierge")}
            onClick={() => track("store_whatsapp_click", { store_slug: LES_STORE_SLUG, product: "concierge" })}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
              <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5.1-1.3A10 10 0 1 0 12 2Zm5.4 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.5.5c-.2.2-.3.4-.1.7.2.3.9 1.5 2 2.4 1.4 1.2 2.5 1.6 2.9 1.7.3.2.5.1.7-.1l1-1.1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.6.4 0 .1 0 .7-.2 1.3Z" />
            </svg>
            <span className="les-concierge-label">{t("les.concierge")}</span>
          </a>
          <Link to="/littleegyptshop/orders" className="les-iconbtn les-orderslink" aria-label={t("les.orders")}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 2h12v20l-3-2-3 2-3-2-3 2z" />
              <path d="M9 7h6M9 11h6" />
            </svg>
            {ordersCount > 0 && <span className="les-cartbadge les-ordersbadge">{ordersCount}</span>}
          </Link>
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

      <section className="les-hero" aria-label={t("les.eyebrow")}>
        <LesSand height={280} />
        <LesDunes />
        <h1 className="les-hero-title">{t("les.eyebrow")}</h1>
        <p className="les-hero-sub">{t("les.tagline")}</p>
      </section>

      <LesLangStrip />
      <LesLangSuggest />

      {searchOpen && (
        <div className="les-searchrow">
          <input
            className="les-searchinput"
            type="search"
            autoFocus
            value={query}
            placeholder={t("les.searchPlaceholder")}
            aria-label={t("les.search")}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}

      {products.length > 0 && (
        <>
          <nav className="les-chips" aria-label={t("les.filter.finish")}>
            <button type="button" className={finishFilter === null ? "les-chip on" : "les-chip"} onClick={() => setFinishFilter(null)}>
              {t("les.filter.all")}
            </button>
            {finishes.map((f) => (
              <button key={f} type="button" className={finishFilter === f ? "les-chip on" : "les-chip"} onClick={() => setFinishFilter(finishFilter === f ? null : f)}>
                {t(`les.finish.${f}`)}
              </button>
            ))}
          </nav>
          {categories.length >= 2 && (
            <nav className="les-chips" aria-label={t("les.filter.category")}>
              <button type="button" className={category === null ? "les-chip on" : "les-chip"} onClick={() => setCategory(null)}>
                {t("les.filter.all")}
              </button>
              {categories.map((c) => (
                <button key={c} type="button" className={category === c ? "les-chip on" : "les-chip"} onClick={() => setCategory(category === c ? null : c)}>
                  {c}
                </button>
              ))}
            </nav>
          )}
        </>
      )}

      {isPreview && (
        <p className="les-preview-note">
          <span className="les-preview-badge">{t("les.previewBadge")}</span> {t("les.previewNote")}
        </p>
      )}

      {products.length === 0 && live.isLoading && (
        <section className="les-feed" id="les-main" aria-busy="true" aria-label={t("les.orders.loading")}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="les-skel-card">
              <div className="les-skel-img" />
              <div className="les-skel-line" />
              <div className="les-skel-line short" />
            </div>
          ))}
        </section>
      )}

      {products.length === 0 && !live.isLoading && (
        <section className="les-empty" id="les-main">
          <h2>{t("les.comingSoon")}</h2>
          <p>{t("les.comingSoonHint")}</p>
          <a className="les-cta" href={lesWhatsAppLink([t("les.orderGreeting")])} target="_blank" rel="noreferrer">
            {t("les.cart.checkoutWhatsApp")}
          </a>
        </section>
      )}

      {visible.length > 0 && (
        <section className="les-feed" id="les-main">
          {visible.map((p, idx) => (
            <LesCard
              key={p.id}
              product={p}
              priority={idx === 0}
              whatsappNumber={whatsappNumber}
              onAdded={() => {
                setCartCount(lesCartCount(readLesCart()));
                setDrawerOpen(true);
              }}
            />
          ))}
        </section>
      )}

      <LesCartDrawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setCartCount(lesCartCount(readLesCart()));
          setOrdersCount(readLesGuestOrders().length);
        }}
        whatsappNumber={whatsappNumber}
        products={products}
      />

      <section className="les-truststrip" aria-label={t("les.pdp.trustTitle")}>
        <p>{t("les.pdp.trustShowroom")}</p>
        <p>{t("les.pdp.trustPackaging")}</p>
        <p>{t("les.pdp.trustDelivery")}</p>
        <Link to="/littleegyptshop/shipping" className="les-footer-link">{t("les.footer.shipping")}</Link>
      </section>

      <LesFooter />
    </div>
  );
}

