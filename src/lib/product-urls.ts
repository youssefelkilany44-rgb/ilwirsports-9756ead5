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
/**
 * Typed `<Link>` navigation options for the product detail route.
 * Spread into `<Link {...productLinkProps(slug)} />`.
 */
export function productLinkProps(slug: string) {
  return { to: PRODUCT_DETAIL_ROUTE, params: { slug } } as const;
}

/**
 * Returns true if `url` is a safe product detail URL — either the relative
 * `/product/{slug}` path or an absolute URL on the canonical origin pointing
 * at that path. The slug must be non-empty and URL-safe.
 */
export function isValidProductUrl(url: unknown): url is string {
  if (typeof url !== "string" || url.length === 0) return false;
  let pathname = url;
  if (url.startsWith("http://") || url.startsWith("https://")) {
    try {
      const parsed = new URL(url);
      if (parsed.origin !== PRODUCT_URL_ORIGIN) return false;
      pathname = parsed.pathname;
    } catch {
      return false;
    }
  }
  // Must match /product/{slug} exactly — no /store/, no extra segments.
  const match = /^\/product\/([A-Za-z0-9._~-]+)\/?$/.exec(pathname);
  return !!match;
}

/**
 * Throws a descriptive error if `url` is not a valid product detail URL.
 * Server-side guard used before enqueueing transactional emails so we can
 * never regress to `/store/{slug}` links again.
 */
export function assertProductUrl(url: unknown, context = "productUrl"): asserts url is string {
  if (!isValidProductUrl(url)) {
    throw new Error(
      `[product-urls] invalid ${context}: expected ${PRODUCT_URL_ORIGIN}/product/{slug}, got ${JSON.stringify(url)}`,
    );
  }
}

