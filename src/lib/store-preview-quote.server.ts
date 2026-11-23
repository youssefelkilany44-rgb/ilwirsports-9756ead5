import { resolveCommerceQuote, type QuoteRequest } from "./commerce-quote.server";
import { parsePublishedProductInput } from "./product-personalization";

export async function overlayPreviewInputDrafts(client: any, products: any[]) {
  if (!products.length) return products;
  const { data, error } = await client.from("store_product_input_drafts")
    .select("product_id, draft, revision").in("product_id", products.map((p) => p.id));
  if (error) throw new Error("Preview product configuration is unavailable");
  const drafts = new Map((data ?? []).map((row: any) => [row.product_id, row]));
  return products.map((product) => {
    const row: any = drafts.get(product.id);
    return row ? { ...product, customer_input_schema: parsePublishedProductInput({
      ...row.draft, revision: row.revision,
    }) } : product;
  });
}

/** Caller must authenticate and require Store edit permission before entry. */
export async function resolveStorePreviewQuote(client: any, request: QuoteRequest, snapshot: any = null) {
  const ids = [...new Set(request.items.map((item) => item.variant_id))];
  let variants: any[];
  if (snapshot) {
    const products = new Map((snapshot.products ?? []).map((product: any) => [product.id, product]));
    variants = (snapshot.variants ?? []).filter((variant: any) => ids.includes(variant.id))
      .map((variant: any) => ({ ...variant, reserved: variant.reserved ?? 0, products: products.get(variant.product_id) }));
  } else {
    const { data, error } = await client.from("product_variants")
      // Exact same product capability/packaging inputs as the live quote.
      // Omitting an atom can silently change shipping, stock or payment policy.
      .select("id, price_cents, stock, reserved, package_id, products:product_id(id, slug, price_cents, currency, product_kind, preorder, fulfillment_type, inventory_policy, delivery_method, billing_model, payment_policy, requires_package, metadata, is_active, status, catalog_visible, archived_at, draft_of, early_access_until, customer_input_schema)")
      .in("id", ids);
    if (error) throw new Error("Preview catalogue is unavailable");
    const products = await overlayPreviewInputDrafts(client,
      [...new Map((data ?? []).filter((v: any) => v.products).map((v: any) => [v.products.id, v.products])).values()]);
    const byId = new Map(products.map((product: any) => [product.id, product]));
    variants = (data ?? []).map((variant: any) => ({ ...variant, products: byId.get(variant.products?.id) }));
  }
  // Synthetic preview has no customer's membership or welcome eligibility.
  return resolveCommerceQuote(client, request, null, { variants });
}
