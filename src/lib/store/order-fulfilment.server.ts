/**
 * Phase E Task 3 — fulfilment truth for an order that has NO quote.
 *
 * `order-fulfilment.ts` answers "does this order ship / download / unlock?"
 * from `orders.commerce_quote.lines`. That is the right authority for a bought
 * order, and useless for the one order type Task 3 owns: a FREE claim writes no
 * quote. Live order `a099bd6d` (QA Free Dua Card, a PDF) carries
 * `commerce_quote = null` with `status = 'paid'`, so every Phase E predicate
 * fell back to its legacy default and the receipt page told the claimer "Your
 * order is on its way." about a download — and offered no download button,
 * because `orderHasDownloadLine(null)` is false.
 *
 * `guest-account.server.ts:orderNeedsShippingById` already had the fallback
 * this needs: read each item's product through the variant (`order_items` has
 * no `product_id` column — Phase C (C6) learned that the hard way) and use the
 * CATALOGUE kind. This module returns that as quote-shaped LINES instead of a
 * single boolean, so the download and unlock questions get the same treatment
 * the shipping question already had, from one place.
 *
 * It invents no opinion of its own: the lines it returns are fed to
 * `lineDelivery`, which resolves them through `resolveCapabilities` — the same
 * resolver the money quote used. A product that DECLARES `delivery_method`
 * wins over its kind default, exactly as on the storefront.
 *
 * Returns `null`, never a guess, when nothing is readable. `null` means "no
 * usable lines", which is what `mayMentionShipping` already treats as the
 * legacy parcel default: an over-cautious shipping promise is recoverable,
 * telling a jersey buyer "nothing to ship" is not.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { QuoteLineLike } from "@/lib/store/order-fulfilment";

/** Items + the product capability atoms, reached through the variant. */
const ITEM_COLUMNS_WITH_CAPABILITIES =
  "variant_id, variant:variant_id(products(product_kind, delivery_method))";
/** The pre-capability-migration projection. See the retry below. */
const ITEM_COLUMNS_KIND_ONLY = "variant_id, variant:variant_id(products(product_kind))";

type ItemRow = {
  variant?: { products?: { product_kind?: string | null; delivery_method?: string | null } | null } | null;
};

type KindOnlyRow = {
  variant?: { products?: { product_kind?: string | null } | null } | null;
};

function linesFromItems(rows: readonly ItemRow[]): QuoteLineLike[] {
  return rows
    .map((row) => row?.variant?.products ?? null)
    .filter((product): product is { product_kind?: string | null; delivery_method?: string | null } => !!product)
    .map((product) => ({
      // The CATALOGUE kind, deliberately — `resolveCapabilities` understands
      // `digital_download` / `external_link` as well as the legacy pair, and
      // reducing it to the inventory projection here would throw away the very
      // distinction this module exists to recover.
      product_kind: product!.product_kind ?? null,
      delivery_method: product!.delivery_method ?? null,
    }));
}

/**
 * The order's fulfilment lines: the persisted quote's own lines when it has
 * any, otherwise derived from the catalogue. `null` when neither is readable.
 */
export async function orderFulfilmentLinesById(
  orderId: string,
): Promise<QuoteLineLike[] | null> {
  try {
    const { data, error } = await supabaseAdmin
      .from("orders")
      .select("commerce_quote")
      .eq("id", orderId)
      .maybeSingle();
    const lines = (data as { commerce_quote?: { lines?: unknown } } | null)?.commerce_quote?.lines;
    // The quote is the snapshot the customer was charged against. It wins even
    // when the product has changed since.
    if (!error && Array.isArray(lines) && lines.length > 0) return lines as QuoteLineLike[];
  } catch {
    // fall through to the catalogue read
  }

  try {
    let { data, error }: { data: any; error: any } = await supabaseAdmin
      .from("order_items")
      .select(ITEM_COLUMNS_WITH_CAPABILITIES)
      .eq("order_id", orderId);
    if (error) {
      // 42703 / PGRST: `products.delivery_method` arrives with the Spec 015
      // capability migration. A deploy that lands first must still answer with
      // kind defaults rather than returning nothing — a rejected column takes
      // the WHOLE statement with it.
      ({ data, error } = await supabaseAdmin
        .from("order_items")
        .select(ITEM_COLUMNS_KIND_ONLY)
        .eq("order_id", orderId));
    }
    if (error) return null;
    const derived = linesFromItems((data ?? []) as KindOnlyRow[] as ItemRow[]);
    return derived.length > 0 ? derived : null;
  } catch {
    return null;
  }
}
