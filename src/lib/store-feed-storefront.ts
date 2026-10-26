type StorefrontVariant = { id?: string; stock?: number | null; price_cents?: number | null };
type StorefrontProduct = {
  title: string;
  price_cents?: number | null;
  currency?: string | null;
  product_variants?: StorefrontVariant[] | null;
};

/**
 * Storefront values a feed row must agree with. Variant rows carry the id
 * `<productUuid>:<variantUuid>` (store-feed.server.ts) and are priced from the
 * variant, falling back to the product — so a package variant is compared with
 * its own price and stock, never the product base price or the summed stock.
 */
export function storefrontForFeedItem(p: StorefrontProduct, feedItemId: string) {
  const variants = p.product_variants ?? [];
  const variantId = feedItemId.split(":")[1];
  const variant = variantId ? variants.find((v) => v.id === variantId) : undefined;
  const cents = variant?.price_cents ?? p.price_cents ?? 0;
  return {
    title: p.title,
    price: `${(cents / 100).toFixed(2)} ${(p.currency ?? "MYR").toUpperCase()}`,
    stock: variant ? (variant.stock ?? 0) : variants.reduce((n, v) => n + (v.stock ?? 0), 0),
  };
}

/** Variant rows are titled `<product> · <package> · <size> · <color>`. */
export function feedTitleMatchesStorefront(feedTitle: string, storefrontTitle: string) {
  return feedTitle === storefrontTitle || feedTitle.startsWith(`${storefrontTitle} · `);
}
