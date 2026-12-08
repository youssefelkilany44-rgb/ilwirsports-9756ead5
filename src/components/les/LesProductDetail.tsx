// LES product detail: big image, finish/size choices, WhatsApp + add-to-cart.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import {
  fetchLesProducts,
  fetchLesShippingRates,
  lesFinishOptions,
  lesHasPrice,
  lesSizeOptions,
  lesWhatsAppLink,
  LES_PREVIEW_PRODUCTS,
  type LesProduct,
} from "@/lib/les/catalog";
import { addToLesCart } from "@/lib/les/cart";
import { LesLogo } from "@/components/les/LesLogo";

function formatPrice(cents: number, currency: string): string {
  return `${currency} ${(cents / 100).toFixed(2)}`;
}

export function LesProductDetail({ slug, preview }: { slug: string; preview: boolean }) {
  const { t } = useI18n();
  const live = useQuery({ queryKey: ["les-products"], queryFn: fetchLesProducts, staleTime: 60_000 });
  const shipping = useQuery({ queryKey: ["les-shipping"], queryFn: fetchLesShippingRates, staleTime: 300_000 });
  const shippingRates = shipping.data ?? [];
  const liveProducts = live.data ?? null;
  const catalog: LesProduct[] =
    liveProducts && liveProducts.length > 0 ? liveProducts : preview ? LES_PREVIEW_PRODUCTS : [];
  const product = catalog.find((p) => p.slug === slug) ?? null;

  const finishes = useMemo(() => (product ? lesFinishOptions(product) : []), [product]);
  const sizes = useMemo(() => (product ? lesSizeOptions(product) : []), [product]);
  const [finish, setFinish] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [added, setAdded] = useState(false);

  if (!product) {
    return (
      <div className="les">
        <header className="les-header">
          <LesLogo className="les-logo" />
          <div>
            <p className="les-eyebrow">{t("les.eyebrow")}</p>
            <p className="les-tagline">{t("les.tagline")}</p>
          </div>
        </header>
        <section className="les-empty">
          <h2>{t("les.comingSoon")}</h2>
          <Link to="/littleegyptshop" className="les-details">{t("les.backToShop")}</Link>
        </section>
      </div>
    );
  }

  const orderLines = [
    t("les.orderGreeting"),
    `${product.title}${finish ? ` - ${t(`les.finish.${finish}`)}` : ""}${size ? ` - ${t(`les.size.${size}`)}` : ""}`,
  ];

  return (
    <div className="les">
      <header className="les-header">
        <LesLogo className="les-logo" />
        <div>
          <p className="les-eyebrow">{t("les.eyebrow")}</p>
          <p className="les-tagline">{t("les.tagline")}</p>
        </div>
        <Link to="/littleegyptshop/cart" className="les-cartlink" aria-label={t("les.cart")}>
          {t("les.cart")}
        </Link>
      </header>

      <section className="les-pdp">
        {product.thumb_url && (
          <img src={product.thumb_url} alt={product.title} className="les-pdp-img" />
        )}
        <h1 className="les-title les-sheen">{product.title}</h1>
        {lesHasPrice(product) ? (
          <p className="les-price les-sheen">{formatPrice(product.price_cents, product.currency)}</p>
        ) : (
          <p className="les-price-ask">{t("les.priceOnRequest")}</p>
        )}
        {product.description && <p className="les-sub">{product.description}</p>}

        {shippingRates.length > 0 && (
          <div className="les-shipping">
            <span className="les-filter-label">{t("les.shipping")}</span>
            {shippingRates.map((r) => (
              <p key={r.region} className="les-shipping-line">
                {r.label ?? r.region}: {formatPrice(r.rate_cents, r.currency)}
                {r.free_above_cents != null
                  ? ` · ${t("les.freeOver")} ${formatPrice(r.free_above_cents, r.currency)}`
                  : ""}
              </p>
            ))}
          </div>
        )}

        {finishes.length > 0 && (
          <div className="les-filters">
            <span className="les-filter-label">{t("les.chooseFinish")}</span>
            {finishes.map((f) => (
              <button key={f} type="button" className={finish === f ? "les-chip on" : "les-chip"} onClick={() => setFinish(finish === f ? null : f)}>
                {t(`les.finish.${f}`)}
              </button>
            ))}
          </div>
        )}
        {sizes.length > 0 && (
          <div className="les-filters">
            <span className="les-filter-label">{t("les.chooseSize")}</span>
            {sizes.map((s) => (
              <button key={s} type="button" className={size === s ? "les-chip on" : "les-chip"} onClick={() => setSize(size === s ? null : s)}>
                {t(`les.size.${s}`)}
              </button>
            ))}
          </div>
        )}

        <div className="les-card-actions">
          <button
            type="button"
            className="les-cta"
            onClick={() => {
              addToLesCart({ slug: product.slug, title: product.title, finish, size, qty: 1 });
              setAdded(true);
              window.setTimeout(() => setAdded(false), 1500);
            }}
          >
            {added ? t("les.addedToCart") : t("les.addToCart")}
          </button>
          <a className="les-cta les-cta-wa" href={lesWhatsAppLink(orderLines)} target="_blank" rel="noreferrer">
            {t("les.cart.checkoutWhatsApp")}
          </a>
        </div>
        <Link to="/littleegyptshop" className="les-details">{t("les.backToShop")}</Link>
      </section>

      <footer className="les-footer">
        <p>{t("les.storeHours")}</p>
        <p>{t("les.visitUs")}</p>
      </footer>
    </div>
  );
}
