import { Link } from "@tanstack/react-router";
import type { PublicArticleProductLink } from "@/lib/article-product-cta";

/** The editorial page links to the official public product; checkout stays on the PDP. */
export function ArticleProductBridge({
  product, compact = false,
}: { product: PublicArticleProductLink; compact?: boolean }) {
  return (
    <aside aria-label="Shop the product featured in this article"
      className={`ilwir-product-bridge mx-auto w-full max-w-[66ch] p-5 sm:p-7 ${compact ? "mt-12" : "mt-7"}`}>
      <div className="relative z-10 flex flex-col items-start gap-5 sm:flex-row sm:items-center">
        {!compact && product.image_url && (
          <img src={product.image_url} alt={product.title}
            loading="lazy" decoding="async"
            className="h-28 w-full rounded-xl border border-gold/20 bg-black/25 object-contain sm:h-32 sm:w-32 sm:shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.20em] text-gold">
            {compact ? "Continue to the official store" : "Official ILWIR kit · Product spotlight"}
          </p>
          <h2 className="mt-2 font-display text-xl font-bold leading-snug text-pearl sm:text-2xl">
            {compact ? "Ready to choose your kit?" : product.title}
          </h2>
          <p className="mt-2 max-w-[48ch] text-sm leading-6 text-pearl/80">
            {compact
              ? `Browse the available options for ${product.title} before placing your order.`
              : "Explore available kit options and sizes on the official product page. Choose your configuration there before buying."}
          </p>
          <Link to="/product/$slug" params={{ slug: product.slug }}
            className="ilwir-product-buy mt-5 w-full text-sm sm:w-auto sm:text-base"
            aria-label={`Explore and buy ${product.title} on the official product page`}>
            <span>Explore options &amp; buy</span>
            <span aria-hidden="true" className="text-lg leading-none">↗</span>
          </Link>
        </div>
      </div>
    </aside>
  );
}
