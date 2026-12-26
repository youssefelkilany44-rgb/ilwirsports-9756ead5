/**
 * Shape + pure mapping for the home page store-products section.
 *
 * Reads the same server-published public catalogue fields the storefront uses
 * and derives availability through `store-availability.ts` (the single owner
 * of "can a customer buy this?"), so the home card can never disagree with
 * the product page about price, stock or pre-order state.
 */
import {
  availabilityState,
  sumAvailable,
  type AvailabilityState,
} from "@/lib/store-availability";

export type HomeStoreProductKindKey =
  | "store.pdp.kind.physical"
  | "store.pdp.kind.digitalDownload"
  | "store.pdp.kind.externalLink";

export type HomeStoreProduct = {
  id: string;
  slug: string;
  title: string;
  priceCents: number;
  compareAtPriceCents: number | null;
  currency: string;
  isFree: boolean;
  kindKey: HomeStoreProductKindKey | null;
  availability: AvailabilityState;
  units: number;
  imageUrl: string | null;
};

type AnyRow = Record<string, any>;

/** How many store products the home section shows at most. */
export const HOME_STORE_PRODUCT_LIMIT = 6;

/**
 * The store grid keeps XP Power-Ups out (they live in /rewards). The home
 * store section lists the same storefront products, so it applies the same
 * exclusion.
 */
export function isHomeStoreProduct(row: AnyRow | null | undefined): boolean {
  if (!row) return false;
  const kind = row.product_kind ?? null;
  const meta = row.metadata;
  const powerUp =
    kind === "power_up" ||
    (meta && typeof meta === "object" && Boolean((meta as AnyRow).power_up));
  return !powerUp;
}

/**
 * Physical items lead the section (flagship gear first), then the rest in the
 * order the catalogue returned them.
 */
export function orderHomeStoreProducts<T extends AnyRow>(rows: T[]): T[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const rank = (row: AnyRow) => (row?.product_kind === "physical" ? 0 : 1);
      return rank(a.row) - rank(b.row) || a.index - b.index;
    })
    .map(({ row }) => row);
}

export function toHomeStoreProduct(row: AnyRow): HomeStoreProduct | null {
  if (!row || typeof row.slug !== "string" || row.slug.trim() === "") return null;
  const variants = Array.isArray(row.product_variants) ? row.product_variants : [];
  const units = sumAvailable(variants) ?? 0;
  const preorder = row.preorder === true;
  const availability = availabilityState(units, { preorder });
  const images = (Array.isArray(row.product_images) ? row.product_images : [])
    .slice()
    .sort((a: AnyRow, b: AnyRow) => (a?.position ?? 0) - (b?.position ?? 0));
  const firstImage = images[0]?.url ?? row.thumb_url ?? null;
  const priceCents = Math.max(0, Number(row.price_cents) || 0);
  const compareAt =
    typeof row.compare_at_price_cents === "number" ? row.compare_at_price_cents : null;
  const kind: HomeStoreProductKindKey | null =
    row.product_kind === "physical"
      ? "store.pdp.kind.physical"
      : row.product_kind === "digital_download"
        ? "store.pdp.kind.digitalDownload"
        : row.product_kind === "external_link"
          ? "store.pdp.kind.externalLink"
          : null;
  return {
    id: String(row.id),
    slug: row.slug.trim(),
    title: String(row.title ?? ""),
    priceCents,
    compareAtPriceCents: compareAt,
    currency: String(row.currency ?? "MYR").toUpperCase(),
    isFree: row.billing_model === "free" || priceCents === 0,
    kindKey: kind,
    availability,
    units,
    imageUrl: typeof firstImage === "string" && firstImage ? firstImage : null,
  };
}
