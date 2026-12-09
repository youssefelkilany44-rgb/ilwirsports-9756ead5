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
  type LesCustomSize,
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

const FINISH_SWATCH: Record<string, string> = {
  gold: "#d79c46",
  rose_gold: "#e7b2a4",
  silver: "#c9ccd3",
};

function productImages(p: LesProduct): string[] {
  const meta = lesMeta(p);
  const imgs = Array.isArray(meta.images) ? meta.images.filter((u): u is string => typeof u === "string") : [];
  if (imgs.length > 0) return imgs;
  return p.thumb_url ? [p.thumb_url] : [];
}

function RailBadges({ product }: { product: LesProduct }) {
  const { t } = useI18n();
  const rails = lesRails(product);
  if (rails.hitpay || rails.duitnow) {
    return (
      <p className="les-payline">
        {rails.hitpay ? t("les.payLine") : "DuitNow QR"}
        <span className="les-paybadges" aria-hidden="true">
          {rails.hitpay && (
            <>
              <svg viewBox="0 0 36 22" width="40" height="24"><rect width="36" height="22" rx="4" fill="#1a1f71"/><text x="18" y="15" textAnchor="middle" fontSize="9" fontStyle="italic" fontWeight="700" fill="#fff" fontFamily="Arial, sans-serif">VISA</text></svg>
              <svg viewBox="0 0 36 22" width="40" height="24"><rect width="36" height="22" rx="4" fill="#f4f4f4"/><circle cx="15" cy="11" r="7" fill="#eb001b"/><circle cx="21" cy="11" r="7" fill="#f79e1b" fillOpacity="0.85"/></svg>
            </>
          )}
          <svg viewBox="0 0 36 22" width="40" height="24"><rect width="36" height="22" rx="4" fill="#ec008c"/><text x="18" y="14" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#fff" fontFamily="Arial, sans-serif">DuitNow</text></svg>
        </span>
      </p>
    );
  }
  // WhatsApp-only products already show a WhatsApp CTA on the card; no
  // duplicate plain-text rail link (design-prototype correction).
  return null;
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
  const [finish, setFinish] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [custom, setCustom] = useState<LesCustomSize>({ width: "", height: "", unit: "cm", note: "" });
  const [justAdded, setJustAdded] = useState(false);
  const carouselRef = useRef<HTMLDivElement | null>(null);

  const finishes = lesFinishOptions(p);
  const sizes = lesSizeOptions(p);
  const rails = lesRails(p);
  const variant = lesVariantFor(p, finish, size);
  const unitPrice = lesEffectiveUnitPrice(p, variant);
  const customActive = size === "custom";
  const finishImages = lesMeta(p).finish_images ?? {};
  const activeImage = (finish && finishImages[finish]) || images[Math.min(imgIndex, images.length - 1)];
  const scrollToSlide = (i: number) => {
    const el = carouselRef.current;
    if (!el) return;
    const next = (i + images.length) % images.length;
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
  };

  const add = () => {
    addToLesCart({
      slug: p.slug,
      title: p.title,
      finish,
      size,
      qty: 1,
      product_id: p.id,
      variant_id: variant?.id ?? null,
      unit_price_cents: unitPrice,
      currency: p.currency,
      thumb_url: p.thumb_url,
      custom: customActive ? custom : null,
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
        {finish && finishImages[finish] ? (
          <img src={finishImages[finish]} alt={p.title} loading="lazy" decoding="async" className="les-card-img" />
        ) : images.length > 0 ? (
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

      <Link to="/littleegyptshop/product/$slug" params={{ slug: p.slug }} className="les-viewdetails">
        {t("les.viewDetails")} <span aria-hidden="true">→</span>
      </Link>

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

        {finishes.length > 0 && (
          <div className="les-optrow" role="group" aria-label={t("les.finishLabel")}>
            <span className="les-optlabel">{t("les.filter.finish")}:</span>
            {finishes.map((f) => (
              <button
                key={f}
                type="button"
                className={finish === f ? "les-swatch on" : "les-swatch"}
                style={{ background: FINISH_SWATCH[f] ?? "#ccc" }}
                aria-label={t(`les.finish.${f}`)}
                aria-pressed={finish === f}
                onClick={() => setFinish(finish === f ? null : f)}
              />
            ))}
            <span className="les-optvalue" aria-live="polite">{finish ? t(`les.finish.${finish}`) : ""}</span>
          </div>
        )}

        {sizes.length > 0 && (
          <div className="les-optrow" role="group" aria-label={t("les.sizeLabel")}>
            <span className="les-optlabel">{t("les.filter.size")}:</span>
            {sizes.map((s) => (
              <button
                key={s}
                type="button"
                className={size === s ? "les-sizechip on" : "les-sizechip"}
                aria-pressed={size === s}
                onClick={() => setSize(size === s ? null : s)}
              >
                {t(`les.size.${s}`)}
              </button>
            ))}
          </div>
        )}

        {customActive && (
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

        {(rails.hitpay || rails.duitnow) && lesHasPrice(p) && (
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
              {justAdded ? t("les.addedToCart") : t("les.addToCart")}
            </button>
          )}
          {rails.whatsapp && (
            <a
              className="les-wa"
              href={lesWhatsAppLinkWithNumber(whatsappNumber, [
                t("les.orderGreeting"),
                `${p.title}${finish ? ` - ${t(`les.finish.${finish}`)}` : ""}${size ? ` - ${t(`les.size.${size}`)}` : ""}`,
              ])}
              target="_blank"
              rel="noreferrer"
              onClick={() => track("store_whatsapp_click", { store_slug: LES_STORE_SLUG, product: p.slug })}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor">
                <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5.1-1.3A10 10 0 1 0 12 2Zm5.4 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.5.5c-.2.2-.3.4-.1.7.2.3.9 1.5 2 2.4 1.4 1.2 2.5 1.6 2.9 1.7.3.2.5.1.7-.1l1-1.1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.6.4 0 .1 0 .7-.2 1.3Z" />
              </svg>
              {t("les.whatsapp")}
            </a>
          )}
        </div>

        <RailBadges product={p} />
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

