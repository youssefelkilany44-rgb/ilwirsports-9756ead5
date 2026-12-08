// LES storefront: one-column feed, big readable type (older audience),
// navy/gold/garnet palette, WhatsApp-first. Live products come from the
// les_public_products view; with ?preview=1 and an empty live catalogue the
// placeholder set designs render so the design can be reviewed before real
// products and prices exist.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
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

export function LesStorefront({ preview }: { preview: boolean }) {
  const { t } = useI18n();
  const live = useQuery({ queryKey: ["les-products"], queryFn: fetchLesProducts, staleTime: 60_000 });
  const liveProducts = live.data ?? null;
  const products: LesProduct[] =
    liveProducts && liveProducts.length > 0 ? liveProducts : preview ? LES_PREVIEW_PRODUCTS : [];
  const isPreview = products.length > 0 && products[0].id.startsWith("preview-");

  const [finish, setFinish] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [cartCount, setCartCount] = useState(() => lesCartCount(readLesCart()));
  const [justAdded, setJustAdded] = useState<string | null>(null);

  const finishes = useMemo(
    () => Array.from(new Set(products.flatMap((p) => lesFinishOptions(p)))),
    [products],
  );
  const sizes = useMemo(
    () => Array.from(new Set(products.flatMap((p) => lesSizeOptions(p)))),
    [products],
  );
  const visible = products.filter(
    (p) =>
      (!finish || lesFinishOptions(p).includes(finish)) &&
      (!size || lesSizeOptions(p).includes(size)),
  );

  return (
    <div className="les">
      <header className="les-header">
        <LesLogo className="les-logo" />
        <div>
          <p className="les-eyebrow">{t("les.eyebrow")}</p>
          <p className="les-tagline">{t("les.tagline")}</p>
        </div>
        <Link to="/littleegyptshop/cart" className="les-cartlink" aria-label={t("les.cart")}>
          {t("les.cart")}{cartCount > 0 ? ` (${cartCount})` : ""}
        </Link>
      </header>

      <section className="les-hero">
        <h1 className="les-title les-sheen">{t("les.heroTitle")}</h1>
        <p className="les-sub">{t("les.heroSub")}</p>
        {isPreview && (
          <p className="les-preview-note">
            <span className="les-preview-badge">{t("les.previewBadge")}</span> {t("les.previewNote")}
          </p>
        )}
      </section>

      {products.length === 0 && !live.isLoading && (
        <section className="les-empty">
          <h2>{t("les.comingSoon")}</h2>
          <p>{t("les.comingSoonHint")}</p>
          <a className="les-cta" href={lesWhatsAppLink([t("les.orderGreeting")])} target="_blank" rel="noreferrer">
            {t("les.cart.checkoutWhatsApp")}
          </a>
        </section>
      )}

      {products.length > 0 && (
        <>
          <nav className="les-filters" aria-label={t("les.filter.finish")}>
            <span className="les-filter-label">{t("les.filter.finish")}</span>
            <button type="button" className={finish === null ? "les-chip on" : "les-chip"} onClick={() => setFinish(null)}>
              {t("les.filter.all")}
            </button>
            {finishes.map((f) => (
              <button key={f} type="button" className={finish === f ? "les-chip on" : "les-chip"} onClick={() => setFinish(finish === f ? null : f)}>
                {t(`les.finish.${f}`)}
              </button>
            ))}
            <span className="les-filter-label">{t("les.filter.size")}</span>
            <button type="button" className={size === null ? "les-chip on" : "les-chip"} onClick={() => setSize(null)}>
              {t("les.filter.all")}
            </button>
            {sizes.map((s) => (
              <button key={s} type="button" className={size === s ? "les-chip on" : "les-chip"} onClick={() => setSize(size === s ? null : s)}>
                {t(`les.size.${s}`)}
              </button>
            ))}
          </nav>

          <section className="les-feed">
            {visible.map((p) => (
              <article key={p.id} className="les-card">
                <Link to="/littleegyptshop/product/$slug" params={{ slug: p.slug }} className="les-card-imgwrap">
                  {p.thumb_url ? (
                    <img src={p.thumb_url} alt={p.title} loading="lazy" width={1200} height={1200} className="les-card-img" />
                  ) : (
                    <div className="les-card-img les-card-noimg" />
                  )}
                </Link>
                <div className="les-card-body">
                  <h2 className="les-card-title">{p.title}</h2>
                  {lesHasPrice(p) ? (
                    <p className="les-price les-sheen">{formatPrice(p.price_cents, p.currency)}</p>
                  ) : (
                    <a className="les-price-ask" href={lesWhatsAppLink([t("les.orderGreeting"), p.title])} target="_blank" rel="noreferrer">
                      {t("les.priceOnRequest")}
                    </a>
                  )}
                  <div className="les-card-actions">
                    <button
                      type="button"
                      className="les-cta"
                      onClick={() => {
                        addToLesCart({ slug: p.slug, title: p.title, finish, size, qty: 1 });
                        setCartCount(lesCartCount(readLesCart()));
                        setJustAdded(p.id);
                        window.setTimeout(() => setJustAdded(null), 1500);
                      }}
                    >
                      {justAdded === p.id ? t("les.addedToCart") : t("les.addToCart")}
                    </button>
                    <Link to="/littleegyptshop/product/$slug" params={{ slug: p.slug }} className="les-details">
                      {t("les.viewDetails")}
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </section>
        </>
      )}

      <footer className="les-footer">
        <p>{t("les.storeHours")}</p>
        <p>{t("les.visitUs")}</p>
      </footer>
    </div>
  );
}
