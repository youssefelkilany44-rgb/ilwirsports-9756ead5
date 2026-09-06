import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// PUBLIC: guests must be able to browse the store without signing in
// (ads / QR / /play deep links). Uses the admin client server-side but
// projects only safe published columns and filters is_active=true — same
// pattern as getProductSeo / getLiveStorefrontContent in store-public.
export const listProducts = createServerFn({ method: "GET" })
  .inputValidator((d: { q?: string; club_id?: string; sort?: string; limit?: number }) =>
    z
      .object({
        q: z.string().max(80).optional(),
        club_id: z.string().uuid().optional(),
        sort: z.enum(["new", "price_asc", "price_desc"]).default("new"),
        limit: z.number().int().min(1).max(60).default(40),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data }) => {
    const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
    const publicClient = getPublicStoreClient();
    const { computeBestSellerIds, sumStock } = await import("@/lib/store-badges.server");
    const { deriveBadges } = await import("@/lib/store-badges");
    let q = publicClient
      .from("products")
      .select(
        "id, slug, title, description, price_cents, compare_at_price_cents, currency, status, product_kind, preorder, metadata, spin_frames, video_url, video_poster_url, video_aspect, primary_media, thumb_url, club_id, created_at, early_access_until, product_images(url, position), product_variants(id, size, color, sku, stock, price_cents, package_id, product_packages:package_id(code, title, included_items, price_cents, campaign_eligible, sort))",
      )
      .eq("is_active", true)
      // Dynamic catalog: any product the owner marks catalog_visible = true is
      // surfaced. Digital XP Power-Ups (product_kind='power_up') are always
      // allowed through so the storefront Power-Up rail can surface them. This
      // replaces the old hardcoded slug launch-lock — the single-hub invariant
      // is now enforced by the catalog_visible column (see migration
      // 20260822010000), so archived/reward/dupe rows stay out unless revealed.
      .or("catalog_visible.eq.true,product_kind.eq.power_up")
      .eq("status", "published")
      .is("archived_at", null)
      .is("draft_of", null)
      .limit(data.limit);
    if (data.q) q = q.ilike("title", `%${data.q}%`);
    if (data.club_id) q = q.eq("club_id", data.club_id);
    if (data.sort === "price_asc") q = q.order("price_cents", { ascending: true });
    else if (data.sort === "price_desc") q = q.order("price_cents", { ascending: false });
    else q = q.order("created_at", { ascending: false });
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    const bestSellers = await computeBestSellerIds(publicClient);
    return (rows ?? []).map((r: any) => {
      const total_stock = sumStock(r.product_variants);
      return {
        ...r,
        total_stock,
        badges: deriveBadges({ ...r, total_stock }, bestSellers),
      };
    });
  });

// PUBLIC: PDPs must load for guests (share links, ads).
export const getProduct = createServerFn({ method: "GET" })
  .inputValidator((d: { slug: string }) => z.object({ slug: z.string().min(1).max(120) }).parse(d))
  .handler(async ({ data }) => {
    const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
    const publicClient = getPublicStoreClient();
    // Dynamic PDP: any catalog-visible, published, non-archived product loads by
    // slug. catalog_visible is the anti-leak gate (replaces the old hardcoded
    // slug check) — a hidden product's PDP 404s exactly as before.
    const { data: product, error } = await publicClient
      .from("products")
      .select(
        "*, product_images(*), product_variants(*, product_packages(code, title, included_items, price_cents, campaign_eligible, sort)), clubs(id, name, slug, logo_url)",
      )
      .eq("slug", data.slug)
      .eq("is_active", true)
      .eq("catalog_visible" as any, true)
      .eq("status", "published")
      .is("archived_at", null)
      .is("draft_of", null)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!product) throw new Error("Product not found");

    // Package-based products (kit sold as Signal Jersey / Match Kit / Complete
    // System) only sell variants that belong to a package. Products without any
    // package sell all their variants. Generalized from the old home-kit-only
    // rule so it holds for any future package-based product.
    const variants = ((product as any).product_variants ?? []) as any[];
    const hasPackages = variants.some((variant) => Boolean(variant.product_packages));
    const sellableVariants = variants.filter(
      (variant: any) => !hasPackages || Boolean(variant.product_packages),
    );
    (product as any).product_variants = sellableVariants;

    // Non-critical extras must NEVER take down the whole product page. Each is
    // wrapped so a reviews/badges hiccup degrades gracefully instead of 500-ing
    // the PDP into an "Unavailable/Not found" state.
    let reviews: any[] = [];
    try {
      const { data: r } = await publicClient
        .from("reviews")
        .select(
          "id, rating, body, photo_url, created_at, user_id, profiles:user_id(display_name, avatar_url)",
        )
        .eq("product_id", (product as any).id)
        .order("created_at", { ascending: false })
        .limit(20);
      reviews = r ?? [];
    } catch {
      reviews = [];
    }

    // Related is intentionally empty at launch (one-product catalog; enforced by
    // the return below). The old related query was dead code — result was always
    // discarded — so it is removed to eliminate a needless failure point.

    // Compute honest badges from real data. Falls back to a plain stock sum if
    // the badge pipeline is unavailable, so the product still renders.
    let total_stock = 0;
    let badges: any[] = [];
    try {
      const { computeBestSellerIds, sumStock } = await import("@/lib/store-badges.server");
      const { deriveBadges } = await import("@/lib/store-badges");
      const bestSellers = await computeBestSellerIds(publicClient);
      total_stock = sumStock((product as any).product_variants) ?? 0;
      badges = deriveBadges(
        {
          id: (product as any).id,
          created_at: (product as any).created_at,
          price_cents: (product as any).price_cents,
          compare_at_price_cents: (product as any).compare_at_price_cents,
          status: (product as any).status,
          metadata: (product as any).metadata,
          total_stock,
        },
        bestSellers,
      );
    } catch {
      total_stock = ((product as any).product_variants ?? []).reduce(
        (s: number, v: any) => s + Math.max(0, Number(v?.stock) || 0),
        0,
      );
      badges = [];
    }

    return {
      product: { ...(product as any), total_stock, badges },
      reviews: reviews ?? [],
      related: [],
    };
  });

const FOUNDING_LIMIT = 30;
const FOUNDING_STARTS_AT = "2026-07-20T00:00:00+08:00";
// No closing date (owner decision 2026-08-19): the campaign closes ONLY when
// all 30 founding places are claimed. Cap-only scarcity — no deadline.

// PUBLIC: aggregate campaign progress only. No buyer identity or order detail leaves the server.
export const getFoundingPlayerCampaignStatus = createServerFn({ method: "GET" }).handler(
  async () => {
    const fallback = {
      available: false,
      filled: 0,
      remaining: FOUNDING_LIMIT,
      limit: FOUNDING_LIMIT,
      closes_at: null as string | null,
      is_closed: false,
    };

    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: product, error: productError } = await supabaseAdmin
        .from("products")
        .select("id")
        .eq("slug", "ilwir-obsidian-energy")
        .maybeSingle();
      if (productError || !product) return fallback;

      // Generated DB types cannot include this table until the launch migration is applied.
      const { data: packages, error: packageError } = await (supabaseAdmin as any)
        .from("product_packages")
        .select("id")
        .eq("product_id", product.id)
        .eq("campaign_eligible", true);
      if (packageError) return fallback;
      const packageIds = (packages ?? []).map((row: any) => row.id);
      if (packageIds.length === 0) return { ...fallback, available: true };

      const { data: variants, error: variantError } = await supabaseAdmin
        .from("product_variants")
        .select("id")
        .in("package_id", packageIds);
      if (variantError) return fallback;
      const variantIds = (variants ?? []).map((row: any) => row.id);
      if (variantIds.length === 0) return { ...fallback, available: true };

      const { data: items, error: itemError } = await supabaseAdmin
        .from("order_items")
        .select("order_id")
        .in("variant_id", variantIds);
      if (itemError) return fallback;
      const orderIds = Array.from(new Set((items ?? []).map((row: any) => row.order_id)));
      if (orderIds.length === 0) return { ...fallback, available: true };

      const { data: orders, error: orderError } = await supabaseAdmin
        .from("orders")
        .select("id,user_id")
        .in("id", orderIds)
        .in("status", ["paid", "shipped", "delivered"])
        .gte("created_at", FOUNDING_STARTS_AT);
      if (orderError) return fallback;

      const buyers = new Set(
        (orders ?? []).map((order: any) =>
          order.user_id ? `user:${order.user_id}` : `order:${order.id}`,
        ),
      );
      const filled = Math.min(FOUNDING_LIMIT, buyers.size);
      return {
        available: true,
        filled,
        remaining: Math.max(0, FOUNDING_LIMIT - filled),
        limit: FOUNDING_LIMIT,
        closes_at: null as string | null,
        is_closed: filled >= FOUNDING_LIMIT,
      };
    } catch {
      return fallback;
    }
  },
);

export const submitReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { product_id: string; rating: number; body?: string }) =>
    z
      .object({
        product_id: z.string().uuid(),
        rating: z.number().int().min(1).max(5),
        body: z.string().max(1000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    // Verify the user has a paid order containing this product
    const { data: orders } = await supabase
      .from("orders")
      .select("id, status, order_items!inner(variant_id, product_variants!inner(product_id))")
      .eq("user_id", userId)
      .in("status", ["paid", "shipped", "delivered"]);
    const owned = (orders ?? []).some((o: any) =>
      (o.order_items ?? []).some((it: any) => it.product_variants?.product_id === data.product_id),
    );
    if (!owned) throw new Error("You can only review products you have purchased.");

    const { data: row, error } = await supabase
      .from("reviews")
      .upsert(
        {
          user_id: userId,
          product_id: data.product_id,
          rating: data.rating,
          body: data.body ?? null,
        },
        { onConflict: "user_id,product_id" },
      )
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const toggleWishlist = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { product_id: string }) =>
    z.object({ product_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: existing } = await supabase
      .from("wishlists")
      .select("id")
      .eq("user_id", userId)
      .eq("product_id", data.product_id)
      .maybeSingle();
    if (existing) {
      await supabase.from("wishlists").delete().eq("id", existing.id);
      return { wished: false };
    }
    const { error } = await supabase
      .from("wishlists")
      .insert({ user_id: userId, product_id: data.product_id });
    if (error) throw new Error(error.message);
    return { wished: true };
  });

export const listWishlist = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data, error } = await supabase
      .from("wishlists")
      .select(
        "id, product_id, created_at, alert_prefs, unsubscribe_token, products:product_id(id, slug, title, price_cents, currency, product_images(url, position), product_variants(stock, price_cents))",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

// PUBLIC: guests can save an item + capture their email for autonomous alerts.
export const saveGuestWishlist = createServerFn({ method: "POST" })
  .inputValidator(
    (d: { product_id: string; guest_email: string; alert_prefs?: Record<string, boolean> }) =>
      z
        .object({
          product_id: z.string().uuid(),
          guest_email: z.string().email().max(254),
          alert_prefs: z
            .object({
              back_in_stock: z.boolean().optional(),
              price_drop: z.boolean().optional(),
              low_stock: z.boolean().optional(),
            })
            .optional(),
        })
        .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const email = data.guest_email.trim().toLowerCase();
    // Suppression check
    const { data: sup } = await supabaseAdmin
      .from("suppressed_emails")
      .select("email")
      .eq("email", email)
      .maybeSingle();
    if (sup) return { saved: false, reason: "suppressed" as const };

    const prefs = {
      back_in_stock: data.alert_prefs?.back_in_stock ?? true,
      price_drop: data.alert_prefs?.price_drop ?? true,
      low_stock: data.alert_prefs?.low_stock ?? true,
    };
    // Upsert by (lower(guest_email), product_id) via manual check (partial index prevents dup)
    const { data: existing } = await supabaseAdmin
      .from("wishlists")
      .select("id, unsubscribe_token")
      .is("user_id", null)
      .eq("product_id", data.product_id)
      .ilike("guest_email", email)
      .maybeSingle();
    if (existing) {
      await supabaseAdmin
        .from("wishlists")
        .update({ alert_prefs: prefs, guest_email: email })
        .eq("id", (existing as any).id);
      return { saved: true, token: (existing as any).unsubscribe_token as string };
    }
    const { data: row, error } = await supabaseAdmin
      .from("wishlists")
      .insert({ product_id: data.product_id, guest_email: email, alert_prefs: prefs })
      .select("unsubscribe_token")
      .single();
    if (error) throw new Error(error.message);
    return { saved: true, token: (row as any)?.unsubscribe_token as string };
  });

// PUBLIC: token-based prefs read + update (used by /wishlist/manage)
export const getWishlistByToken = createServerFn({ method: "GET" })
  .inputValidator((d: { token: string }) =>
    z.object({ token: z.string().min(20).max(80) }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("wishlists")
      .select("id, product_id, guest_email, alert_prefs, products:product_id(title, slug)")
      .eq("unsubscribe_token", data.token)
      .maybeSingle();
    if (!row) throw new Error("Invalid or expired link");
    return row;
  });

export const updateWishlistPrefsByToken = createServerFn({ method: "POST" })
  .inputValidator(
    (d: { token: string; alert_prefs: Record<string, boolean>; unsubscribe?: boolean }) =>
      z
        .object({
          token: z.string().min(20).max(80),
          alert_prefs: z.object({
            back_in_stock: z.boolean().optional(),
            price_drop: z.boolean().optional(),
            low_stock: z.boolean().optional(),
          }),
          unsubscribe: z.boolean().optional(),
        })
        .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const prefs = data.unsubscribe
      ? { back_in_stock: false, price_drop: false, low_stock: false }
      : {
          back_in_stock: !!data.alert_prefs.back_in_stock,
          price_drop: !!data.alert_prefs.price_drop,
          low_stock: !!data.alert_prefs.low_stock,
        };
    const { error } = await supabaseAdmin
      .from("wishlists")
      .update({ alert_prefs: prefs })
      .eq("unsubscribe_token", data.token);
    if (error) throw new Error(error.message);
    return { ok: true, alert_prefs: prefs };
  });
