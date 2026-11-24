// STEP 11 — bundles ("Complete the Kit"). Public read of active bundles;
// admin CRUD; server-computed bundle discount at checkout lives in
// orders.functions.ts. Never trust the client for pricing.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { isVariantPurchasable } from "@/lib/store-availability";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { storePermissionsForRoles } from "@/lib/store-admin-permissions";
import { summarizeMerchantProduct, type CatalogueMerchantSummary } from "@/lib/store-catalog-summary";

export type BundleRow = {
  id: string;
  name: string;
  product_ids: string[];
  discount_pct: number;
  active: boolean;
};

export async function addBundleVariantsToCart(
  supabase: { from: (table: string) => any },
  cartId: string,
  variantIds: readonly string[],
): Promise<number> {
  let added = 0;
  for (const variantId of variantIds) {
    const { data: existing, error: lookupError } = await supabase
      .from("cart_items")
      .select("id, quantity")
      .eq("cart_id", cartId)
      .eq("variant_id", variantId)
      .maybeSingle();
    if (lookupError) throw new Error(`Cart item lookup failed: ${lookupError.message}`);

    if (existing) {
      const { error } = await supabase
        .from("cart_items")
        .update({ quantity: existing.quantity + 1 })
        .eq("id", existing.id);
      if (error) throw new Error(`Cart item update failed: ${error.message}`);
    } else {
      const { error } = await supabase.from("cart_items").insert({
        cart_id: cartId,
        variant_id: variantId,
        quantity: 1,
      });
      if (error) throw new Error(`Cart item insert failed: ${error.message}`);
    }
    added += 1;
  }
  return added;
}

/** Return the first active bundle that includes `product_id`, plus its
 *  companion products (minimal fields for a "Complete the Kit" card). */
export const getBundleForProduct = createServerFn({ method: "GET" })
  .inputValidator((d: { product_id: string }) =>
    z.object({ product_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error: bundlesError } = await supabaseAdmin
      .from("product_bundles")
      .select("id, name, product_ids, discount_pct, active")
      .eq("active", true)
      .limit(20);
    if (bundlesError) throw new Error(bundlesError.message);
    const match = (rows ?? []).find((r: any) => {
      const ids = Array.isArray(r.product_ids) ? r.product_ids : [];
      return ids.includes(data.product_id);
    }) as any;
    if (!match) return null;

    // Bundle configuration stays server-side; companion products come only from
    // the same live public catalogue as the storefront.
    const ids = (Array.isArray(match.product_ids) ? match.product_ids : []).filter(
      (id: unknown): id is string => typeof id === "string" && id.length > 0,
    );
    const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
    const { PUBLIC_PRODUCTS_VIEW, PUBLIC_PRODUCT_COLUMNS, hydratePublicProductChildren } =
      await import("@/lib/store-public-catalogue.server");
    const publicClient = getPublicStoreClient();
    const { data: prods, error: productsError } = await publicClient
      .from(PUBLIC_PRODUCTS_VIEW)
      .select(PUBLIC_PRODUCT_COLUMNS)
      .in("id", ids);
    if (productsError) throw new Error(productsError.message);
    const products = (await hydratePublicProductChildren(
      publicClient,
      (prods ?? []) as any[],
    )) as any[];

    return {
      id: match.id as string,
      name: match.name as string,
      discount_pct: Number(match.discount_pct),
      products: products.map((p: any) => ({
        id: p.id,
        slug: p.slug,
        title: p.title,
        price_cents: p.price_cents,
        currency: p.currency,
        image_url:
          (p.product_images ?? [])
            .slice()
            .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0))[0]?.url ?? null,
        default_variant_id:
          (p.product_variants ?? []).find((v: any) => isVariantPurchasable(v, { preorder: p.preorder }))?.id ??
          (p.product_variants ?? [])[0]?.id ??
          null,
      })),
    };
  });

/** Add every in-stock variant from a bundle to the signed-in user's cart. */
export const addBundleToCart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { bundle_id: string }) => z.object({ bundle_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;

    const { data: bundle } = await supabase
      .from("product_bundles")
      .select("id, product_ids, active")
      .eq("id", data.bundle_id)
      .maybeSingle();
    if (!bundle || !bundle.active) throw new Error("Bundle unavailable");

    const ids = (Array.isArray(bundle.product_ids) ? bundle.product_ids : []) as string[];
    if (ids.length === 0) throw new Error("Empty bundle");

    // Get the first in-stock variant per product from the public variant view.
    // The view's parent predicate keeps hidden and draft products out.
    const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
    const { PUBLIC_PRODUCT_VARIANTS_VIEW, PUBLIC_VARIANT_COLUMNS } =
      await import("@/lib/store-public-catalogue.server");
    // The checked-in generated Database type predates the append-only view
    // columns for feed-safe GTIN/MPN. Keep this narrow until types are
    // regenerated from the applied schema; the query itself remains explicit.
    const publicClient = getPublicStoreClient() as any;
    const { data: variants, error: variantsError } = await publicClient
      .from(PUBLIC_PRODUCT_VARIANTS_VIEW)
      .select(PUBLIC_VARIANT_COLUMNS)
      .in("product_id", ids);
    if (variantsError) throw new Error(variantsError.message);

    const pickByProduct = new Map<string, string>();
    for (const v of variants ?? []) {
      if (!v.product_id || !v.id) continue;
      if (isVariantPurchasable(v) && !pickByProduct.has(v.product_id)) {
        pickByProduct.set(v.product_id, v.id);
      }
    }

    // Ensure cart.
    const { data: existingCart, error: existingCartError } = await supabase
      .from("carts")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();
    if (existingCartError) throw new Error(`Cart lookup failed: ${existingCartError.message}`);
    let cartId = existingCart?.id;
    if (!cartId) {
      const { data: c, error: createCartError } = await supabase
        .from("carts")
        .insert({ user_id: userId })
        .select("id")
        .single();
      if (createCartError) throw new Error(`Cart creation failed: ${createCartError.message}`);
      if (!c?.id) throw new Error("Cart creation returned no id");
      cartId = c.id;
    }

    const added = await addBundleVariantsToCart(supabase, cartId, [...pickByProduct.values()]);
    return { ok: true, added };
  });

// -------- Admin CRUD --------
async function assertStorePermission(
  supabase: any,
  userId: string,
  permission: "view" | "edit",
) {
  const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (error) throw new Error(error.message);

  const roles = (data ?? []).map((row: any) => row.role);
  if (!storePermissionsForRoles(roles)[permission]) {
    throw new Error(`Not authorized: requires "${permission}" permission`);
  }
}

async function auditSafe(args: {
  actorUserId: string;
  action: string;
  targetTable: string;
  targetId?: string | null;
  before?: unknown;
  after?: unknown;
}) {
  try {
    const { writeAdminAudit } = await import("@/lib/admin-audit.server");
    await writeAdminAudit(args);
  } catch (error) {
    console.warn("[store-bundles.audit] failed", error);
  }
}

export const listAllBundles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertStorePermission(supabase, userId, "view");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("product_bundles")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

/**
 * Products for the admin bundle picker.
 *
 * The admin page read `supabase.from("products")` in the BROWSER. That worked
 * only because `authenticated` held a table grant — which migration
 * 20260907040000 removes, and which was never the right way to authorise an
 * admin screen anyway: every signed-in user had the same privilege, and the
 * page relied on nobody noticing. Authorisation is server-side here.
 */
export const listBundleProductOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertStorePermission(supabase, userId, "view");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("products")
      .select("id, title, slug")
      .eq("is_active", true)
      .order("title");
    if (error) throw new Error(error.message);
    return (data ?? []) as { id: string; title: string; slug: string }[];
  });

/** Spec037 A08/A10 — staff-only catalogue summary, paginated for Agent2 index.
 * Agent4 can call the same authenticated contract; this is read-only and
 * never publishes/imports or leaks raw supplier provenance or digital keys.
 */
export const listMerchantProductSummaries = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    offset: z.number().int().min(0).default(0),
    limit: z.number().int().min(1).max(100).default(40),
  }).parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertStorePermission(supabase, userId, "view");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, count, error } = await supabaseAdmin.from("products")
      .select("id,title,slug,product_kind,price_cents,currency,is_active,status,catalog_visible,archived_at,publish_at,draft_of,collection_id,weight_g,delivery_method,fulfillment_type,billing_model,inventory_policy,payment_policy,preorder,external_url,download_limit,free_claim_limit,video_url,metadata,product_variants(id,sku,size,color,stock,reserved,price_cents),product_images(id,url,alt)", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(data.offset, data.offset + data.limit - 1);
    if (error) throw new Error(`Catalogue summary read failed: ${error.message}`);
    const items: CatalogueMerchantSummary[] = [];
    const malformed: Array<{ id: string; reason: string }> = [];
    for (const row of rows ?? []) {
      try { items.push(summarizeMerchantProduct(row)); }
      catch (cause) {
        malformed.push({ id: row.id, reason: cause instanceof Error ? cause.message : "invalid catalogue row" });
      }
    }
    return { items, count: count ?? null, malformed,
      next_offset: (rows?.length ?? 0) === data.limit ? data.offset + data.limit : null };
  });

const BundleInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(120),
  product_ids: z.array(z.string().uuid()).min(2).max(10),
  discount_pct: z.number().int().min(0).max(90),
  active: z.boolean().default(true),
});

export const upsertBundle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => BundleInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertStorePermission(supabase, userId, "edit");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.id) {
      const { data: before } = await supabaseAdmin
        .from("product_bundles")
        .select("*")
        .eq("id", data.id)
        .maybeSingle();
      const { data: row, error } = await supabaseAdmin
        .from("product_bundles")
        .update({
          name: data.name,
          product_ids: data.product_ids,
          discount_pct: data.discount_pct,
          active: data.active,
        })
        .eq("id", data.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      await auditSafe({
        actorUserId: userId,
        action: "store.bundle_update",
        targetTable: "product_bundles",
        targetId: row.id as string,
        before,
        after: row,
      });
      return { ok: true, id: data.id };
    }
    const { data: row, error } = await supabaseAdmin
      .from("product_bundles")
      .insert({
        name: data.name,
        product_ids: data.product_ids,
        discount_pct: data.discount_pct,
        active: data.active,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    await auditSafe({
      actorUserId: userId,
      action: "store.bundle_create",
      targetTable: "product_bundles",
      targetId: row.id as string,
      before: null,
      after: row,
    });
    return { ok: true, id: row.id as string };
  });

export const deleteBundle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertStorePermission(supabase, userId, "edit");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: before } = await supabaseAdmin
      .from("product_bundles")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await supabaseAdmin.from("product_bundles").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    await auditSafe({
      actorUserId: userId,
      action: "store.bundle_delete",
      targetTable: "product_bundles",
      targetId: data.id,
      before,
      after: null,
    });
    return { ok: true };
  });
