import { resolveProductCapabilities, type ProductCapabilityInput } from "@/lib/product-capabilities";
import { LOW_STOCK_THRESHOLD } from "@/lib/store-badges";
import { isInternalQaCatalogDraft } from "@/lib/store/catalog-draft-classification";

/**
 * Spec 037 A07 — read-only merchant product index.
 * Price, inventory and publication remain server-owned. This module only
 * presents returned rows, never changes a product, checkout quote, or stock.
 */
export type MerchantProductStatus =
  "all" | "published" | "draft" | "scheduled" | "archived" | "inactive" | "qa";
export type MerchantProductSort = "newest" | "title" | "price-low" | "price-high";

export interface MerchantVariantSummary {
  sku?: string | null;
  size?: string | null;
  color?: string | null;
  stock?: number | null;
  reserved?: number | null;
  price_cents?: number | null;
}

export interface MerchantProductSummary extends ProductCapabilityInput {
  id?: string;
  title?: string | null;
  slug?: string | null;
  status?: string | null;
  archived_at?: string | null;
  is_active?: boolean | null;
  is_qa_fixture?: boolean | null;
  catalog_visible?: boolean | null;
  product_kind?: string | null;
  price_cents?: number | null;
  created_at?: string | null;
  product_variants?: MerchantVariantSummary[] | null;
  product_packages?: { price_cents?: number | null }[] | null;
}

export type MerchantProductPaymentKind = "free" | "paid" | "external" | "unknown";

/** Catalog display only: never turns a customer checkout rail on. Require the
 * complete price evidence before suppressing the paid editor for a free item.
 * A zero listed price alone can be a draft, variant-priced or package-priced.
 */
export function merchantProductPaymentKind(product: MerchantProductSummary): MerchantProductPaymentKind {
  if (product.product_kind === "external_link") return "external";
  if (!Array.isArray(product.product_variants) || !Array.isArray(product.product_packages)) return "unknown";
  const prices = [product.price_cents, ...product.product_variants.map(v => v.price_cents),
    ...product.product_packages.map(p => p.price_cents)];
  if (!prices.every(p => typeof p === "number" && Number.isSafeInteger(p) && p >= 0)) return "unknown";
  const positive = prices.some(p => typeof p === "number" && p > 0);
  if (product.billing_model === "free") {
    const caps = resolveProductCapabilities(product);
    return !positive && caps.supported && !caps.refused &&
      product.product_kind !== "power_up" && product.delivery_method !== "account_unlock" ? "free" : "unknown";
  }
  return positive ? "paid" : "unknown";
}

export function merchantProductVisibility(product: MerchantProductSummary): Exclude<MerchantProductStatus, "all"> {
  if (product.is_qa_fixture === true || isInternalQaCatalogDraft(product)) return "qa";
  if (product.archived_at || product.status === "archived") return "archived";
  if (product.status === "scheduled") return "scheduled";
  if (product.status === "draft") return "draft";
  if (product.status === "published" && product.is_active === true && product.catalog_visible !== false) {
    return "published";
  }
  // A published content revision with a disabled storefront switch isn't live.
  return "inactive";
}

/** Returns null if any physical stock or reservation count is missing/invalid.
 * availableSnapshot is a point-in-time variant reading, NOT an authorized
 * checkout inventory reservation or a guarantee that the item can be bought.
 */
export function merchantPhysicalInventory(product: MerchantProductSummary):
  { onHand: number; reserved: number; availableSnapshot: number } | null {
  if (product.product_kind !== "physical" || !product.product_variants?.length) return null;
  let onHand = 0;
  let reserved = 0;
  for (const variant of product.product_variants) {
    if (
      !Number.isSafeInteger(variant.stock) || !Number.isSafeInteger(variant.reserved) ||
      (variant.stock as number) < 0 || (variant.reserved as number) < 0 ||
      (variant.reserved as number) > (variant.stock as number)
    ) return null;
    onHand += variant.stock as number;
    reserved += variant.reserved as number;
    if (!Number.isSafeInteger(onHand) || !Number.isSafeInteger(reserved)) return null;
  }
  return { onHand, reserved, availableSnapshot: onHand - reserved };
}

/** Source list contains full variant rows, not just the first SKU. */
export function merchantVariantLabel(variant: MerchantVariantSummary): string {
  const parts = [variant.sku, variant.size, variant.color]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0);
  return parts.length ? parts.join(" · ") : "Variant details unavailable";
}

export function formatListedProductPrice(priceCents: unknown, currency: unknown): string {
  if (typeof priceCents !== "number" || !Number.isFinite(priceCents) || priceCents < 0) {
    return "Price unavailable";
  }
  if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) {
    return "Currency unavailable";
  }
  try {
    return new Intl.NumberFormat("en-MY", { style: "currency", currency }).format(priceCents / 100);
  } catch {
    return "Currency unavailable";
  }
}

export function filterMerchantProducts<T extends MerchantProductSummary>(
  products: readonly T[],
  query: string,
  status: MerchantProductStatus,
  kind: string = "all",
): T[] {
  const q = query.trim().toLocaleLowerCase();
  return products.filter((p) => {
    if (status !== "all" && status !== merchantProductVisibility(p)) return false;
    if (kind !== "all" && String(p.product_kind ?? "") !== kind) return false;
    if (!q) return true;
    const searchable = [
      p.title ?? "", p.slug ?? "", p.product_kind ?? "",
      ...((p.product_variants ?? []).flatMap((variant) => [
        variant.sku ?? "", variant.size ?? "", variant.color ?? "",
      ])),
    ].join(" ").toLocaleLowerCase();
    return searchable.includes(q);
  });
}

/** Only sorts server-returned listed prices; unknown prices stay last. */
export function sortMerchantProducts<T extends MerchantProductSummary>(
  products: readonly T[],
  sort: MerchantProductSort,
): T[] {
  const result = [...products];
  if (sort === "newest") return result;
  return result.sort((left, right) => {
    if (sort === "title") return String(left.title ?? "").localeCompare(String(right.title ?? ""));
    const a = typeof left.price_cents === "number" && Number.isFinite(left.price_cents) && left.price_cents >= 0
      ? left.price_cents : null;
    const b = typeof right.price_cents === "number" && Number.isFinite(right.price_cents) && right.price_cents >= 0
      ? right.price_cents : null;
    if (a == null) return b == null ? 0 : 1;
    if (b == null) return -1;
    return sort === "price-low" ? a - b : b - a;
  });
}

/** Never bulk-adjust payment rails on QA, archived or unpublished rows. */
export function merchantBulkRailEligible(product: MerchantProductSummary): boolean {
  return merchantProductVisibility(product) === "published";
}

export type MerchantStockState = "unknown" | "not_stock_gated" | "preorder" | "out_of_stock" | "low_stock" | "available";
export function merchantStockState(product: MerchantProductSummary, variant?: MerchantVariantSummary): MerchantStockState {
  const caps = resolveProductCapabilities(product);
  if (!caps.supported || caps.refused) return "unknown";
  if (caps.inventoryPolicy === "preorder" || (caps.inventoryPolicy == null && product.preorder === true)) return "preorder";
  if (!caps.needsStockGate) return "not_stock_gated";
  const inventory = merchantPhysicalInventory(variant ? {...product, product_variants:[variant]} : product);
  if (!inventory) return "unknown";
  if (inventory.availableSnapshot === 0) return "out_of_stock";
  return inventory.availableSnapshot < LOW_STOCK_THRESHOLD ? "low_stock" : "available";
}
export const MERCHANT_STOCK_COPY: Record<MerchantStockState,string> = {
  unknown:"Inventory requires review", not_stock_gated:"Not stock-gated", preorder:"Preorder ? stock is not a checkout limit",
  out_of_stock:"No available units", low_stock:"Low available stock", available:"Available stock"
};
