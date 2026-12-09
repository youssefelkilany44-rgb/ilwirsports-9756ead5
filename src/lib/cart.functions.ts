import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  asCartProduct,
  assertCartStockGate,
} from "@/lib/cart-stock-gate";
import { buildProductCustomization, parsePublishedProductInput } from "@/lib/product-personalization";
import { CommerceLineRequestSchema } from "@/lib/commerce-line-request";
import { resolveCapabilities } from "@/lib/product-capabilities";

/**
 * Phase E Task 5 (review fix) — whether this cart line ships, by the SAME
 * authority the money quote asks. The quote calls
 * `resolveProductCapabilities(product)` with the FULL row (kind + the five
 * capability columns); passing only the kind here would desync preview from
 * quote on any product whose row overrides its kind default.
 */
function cartLineNeedsShipping(product: any): boolean {
  if (!product || typeof product !== "object") return true;
  const { product_kind, fulfillment_type, inventory_policy, delivery_method, billing_model, payment_policy } =
    product as Record<string, unknown>;
  return resolveCapabilities(product_kind as string | null | undefined, {
    fulfillment_type: (fulfillment_type ?? null) as any,
    inventory_policy: (inventory_policy ?? null) as any,
    delivery_method: (delivery_method ?? null) as any,
    billing_model: (billing_model ?? null) as any,
    payment_policy: (payment_policy ?? null) as any,
  }).needsShipping;
}

const CART_VARIANT_PRODUCT_SELECT =
  "preorder, product_kind, fulfillment_type, inventory_policy, delivery_method, billing_model, payment_policy, is_active, status, archived_at, draft_of, catalog_visible, slug, customer_input_schema";

async function getOrCreateCartId(supabase: any, userId: string): Promise<string> {
  const { data: existing } = await supabase
    .from("carts")
    .select("id")
    .eq("user_id", userId)
    .maybeSingle();
  if (existing?.id) return existing.id;
  const { data: created, error } = await supabase
    .from("carts")
    .insert({ user_id: userId })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return created.id;
}

export const getCart = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    // Ownership first, and with the CALLER's credential: RLS decides which cart
    // belongs to this user. Everything after that is scoped by the id it
    // returned.
    const cartId = await getOrCreateCartId(supabase, userId);

    // The catalogue join runs on the service client. Two reasons, and the
    // second is the one that matters:
    //
    //  1. Migration 20260907040000 revokes products / product_variants /
    //     product_images / product_packages from anon AND authenticated. A
    //     signed-in customer's cart read would 42501 without this.
    //  2. A cart line must render even when its product has since been
    //     unpublished. Reading through the public catalogue view would drop
    //     that row and the customer would watch an item vanish from their bag
    //     with no explanation. The bag is a record of what they chose.
    //
    // The rows are still the user's own: cart_id came from the query above.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Independent, read-only configuration queries start alongside the
    // owner-scoped cart read. All validation below remains fail-closed.
    const [cartRead,ratesRead,bundleRead]=await Promise.all([
      supabaseAdmin
      .from("cart_items")
      .select(
        "id, quantity, variant_id, line_key, customer_input_snapshot, created_at, product_variants:variant_id(id, size, color, price_cents, stock, reserved, image_id, product_packages:package_id(code, title, included_items, campaign_eligible, image_id), products:product_id(id, slug, store_slug, title, price_cents, currency, product_kind, preorder, fulfillment_type, inventory_policy, delivery_method, billing_model, payment_policy, product_images(id, url, position)))",
      )
      .eq("cart_id", cartId)
      .order("created_at", { ascending: false }),
      supabaseAdmin.from("shipping_rates").select("*"),
      supabaseAdmin.from("product_bundles").select("id, product_ids, discount_pct, active").eq("active", true),
    ]);
    const {data:rawItems,error}=cartRead;
    if (error) throw new Error(error.message);
    const items = (rawItems ?? []).filter(
      (it: any) => (it?.product_variants?.products?.store_slug ?? "ilwir") === "ilwir",
    );

    // shipping_rates is not granted to anon and is the same row the quote
    // engine reads. A failed read here used to fall through to `?? 0` and quote
    // free delivery on a physical basket.
    const {data:rates,error:ratesError}=ratesRead;
    if (ratesError) throw new Error(`CART_SHIPPING_UNAVAILABLE:${ratesError.message}`);
    const my = (rates ?? []).find((r: any) => r.region === "MY");
    const subtotal = (items ?? []).reduce(
      (a: number, it: any) =>
        a +
        (it.product_variants?.price_cents ?? it.product_variants?.products?.price_cents ?? 0) *
          it.quantity,
      0,
    );
    // Digital-only carts never charge shipping. Authority: resolveCapabilities,
    // the same resolver the money quote asks — never a kind equality test
    // (Phase E Task 5: a digital_download-only bag previewed shipping because
    // the old test read product_kind === "power_up").
    const allDigital =
      (items ?? []).length > 0 &&
      (items ?? []).every(
        (it: any) => !cartLineNeedsShipping(it.product_variants?.products),
      );
    // Do not turn a missing or corrupt Malaysia rate into a truthful-looking
    // RM0 estimate. The authoritative checkout quote already fails closed when
    // a physical cart has no valid shipping configuration.
    if ((items ?? []).length > 0 && !allDigital && (
      !my || my.currency !== "MYR" ||
      !Number.isSafeInteger(my.rate_cents) || my.rate_cents < 0 ||
      (my.free_above_cents !== null &&
        (!Number.isSafeInteger(my.free_above_cents) || my.free_above_cents < 0))
    )) throw new Error("CART_SHIPPING_UNAVAILABLE:Malaysia rate missing or invalid");
    const freeAbove = my?.free_above_cents ?? null;
    const shipping = allDigital
      ? 0
      : freeAbove != null && subtotal >= freeAbove
        ? 0
        : (my?.rate_cents ?? 0);

    // Server-computed bundle preview (best single active bundle whose
    // product_ids are all present in the cart). Never client-trusted.
    let bundle_discount = 0;
    let bundle_id: string | null = null;
    const lineByProduct = new Map<string, number>();
    for (const it of (items ?? []) as any[]) {
      const pid = it.product_variants?.products?.id as string | undefined;
      if (!pid) continue;
      const unit =
        it.product_variants?.price_cents ?? it.product_variants?.products?.price_cents ?? 0;
      lineByProduct.set(pid, (lineByProduct.get(pid) ?? 0) + unit * it.quantity);
    }
    // Read the same service-scoped offer rows as the authoritative quote.
    // Do not silently show an undiscounted cart if an RLS/connection read fails.
    const {data:bundles,error:bundleError}=bundleRead;
    if (bundleError || !bundles) throw new Error("CART_BUNDLE_UNAVAILABLE");
    for (const b of bundles as any[]) {
      const ids: string[] = Array.isArray(b.product_ids) ? b.product_ids : [];
      if (ids.length < 2 || !ids.every((id) => lineByProduct.has(id))) continue;
      if (!Number.isFinite(b.discount_pct) || b.discount_pct < 0 ||
        b.discount_pct > 100 ||
        Math.abs(b.discount_pct * 100 - Math.round(b.discount_pct * 100)) > 0.000001) continue;
      const sum = ids.reduce((a, id) => a + (lineByProduct.get(id) ?? 0), 0);
      const disc = Math.round((sum * b.discount_pct) / 100);
      if (disc > bundle_discount) {
        bundle_discount = disc;
        bundle_id = b.id;
      }
    }

    // Same account-bound service read as checkout. This remains a preview;
    // the finalizer reserves the single existing benefit atomically.
    let signup_discount = 0;
    let signup_pct = 0;
    try {
      const {readWelcomeEligibility}=await import("@/lib/store/welcome-eligibility.server");
      const {readFreeRewardQuote}=await import("@/lib/store/free-reward-quote.server");
      // The cart is not the canonical checkout quote. Do not show the legacy
      // welcome percentage for an account with a specific (even expired) grant.
      const reward = subtotal>0 ? await readFreeRewardQuote(supabaseAdmin as any,userId) : null;
      if(subtotal>0&&reward?.status==="none"&&await readWelcomeEligibility(supabaseAdmin as any,userId)){
        signup_pct=10;
        signup_discount=Math.round((Math.max(0,subtotal-bundle_discount)*signup_pct)/100);
      }
    }catch{
      throw new Error("CART_WELCOME_ELIGIBILITY_UNAVAILABLE");
    }

    const total = Math.max(0, subtotal - bundle_discount - signup_discount) + shipping;
    return {
      cartId,
      items: items ?? [],
      subtotal,
      shipping,
      total,
      free_above_cents: freeAbove,
      bundle_discount,
      bundle_id,
      signup_discount,
      signup_pct,
      all_digital: allDigital,
      shipping_rates: rates ?? [],
    };
  });

export const addToCart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => CommerceLineRequestSchema.extend({
    quantity: z.number().int().min(1).max(20).default(1),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const cartId = await getOrCreateCartId(supabase, userId);

    // Authoritative stock + sellability gate. The grid/PDP gate on
    // `purchasable` client-side, but this is the real guard (concurrent tabs,
    // stale UI, direct calls, archived SKUs). Service client: the catalogue is
    // no longer readable by `authenticated` (migration 20260907040000).
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: variant, error: vErr } = await supabaseAdmin
      .from("product_variants")
      .select(`stock, reserved, products:product_id(${CART_VARIANT_PRODUCT_SELECT})`)
      .eq("id", data.variant_id)
      .maybeSingle();
    if (vErr) throw new Error(vErr.message);
    if (!variant) throw new Error("This item is no longer available.");

    const { data: existing, error: existingError } = await supabaseAdmin
      .from("cart_items")
      .select("quantity")
      .eq("cart_id", cartId)
      .eq("variant_id", data.variant_id);
    if (existingError) throw new Error(existingError.message);

    const alreadyInCart = (existing ?? []).reduce((sum, item) => sum + item.quantity, 0);
    const desired = alreadyInCart + data.quantity;
    assertCartStockGate({
      quantity: desired,
      alreadyInCart,
      variant,
      product: asCartProduct((variant as any).products),
    });

    const product = (variant as any).products;
    let config = null;
    if (product?.customer_input_schema != null) {
      try { config = parsePublishedProductInput(product.customer_input_schema); }
      catch { throw new Error("Product configuration is unavailable. Please try again later."); }
    }
    // FR-A06: gate on the published input config being disabled, not on the slug.
    if (config && !config.enabled) {
      throw new Error("Kit printing is temporarily unavailable. Please check back later.");
    }
    if (data.customization && data.customization.config_revision !== config?.revision) {
      throw new Error("This product changed. Please reconfigure your kit.");
    }
    const configured = await buildProductCustomization(config, data.customization?.values ?? null, data.variant_id);
    const { error } = await supabaseAdmin.rpc("add_store_cart_line", {
      _cart_id: cartId, _user_id: userId, _variant_id: data.variant_id,
      _quantity: data.quantity, _line_key: configured?.line_key ?? "",
      _snapshot: configured?.customization ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const updateCartItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; quantity: number }) =>
    z.object({ id: z.string().uuid(), quantity: z.number().int().min(0).max(20) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    if (data.quantity === 0) {
      const { data: removed, error } = await supabase.from("cart_items").delete().eq("id", data.id).select("id").maybeSingle();
      if (error) throw new Error(error.message);
      if (removed?.id !== data.id) throw new Error("Your bag changed. Please try again.");
    } else {
      // Ownership is established with the customer's RLS-bound client before
      // accessing the privileged catalogue join. A zero-row write is not success.
      const { data: own, error: ownError } = await supabase.from("cart_items").select("id,cart_id").eq("id", data.id).maybeSingle();
      if (ownError) throw new Error(ownError.message);
      if (own?.id !== data.id || !own.cart_id) throw new Error("Your bag changed. Please try again.");
      // Stock gate on quantity bumps too (the +/- steppers in the cart).
      // Fail closed if the variant cannot be read: a missing join must not
      // skip the reservation check.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: row, error: rowErr } = await supabaseAdmin
        .from("cart_items")
        .select(
          `product_variants:variant_id(stock, reserved, products:product_id(${CART_VARIANT_PRODUCT_SELECT}))`,
        )
        .eq("id", data.id)
        .eq("cart_id", own.cart_id)
        .maybeSingle();
      if (rowErr) throw new Error(rowErr.message);
      const variant = (row as any)?.product_variants;
      if (!variant) throw new Error("This item is no longer available.");
      assertCartStockGate({
        quantity: data.quantity,
        variant,
        product: asCartProduct(variant.products),
      });
      const { data: changed, error } = await supabase
        .from("cart_items")
        .update({ quantity: data.quantity })
        .eq("id", data.id)
        .eq("cart_id", own.cart_id)
        .select("id,quantity")
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (changed?.id !== data.id || changed.quantity !== data.quantity) throw new Error("Your bag changed. Please try again.");
    }
    return { ok: true as const, id: data.id, quantity: data.quantity };
  });

export const clearCart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const cartId = await getOrCreateCartId(supabase, userId);
    const { error } = await supabase.from("cart_items").delete().eq("cart_id", cartId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
