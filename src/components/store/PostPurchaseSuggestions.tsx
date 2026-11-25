import {resolveProductMedia} from "@/lib/store/product-media-resolver";
/**
 * Phase E Task 3 — "Complete the kit": the rail that stops a claim being a
 * dead end.
 *
 * A shopper who claimed the free PDF landed on /checkout/success and was
 * offered "View my orders" and "Continue shopping" — i.e. nothing. The thing a
 * five-star store does at that exact moment is show three things worth owning,
 * once, quietly, with a real price and a real link.
 *
 * What this component deliberately does NOT do, because none of it is true in
 * this data and all of it is a dark pattern:
 *   − no countdown, no "offer ends", no "selling fast", no "only N left",
 *   − no star rating and no review count (the catalogue carries neither here),
 *   − no add-to-cart. A receipt screen must not own a cart mutation; the card
 *     sends the shopper to the product page, where the real buy bar, the real
 *     variant picker and the real stock live.
 *
 * It renders NOTHING when there is nothing honest to offer, rather than an
 * empty shell with a heading.
 */
import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { formatPriceCents } from "@/lib/store-pricing";
import { isProductSoldOut, type AvailabilityInput } from "@/lib/store-availability";
import { resolveCapabilities } from "@/lib/product-capabilities";

/** The storefront row keys this rail reads — a subset of `listProducts`. */
export type SuggestionProduct = {
  id: string;
  slug?: string | null;
  title?: string | null;
  price_cents?: number | null;
  currency?: string | null;
  thumb_url?: string | null;
  preorder?: boolean | null;
  /** Catalogue kind + capability atoms, so the stock rule matches the cart's. */
  product_kind?: string | null;
  fulfillment_type?: string | null;
  billing_model?: string | null;
  inventory_policy?: string | null;
  delivery_method?: string | null;
  payment_policy?: string | null;
  product_variants?: Array<AvailabilityInput & { id?: string | null }> | null;
  product_images?: Array<{ url?: string | null }> | null;
};

export type SuggestionExclusions = {
  /** Product ids already owned. */
  productIds?: readonly string[];
  /**
   * Variant ids from the order. `order_items` carries `variant_id`, not
   * `product_id`, so this is usually the exact key available on a receipt.
   */
  variantIds?: readonly string[];
  /**
   * Frozen `order_items.product_title` values, lower-cased by the caller or
   * not — compared case-insensitively. The last-resort key: it is the only
   * item field EVERY receipt projection in this app already selects. It is
   * weaker than an id (a product renamed after the purchase slips through and
   * gets suggested), which is why it is one of three keys and not the only one.
   */
  titles?: readonly string[];
  preferredDelivery?: string;
};

export const POST_PURCHASE_SUGGESTION_LIMIT = 3;

const lower = (value: string | null | undefined) => (value ?? "").trim().toLowerCase();

/**
 * Fix round 1 (M5): would the CART check stock for this row? `cart-stock-gate`
 * skips the check for a resolved, non-refused row whose inventory is not
 * finite — a `digital_download` resolves to `inventory: "none"`, so a PDF with
 * stock 0 is sellable and must not be hidden here. Unknown, refused and
 * legacy null-kind rows keep the stock check, exactly as the cart does.
 */
function stockGated(row: SuggestionProduct): boolean {
  const caps = resolveCapabilities(row.product_kind ?? null, {
    preorder: row.preorder ?? null,
    fulfillment_type: row.fulfillment_type ?? null,
    billing_model: row.billing_model ?? null,
    inventory_policy: row.inventory_policy ?? null,
    delivery_method: row.delivery_method ?? null,
    payment_policy: row.payment_policy ?? null,
  });
  return !(caps.supported && caps.refused === false && !caps.needsStockGate);
}

/**
 * The rules, in one pure function so they are provable without rendering.
 *
 * A row survives only when it is a thing the shopper can actually go and buy:
 * it has a PDP slug, it costs money (the rail exists to sell — offering another
 * MYR 0 claim is not a next step), it is not sold out by the ONE availability
 * authority (`store-availability.ts`, which reads sellable units and not raw
 * `stock`), and it is not something this order already contains.
 */
export function pickPostPurchaseSuggestions(
  products: readonly (SuggestionProduct | null | undefined)[] | null | undefined,
  exclude: SuggestionExclusions,
  limit: number = POST_PURCHASE_SUGGESTION_LIMIT,
): SuggestionProduct[] {
  if (!Array.isArray(products)) return [];
  const ownedProducts = new Set((exclude.productIds ?? []).filter(Boolean));
  const ownedVariants = new Set((exclude.variantIds ?? []).filter(Boolean));
  const ownedTitles = new Set(
    (exclude.titles ?? []).map((v: string) => lower(v)).filter(Boolean),
  );

  const out: SuggestionProduct[] = [];
  for (const row of products) {
    if (!row || typeof row !== "object" || !row.id) continue;
    if (!lower(row.slug)) continue;
    if (!(Number(row.price_cents ?? 0) > 0)) continue;
    if (ownedProducts.has(row.id)) continue;
    if (ownedTitles.has(lower(row.title))) continue;
    const variants = row.product_variants ?? [];
    if (variants.some((v: { id?: string | null } | null | undefined) => v?.id && ownedVariants.has(v.id))) continue;
    if (stockGated(row) && isProductSoldOut(variants, { preorder: row.preorder })) continue;
    out.push(row);
  }
  if (exclude.preferredDelivery) {
    const rank = (row: SuggestionProduct) => {
      const caps = resolveCapabilities(row.product_kind, row);
      return caps.deliveryMethod === exclude.preferredDelivery ? 0 : row.product_kind === "power_up" ? 2 : 1;
    };
    out.sort((a, b) => rank(a) - rank(b));
  }
  return out.slice(0, Math.max(0, limit));
}

/**
 * The presentational half. Takes already-picked rows so the rail can be proven
 * without a query, and so the data source stays the caller's decision.
 */
export function PostPurchaseSuggestionsRail({
  products,
  heading = "Complete the kit",
  eyebrow = "Worth owning",
}: {
  products: readonly SuggestionProduct[];
  heading?: string;
  eyebrow?: string;
}) {
  if (!products || products.length === 0) return null;
  return (
    <section
      aria-label={heading}
      data-testid="post-purchase-suggestions"
      className="rounded-2xl border border-border bg-card/60 p-4 text-left"
    >
      <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-300/80">
        {eyebrow}
      </p>
      <h2 className="mt-1 font-display text-base font-bold text-pearl">{heading}</h2>
      <ul className="mt-3 flex flex-col gap-2">
        {products.map((p) => {
          const image = resolveProductMedia(p).related;
          const title = p.title ?? "ILWIR product";
          const price = formatPriceCents(Number(p.price_cents ?? 0), p.currency ?? "MYR");
          return (
            <li key={p.id}>
              <Link
                to="/product/$slug"
                params={{ slug: String(p.slug) }}
                aria-label={`${title} · ${price} — view product`}
                className="flex min-h-[44px] items-center gap-3 rounded-xl border border-border/70 bg-onyx/40 px-3 py-2 transition hover:border-emerald-400/40 hover:bg-onyx/70"
              >
                {image ? (
                  <img
                    src={image}
                    alt=""
                    aria-hidden="true"
                    loading="lazy"
                    className="h-10 w-10 shrink-0 rounded-lg object-contain"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="h-10 w-10 shrink-0 rounded-lg border border-border/60 bg-graphite/60"
                  />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-pearl">{title}</span>
                  <span className="block text-xs tabular-nums text-gold">{price}</span>
                </span>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-mist" aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
