// LES storefront: pixel-faithful to the owner's approved mockups (Dec 9):
// navy page, brand header (logo + wordmark + search + cart badge), category
// chips, and a stacked feed of white cards. Each card: photo (carousel when
// the product has several images), title, finish swatches, size chips,
// garnet BUY NOW, ADD TO CART + WHATSAPP, and the "Card • DuitNow QR" line.
// Prices and ratings stay hidden until real data exists (LES truth rules).
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import {
  fetchLesProducts,
  lesFinishOptions,
  lesHasPrice,
  lesSizeOptions,
  lesWhatsAppLink,
  LES_PREVIEW_PRODUCTS,
  type LesProduct,
} from "@/lib/les/catalog";
import { addToLesCart, lesCartCount, readLesCart } from "@/lib/les/cart";
import { LesLogo } from "@/components/les/LesLogo";

function formatPrice(cents: number, currency: string): string {
  return `${currency} ${(cents / 100).toFixed(2)}`;
}

const FINISH_SWATCH: Record<string, string> = {
  gold: "#d79c46",
  rose_gold: "#e7b2a4",
  silver: "#c9ccd3",
};

function productImages(p: LesProduct): string[] {
  const meta = p.metadata?.les as Record<string, unknown> | undefined;
  const imgs = meta && Array.isArray(meta.images) ? (meta.images as unknown[]).filter((u): u is string => typeof u === "string") : [];
  if (imgs.length > 0) return imgs;
  return p.thumb_url ? [p.thumb_url] : [];
}

function LesCard({
  product: p,
  onAdded,
}: {
  product: LesProduct;
  onAdded: () => void;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const images = productImages(p);
  const [imgIndex, setImgIndex] = useState(0);
  const [finish, setFinish] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState(false);

  const finishes = lesFinishOptions(p);
  const sizes = lesSizeOptions(p);

  const add = () => {
    addToLesCart({ slug: p.slug, title: p.title, finish, size, qty: 1 });
    onAdded();
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1500);
  };

  return (
    <article className="les-card">
      <div className="les-card-imgwrap">
        <Link to="/littleegyptshop/product/$slug" params={{ slug: p.slug }} aria-label={p.title}>
          {images.length > 0 ? (
            <img src={images[Math.min(imgIndex, images.length - 1)]} alt={p.title} loading="lazy" className="les-card-img" />
          ) : (
            <div className="les-card-img les-card-noimg" />
          )}
        </Link>
        {images.length > 1 && (
          <>
            <button
              type="button"
              className="les-imgnav les-imgnav-prev"
              aria-label="Previous image"
              onClick={() => setImgIndex((i) => (i - 1 + images.length) % images.length)}
            >
              ‹
            </button>
            <button
              type="button"
              className="les-imgnav les-imgnav-next"
              aria-label="Next image"
              onClick={() => setImgIndex((i) => (i + 1) % images.length)}
            >
              ›
            </button>
          </>
        )}
      </div>

      <div className="les-card-body">
        <h2 className="les-card-title">
          <Link to="/littleegyptshop/product/$slug" params={{ slug: p.slug }} className="les-card-titlelink">
            {p.title}
          </Link>
        </h2>

        {lesHasPrice(p) ? (
          <p className="les-price">{formatPrice(p.price_cents, p.currency)}</p>
        ) : (
          <a className="les-price-ask" href={lesWhatsAppLink([t("les.orderGreeting"), p.title])} target="_blank" rel="noreferrer">
            {t("les.priceOnRequest")}
          </a>
        )}

        <div className="les-optrow">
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
        </div>

        <div className="les-optrow">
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

        <button
          type="button"
          className="les-buynow"
          onClick={() => {
            add();
            navigate({ to: "/littleegyptshop/cart" });
          }}
        >
          {t("les.buyNow")} <span aria-hidden="true">→</span>
        </button>

        <div className="les-btnrow">
          <button type="button" className="les-addcart" onClick={add}>
            {justAdded ? t("les.addedToCart") : t("les.addToCart")}
          </button>
          <a className="les-wa" href={lesWhatsAppLink([t("les.orderGreeting"), p.title])} target="_blank" rel="noreferrer">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor">
              <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5.1-1.3A10 10 0 1 0 12 2Zm5.4 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.5.5c-.2.2-.3.4-.1.7.2.3.9 1.5 2 2.4 1.4 1.2 2.5 1.6 2.9 1.7.3.2.5.1.7-.1l1-1.1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.6.4 0 .1 0 .7-.2 1.3Z" />
            </svg>
            {t("les.whatsapp")}
          </a>
        </div>

        <p className="les-payline">
          {t("les.payLine")}
          <span className="les-paybadges" aria-hidden="true">
            <svg viewBox="0 0 36 22" width="30" height="18"><rect width="36" height="22" rx="4" fill="#1a1f71"/><text x="18" y="15" textAnchor="middle" fontSize="9" fontStyle="italic" fontWeight="700" fill="#fff" fontFamily="Arial, sans-serif">VISA</text></svg>
            <svg viewBox="0 0 36 22" width="30" height="18"><rect width="36" height="22" rx="4" fill="#f4f4f4"/><circle cx="15" cy="11" r="7" fill="#eb001b"/><circle cx="21" cy="11" r="7" fill="#f79e1b" fillOpacity="0.85"/></svg>
            <svg viewBox="0 0 36 22" width="30" height="18"><rect width="36" height="22" rx="4" fill="#ec008c"/><text x="18" y="14" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#fff" fontFamily="Arial, sans-serif">DuitNow</text></svg>
          </span>
        </p>
      </div>
    </article>
  );
}

export function LesStorefront({ preview }: { preview: boolean }) {
  const { t } = useI18n();
  const live = useQuery({ queryKey: ["les-products"], queryFn: fetchLesProducts, staleTime: 60_000 });
  const liveProducts = live.data ?? null;
  const products: LesProduct[] =
    liveProducts && liveProducts.length > 0 ? liveProducts : preview ? LES_PREVIEW_PRODUCTS : [];
  const isPreview = products.length > 0 && products[0].id.startsWith("preview-");

  const [category, setCategory] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cartCount, setCartCount] = useState(() => lesCartCount(readLesCart()));

  const finishes = useMemo(
    () => Array.from(new Set(products.flatMap((p) => lesFinishOptions(p)))),
    [products],
  );
  const visible = products.filter(
    (p) =>
      (!category || lesFinishOptions(p).includes(category)) &&
      (query.trim() === "" || p.title.toLowerCase().includes(query.trim().toLowerCase())),
  );

  return (
    <div className="les">
      <header className="les-header">
        <LesLogo className="les-logo" />
        <div className="les-wordmark">
          <p className="les-eyebrow">{t("les.eyebrow")}</p>
          <p className="les-tagline">{t("les.tagline")}</p>
        </div>
        <div className="les-headericons">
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
          <Link to="/littleegyptshop/cart" className="les-iconbtn les-carticon" aria-label={t("les.cart")}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="9" cy="20" r="1.5" />
              <circle cx="17" cy="20" r="1.5" />
              <path d="M3 3h2l2.4 12.4a1 1 0 0 0 1 .6h8.9a1 1 0 0 0 1-.8L20 8H6" />
            </svg>
            {cartCount > 0 && <span className="les-cartbadge">{cartCount}</span>}
          </Link>
        </div>
      </header>

      {searchOpen && (
        <div className="les-searchrow">
          <input
            className="les-searchinput"
            type="search"
            autoFocus
            value={query}
            placeholder={t("les.search")}
            aria-label={t("les.search")}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}

      {products.length > 0 && (
        <nav className="les-chips" aria-label={t("les.filter.finish")}>
          <button type="button" className={category === null ? "les-chip on" : "les-chip"} onClick={() => setCategory(null)}>
            {t("les.filter.all")}
          </button>
          {finishes.map((f) => (
            <button key={f} type="button" className={category === f ? "les-chip on" : "les-chip"} onClick={() => setCategory(category === f ? null : f)}>
              {t(`les.finish.${f}`)}
            </button>
          ))}
        </nav>
      )}

      {isPreview && (
        <p className="les-preview-note">
          <span className="les-preview-badge">{t("les.previewBadge")}</span> {t("les.previewNote")}
        </p>
      )}

      {products.length === 0 && !live.isLoading && (
        <section className="les-empty">
          <h2>{t("les.comingSoon")}</h2>
          <p>{t("les.comingSoonHint")}</p>
          <a className="les-cta" href={lesWhatsAppLink([t("les.orderGreeting")])} target="_blank" rel="noreferrer">
            {t("les.cart.checkoutWhatsApp")}
          </a>
        </section>
      )}

      {visible.length > 0 && (
        <section className="les-feed">
          {visible.map((p) => (
            <LesCard key={p.id} product={p} onAdded={() => setCartCount(lesCartCount(readLesCart()))} />
          ))}
        </section>
      )}
    </div>
  );
}
