/**
 * The one public catalogue reader.
 *
 * Everything a guest, a share link, a crawler or an ordinary signed-in customer
 * can see about a product comes through here, and through the database views
 * `store_public_products` / `_images` / `_variants` / `_packages` created by
 * migration 20260907040000. The raw `products` table is not readable by anon or
 * authenticated at all; it is the private admin model.
 *
 * WHY THE CHILDREN ARE FETCHED, NOT EMBEDDED
 *
 * PostgREST can usually infer a view's foreign keys and resolve `?select=...,
 * product_images(...)` against it. "Usually" is the problem. If that inference
 * ever fails, the response is not an error — it is a product with an empty
 * image array, an empty variant array, and therefore no price, no size picker
 * and no Buy button, served with HTTP 200. That is the exact failure this app
 * already shipped once (the store rendered its brand shell over zero rows and
 * reported nothing), so the public path does not depend on inference: it asks
 * for the children explicitly, by product id.
 *
 * A failed child read THROWS. A product page with no variants is not a product
 * page, and a silent empty array is how a broken read gets mistaken for an
 * empty catalogue.
 */

/** Explicit projection. Never `*` — a column added later must be a decision. */
export const PUBLIC_PRODUCT_COLUMNS =
  "id, slug, title, description, price_cents, compare_at_price_cents, currency, status, product_kind, preorder, metadata, spin_frames, video_url, video_poster_url, video_aspect, video_width, video_height, primary_media, thumb_url, club_id, collection_id, sort, faq, pillars, unlock_level, upsell_product_id, drop_at, publish_at, is_active, catalog_visible, created_at, updated_at, early_access_until, customer_input_schema";

/**
 * Spec 015 FR-A01/FR-A02 — the capability columns, requested separately.
 *
 * Same reasoning as `PUBLIC_VARIANT_COLUMNS_WITH_AVAILABILITY` below: these
 * columns arrive with migration `20261003108000_public_view_capabilities.sql`,
 * and PostgREST answers 400 for a column the view does not have. Keeping them
 * out of the base projection means a deploy that lands before the SQL degrades
 * to kind defaults (the resolver handles a null override) instead of taking the
 * whole storefront down.
 */
export const PUBLIC_PRODUCT_CAPABILITY_COLUMNS =
  "fulfillment_type, billing_model, inventory_policy, delivery_method, payment_policy, external_url, requires_package, free_claim_limit, download_limit";

/** Base projection + the 015 capability columns. */
export const PUBLIC_PRODUCT_COLUMNS_WITH_CAPABILITIES = `${PUBLIC_PRODUCT_COLUMNS}, ${PUBLIC_PRODUCT_CAPABILITY_COLUMNS}`;

export const PUBLIC_IMAGE_COLUMNS = "id, product_id, url, alt, position";
export const PUBLIC_VARIANT_COLUMNS =
  // GTIN/MPN are manufacturer-facing commerce identifiers used by public
  // merchant feeds; reserved and other inventory-operation columns stay out.
  "id, product_id, package_id, sku, size, color, price_cents, stock, sort, gtin, mpn";

/**
 * The same projection plus the server-derived `available` (stock - reserved).
 *
 * `available` is what every customer-facing surface must read — see
 * src/lib/store-availability.ts. It is requested SEPARATELY rather than folded
 * into PUBLIC_VARIANT_COLUMNS so the read can degrade cleanly: PostgREST
 * answers 400 for an unknown column, and a 400 on the variant read would take
 * the entire storefront down, not just the availability number.
 *
 * Created by migration 20260914050000_public_variant_available.sql.
 */
export const PUBLIC_VARIANT_COLUMNS_WITH_AVAILABILITY = `${PUBLIC_VARIANT_COLUMNS}, available`;

/** PostgREST/Postgres "column does not exist" — the migration has not run yet. */
function isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  return /column .* does not exist|could not find the '.*' column/i.test(error.message ?? "");
}
export const PUBLIC_PACKAGE_COLUMNS =
  "id, product_id, code, title, included_items, price_cents, campaign_eligible, sort";

export const PUBLIC_PRODUCTS_VIEW = "store_public_products";
export const PUBLIC_PRODUCT_IMAGES_VIEW = "store_public_product_images";
export const PUBLIC_PRODUCT_VARIANTS_VIEW = "store_public_product_variants";
export const PUBLIC_PRODUCT_PACKAGES_VIEW = "store_public_product_packages";

type AnyRow = Record<string, any>;
type PublicClient = { from: (table: string) => any };

/**
 * The catalogue is a paid surface. When it cannot be read we say so, rather
 * than letting the storefront paint an empty shop over a permission error.
 */
export class PublicCatalogueError extends Error {
  constructor(what: string, cause: string) {
    super(`Public catalogue unavailable: ${what} (${cause})`);
    this.name = "PublicCatalogueError";
  }
}

type ProductReadResult<T> = { data: T[] | null; error: { code?: string; message?: string } | null };

/**
 * Read public product rows with the 015 capability columns, degrading to the
 * base projection when the SQL that adds them has not been applied yet.
 *
 * `build` receives the column list and returns the query promise, so each call
 * site keeps its own filters and ordering. A missing-column error is the ONLY
 * thing that falls back — any other error is a real failure and is surfaced
 * (the storefront must never paint an empty shop over a permission error).
 */
// 021 FR-007 — QA fixtures must never be reachable by a buyer. The guard is pure
// and lives in a client-safe module (ProductDetail's browser upsell read uses it);
// re-exported here so every server caller keeps its import.
import { isPublicCatalogueEligible } from "@/lib/store-public-catalogue-eligibility";
export { PUBLIC_CATALOGUE_EXCLUDED_SLUGS, isPublicCatalogueEligible } from "@/lib/store-public-catalogue-eligibility";

export async function readPublicProductRows<T extends AnyRow>(
  build: (columns: string) => PromiseLike<ProductReadResult<T>>,
): Promise<T[]> {
  const first = await build(PUBLIC_PRODUCT_COLUMNS_WITH_CAPABILITIES);
  if (!first.error) return (first.data ?? []).filter(isPublicCatalogueEligible);
  if (!isMissingColumnError(first.error)) {
    throw new PublicCatalogueError("products", first.error.message ?? "unknown error");
  }
  console.warn(
    "[store] capability columns unavailable on store_public_products — falling back to the base projection. Apply 20261003108000_public_view_capabilities.sql.",
  );
  const retry = await build(PUBLIC_PRODUCT_COLUMNS);
  if (retry.error) {
    throw new PublicCatalogueError("products", retry.error.message ?? "unknown error");
  }
  return (retry.data ?? []).filter(isPublicCatalogueEligible);
}

/**
 * Attach images, variants and each variant's package to the given products.
 *
 * Shapes are deliberately identical to the PostgREST embeds they replace
 * (`product_images`, `product_variants`, `variant.product_packages`) so no
 * component or test downstream has to know the read changed.
 */
export async function hydratePublicProductChildren<T extends AnyRow>(
  client: PublicClient,
  products: T[],
): Promise<T[]> {
  if (products.length === 0) return products;
  const ids = products.map((product) => product.id);

  const readVariants = (columns: string) =>
    client.from(PUBLIC_PRODUCT_VARIANTS_VIEW).select(columns).in("product_id", ids);

  // Images, packages, media slots AND variants all depend only on `ids`, so they
  // ride one round trip instead of four. A round trip costs ~185ms whatever it
  // carries, which is why this is the store's largest single win.
  //
  // The variants read used to be awaited AFTER this block, so it paid a whole
  // round trip of its own for the same ids — measured at ~300ms against the
  // public view. It carries its retry INSIDE the promise, so the
  // `available`-column fallback still costs a second attempt only when that
  // migration is missing, never on the normal path.
  const readVariantsWithFallback = async () => {
    // Prefer the sellable number. If migration 20260914050000 has not been
    // applied yet the column is absent and PostgREST rejects the whole
    // projection with a 400 — so retry WITHOUT it rather than taking the
    // storefront down over a display field. `store-availability.ts` falls back
    // to `stock` in that case, which reproduces the previous behaviour exactly.
    // This makes the app correct before and after the migration, in either
    // deploy order.
    const first = await readVariants(PUBLIC_VARIANT_COLUMNS_WITH_AVAILABILITY);
    if (!first.error || !isMissingColumnError(first.error)) return first;
    console.warn(
      "[store] store_public_product_variants.available is missing; " +
        "apply 20260914050000_public_variant_available.sql. " +
        "Falling back to `stock`, which overstates availability.",
    );
    return readVariants(PUBLIC_VARIANT_COLUMNS);
  };
  const { readPublicMediaSlots } = await import("./store/product-media-slots-reader.server");
  const [images, packages, slots, variants] = await Promise.all([
    client.from(PUBLIC_PRODUCT_IMAGES_VIEW).select(PUBLIC_IMAGE_COLUMNS).in("product_id", ids),
    client.from(PUBLIC_PRODUCT_PACKAGES_VIEW).select(PUBLIC_PACKAGE_COLUMNS).in("product_id", ids),
    readPublicMediaSlots(client, ids),
    readVariantsWithFallback(),
  ]);

  if (images.error) throw new PublicCatalogueError("product images", images.error.message);
  if (variants.error) throw new PublicCatalogueError("product variants", variants.error.message);
  if (packages.error) throw new PublicCatalogueError("product packages", packages.error.message);

  const packageById = new Map<string, AnyRow>();
  for (const row of packages.data ?? []) packageById.set(row.id, row);

  const imagesByProduct = new Map<string, AnyRow[]>();
  for (const row of images.data ?? []) {
    const bucket = imagesByProduct.get(row.product_id) ?? [];
    bucket.push(row);
    imagesByProduct.set(row.product_id, bucket);
  }

  const variantsByProduct = new Map<string, AnyRow[]>();
  for (const row of variants.data ?? []) {
    const bucket = variantsByProduct.get(row.product_id) ?? [];
    // `product_packages` is the shape the PDP and cart already read.
    bucket.push({
      ...row,
      product_packages: row.package_id ? (packageById.get(row.package_id) ?? null) : null,
    });
    variantsByProduct.set(row.product_id, bucket);
  }

  return products.map((product) => ({
    ...product,
    media_slots: slots.get(product.id) ?? [],
    product_images: (imagesByProduct.get(product.id) ?? []).sort(
      (a, b) => (a.position ?? 0) - (b.position ?? 0),
    ),
    product_variants: (variantsByProduct.get(product.id) ?? []).sort(
      (a, b) => (a.sort ?? 0) - (b.sort ?? 0),
    ),
  }));
}
