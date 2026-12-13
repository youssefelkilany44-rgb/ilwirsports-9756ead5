import { pgrstQuote } from "@/lib/postgrest-quote";
/**
 * Server functions for STORE PASS H — GWP + Barakah, volume tiers,
 * promo banner, and admin performance view. Public reads use the
 * anon-safe policies on the tables above; admin writes are gated by
 * `has_role(admin)` policies. All money math is server-computed.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { GwpOffer, PromoBanner, VolumeTier } from "@/lib/store-offers";
import { giftCampaignFieldsSchema } from "@/lib/store-gift-policy";
import { computeGwpState, computeVolumeDiscount, isBannerLive } from "@/lib/store-offers";
import { throwIfStoreReadFailed } from "@/lib/store-read-errors";

/**
 * Offer configuration is read with the service client, server-side.
 *
 * This used to build a publishable-key client. Measured against production on
 * 2026-09-07 with that same key: GET /rest/v1/store_gwp_offers returns 200 and
 * an EMPTY ARRAY — there is no anon policy on that table — so the storefront's
 * gift-with-purchase and volume-tier snapshot has been silently empty for every
 * visitor, signed in or not. Migration 20260907040000 would then have taken the
 * `products` read for the gift item as well.
 *
 * Nothing here is user-scoped: these are the shop's own campaign rows, the same
 * ones resolveCommerceQuote reads to price a basket. Reading them with a
 * credential that returns nothing is not a security posture, it is an outage.
 */
async function serverOfferClient() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function fetchActiveGwp(sb: any): Promise<GwpOffer | null> {
  const { data, error } = await sb
    .from("store_gwp_offers")
    .select(
      "id, active, title, reward_type, threshold_cents, currency, gift_product_id, gift_variant_id, gift_variant_rotation, selection_mode, gift_quantity, barakah_amount_cents, copy_progress, copy_unlocked",
    )
    .eq("active", true)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  throwIfStoreReadFailed({ error }, "Store GWP read failed");
  if (!data) return null;
  let gift_product: GwpOffer["gift_product"] = null;
  let gift_variant_options: NonNullable<GwpOffer["gift_variant_options"]> = [];
  if (data.gift_product_id) {
    const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
    const { PUBLIC_PRODUCTS_VIEW, PUBLIC_PRODUCT_COLUMNS, hydratePublicProductChildren } =
      await import("@/lib/store-public-catalogue.server");
    const publicClient = getPublicStoreClient();
    const { data: p, error: productError } = await publicClient
      .from(PUBLIC_PRODUCTS_VIEW)
      .select(PUBLIC_PRODUCT_COLUMNS)
      .eq("id", data.gift_product_id)
      .maybeSingle();
    if (productError) throw new Error(productError.message);
    if (p) {
      const [product] = await hydratePublicProductChildren(publicClient, [p as any]);
      const publicProduct = product as any;
      const img =
        (publicProduct.product_images ?? [])
          .slice()
          .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0))[0]?.url ?? null;
      gift_product = { slug: publicProduct.slug, title: publicProduct.title, image_url: img };
      if (data.selection_mode === "customer" && data.reward_type === "product") {
        const { data: rows, error: variantError } = await sb
          .from("product_variants").select("id, size, color, stock, reserved")
          .eq("product_id", data.gift_product_id).order("id");
        throwIfStoreReadFailed({ error: variantError }, "Gift variant options read failed");
        const rotation: string[] = data.gift_variant_rotation ?? [];
        const allowed = rotation.length ? rotation : data.gift_variant_id ? [data.gift_variant_id] : [];
        gift_variant_options = (rows ?? [])
          .filter((variant: { id: string; stock: number; reserved: number }) =>
            (!allowed.length || allowed.includes(variant.id)) &&
            Number.isSafeInteger(variant.stock) && Number.isSafeInteger(variant.reserved) &&
            variant.stock - variant.reserved >= (data.gift_quantity ?? 1))
          .map((variant: { id: string; size: string | null; color: string | null }) => ({
            id: variant.id,
            label: [variant.size, variant.color].filter(Boolean).join(" / ") || "Gift variant",
          }));
      }
    }
  }
  return { ...(data as GwpOffer), gift_product, gift_variant_options };
}

async function fetchActiveTiers(sb: any, productId?: string): Promise<VolumeTier[]> {
  let q = sb
    .from("store_volume_tiers")
    .select("id, product_id, min_qty, discount_pct, active")
    .eq("active", true)
    .order("min_qty", { ascending: true });
  if (productId) {
    // Return tiers for this product OR store-wide (product_id NULL)
    q = q.or(`product_id.eq.${productId},product_id.is.null`);
  }
  const { data, error } = await q;
  throwIfStoreReadFailed({ error }, "Store volume tiers read failed");
  return (data ?? []) as VolumeTier[];
}

async function fetchLiveBanner(sb: any): Promise<PromoBanner | null> {
  const { data, error } = await sb
    .from("store_promo_banners")
    .select(
      "id, headline, subtext, link_url, link_label, starts_at, ends_at, active, dismissible, variant",
    )
    .eq("active", true)
    .order("starts_at", { ascending: false })
    .limit(5);
  throwIfStoreReadFailed({ error }, "Store promo banner read failed");
  const now = Date.now();
  const live = (data ?? []).find((b: any) => isBannerLive(b, now));
  return (live as PromoBanner) ?? null;
}

/**
 * Public offers snapshot for the storefront. Feature-flag gate for the
 * banner is applied on the client (feature_flags.store_promo_banner) so
 * this fn stays cache-friendly.
 */
export const getStoreOffersPublic = createServerFn({ method: "GET" }).handler(async () => {
  const sb = await serverOfferClient();
  const [gwp, tiers, banner] = await Promise.all([
    fetchActiveGwp(sb),
    fetchActiveTiers(sb),
    fetchLiveBanner(sb),
  ]);
  return { gwp, tiers, banner };
});

/**
 * Volume tiers for a single product's PDP (ladder rendering).
 */
export const getVolumeTiersForProduct = createServerFn({ method: "GET" })
  .inputValidator((d: { product_id: string }) =>
    z.object({ product_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data }) => {
    const sb = await serverOfferClient();
    const tiers = await fetchActiveTiers(sb, data.product_id);
    return { tiers };
  });

/**
 * Evaluate offers against a hypothetical cart (used for the sandbox
 * preview cart, since it has no server-side row). Money math stays
 * here, never on the client.
 */
export const evaluateCartOffers = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      lines: Array<{
        product_id: string | null;
        product_title?: string | null;
        quantity: number;
        line_cents: number;
      }>;
      subtotal_cents: number;
      cart_id?: string | null;
    }) =>
      z
        .object({
          lines: z.array(
            z.object({
              product_id: z.string().uuid().nullable(),
              product_title: z.string().nullable().optional(),
              quantity: z.number().int().min(0),
              line_cents: z.number().int().min(0),
            }),
          ),
          subtotal_cents: z.number().int().min(0),
          cart_id: z.string().uuid().nullable().optional(),
        })
        .parse(d),
  )
  .handler(async ({ data }) => {
    const sb = await serverOfferClient();
    const [gwp, tiers] = await Promise.all([fetchActiveGwp(sb), fetchActiveTiers(sb)]);
    const volume = computeVolumeDiscount(
      data.lines.map((l) => ({
        product_id: l.product_id,
        product_title: l.product_title ?? null,
        quantity: l.quantity,
        line_cents: l.line_cents,
      })),
      tiers,
    );
    const gwp_state = computeGwpState(data.subtotal_cents, gwp);
    // Best-effort audit write (admin-only readable).
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      // F-#19: this function is deliberately callable without a session (the sandbox preview cart has
      // no server-side row), but the cart id it is handed used to be written straight into
      // store_offer_evaluations. That let anyone attach evaluation records to any shopper's cart by
      // naming its id, which is exactly what the admin offer report reads. A cart id is only kept
      // when the caller owns it; otherwise the row is still written, with cart_id null, so the preview
      // audit survives and the pollution path closes.
      let ownedCartId: string | null = null;
      if (data.cart_id) {
        try {
          const { getRequest } = await import("@tanstack/react-start/server");
          const auth = getRequest()?.headers?.get("authorization") ?? "";
          const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
          if (token && process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY) {
            const { createClient } = await import("@supabase/supabase-js");
            const sbUser = createClient(
              process.env.SUPABASE_URL,
              process.env.SUPABASE_PUBLISHABLE_KEY,
              { global: { headers: { Authorization: `Bearer ${token}` } },
                auth: { storage: undefined, persistSession: false, autoRefreshToken: false } },
            );
            const { data: claims } = await sbUser.auth.getClaims(token);
            const callerId = claims?.claims?.sub ? String(claims.claims.sub) : null;
            if (callerId) {
              const { data: cart } = await supabaseAdmin
                .from("carts")
                .select("id, user_id")
                .eq("id", data.cart_id)
                .maybeSingle();
              if (cart && (cart as any).user_id === callerId) ownedCartId = data.cart_id;
            }
          }
        } catch {
          /* unverifiable ownership is treated as no ownership */
        }
      }
      await supabaseAdmin.from("store_offer_evaluations").insert({
        cart_id: ownedCartId,
        source: "cart_preview",
        subtotal_cents: data.subtotal_cents,
        gwp_offer_id: gwp_state.active ? gwp_state.offer.id : null,
        gwp_reached: gwp_state.active ? gwp_state.reached : false,
        barakah_cents:
          gwp_state.active && gwp_state.reached && gwp_state.offer.reward_type === "barakah"
            ? Number(gwp_state.offer.barakah_amount_cents ?? 0)
            : 0,
        volume_discount_cents: volume.discount_cents,
        applied_tiers: volume.applied as any,
        context: { line_count: data.lines.length } as any,
      } as any);
    } catch {
      /* audit failures never block cart preview */
    }
    return { gwp: gwp_state, volume };
  });

// ============================================================
// ADMIN — CRUD + performance view
// ============================================================

async function assertAdmin(context: any) {
  const { data } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (!data) throw new Error("Admin only");
}

export const getStoreOffersAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [gwpRes, tiersRes, bannersRes, aovRes, thresholdRes] = await Promise.all([
      supabaseAdmin.from("store_gwp_offers").select("*").order("updated_at", { ascending: false }),
      supabaseAdmin
        .from("store_volume_tiers")
        .select("*, products:product_id(slug, title)")
        .order("min_qty", { ascending: true }),
      supabaseAdmin
        .from("store_promo_banners")
        .select("*")
        .order("starts_at", { ascending: false }),
      supabaseAdmin.rpc("store_recent_aov_cents", { _days: 60 }),
      supabaseAdmin.rpc("store_suggested_gwp_threshold_cents", { _days: 60 }),
    ]);
    throwIfStoreReadFailed(gwpRes, "Store GWP admin read failed");
    throwIfStoreReadFailed(tiersRes, "Store volume tiers read failed");
    throwIfStoreReadFailed(bannersRes, "Store promo banners read failed");
    throwIfStoreReadFailed(aovRes, "Store AOV read failed");
    throwIfStoreReadFailed(thresholdRes, "Store GWP threshold read failed");
    return {
      gwp_offers: gwpRes.data ?? [],
      tiers: tiersRes.data ?? [],
      banners: bannersRes.data ?? [],
      suggested: {
        aov_cents: Number(aovRes.data ?? 0),
        threshold_cents: Number(thresholdRes.data ?? 25000),
      },
    };
  });

export const upsertGwpOffer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      id?: string;
      active: boolean;
      title: string;
      reward_type: "product" | "barakah";
      threshold_cents: number;
      currency?: string;
      gift_product_id?: string | null;
      gift_variant_id?: string | null;
      gift_variant_rotation?: string[] | null;
      trigger_product_ids?: string[];
      trigger_collection_ids?: string[];
      min_quantity?: number;
      gift_quantity?: number;
      selection_mode?: "automatic" | "customer";
      starts_at?: string | null;
      ends_at?: string | null;
      membership_tiers?: string[];
      per_customer_limit?: number | null;
      campaign_limit?: number | null;
      barakah_amount_cents?: number | null;
      copy_progress?: string | null;
      copy_unlocked?: string | null;
    }) =>
      z
        .object({
          id: z.string().uuid().optional(),
          active: z.boolean(),
          title: z.string().min(2).max(120),
          reward_type: z.enum(["product", "barakah"]),
          threshold_cents: z.number().int().min(500),
          currency: z.string().default("MYR"),
          gift_product_id: z.string().uuid().nullable().optional(),
          gift_variant_id: z.string().uuid().nullable().optional(),
          gift_variant_rotation: z.array(z.string().uuid()).max(20).nullable().optional(),
          trigger_product_ids: z.array(z.string().uuid()).max(50).optional(),
          trigger_collection_ids: z.array(z.string().uuid()).max(50).optional(),
          min_quantity: z.number().int().min(1).max(100).optional(),
          gift_quantity: z.number().int().min(1).max(5).optional(),
          selection_mode: z.enum(["automatic", "customer"]).optional(),
          starts_at: z.string().datetime({ offset: true }).nullable().optional(),
          ends_at: z.string().datetime({ offset: true }).nullable().optional(),
          membership_tiers: z.array(z.enum(["free", "plus", "pro", "elite"])).max(4).optional(),
          per_customer_limit: z.number().int().min(1).max(100).nullable().optional(),
          campaign_limit: z.number().int().min(1).max(1000000).nullable().optional(),
          barakah_amount_cents: z.number().int().min(100).nullable().optional(),
          copy_progress: z.string().max(200).nullable().optional(),
          copy_unlocked: z.string().max(200).nullable().optional(),
        })
        .refine(
          (v) =>
            v.reward_type === "barakah"
              ? typeof v.barakah_amount_cents === "number" && v.barakah_amount_cents > 0
              : !!v.gift_product_id,
          {
            message:
              "Product gift needs a gift_product_id; Barakah gift needs barakah_amount_cents.",
          },
        )
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const campaign = giftCampaignFieldsSchema.parse(data);
    // Reject an offer with an invalid SKU pool. A supplier's inventory claim
    // is never an ILWIR gift reservation.
    const selectedVariants = [data.gift_variant_id, ...(data.gift_variant_rotation ?? [])]
      .filter((id): id is string => Boolean(id));
    if (data.reward_type === "product" && selectedVariants.length) {
      const { data: known, error: variantError } = await supabaseAdmin.from("product_variants")
        .select("id, product_id").in("id", [...new Set(selectedVariants)]);
      if (variantError || !known || known.length !== new Set(selectedVariants).size ||
          known.some((v) => v.product_id !== data.gift_product_id)) {
        throw new Error("GIFT_VARIANTS_NOT_IN_PRODUCT");
      }
    }
    if (data.active) {
      const { error: disableError } = await supabaseAdmin.from("store_gwp_offers")
        .update({ active: false })
        .neq("id", data.id ?? "00000000-0000-0000-0000-000000000000");
      if (disableError) throw new Error("GIFT_OFFER_DISABLE_FAILED");
    }
    const row = {
      ...(data.id ? { id: data.id } : {}),
      active: data.active,
      title: data.title,
      reward_type: data.reward_type,
      threshold_cents: data.threshold_cents,
      currency: data.currency ?? "MYR",
      gift_product_id: data.gift_product_id ?? null,
      gift_variant_id: data.gift_variant_id ?? null,
      gift_variant_rotation: data.gift_variant_rotation ?? [],
      ...campaign,
      barakah_amount_cents: data.barakah_amount_cents ?? null,
      copy_progress: data.copy_progress ?? null,
      copy_unlocked: data.copy_unlocked ?? null,
      // Every merchant change invalidates an in-flight quote; the SQL claim
      // guard checks this revision under the same row lock as campaign caps.
      updated_at: new Date().toISOString(),
      created_by: (context as any).userId,
    };
    const { data: saved, error } = await supabaseAdmin
      .from("store_gwp_offers")
      .upsert(row as any, { onConflict: "id" })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return { offer: saved };
  });

export const listGiftProductVariants = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { product_id: string }) =>
    z.object({ product_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows } = await supabaseAdmin
      .from("product_variants")
      .select("id, size, color, stock, price_cents, products:product_id(title)")
      .eq("product_id", data.product_id)
      .order("price_cents", { ascending: true });
    return { variants: rows ?? [] };
  });

export const logPromoBannerEvent = createServerFn({ method: "POST" })
  .inputValidator(
    (d: { banner_id: string; event: "impression" | "click"; session_key?: string | null }) =>
      z
        .object({
          banner_id: z.string().uuid(),
          event: z.enum(["impression", "click"]),
          session_key: z.string().max(80).nullable().optional(),
        })
        .parse(d),
  )
  .handler(async ({ data }) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("store_banner_events").insert({
        banner_id: data.banner_id,
        event: data.event,
        session_key: data.session_key ?? null,
      } as any);
    } catch {
      /* analytics is best-effort */
    }
    return { ok: true };
  });

export const deleteGwpOffer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("store_gwp_offers").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const upsertVolumeTier = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      id?: string;
      product_id?: string | null;
      min_qty: number;
      discount_pct: number;
      active?: boolean;
    }) =>
      z
        .object({
          id: z.string().uuid().optional(),
          product_id: z.string().uuid().nullable().optional(),
          min_qty: z.number().int().min(2).max(50),
          discount_pct: z.number().int().min(1).max(40),
          active: z.boolean().default(true),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const row = {
      ...(data.id ? { id: data.id } : {}),
      product_id: data.product_id ?? null,
      min_qty: data.min_qty,
      discount_pct: data.discount_pct,
      active: data.active,
    };
    const { data: saved, error } = await supabaseAdmin
      .from("store_volume_tiers")
      .upsert(row, { onConflict: "id" })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return { tier: saved };
  });

export const deleteVolumeTier = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("store_volume_tiers").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const upsertPromoBanner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      id?: string;
      headline: string;
      subtext?: string | null;
      link_url?: string | null;
      link_label?: string | null;
      starts_at: string;
      ends_at: string;
      active: boolean;
      dismissible?: boolean;
      variant?: "obsidian" | "gold" | "emerald";
    }) =>
      z
        .object({
          id: z.string().uuid().optional(),
          headline: z.string().min(3).max(140),
          subtext: z.string().max(200).nullable().optional(),
          link_url: z.string().url().nullable().optional().or(z.literal("")),
          link_label: z.string().max(40).nullable().optional(),
          starts_at: z.string(),
          ends_at: z.string(),
          active: z.boolean(),
          dismissible: z.boolean().default(true),
          variant: z.enum(["obsidian", "gold", "emerald"]).default("obsidian"),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const row = {
      ...(data.id ? { id: data.id } : {}),
      headline: data.headline,
      subtext: data.subtext ?? null,
      link_url: data.link_url && data.link_url.length > 0 ? data.link_url : null,
      link_label: data.link_label ?? null,
      starts_at: data.starts_at,
      ends_at: data.ends_at,
      active: data.active,
      dismissible: data.dismissible ?? true,
      variant: data.variant ?? "obsidian",
      created_by: (context as any).userId,
    };
    const { data: saved, error } = await supabaseAdmin
      .from("store_promo_banners")
      .upsert(row, { onConflict: "id" })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return { banner: saved };
  });

export const deletePromoBanner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("store_promo_banners").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Real performance view — from store_events (payment_success) and the
 * Barakah ledger. Uses / AOV lift are honest; no hardcoded numbers.
 */
export const getOffersPerformance = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString();
    const [payRes, ledgerRes, aovRes] = await Promise.all([
      supabaseAdmin
        .from("store_events")
        .select("amount_cents, currency, created_at")
        .eq("event", "payment_success")
        .gte("created_at", since),
      supabaseAdmin
        .from("barakah_fund_ledger")
        .select("id, amount_cents, currency, created_at, offer_id")
        .gte("created_at", since)
        .order("created_at", { ascending: false }),
      supabaseAdmin.rpc("store_recent_aov_cents", { _days: 60 }),
    ]);
    throwIfStoreReadFailed(payRes, "Store payment events read failed");
    throwIfStoreReadFailed(ledgerRes, "Barakah ledger read failed");
    throwIfStoreReadFailed(aovRes, "Store AOV read failed");
    const rows = (payRes.data ?? []) as any[];
    const orders = rows.length;
    const revenue = rows.reduce((a, r) => a + (Number(r.amount_cents) || 0), 0);
    const aov = Number(aovRes.data ?? 0);
    // Above-threshold rate (share of orders that hit whatever active GWP threshold currently is)
    const { data: activeGwp, error: activeGwpError } = await supabaseAdmin
      .from("store_gwp_offers")
      .select("threshold_cents")
      .eq("active", true)
      .maybeSingle();
    throwIfStoreReadFailed({ error: activeGwpError }, "Store active GWP read failed");
    const threshold = activeGwp?.threshold_cents ?? null;
    const above = threshold
      ? rows.filter((r) => Number(r.amount_cents ?? 0) >= threshold).length
      : 0;
    const gwpAboveRate = orders > 0 && threshold ? above / orders : 0;
    const barakahRows = (ledgerRes.data ?? []) as any[];

    // Banner performance (windowed by each banner's own dates).
    const { data: banners, error: bannersError } = await supabaseAdmin
      .from("store_promo_banners")
      .select("id, headline, starts_at, ends_at, active")
      .order("starts_at", { ascending: false })
      .limit(10);
    throwIfStoreReadFailed({ error: bannersError }, "Store banner performance read failed");
    const bannerPerf: any[] = [];
    for (const b of (banners ?? []) as any[]) {
      const [impRes, clickRes, ordRes] = await Promise.all([
        supabaseAdmin
          .from("store_banner_events")
          .select("id", { count: "exact", head: true })
          .eq("banner_id", b.id)
          .eq("event", "impression"),
        supabaseAdmin
          .from("store_banner_events")
          .select("id", { count: "exact", head: true })
          .eq("banner_id", b.id)
          .eq("event", "click"),
        supabaseAdmin
          .from("store_events")
          .select("amount_cents")
          .eq("event", "payment_success")
          .gte("created_at", b.starts_at)
          .lte("created_at", b.ends_at),
      ]);
      throwIfStoreReadFailed(impRes, "Store banner impressions read failed");
      throwIfStoreReadFailed(clickRes, "Store banner clicks read failed");
      throwIfStoreReadFailed(ordRes, "Store banner orders read failed");
      const winRows = (ordRes.data ?? []) as any[];
      const winOrders = winRows.length;
      const winRevenue = winRows.reduce((a, r) => a + (Number(r.amount_cents) || 0), 0);
      const winAov = winOrders > 0 ? Math.round(winRevenue / winOrders) : 0;
      bannerPerf.push({
        id: b.id,
        headline: b.headline,
        starts_at: b.starts_at,
        ends_at: b.ends_at,
        active: b.active,
        impressions: impRes.count ?? 0,
        clicks: clickRes.count ?? 0,
        ctr: (impRes.count ?? 0) > 0 ? (clickRes.count ?? 0) / (impRes.count ?? 1) : 0,
        orders_in_window: winOrders,
        revenue_in_window_cents: winRevenue,
        aov_in_window_cents: winAov,
        aov_lift_vs_baseline: aov > 0 ? (winAov - aov) / aov : 0,
      });
    }

    // Recent evaluation audit (last 25).
    const { data: evals, error: evalsError } = await supabaseAdmin
      .from("store_offer_evaluations")
      .select(
        "id, created_at, source, subtotal_cents, gwp_offer_id, gwp_reached, gwp_gift_variant_id, barakah_cents, volume_discount_cents, applied_tiers, order_id, cart_id",
      )
      .order("created_at", { ascending: false })
      .limit(25);
    throwIfStoreReadFailed({ error: evalsError }, "Store offer evaluations read failed");

    return {
      window_days: 60,
      orders,
      revenue_cents: revenue,
      aov_cents: aov,
      gwp_threshold_cents: threshold,
      gwp_orders_above_threshold: above,
      gwp_above_rate: gwpAboveRate,
      barakah_contributions: barakahRows.length,
      barakah_total_cents: barakahRows.reduce((a, r) => a + (Number(r.amount_cents) || 0), 0),
      recent_barakah: barakahRows.slice(0, 20),
      banner_performance: bannerPerf,
      recent_evaluations: evals ?? [],
    };
  });

// ============================================================================
// Admin: cursor-paginated evaluations audit (server-side sorting + filtering).
// Cursor is opaque `{ v: number|string; id: string }` on the current sort key.
// Sort keys are whitelisted; direction defaults to desc. Requires admin role.
// ============================================================================
const EvalSortKey = z.enum([
  "created_at",
  "subtotal_cents",
  "barakah_cents",
  "volume_discount_cents",
]);

const ListEvalsInput = z.object({
  limit: z.number().int().min(1).max(100).optional(),
  sort_key: EvalSortKey.optional(),
  sort_dir: z.enum(["asc", "desc"]).optional(),
  offer_id: z.string().trim().max(64).optional().nullable(),
  order_id: z.string().trim().max(64).optional().nullable(),
  from: z.string().optional().nullable(),
  to: z.string().optional().nullable(),
  outcome: z.enum(["any", "gift_hit", "barakah", "volume"]).optional(),
  cursor: z
    .object({
      v: z.union([z.number(), z.string().max(64).regex(/^[0-9A-Za-z:.+\-TZ ]+$/)]),
      id: z.string().uuid(),
    })
    .nullable()
    .optional(),
});

export const listOfferEvaluations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.input<typeof ListEvalsInput>) => ListEvalsInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    // Admin guard — mirrors the RESTRICTIVE RLS on store_offer_evaluations.
    const { data: isAdmin, error: roleErr } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (roleErr) throw new Error(roleErr.message);
    if (!isAdmin) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const sortKey = data.sort_key ?? "created_at";
    const sortDir = data.sort_dir ?? "desc";
    const limit = Math.min(data.limit ?? 25, 100);
    const asc = sortDir === "asc";

    let q = supabaseAdmin
      .from("store_offer_evaluations")
      .select(
        "id, created_at, source, subtotal_cents, gwp_offer_id, gwp_reached, gwp_gift_variant_id, barakah_cents, volume_discount_cents, applied_tiers, order_id, cart_id",
      )
      .order(sortKey, { ascending: asc })
      .order("id", { ascending: asc })
      .limit(limit + 1);

    if (data.offer_id) q = q.ilike("gwp_offer_id", `%${data.offer_id}%`);
    if (data.order_id) q = q.ilike("order_id", `%${data.order_id}%`);
    if (data.from) q = q.gte("created_at", new Date(data.from).toISOString());
    if (data.to) {
      const toDate = new Date(data.to);
      toDate.setUTCDate(toDate.getUTCDate() + 1);
      q = q.lt("created_at", toDate.toISOString());
    }
    if (data.outcome === "gift_hit") q = q.eq("gwp_reached", true);
    if (data.outcome === "barakah") q = q.gt("barakah_cents", 0);
    if (data.outcome === "volume") q = q.gt("volume_discount_cents", 0);

    if (data.cursor) {
      // Keyset pagination on (sortKey, id) — matches ORDER BY above.
      const cv = pgrstQuote(String(data.cursor.v));
      const cid = pgrstQuote(data.cursor.id);
      const cmp = asc ? "gt" : "lt";
      // (sortKey, id) > (cv, cid) ⇔ sortKey > cv OR (sortKey = cv AND id > cid)
      q = q.or(`${sortKey}.${cmp}.${cv},and(${sortKey}.eq.${cv},id.${cmp}.${cid})`);
    }

    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    const list = (rows ?? []) as any[];
    const hasMore = list.length > limit;
    const items = hasMore ? list.slice(0, limit) : list;
    const last = items[items.length - 1];
    const nextCursor =
      hasMore && last
        ? {
            v: sortKey === "created_at" ? last.created_at : Number(last[sortKey] ?? 0),
            id: last.id,
          }
        : null;

    return { items, next_cursor: nextCursor, sort_key: sortKey, sort_dir: sortDir, limit };
  });

// ============================================================================
// PROMO CODES (public.discount_codes) — admin CRUD.
// Three redeemable kinds, all resolved server-side at checkout by
// resolveDiscountCode (orders.functions.ts) and priced by the orders totals
// trigger (migration 20260818160000):
//   * percent       → `value` = 1..100, rides reward_percent (GREATEST vs member)
//   * amount        → `value` = flat cents off, capped so product ≥ 0
//   * free_shipping → `value` ignored (stored 0); zeroes shipping
// Amount / free-shipping codes suppress the member percentage for that order
// (one benefit source, margin-safe). All writes are admin-gated.
// ============================================================================
export const listDiscountCodes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("discount_codes")
      .select(
        "id, code, kind, value, status, starts_at, ends_at, max_uses, used_count, min_subtotal_cents, notes, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(200);
    throwIfStoreReadFailed({ error }, "Store discount codes read failed");
    return { codes: data ?? [] };
  });

export const upsertDiscountCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      id?: string;
      code: string;
      kind?: "percent" | "amount" | "free_shipping";
      value: number;
      status?: "draft" | "published";
      starts_at?: string | null;
      ends_at?: string | null;
      max_uses?: number | null;
      min_subtotal_cents?: number;
      currency?: string | null;
      notes?: string | null;
    }) =>
      z
        .object({
          id: z.string().uuid().optional(),
          code: z
            .string()
            .trim()
            .min(3)
            .max(40)
            .regex(/^[A-Za-z0-9_-]+$/, "Letters, numbers, - and _ only"),
          kind: z.enum(["percent", "amount", "free_shipping"]).default("percent"),
          value: z.number().int().min(0).max(100_000_000),
          status: z.enum(["draft", "published"]).default("draft"),
          starts_at: z.string().nullable().optional(),
          ends_at: z.string().nullable().optional(),
          max_uses: z.number().int().min(1).max(1_000_000).nullable().optional(),
          min_subtotal_cents: z.number().int().min(0).max(100_000_000).default(0),
          currency: z.string().trim().max(10).nullable().optional(),
          notes: z.string().max(200).nullable().optional(),
        })
        .refine(
          (v) => {
            if (v.kind === "percent") return v.value >= 1 && v.value <= 100;
            if (v.kind === "amount") return v.value >= 1; // cents off
            return true; // free_shipping ignores value
          },
          { message: "Percent codes need 1–100; amount codes need a positive cents value." },
        )
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const kind = data.kind ?? "percent";
    // free_shipping carries no numeric value; store 0 so it can never be
    // misread as a percent/amount at redemption.
    const value = kind === "free_shipping" ? 0 : data.value;
    const notesWithCurrency =
      data.currency && data.currency.trim().toUpperCase() !== "MYR"
        ? data.notes
          ? `${data.notes} currency:${data.currency.trim().toUpperCase()}`
          : `currency:${data.currency.trim().toUpperCase()}`
        : (data.notes ?? null);
    const row = {
      ...(data.id ? { id: data.id } : {}),
      code: data.code.trim().toUpperCase(),
      kind: kind as any,
      value,
      status: data.status as any,
      starts_at: data.starts_at || null,
      ends_at: data.ends_at || null,
      max_uses: data.max_uses ?? null,
      min_subtotal_cents: data.min_subtotal_cents ?? 0,
      notes: notesWithCurrency,
      created_by: (context as any).userId,
    };
    const { data: saved, error } = await supabaseAdmin
      .from("discount_codes")
      .upsert(row as any, { onConflict: "id" })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return { code: saved };
  });

export const deleteDiscountCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("discount_codes").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
