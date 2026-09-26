import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (error) throw new Error(error.message);
  const roles = (data ?? []).map((r: any) => r.role);
  if (!roles.some((r: string) => r === "admin" || r === "store_manager")) {
    throw new Error("Admin access required");
  }
}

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
  const { data: pref } = await supabaseAdmin
    .from("admin_preview_prefs")
    .select("preview_version_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (!pref?.preview_version_id) return null;
  const { data: ver } = await supabaseAdmin
    .from("store_versions")
    .select("id, label, snapshot, created_at")
    .eq("id", pref.preview_version_id)
    .maybeSingle();
  return ver ?? null;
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
          "id, slug, title, description, price_cents, compare_at_price_cents, currency, status, is_active, preorder, metadata, customer_input_schema, spin_frames, video_url, video_poster_url, video_aspect, primary_media, club_id, created_at, early_access_until, product_images(url, position), product_variants(id, package_id, size, color, sku, stock, price_cents, product_packages:package_id(code, title, included_items, price_cents, campaign_eligible, sort))",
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
      products: products.data ?? [],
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
    return product;
  });

// ============ SANDBOX CART ============

async function ensurePreviewCart(userId: string) {
  const { data: existing } = await supabaseAdmin
    .from("preview_carts")
    .select("id")
    .eq("user_id", userId)
    .maybeSingle();
  if (existing) return existing.id as string;
  const { data: created, error } = await supabaseAdmin
    .from("preview_carts")
    .insert({ user_id: userId })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return created.id as string;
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
        "id, quantity, variant_id, product_variants:variant_id(id, size, color, price_cents, stock, product_packages:package_id(code, title), products:product_id(id, slug, title, price_cents, currency, product_kind, product_images(url, position)))",
      )
      .eq("cart_id", cartId);
    if (error) throw new Error(error.message);
    const items = (data ?? []).map((it: any) => {
      const variant = it.product_variants;
      const product = variant?.products;
      const unit = variant?.price_cents ?? product?.price_cents ?? 0;
      return {
        id: it.id,
        quantity: it.quantity,
        variant_id: it.variant_id,
        unit_price_cents: unit,
        line_cents: unit * it.quantity,
        variant: {
          size: variant?.size,
          color: variant?.color,
          stock: variant?.stock,
          package_title: variant?.product_packages?.title ?? null,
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
            (product?.product_images ?? []).sort((a: any, b: any) => a.position - b.position)[0]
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
    z
      .object({
        variant_id: z.string().uuid(),
        quantity: z.number().int().min(1).max(20).default(1),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const cartId = await ensurePreviewCart(userId);
    const { data: existing } = await supabaseAdmin
      .from("preview_cart_items")
      .select("id, quantity")
      .eq("cart_id", cartId)
      .eq("variant_id", data.variant_id)
      .maybeSingle();
    if (existing) {
      const { error } = await supabaseAdmin
        .from("preview_cart_items")
        .update({ quantity: existing.quantity + data.quantity })
        .eq("id", existing.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabaseAdmin
        .from("preview_cart_items")
        .insert({ cart_id: cartId, variant_id: data.variant_id, quantity: data.quantity });
      if (error) throw new Error(error.message);
    }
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
    if (data.quantity === 0) {
      const { error } = await supabaseAdmin.from("preview_cart_items").delete().eq("id", data.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabaseAdmin
        .from("preview_cart_items")
        .update({ quantity: data.quantity })
        .eq("id", data.id);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

export const clearPreviewCart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const cartId = await ensurePreviewCart(userId);
    const { error } = await supabaseAdmin.from("preview_cart_items").delete().eq("cart_id", cartId);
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
        "quantity, variant_id, product_variants:variant_id(price_cents, size, color, products:product_id(title, price_cents, currency))",
      )
      .eq("cart_id", cartId);
    if (itemsErr) throw new Error(itemsErr.message);
    if (!items || items.length === 0) throw new Error("Cart is empty");

    const lineItems = items.map((it: any) => {
      const variant = it.product_variants;
      const product = variant?.products;
      const unit = variant?.price_cents ?? product?.price_cents ?? 0;
      const variantLabel = [variant?.size, variant?.color].filter(Boolean).join(" / ") || null;
      return {
        variant_id: it.variant_id,
        quantity: it.quantity,
        unit_price_cents: unit,
        product_title: product?.title ?? "Item",
        variant_label: variantLabel,
      };
    });

    const subtotal = lineItems.reduce((s, it) => s + it.unit_price_cents * it.quantity, 0);
    const shipping = subtotal >= 25000 ? 0 : 1500; // simple rule for sandbox
    const total = subtotal + shipping;

    const { data: order, error: orderErr } = await supabaseAdmin
      .from("preview_orders")
      .insert({
        user_id: userId,
        status: "pending",
        subtotal_cents: subtotal,
        shipping_cents: shipping,
        total_cents: total,
        currency: "MYR",
        payment_method: data.payment_method,
        shipping_name: data.shipping_name,
        shipping_phone: data.shipping_phone,
        shipping_address: data.shipping_address,
        shipping_city: data.shipping_city,
        shipping_postcode: data.shipping_postcode,
        shipping_country: data.shipping_country,
        notes: data.notes ?? null,
      })
      .select()
      .single();
    if (orderErr) throw new Error(orderErr.message);

    const itemRows = lineItems.map((li) => ({ ...li, order_id: order.id }));
    const { error: itemsInsErr } = await supabaseAdmin.from("preview_order_items").insert(itemRows);
    if (itemsInsErr) throw new Error(itemsInsErr.message);

    // Clear sandbox cart
    await supabaseAdmin.from("preview_cart_items").delete().eq("cart_id", cartId);

    return { order_id: order.id, total_cents: total, currency: "MYR" };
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
    if (!order) throw new Error("Order not found");
    return order;
  });

// ============ SIMULATED HITPAY TERMINAL ============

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

    const newStatus = data.outcome === "success" ? "paid" : "failed";
    const { error: updErr } = await supabaseAdmin
      .from("preview_orders")
      .update({
        status: newStatus,
        payment_outcome: data.outcome,
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id);
    if (updErr) throw new Error(updErr.message);

    return { ok: true, status: newStatus, simulated: true, provider: "hitpay" };
  });
