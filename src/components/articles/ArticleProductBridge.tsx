import { Link } from "@tanstack/react-router";
import type { PublicArticleProductLink } from "@/lib/article-product-cta";
import { trackArticleProductClick } from "@/lib/article-product-attribution";

/** The editorial page links to the official public product; checkout stays on the PDP. */
export function ArticleProductBridge({
  product, articleSlug, compact = false,
}: { product: PublicArticleProductLink; articleSlug: string; compact?: boolean }) {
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
            {compact ? "Continue to the official store" : product.preorder ? "Official ILWIR kit · Pre-order" : "Official ILWIR kit · Product spotlight"}
          </p>
          <h2 className="mt-2 font-display text-xl font-bold leading-snug text-pearl sm:text-2xl">
            {compact ? (product.preorder ? "Ready to pre-order your kit?" : "Ready to choose your kit?") : product.title}
          </h2>
          <p className="mt-2 max-w-[48ch] text-sm leading-6 text-pearl/80">
            {product.preorder
              ? (compact
                ? `Explore kit configurations for ${product.title}, then review the pre-order terms before placing an order.`
                : "This collection is offered as a pre-order. Review sizes and the actual pre-order terms on the official product page.")
              : (compact
                ? `Browse the available options for ${product.title} before placing your order.`
                : "Explore available kit options and sizes on the official product page. Choose your configuration there before buying.")}
          </p>
          <Link to="/product/$slug" params={{ slug: product.slug }}
            className="ilwir-product-buy mt-5 w-full text-sm sm:w-auto sm:text-base"
            onClick={() => { trackArticleProductClick(articleSlug, product.slug, compact ? "after_article" : "intro"); }}
            aria-label={product.preorder
              ? `Explore and pre-order ${product.title} on the official product page`
              : `Explore and buy ${product.title} on the official product page`}>
            <span>{product.preorder ? "Explore options & pre-order" : "Explore options & buy"}</span>
            <span aria-hidden="true" className="text-lg leading-none">↗</span>
          </Link>
        </div>
      </div>
    </aside>
  );
}
