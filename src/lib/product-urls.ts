/**
 * Single source of truth for product detail URLs.
 *
 * The storefront route is `/product/$slug` (see
 * `src/routes/_tabs.product.$slug.tsx`). Historically some surfaces built
 * `/store/{slug}` links which land on a not-found page — always use these
 * helpers instead of hand-rolling the path.
 */

export const PRODUCT_DETAIL_ROUTE = "/product/$slug" as const;

/** Site origin used when composing absolute URLs (emails, share links). */
export const PRODUCT_URL_ORIGIN = "https://ilwirsports.app" as const;

/** Relative in-app path, e.g. `/product/my-slug`. */
export function productPath(slug: string): string {
  return `/product/${slug}`;
}

/** Absolute URL for use in emails / off-site links. */
export function productUrl(slug: string): string {
  return `${PRODUCT_URL_ORIGIN}${productPath(slug)}`;
}

/**
 * Typed `<Link>` navigation options for the product detail route.
 * Spread into `<Link {...productLinkProps(slug)} />`.
 */
export function productLinkProps(slug: string) {
  return { to: PRODUCT_DETAIL_ROUTE, params: { slug } } as const;
}
