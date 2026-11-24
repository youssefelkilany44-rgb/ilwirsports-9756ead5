import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { CommerceQuoteRequestSchema } from "./commerce-quote.functions";
import { CommerceLineRequestSchema, cartRowsToQuoteItems } from "./commerce-line-request";
import { overlayPreviewInputDrafts, resolveStorePreviewQuote } from "./store-preview-quote.server";
import { storePermissionsForRoles } from "./store-admin-permissions";

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (error) throw new Error(error.message);
  const roles = (data ?? []).map((r: any) => r.role);
  if (!storePermissionsForRoles(roles).edit) {
    throw new Error("Admin access required");
  }
}

export const getPreviewCommerceQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => CommerceQuoteRequestSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const version = await getPinnedVersion(context.userId);
    return resolveStorePreviewQuote(supabaseAdmin, data, version?.snapshot);
  });

async function enrichPreviewVariants(variants: any[]) {
  const packageIds = Array.from(
    new Set(variants.map((variant) => variant.package_id).filter(Boolean)),
  ) as string[];
  if (packageIds.length === 0) return variants;
  const { data, error } = await (supabaseAdmin as any)
    .from("product_packages")
    .select("id, code, title, included_items, price_cents, campaign_eligible, sort")
    .in("id", packageIds);
  if (error) return variants;
  const byId = new Map((data ?? []).map((pkg: any) => [pkg.id, pkg]));
  return variants.map((variant) => ({
    ...variant,
    product_packages: byId.get(variant.package_id) ?? null,
  }));
}

// ============ PREVIEW VERSION PREF ============

async function getPinnedVersion(userId: string) {
  const { data: pref, error: prefError } = await supabaseAdmin
    .from("admin_preview_prefs")
    .select("preview_version_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (prefError) throw new Error("Preview version preference is unavailable");
  if (!pref?.preview_version_id) return null;
  const { data: ver, error: versionError } = await supabaseAdmin
    .from("store_versions")
    .select("id, label, snapshot, created_at")
    .eq("id", pref.preview_version_id)
    .maybeSingle();
  if (versionError || !ver) throw new Error("The pinned preview version is unavailable");
  return ver;
}

export const getPreviewVersionPref = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const ver = await getPinnedVersion(userId);
    return {
      pinned: ver ? { id: ver.id, label: ver.label, created_at: ver.created_at } : null,
    };
  });

export const setPreviewVersionPref = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => z.object({ version_id: z.string().uuid().nullable() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { error } = await supabaseAdmin.from("admin_preview_prefs").upsert({
      user_id: userId,
      preview_version_id: data.version_id,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============ STOREFRONT (admin sees drafts + published, OR pinned snapshot) ============

export const getPreviewStorefront = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);

    const ver = await getPinnedVersion(userId);
    if (ver?.snapshot) {
      const snap: any = ver.snapshot;
      const imagesByProduct = new Map<string, any[]>();
      for (const img of snap.images ?? []) {
        const arr = imagesByProduct.get(img.product_id) ?? [];
        arr.push({ url: img.url, position: img.position ?? 0 });
        imagesByProduct.set(img.product_id, arr);
      }
      const variantsByProduct = new Map<string, any[]>();
      const snapshotVariants = await enrichPreviewVariants(snap.variants ?? []);
      for (const v of snapshotVariants) {
        const arr = variantsByProduct.get(v.product_id) ?? [];
        arr.push({
          id: v.id,
          package_id: v.package_id ?? null,
          size: v.size,
          color: v.color,
          sku: v.sku ?? null,
          stock: v.stock,
          price_cents: v.price_cents,
          product_packages: v.product_packages ?? null,
        });
        variantsByProduct.set(v.product_id, arr);
      }
      const products = (snap.products ?? []).map((p: any) => ({
        id: p.id,
        slug: p.slug,
        title: p.title,
        description: p.description,
        price_cents: p.price_cents,
        compare_at_price_cents: p.compare_at_price_cents ?? null,
        currency: p.currency,
        status: p.status,
        is_active: p.is_active,
        preorder: p.preorder ?? false,
        created_at: p.created_at ?? null,
        early_access_until: p.early_access_until ?? null,
        club_id: p.club_id ?? null,
        metadata: p.metadata ?? null,
        customer_input_schema: p.customer_input_schema ?? null,
        spin_frames: p.spin_frames ?? null,
        video_url: p.video_url ?? null,
        video_poster_url: p.video_poster_url ?? null,
        thumb_url: p.thumb_url ?? null,
        video_aspect: p.video_aspect ?? null,
        primary_media: p.primary_media ?? "image",
        product_images: imagesByProduct.get(p.id) ?? [],
        product_variants: variantsByProduct.get(p.id) ?? [],
      }));
      return {
        products,
        collections: snap.collections ?? [],
        sections: snap.sections ?? [],
        pinned_version: { id: ver.id, label: ver.label },
      };
    }

    const [products, collections, sections] = await Promise.all([
      supabaseAdmin
        .from("products")
        .select(
          "id, slug, title, description, price_cents, compare_at_price_cents, currency, status, is_active, preorder, metadata, customer_input_schema, spin_frames, video_url, video_poster_url, thumb_url, video_aspect, primary_media, club_id, created_at, early_access_until, product_images(id, url, alt, position), product_variants(id, package_id, size, color, sku, stock, price_cents, product_packages:package_id(code, title, included_items, price_cents, campaign_eligible, sort))",
        )
        .neq("status", "archived")
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("store_collections")
        .select("*")
        .neq("status", "archived")
        .order("sort", { ascending: true }),
      supabaseAdmin
        .from("store_homepage_sections")
        .select("*")
        .neq("status", "archived")
        .order("sort", { ascending: true }),
    ]);

    if (products.error) throw new Error(products.error.message);
    if (collections.error) throw new Error(collections.error.message);
    if (sections.error) throw new Error(sections.error.message);

    return {
      products: await overlayPreviewInputDrafts(supabaseAdmin, products.data ?? []),
      collections: collections.data ?? [],
      sections: sections.data ?? [],
      pinned_version: null as any,
    };
  });

export const getPreviewProduct = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { slug: string }) => z.object({ slug: z.string().min(1).max(120) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);

    const ver = await getPinnedVersion(userId);
    if (ver?.snapshot) {
      const snap: any = ver.snapshot;
      const product = (snap.products ?? []).find((p: any) => p.slug === data.slug);
      if (!product) throw new Error("Product not found in pinned version");
      const product_images = (snap.images ?? []).filter((i: any) => i.product_id === product.id);
      const product_variants = await enrichPreviewVariants(
        (snap.variants ?? []).filter((v: any) => v.product_id === product.id),
      );
      return { ...product, product_images, product_variants };
    }

    const { data: product, error } = await supabaseAdmin
      .from("products")
      .select(
        "*, product_images(*), product_variants(*, product_packages:package_id(code, title, included_items, price_cents, campaign_eligible, sort))",
      )
      .eq("slug", data.slug)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!product) throw new Error("Product not found");
    return (await overlayPreviewInputDrafts(supabaseAdmin, [product]))[0];
  });

// ============ SANDBOX CART ============

async function ensurePreviewCart(userId: string) {
  const { data: created, error } = await supabaseAdmin.rpc("ensure_store_preview_cart", { _actor: userId });
  if (error) throw new Error(error.message);
  return created as string;
}

export const getPreviewCart = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const cartId = await ensurePreviewCart(userId);
    const { data, error } = await supabaseAdmin
      .from("preview_cart_items")
      .select(
        "id, quantity, variant_id, line_key, customer_input_snapshot, product_variants:variant_id(id, size, color, price_cents, stock, product_packages:package_id(code, title), products:product_id(id, slug, title, price_cents, currency, product_kind, product_images(url, position)))",
      )
      .eq("cart_id", cartId);
    if (error) throw new Error(error.message);
    const version = await getPinnedVersion(userId);
    const snapshot: any = version?.snapshot;
    const items = (data ?? []).map((it: any) => {
      const variant = snapshot?.variants?.find((v: any) => v.id === it.variant_id) ?? it.product_variants;
      const product = snapshot?.products?.find((p: any) => p.id === variant?.product_id) ?? it.product_variants?.products;
      const unit = variant?.price_cents ?? product?.price_cents ?? 0;
      return {
        id: it.id,
        quantity: it.quantity,
        variant_id: it.variant_id,
        line_key: it.line_key,
        customer_input_snapshot: it.customer_input_snapshot,
        unit_price_cents: unit,
        line_cents: unit * it.quantity,
        variant: {
          size: variant?.size,
          color: variant?.color,
          stock: variant?.stock,
          package_title: variant?.product_packages?.title ?? it.product_variants?.product_packages?.title ?? null,
        },
        product: {
          id: product?.id,
          slug: product?.slug,
          title: product?.title,
          currency: product?.currency ?? "MYR",
          // product_kind was projected but never mapped, so every preview line
          // looked physical to the caller — including the digital Power-Ups
          // that must not attract shipping.
          kind: (product?.product_kind as "physical" | "power_up" | undefined) ?? "physical",
          image_url:
            (snapshot ? (snapshot.images ?? []).filter((image: any) => image.product_id === product?.id)
              : (product?.product_images ?? [])).slice().sort((a: any, b: any) => a.position - b.position)[0]
              ?.url ?? null,
        },
      };
    });
    const subtotal = items.reduce((s, it) => s + it.line_cents, 0);
    // Shipping comes from shipping_rates, the same row the authoritative quote
    // reads. The preview cart used to compute it in the browser as
    // `subtotal >= 25000 ? 0 : 1000` — a second pricing policy, frozen in a
    // component, that would keep quoting RM10/free-over-RM250 after the owner
    // changed the real rate. Preview is where the owner checks numbers before
    // going live, so a wrong number there is a wrong decision.
    const physical = items.some((item: any) => item.product.kind !== "power_up");
    let shipping = 0;
    let freeAbove: number | null = null;
    if (physical && subtotal > 0) {
      const { data: rate, error: rateError } = await supabaseAdmin
        .from("shipping_rates")
        .select("rate_cents, free_above_cents")
        .eq("region", "MY")
        .maybeSingle();
      // Fail loudly: a preview that silently shows RM0 shipping is the bug.
      if (rateError) throw new Error(`PREVIEW_SHIPPING_UNAVAILABLE:${rateError.message}`);
      if (!rate) throw new Error("PREVIEW_SHIPPING_UNAVAILABLE:no MY shipping rate configured");
      freeAbove = rate.free_above_cents ?? null;
      shipping = freeAbove !== null && subtotal >= freeAbove ? 0 : (rate.rate_cents ?? 0);
    }
    return {
      cart_id: cartId,
      items,
      subtotal_cents: subtotal,
      shipping_cents: shipping,
      free_above_cents: freeAbove,
      total_cents: subtotal + shipping,
    };
  });

export const addPreviewCartItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    CommerceLineRequestSchema.extend({ quantity: z.number().int().min(1).max(20).default(1) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const cartId = await ensurePreviewCart(userId);
    const version = await getPinnedVersion(userId);
    const quote = await resolveStorePreviewQuote(supabaseAdmin, { items: [data] }, version?.snapshot);
    const line = quote.lines.find((item) => item.variant_id === data.variant_id && !item.gift_offer_id)!;
    const { error } = await supabaseAdmin.rpc("add_store_preview_line", {
      _actor: userId, _cart: cartId, _variant: data.variant_id, _quantity: data.quantity,
      _line_key: line.line_key ?? "", _snapshot: line.customization ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const updatePreviewCartItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z.object({ id: z.string().uuid(), quantity: z.number().int().min(0).max(20) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const cartId = await ensurePreviewCart(userId);
    const { error } = await supabaseAdmin.rpc("mutate_store_preview_cart", {
      _actor: userId, _cart: cartId, _item: data.id, _quantity: data.quantity,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const clearPreviewCart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const cartId = await ensurePreviewCart(userId);
    const { error } = await supabaseAdmin.rpc("mutate_store_preview_cart", {
      _actor: userId, _cart: cartId, _item: null as unknown as string, _quantity: null as unknown as number,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============ SANDBOX CHECKOUT ============

const shippingSchema = z.object({
  shipping_name: z.string().min(1).max(120),
  shipping_phone: z.string().min(3).max(40),
  shipping_address: z.string().min(3).max(240),
  shipping_city: z.string().min(1).max(120),
  shipping_postcode: z.string().min(2).max(20),
  shipping_country: z.string().min(2).max(40).default("MY"),
  notes: z.string().max(500).optional(),
});

export const createPreviewCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    shippingSchema
      .extend({
        payment_method: z.enum(["hitpay_card", "hitpay_duitnow", "manual"]).default("hitpay_card"),
        expected_quote_hash: z.string().regex(/^[a-f0-9]{64}$/),
        reward_code: z.string().trim().min(2).max(40).nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const cartId = await ensurePreviewCart(userId);

    const { data: items, error: itemsErr } = await supabaseAdmin
      .from("preview_cart_items")
      .select(
        "id, quantity, variant_id, line_key, customer_input_snapshot",
      )
      .eq("cart_id", cartId);
    if (itemsErr) throw new Error(itemsErr.message);
    if (!items || items.length === 0) throw new Error("Cart is empty");

    const version = await getPinnedVersion(userId);
    const quote = await resolveStorePreviewQuote(supabaseAdmin, {
      items: cartRowsToQuoteItems(items), shipping_country: data.shipping_country,
      reward_code: data.reward_code,
    }, version?.snapshot);
    if (quote.quote_hash !== data.expected_quote_hash) {
      throw new Error("Your preview changed. Return to checkout and review it again.");
    }
    const { data: variants, error: variantError } = await supabaseAdmin.from("product_variants")
      .select("id, product_id, size, color, products:product_id(title), product_packages:package_id(title)")
      .in("id", [...new Set(quote.lines.map((line) => line.variant_id))]);
    if (variantError) throw new Error("Preview item details are unavailable");
    const byId = new Map((variants ?? []).map((variant: any) => [variant.id, variant]));
    const snapshot: any = version?.snapshot;
    const lineItems = quote.lines.map((line) => {
      const current: any = byId.get(line.variant_id);
      const variant = snapshot?.variants?.find((v: any) => v.id === line.variant_id) ?? current;
      const product = snapshot?.products?.find((p: any) => p.id === variant?.product_id) ?? current?.products;
      if (!variant || !product) throw new Error("Preview item details are unavailable");
      return { variant_id: line.variant_id, quantity: line.quantity,
        unit_price_cents: line.unit_price_cents, product_title: product.title,
        variant_label: [current?.product_packages?.title, variant.size, variant.color].filter(Boolean).join(" / ") || null,
        line_key: line.line_key ?? "", customer_input_snapshot: line.customization ?? null };
    });
    const expectedRows = items.map((item: any) => ({ id: item.id, variant_id: item.variant_id,
      quantity: item.quantity, line_key: item.line_key ?? "", customer_input_snapshot: item.customer_input_snapshot ?? null,
    })).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    const { data: orderId, error } = await supabaseAdmin.rpc("checkout_store_preview_cart", {
      _actor: userId, _cart: cartId, _expected_rows: expectedRows, _quote: quote,
      _items: lineItems, _shipping: data,
    });
    if (error) throw new Error(error.message);
    return { order_id: orderId as string, total_cents: quote.grand_total_cents, currency: quote.currency };
  });

export const getPreviewOrder = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { data: order, error } = await supabaseAdmin
      .from("preview_orders")
      .select("*, preview_order_items(*)")
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    // D3-F7: a missing sandbox order is an ABSENCE, not a failure. Throwing
    // here turned the route's own empty panel into an error boundary and logged
    // "Order not found" as an application error three times per visit. The
    // caller renders `isEmpty={!order}`; a real database error still throws
    // above, so the two states stay distinguishable.
    if (!order) return null;
    return order;
  });

// ============ SIMULATED HITPAY TERMINAL ============

/**
 * D3-F8 — a sandbox order may only be settled as paid if it actually has
 * lines. Phase D found 12 sandbox orders carrying a paid total and no items:
 * the simulator was willing to settle an empty basket, and every sandbox
 * report then counted it as a successful sale.
 *
 * Pure on purpose, so the rule can be asserted without a database. Returns the
 * refusal message, or null when the settlement may proceed.
 */
export function previewSettlementRefusal(
  status: string,
  itemCount: number,
  outcome: "success" | "failure",
): string | null {
  // A failure has nothing to misreport, and an already-settled order is a
  // replay of the same click — neither is the defect.
  if (outcome !== "success") return null;
  if (status !== "pending") return null;
  if (itemCount > 0) return null;
  return "PREVIEW_ORDER_HAS_NO_ITEMS: a sandbox order with no lines cannot be marked paid.";
}

export const simulatePreviewPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z
      .object({
        order_id: z.string().uuid(),
        outcome: z.enum(["success", "failure"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);

    const { data: order, error: getErr } = await supabaseAdmin
      .from("preview_orders")
      .select("id, user_id, status")
      .eq("id", data.order_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (getErr) throw new Error(getErr.message);
    if (!order) throw new Error("Order not found");
    if (order.status !== "pending") {
      return { ok: true, status: order.status };
    }

    // D3-F8: count the lines before settling. A paid order with no items is
    // indistinguishable from a real sale in every sandbox report, so the
    // simulator refuses to produce one.
    const { count: itemCount, error: countErr } = await supabaseAdmin
      .from("preview_order_items")
      .select("id", { count: "exact", head: true })
      .eq("order_id", order.id);
    if (countErr) throw new Error(countErr.message);
    const refusal = previewSettlementRefusal(order.status, itemCount ?? 0, data.outcome);
    if (refusal) throw new Error(refusal);

    const newStatus = data.outcome === "success" ? "paid" : "failed";
    const { data: updated, error: updErr } = await supabaseAdmin
      .from("preview_orders")
      .update({
        status: newStatus,
        payment_outcome: data.outcome,
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id)
      .eq("user_id", userId)
      .eq("status", "pending")
      .select("status")
      .maybeSingle();
    if (updErr) throw new Error(updErr.message);
    if (updated) return { ok: true, status: updated.status, simulated: true, provider: "hitpay" };
    const { data: settled, error: settledError } = await supabaseAdmin.from("preview_orders")
      .select("status").eq("id", order.id).eq("user_id", userId).maybeSingle();
    if (settledError || !settled) throw new Error("Preview payment status is unavailable");
    return { ok: true, status: settled.status, simulated: true, provider: "hitpay" };
  });
