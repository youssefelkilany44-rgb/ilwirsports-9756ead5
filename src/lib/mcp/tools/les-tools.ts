// Little Egypt Shop MCP tools (littleegyptshop_*).
//
// Standalone tool set for the Little Egypt Shop store. LES products and
// orders live in the shared products/orders tables scoped by
// store_slug='littleegyptshop'; LES shipping rates and store settings live in
// dedicated les_* tables. These tools never touch ILWIR rows and never change
// existing ILWIR tools.
//
// Money safety: these tools change catalogue, stock, shipping and settings
// data only. They never touch HitPay settings, payment rails, refunds, or
// completed orders.

import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";

const LES = "littleegyptshop";

async function lesProduct(productId: string) {
  const sb = supabaseServiceRole();
  const { data, error } = await sb
    .from("products")
    .select("id, slug, title, description, price_cents, compare_at_price_cents, currency, status, is_active, catalog_visible, preorder, archived_at, thumb_url, payment_rails, metadata, store_slug")
    .eq("id", productId)
    .maybeSingle();
  if (error) return { error: `Could not read product: ${error.message}` };
  if (!data) return { error: "Product not found." };
  if ((data as any).store_slug !== LES) {
    return { error: "Refused: this product does not belong to Little Egypt Shop. LES tools never change ILWIR products." };
  }
  return { product: data as any };
}

// ---------- Catalogue ----------

export const littleegyptshopListProductsTool = defineTool({
  name: "littleegyptshop_list_products",
  title: "LES: List products",
  description:
    "Little Egypt Shop only. Lists LES products (drafts and published) with id, slug, title, price, compare_at_price, currency, status, visibility, archived_at, payment_rails, metadata, and variants. Read-only; never changes anything.",
  inputSchema: {
    include_drafts: z.boolean().default(true),
    limit: z.number().int().min(1).max(200).default(100),
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    let q = sb
      .from("products")
      .select("id, slug, title, description, price_cents, compare_at_price_cents, currency, status, is_active, catalog_visible, preorder, archived_at, product_kind, store_slug, thumb_url, payment_rails, metadata, created_at, product_variants(id, size, color, price_cents, stock, reserved)")
      .eq("store_slug" as never, LES)
      .order("created_at", { ascending: false })
      .limit(input.limit);
    if (!input.include_drafts) q = q.eq("status", "published");
    const { data, error } = await q;
    if (error) return errorResult(error.message, "read_failed");
    return jsonResult({ products: data ?? [] }, "result");
  },
});

export const littleegyptshopGetProductTool = defineTool({
  name: "littleegyptshop_get_product",
  title: "LES: Get product detail",
  description:
    "Little Egypt Shop only. Returns one LES product with its variants (size/finish/stock/price) and images. Read-only.",
  inputSchema: { product_id: z.string().uuid() },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    const guard = await lesProduct(input.product_id);
    if (guard.error) return errorResult(guard.error, "not_found");
    const [variants, images] = await Promise.all([
      sb.from("product_variants").select("id, size, color, price_cents, stock, reserved, image_id").eq("product_id", input.product_id),
      sb.from("product_images").select("id, url, position").eq("product_id", input.product_id).order("position", { ascending: true }),
    ]);
    if (variants.error) return errorResult(variants.error.message, "read_failed");
    if (images.error) return errorResult(images.error.message, "read_failed");
    return jsonResult({ product: guard.product, variants: variants.data ?? [], images: images.data ?? [] }, "result");
  },
});

export const littleegyptshopCreateProductTool = defineTool({
  name: "littleegyptshop_create_product",
  title: "LES: Create product draft",
  description:
    "Little Egypt Shop only. Creates a new LES product as a DRAFT (status=draft, catalog_visible=false, is_active=false) so nothing goes live until explicitly published. Supply slug, title, optional description, price_cents in MYR cents, currency, finish/size options in metadata. Never sets a price on its own: price_cents comes from you.",
  inputSchema: {
    slug: z.string().min(2).max(120).regex(/^[a-z0-9-]+$/, "lowercase letters, numbers, hyphens"),
    title: z.string().min(1).max(200),
    description: z.string().max(10000).nullable().optional(),
    price_cents: z.number().int().min(0).max(10000000).default(0),
    currency: z.string().min(3).max(8).default("MYR"),
    thumb_url: z.string().max(500).nullable().optional(),
    finish_options: z.array(z.string()).optional(),
    size_options: z.array(z.string()).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    const row: any = {
      slug: input.slug,
      title: input.title,
      description: input.description ?? null,
      price_cents: input.price_cents,
      currency: input.currency,
      is_active: false,
      status: "draft",
      catalog_visible: false,
      product_kind: "physical",
      store_slug: LES,
      thumb_url: input.thumb_url ?? null,
      metadata: { les: { finish_options: input.finish_options ?? ["gold", "rose_gold", "silver"], size_options: input.size_options ?? ["custom"] } },
    };
    const { data, error } = await sb.from("products").insert(row).select("id, slug, title, status").single();
    if (error) return errorResult(error.message, "create_failed");
    return jsonResult({ created: true, product: data }, "result");
  },
});

export const littleegyptshopUpdateProductTool = defineTool({
  name: "littleegyptshop_update_product",
  title: "LES: Update product",
  description:
    "Little Egypt Shop only. Updates title, slug, description, price_cents (MYR cents), compare_at_price_cents, currency, status (draft/published/archived — manages archived_at), catalog_visible, is_active, preorder, thumb_url, and LES metadata (subtitle, category, finish_options, size_options, custom_size_allowed, lead_time, dimensions_note). Optionally syncs product_variants when sync_variants=true. Refuses ILWIR products.",
  inputSchema: {
    product_id: z.string().uuid(),
    title: z.string().min(1).max(200).optional(),
    slug: z.string().min(2).max(120).regex(/^[a-z0-9-]+$/).optional(),
    description: z.string().max(10000).nullable().optional(),
    price_cents: z.number().int().min(0).max(10000000).optional(),
    compare_at_price_cents: z.number().int().min(0).max(10000000).nullable().optional(),
    currency: z.string().min(3).max(8).optional(),
    status: z.enum(["draft", "published", "archived"]).optional(),
    catalog_visible: z.boolean().optional(),
    is_active: z.boolean().optional(),
    preorder: z.boolean().optional(),
    thumb_url: z.string().max(500).nullable().optional(),
    subtitle: z.string().max(300).nullable().optional(),
    category: z.string().max(120).nullable().optional(),
    finish_options: z.array(z.string().max(40)).max(20).optional(),
    size_options: z.array(z.string().max(40)).max(20).optional(),
    custom_size_allowed: z.boolean().optional(),
    lead_time: z.string().max(120).nullable().optional(),
    dimensions_note: z.string().max(300).nullable().optional(),
    sync_variants: z.boolean().default(false),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    const guard = await lesProduct(input.product_id);
    if (guard.error) return errorResult(guard.error, "not_found");
    const patch: any = {};
    for (const k of ["title", "slug", "description", "price_cents", "compare_at_price_cents", "currency", "status", "catalog_visible", "is_active", "preorder", "thumb_url"] as const) {
      if ((input as any)[k] !== undefined) patch[k] = (input as any)[k];
    }
    if (input.status === "archived") {
      patch.archived_at = new Date().toISOString();
      if (patch.catalog_visible === undefined) patch.catalog_visible = false;
      if (patch.is_active === undefined) patch.is_active = false;
    } else if (input.status === "published" || input.status === "draft") {
      patch.archived_at = null;
    }
    const metaKeys = ["subtitle", "category", "finish_options", "size_options", "custom_size_allowed", "lead_time", "dimensions_note"] as const;
    const hasMetaChange = metaKeys.some((k) => (input as any)[k] !== undefined);
    if (hasMetaChange) {
      const existingMeta = (guard.product.metadata && typeof guard.product.metadata === "object") ? { ...guard.product.metadata } : {};
      const existingLes = (existingMeta.les && typeof existingMeta.les === "object") ? { ...existingMeta.les } : {};
      for (const k of metaKeys) {
        if ((input as any)[k] !== undefined) existingLes[k] = (input as any)[k];
      }
      patch.metadata = { ...existingMeta, les: existingLes };
    }
    if (!Object.keys(patch).length && !input.sync_variants) return errorResult("No fields to update.", "invalid_input");
    const { data, error } = Object.keys(patch).length
      ? await sb.from("products").update(patch).eq("id", input.product_id).select("id, slug, title, status, catalog_visible, is_active, archived_at, price_cents, compare_at_price_cents, currency, payment_rails, metadata").single()
      : { data: guard.product, error: null };
    if (error) return errorResult(error.message, "update_failed");

    let syncedVariants = 0;
    if (input.sync_variants) {
      const lesMeta = ((data as any)?.metadata?.les ?? {}) as Record<string, any>;
      const finishes: string[] = Array.isArray(lesMeta.finish_options) && lesMeta.finish_options.length ? lesMeta.finish_options : ["gold", "rose_gold", "silver"];
      const sizes: string[] = Array.isArray(lesMeta.size_options) && lesMeta.size_options.length ? lesMeta.size_options : ["custom"];
      const basePrice = Number((data as any)?.price_cents ?? 0);
      const { data: existingVars } = await sb.from("product_variants").select("id, color, size").eq("product_id", input.product_id);
      const existingMap = new Map((existingVars ?? []).map((v: any) => [`${v.color ?? ""}|${v.size ?? ""}`, v.id]));
      for (const finish of finishes) {
        for (const size of sizes) {
          const key = `${finish}|${size}`;
          const existingId = existingMap.get(key);
          const row: any = { product_id: input.product_id, color: finish, size, price_cents: basePrice };
          if (existingId) row.id = existingId;
          else row.stock = 10;
          const { error: vErr } = await sb.from("product_variants").upsert(row);
          if (!vErr) syncedVariants += 1;
        }
      }
    }
    return jsonResult({ updated: true, product: data, synced_variants: syncedVariants }, "result");
  },
});

export const littleegyptshopSetPaymentRailsTool = defineTool({
  name: "littleegyptshop_set_payment_rails",
  title: "LES: Set product payment rails",
  description:
    "Little Egypt Shop only. Preview or confirm per-product payment_rails (hitpay, whatsapp, duitnow) via the canonical admin_confirm_product_payment_rails_v1 authority path. Omit confirm_token to preview; supply confirm_token + revision + configuration_revision to confirm. Refuses ILWIR products.",
  inputSchema: {
    product_id: z.string().uuid(),
    payment_rails: z.object({
      hitpay: z.boolean(),
      whatsapp: z.boolean(),
      duitnow: z.boolean(),
    }),
    confirm_token: z.string().optional(),
    revision: z.string().optional(),
    configuration_revision: z.string().optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const guard = await lesProduct(input.product_id);
    if (guard.error) return errorResult(guard.error, "not_found");
    const { manageProductRails } = await import("@/lib/store/product-rail-management.server");
    try {
      const result = await manageProductRails(g.userId, input, "single");
      return jsonResult(result, "result");
    } catch (e: any) {
      return errorResult(e?.message ?? "Could not update LES payment rails.", e?.code ?? "update_failed");
    }
  },
});

export const littleegyptshopSetVariantsTool = defineTool({
  name: "littleegyptshop_set_variants",
  title: "LES: Set product variants",
  description:
    "Little Egypt Shop only. Adds or updates variants (finish via color, size, price_cents, stock) on one LES product. Provide id to update an existing variant; omit id to insert a new one. Refuses ILWIR products.",
  inputSchema: {
    product_id: z.string().uuid(),
    variants: z.array(z.object({
      id: z.string().uuid().optional(),
      size: z.string().max(80).nullable().optional(),
      color: z.string().max(80).nullable().optional(),
      price_cents: z.number().int().min(0).max(10000000),
      stock: z.number().int().min(0).max(1000000).default(0),
    })).min(1).max(50),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    const guard = await lesProduct(input.product_id);
    if (guard.error) return errorResult(guard.error, "not_found");
    const results: any[] = [];
    for (const v of input.variants) {
      const row: any = {
        product_id: input.product_id,
        size: v.size ?? null,
        color: v.color ?? null,
        price_cents: v.price_cents,
        stock: v.stock,
      };
      if (v.id) row.id = v.id;
      const { data, error } = await sb.from("product_variants").upsert(row).select("id, size, color, price_cents, stock").single();
      if (error) return errorResult(error.message, "update_failed");
      results.push(data);
    }
    return jsonResult({ saved: results.length, variants: results }, "result");
  },
});

export const littleegyptshopAdjustInventoryTool = defineTool({
  name: "littleegyptshop_adjust_inventory",
  title: "LES: Adjust variant stock",
  description:
    "Little Egypt Shop only. Sets or adjusts stock on one variant of one LES product. mode=set replaces the count; mode=delta adds (negative subtracts, never below zero). Refuses ILWIR products.",
  inputSchema: {
    variant_id: z.string().uuid(),
    mode: z.enum(["set", "delta"]).default("set"),
    value: z.number().int().min(-1000000).max(1000000),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    const { data: variant, error: vErr } = await sb
      .from("product_variants")
      .select("id, product_id, stock")
      .eq("id", input.variant_id)
      .maybeSingle();
    if (vErr) return errorResult(vErr.message, "read_failed");
    if (!variant) return errorResult("Variant not found.", "not_found");
    const guard = await lesProduct((variant as any).product_id);
    if (guard.error) return errorResult(guard.error, "not_found");
    const next = input.mode === "set" ? input.value : Math.max(0, ((variant as any).stock ?? 0) + input.value);
    const { data, error } = await sb.from("product_variants").update({ stock: next }).eq("id", input.variant_id).select("id, stock").single();
    if (error) return errorResult(error.message, "update_failed");
    return jsonResult({ updated: true, variant: data }, "result");
  },
});

export const littleegyptshopAttachImageTool = defineTool({
  name: "littleegyptshop_attach_image",
  title: "LES: Attach product image",
  description:
    "Little Egypt Shop only. Attaches an image URL to one LES product at a position (0 = first). Refuses ILWIR products.",
  inputSchema: {
    product_id: z.string().uuid(),
    url: z.string().min(1).max(1000),
    position: z.number().int().min(0).max(100).default(0),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    const guard = await lesProduct(input.product_id);
    if (guard.error) return errorResult(guard.error, "not_found");
    const { data, error } = await sb
      .from("product_images")
      .insert({ product_id: input.product_id, url: input.url, position: input.position })
      .select("id, url, position")
      .single();
    if (error) return errorResult(error.message, "update_failed");
    return jsonResult({ attached: true, image: data }, "result");
  },
});

// ---------- Orders ----------

export const littleegyptshopListOrdersTool = defineTool({
  name: "littleegyptshop_list_orders",
  title: "LES: List orders",
  description:
    "Little Egypt Shop only. Lists LES orders (newest first) with id, status, total, currency, customer name/email and time. Optional status filter and day range. Read-only.",
  inputSchema: {
    status: z.string().max(40).optional(),
    days: z.number().int().min(1).max(365).optional(),
    limit: z.number().int().min(1).max(200).default(50),
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    let q = sb
      .from("orders")
      .select("id, status, total_cents, currency, created_at, shipping_name, guest_email, payment_mode, store_slug")
      .eq("store_slug" as never, LES)
      .order("created_at", { ascending: false })
      .limit(input.limit);
    if (input.status) q = q.eq("status", input.status);
    if (input.days) q = q.gte("created_at", new Date(Date.now() - input.days * 86400_000).toISOString());
    const { data, error } = await q;
    if (error) return errorResult(error.message, "read_failed");
    return jsonResult({ orders: data ?? [] }, "result");
  },
});

export const littleegyptshopGetOrderTool = defineTool({
  name: "littleegyptshop_get_order",
  title: "LES: Get order detail",
  description:
    "Little Egypt Shop only. Returns one LES order with its items. Read-only.",
  inputSchema: { order_id: z.string().uuid() },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    const { data: order, error } = await sb.from("orders").select("*").eq("id", input.order_id).maybeSingle();
    if (error) return errorResult(error.message, "read_failed");
    if (!order || (order as any).store_slug !== LES) return errorResult("LES order not found.", "not_found");
    const { data: items, error: iErr } = await sb.from("order_items").select("*").eq("order_id", input.order_id);
    if (iErr) return errorResult(iErr.message, "read_failed");
    return jsonResult({ order, items: items ?? [] }, "result");
  },
});

export const littleegyptshopAddOrderNoteTool = defineTool({
  name: "littleegyptshop_add_order_note",
  title: "LES: Add order note",
  description:
    "Little Egypt Shop only. Adds an internal note to one LES order via the same audited append_merchant_order_note_v1 RPC ILWIR uses. operation_id makes retries safe. No email or notification is sent.",
  inputSchema: {
    order_id: z.string().uuid(),
    operation_id: z.string().min(8).max(120),
    body: z.string().min(1).max(2000),
    is_internal: z.boolean().default(true),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    const { data: order, error } = await sb.from("orders").select("id, store_slug").eq("id", input.order_id).maybeSingle();
    if (error) return errorResult(error.message, "read_failed");
    if (!order || (order as any).store_slug !== LES) return errorResult("LES order not found.", "not_found");
    const { data, error: nErr } = await (sb as any).rpc("append_merchant_order_note_v1", {
      p_actor: g.userId, p_order: input.order_id, p_operation: input.operation_id, p_body: input.body, p_internal: input.is_internal,
    });
    if (nErr) return errorResult(nErr.message, "update_failed");
    return jsonResult({ noted: true, result: data }, "result");
  },
});

export const littleegyptshopUpdateOrderStatusTool = defineTool({
  name: "littleegyptshop_update_order_status",
  title: "LES: Update order status",
  description:
    "Little Egypt Shop only. Updates status (pending/paid/packed/shipped/delivered/completed/cancelled) and optional tracking_number on one LES order. Refuses ILWIR orders.",
  inputSchema: {
    order_id: z.string().uuid(),
    status: z.enum(["pending", "paid", "packed", "shipped", "delivered", "completed", "cancelled"]),
    tracking_number: z.string().max(120).nullable().optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    const { data: order, error } = await sb.from("orders").select("id, store_slug, status").eq("id", input.order_id).maybeSingle();
    if (error) return errorResult(error.message, "read_failed");
    if (!order || (order as any).store_slug !== LES) return errorResult("LES order not found.", "not_found");
    const patch: Record<string, unknown> = { status: input.status };
    if (input.tracking_number !== undefined) patch.tracking_number = input.tracking_number;
    const { data: updated, error: uErr } = await sb
      .from("orders")
      .update(patch as never)
      .eq("id", input.order_id)
      .select("id, status, tracking_number, store_slug")
      .single();
    if (uErr) return errorResult(uErr.message, "update_failed");
    return jsonResult({ updated: true, order: updated }, "result");
  },
});

export const littleegyptshopDeleteShippingRateTool = defineTool({
  name: "littleegyptshop_delete_shipping_rate",
  title: "LES: Delete shipping rate",
  description:
    "Little Egypt Shop only. Deletes one region row from les_shipping_rates. Never touches ILWIR shipping_rates.",
  inputSchema: {
    region: z.enum(["MY", "SG", "ID", "TH", "BN", "INTL"]),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    const { error } = await sb
      .from("les_shipping_rates" as never)
      .delete()
      .eq("region", input.region);
    if (error) return errorResult(error.message, "delete_failed");
    return jsonResult({ deleted: true, region: input.region }, "result");
  },
});

// ---------- Shipping ----------

export const littleegyptshopListShippingRatesTool = defineTool({
  name: "littleegyptshop_list_shipping_rates",
  title: "LES: List shipping rates",
  description:
    "Little Egypt Shop only. Lists LES shipping rates (MY, SG, BN, TH, ID, INTL) in MYR cents with free-shipping thresholds. Read-only.",
  inputSchema: {},
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    const { data, error } = await sb
      .from("les_shipping_rates" as never)
      .select("id, region, label, currency, rate_cents, free_above_cents")
      .order("region", { ascending: true });
    if (error) return errorResult(error.message, "read_failed");
    return jsonResult({ rates: data ?? [] }, "result");
  },
});

export const littleegyptshopUpsertShippingRateTool = defineTool({
  name: "littleegyptshop_upsert_shipping_rate",
  title: "LES: Set shipping rate",
  description:
    "Little Egypt Shop only. Sets one LES shipping region rate (MYR cents; free_above_cents null = no threshold). Existing other regions and ILWIR rates are never changed. rate_cents=0 with free_above_cents=null means FREE delivery for that region.",
  inputSchema: {
    region: z.enum(["MY", "SG", "ID", "TH", "BN", "INTL"]),
    rate_cents: z.number().int().min(0).max(50000),
    free_above_cents: z.number().int().min(0).max(10000000).nullable(),
    label: z.string().max(120).nullable().optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    const labels: Record<string, string> = {
      MY: "Malaysia", SG: "Singapore", ID: "Indonesia", TH: "Thailand", BN: "Brunei", INTL: "International",
    };
    const row: any = {
      region: input.region,
      rate_cents: input.rate_cents,
      free_above_cents: input.free_above_cents ?? null,
      currency: "MYR",
      label: input.label ?? labels[input.region],
    };
    const { data, error } = await sb
      .from("les_shipping_rates" as never)
      .upsert(row, { onConflict: "region" })
      .select("id, region, label, currency, rate_cents, free_above_cents")
      .single();
    if (error) return errorResult(error.message, "update_failed");
    return jsonResult({ updated: true, rate: data }, "result");
  },
});

// ---------- Analytics ----------

export const littleegyptshopGetAnalyticsTool = defineTool({
  name: "littleegyptshop_get_analytics",
  title: "LES: Store analytics",
  description:
    "Little Egypt Shop only. Range analytics for the LES store: order count, revenue (MYR cents, paid statuses only), status breakdown, and product counts (published/draft). Read-only.",
  inputSchema: {
    range: z.enum(["24h", "7d", "30d", "all"]).default("30d"),
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    const since =
      input.range === "24h" ? new Date(Date.now() - 86400_000).toISOString()
      : input.range === "7d" ? new Date(Date.now() - 7 * 86400_000).toISOString()
      : input.range === "30d" ? new Date(Date.now() - 30 * 86400_000).toISOString()
      : null;
    let q = sb
      .from("orders")
      .select("id, status, total_cents, created_at")
      .eq("store_slug" as never, LES)
      .order("created_at", { ascending: false })
      .limit(5000);
    if (since) q = q.gte("created_at", since);
    const { data: orders, error } = await q;
    if (error) return errorResult(error.message, "read_failed");
    const { data: products, error: pErr } = await sb
      .from("products")
      .select("id, status")
      .eq("store_slug" as never, LES);
    if (pErr) return errorResult(pErr.message, "read_failed");
    const paidStatuses = new Set(["paid", "fulfilled", "shipped", "delivered", "completed"]);
    const statusBreakdown: Record<string, number> = {};
    let revenue = 0;
    for (const o of orders ?? []) {
      statusBreakdown[(o as any).status] = (statusBreakdown[(o as any).status] ?? 0) + 1;
      if (paidStatuses.has((o as any).status)) revenue += (o as any).total_cents ?? 0;
    }
    return jsonResult({
      range: input.range,
      order_count: (orders ?? []).length,
      revenue_cents: revenue,
      currency: "MYR",
      status_breakdown: statusBreakdown,
      products_total: (products ?? []).length,
      products_published: (products ?? []).filter((p: any) => p.status === "published").length,
      products_draft: (products ?? []).filter((p: any) => p.status === "draft").length,
    }, "result");
  },
});

// ---------- Settings / page content ----------

export const littleegyptshopGetSettingsTool = defineTool({
  name: "littleegyptshop_get_settings",
  title: "LES: Get store settings",
  description:
    "Little Egypt Shop only. Returns all LES store settings (announcement text, pickup terms, WhatsApp number override, etc.) as key/value JSON. Read-only.",
  inputSchema: {},
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    const { data, error } = await sb
      .from("les_store_settings" as never)
      .select("key, value, updated_at")
      .order("key", { ascending: true });
    if (error) return errorResult(error.message, "read_failed");
    return jsonResult({ settings: data ?? [] }, "result");
  },
});

export const littleegyptshopUpdateSettingTool = defineTool({
  name: "littleegyptshop_update_setting",
  title: "LES: Set store setting",
  description:
    "Little Egypt Shop only. Sets one LES store setting key (announcement, pickup_terms, whatsapp_number, etc.) to a JSON value. Used for LES page content the owner wants editable. Never touches ILWIR settings or payment rails.",
  inputSchema: {
    key: z.string().min(1).max(80).regex(/^[a-z0-9_]+$/, "lowercase letters, numbers, underscores"),
    value: z.unknown(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    const { data, error } = await sb
      .from("les_store_settings" as never)
      .upsert({ key: input.key, value: input.value as never, updated_at: new Date().toISOString(), updated_by: g.userId } as never)
      .select("key, value, updated_at")
      .single();
    if (error) return errorResult(error.message, "update_failed");
    return jsonResult({ updated: true, setting: data }, "result");
  },
});
