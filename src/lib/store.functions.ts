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
    const { PUBLIC_PRODUCTS_VIEW, hydratePublicProductChildren, readPublicProductRows } =
      await import("@/lib/store-public-catalogue.server");
    // The view IS the released catalogue: is_active / status / archived_at /
    // draft_of / publish_at / catalog_visible are enforced in the database, so
    // this query can no longer drift from the boundary the security review
    // signed off. See migration 20260907040000.
    //
    // Spec 015: ask for the capability columns, degrading to the base
    // projection when that migration has not been applied yet.
    // Best sellers do not depend on the catalogue read, so start them first and
    // await them after it. Same result set, one less sequential round trip
    // (~300ms) in the storefront's chain. The no-op catch stops Node reporting
    // an unhandled rejection while the catalogue read is still in flight; the
    // await below still rethrows, exactly as before.
    const bestSellersPromise = computeBestSellerIds(publicClient);
    bestSellersPromise.catch(() => {});
    const rows = await readPublicProductRows<any>((columns) => {
      let q = publicClient.from(PUBLIC_PRODUCTS_VIEW).select(columns).limit(data.limit);
      if (data.q) q = q.ilike("title", `%${data.q}%`);
      if (data.club_id) q = q.eq("club_id", data.club_id);
      if (data.sort === "price_asc") q = q.order("price_cents", { ascending: true });
      else if (data.sort === "price_desc") q = q.order("price_cents", { ascending: false });
      else q = q.order("created_at", { ascending: false });
      return q;
    });
    const products = await hydratePublicProductChildren(publicClient, rows);
    const bestSellers = await bestSellersPromise;
    return products.map((r: any) => {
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
    const { PUBLIC_PRODUCTS_VIEW, hydratePublicProductChildren, readPublicProductRows } =
      await import("@/lib/store-public-catalogue.server");
    // `select *` used to be the PDP read. On the raw table that meant every
    // future column — importer provenance included — was one deploy away from
    // being public. The projection is explicit now and the row filter lives in
    // the view, not here.
    // No catalog_visible filter here on purpose. The view's own predicate is
    // `catalog_visible = true OR product_kind = 'power_up'`, and repeating only
    // the first half of it 404'd every Power-Up PDP — three of the four product
    // URLs in sitemap-products.xml are Power-Ups
    // (/product/ascend-2x-xp-7-days and friends), so Google was being sent to
    // pages this function refused to serve. A hidden physical product still
    // 404s, because the view does not return it at all.
    const rows = await readPublicProductRows<any>((columns) =>
      publicClient.from(PUBLIC_PRODUCTS_VIEW).select(columns).eq("slug", data.slug),
    );
    const row = rows[0] ?? null;
    if (!row) throw new Error("Product not found");

    // Perf 2026-12-23: every read below depends only on the product row, and
    // they used to run one after another (hydrate -> club -> reviews ->
    // profiles -> best sellers: up to seven ~185ms round trips on the PDP
    // loader and again on the browser's product query). Run them as one wave.
    // Each optional read degrades on its own exactly as before.
    const bestSellersPromise: Promise<Set<string> | null> = import("@/lib/store-badges.server")
      .then((m) => m.computeBestSellerIds(publicClient))
      .then(
        (ids) => ids,
        () => null as Set<string> | null,
      );
    bestSellersPromise.catch(() => {});

    const clubPromise: Promise<Record<string, any> | null> = row.club_id
      ? Promise.resolve(
          publicClient
            .from("clubs")
            .select("id, name, slug, logo_url")
            .eq("id", row.club_id)
            .maybeSingle(),
        ).then(
          (r: { data?: unknown }) => (r?.data as Record<string, any> | null) ?? null,
          () => null,
        )
      : Promise.resolve(null);

    const reviewsPromise: Promise<any[]> = (async () => {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: r } = await (supabaseAdmin as any)
          .from("reviews")
          .select(
            "id, rating, body, photo_url, created_at, user_id, verified_kind, status, admin_reply, replied_at, helpful_count",
          )
          .eq("product_id", (row as any).id)
          .eq("status", "visible")
          .order("created_at", { ascending: false })
          .limit(50);
        const rawRows = (r ?? []) as any[];
        const reviewerIds = Array.from(new Set(rawRows.map((x) => x.user_id).filter(Boolean))) as string[];
        const profMap = new Map<string, { display_name: string | null; avatar_url: string | null }>();
        if (reviewerIds.length > 0) {
          const { data: profs } = await supabaseAdmin
            .from("profiles")
            .select("id, display_name, avatar_url")
            .in("id", reviewerIds)
            // A reviewer who keeps their profile private shows as a review with
            // no name or photo; this page is public and reads past the row policy.
            .eq("is_public", true);
          for (const p of (profs ?? []) as any[]) {
            if (p?.id) profMap.set(p.id, { display_name: p.display_name ?? null, avatar_url: p.avatar_url ?? null });
          }
        }
        return rawRows.map((x) => ({
          id: x.id,
          rating: x.rating,
          body: x.body,
          photo_url: x.photo_url,
          created_at: x.created_at,
          user_id: x.user_id,
          verified_kind: x.verified_kind ?? "paid",
          status: x.status ?? "visible",
          admin_reply: x.admin_reply ?? null,
          replied_at: x.replied_at ?? null,
          helpful_count: Number(x.helpful_count) || 0,
          profiles: profMap.get(x.user_id) ?? null,
        }));
      } catch {
        return [] as any[];
      }
    })();

    const [hydratedProducts, club, reviews, bestSellers] = await Promise.all([
      hydratePublicProductChildren(publicClient, [row as any]),
      clubPromise,
      reviewsPromise,
      bestSellersPromise,
    ]);
    const product: any = hydratedProducts[0];
    // The club badge is a nested read on a separately-public table; it is
    // decoration, so it degrades rather than taking the product page down.
    product.clubs = club;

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

    // Related is intentionally empty at launch (one-product catalog; enforced by
    // the return below). The old related query was dead code — result was always
    // discarded — so it is removed to eliminate a needless failure point.

    // Compute honest badges from real data. Falls back to a plain stock sum if
    // the badge pipeline is unavailable, so the product still renders.
    let total_stock = 0;
    let badges: any[] = [];
    try {
      const { sumStock } = await import("@/lib/store-badges.server");
      const { deriveBadges } = await import("@/lib/store-badges");
      if (!bestSellers) throw new Error("best sellers unavailable");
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
        .eq("payment_mode", "live")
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

/**
 * Wishlist rows are private, but their product payload is still customer
 * data. Resolve it through the public catalogue contract so a hidden product
 * cannot be recovered by guessing a UUID through a server-side join.
 */
async function loadPublicWishlistProducts(productIds: string[]) {
  if (productIds.length === 0) return new Map<string, any>();
  const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
  const { PUBLIC_PRODUCTS_VIEW, hydratePublicProductChildren, readPublicProductRows } =
    await import("@/lib/store-public-catalogue.server");
  const publicClient = getPublicStoreClient();
  const rows = await readPublicProductRows<any>((columns) =>
    publicClient.from(PUBLIC_PRODUCTS_VIEW).select(columns).in("id", productIds),
  );
  const products = await hydratePublicProductChildren(publicClient, rows);
  return new Map(products.map((product: any) => [String(product.id), product]));
}

async function assertPublicWishlistProduct(productId: string) {
  const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
  const { PUBLIC_PRODUCTS_VIEW } = await import("@/lib/store-public-catalogue.server");
  const { data, error } = await getPublicStoreClient()
    .from(PUBLIC_PRODUCTS_VIEW)
    .select("id")
    .eq("id", productId)
    .maybeSingle();
  if (error) throw new Error(`Public catalogue unavailable: ${error.message}`);
  if (!data) throw new Error("Product is no longer available.");
}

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
    // Verify the user has a paid order containing this product. The public
    // catalogue boundary revokes raw variant reads from authenticated callers,
    // so resolve the product id server-side only after the caller-scoped order
    // read has established the set of variant ids the user actually bought.
    const { data: orders, error: ordersError } = await supabase
      .from("orders")
      .select("id, status, order_items(variant_id)")
      .eq("user_id", userId)
      .in("status", ["paid", "shipped", "delivered"]);
    if (ordersError) throw new Error(`Review eligibility unavailable: ${ordersError.message}`);
    const variantIds: string[] = Array.from(
      new Set(
        (orders ?? [])
          .flatMap((order: any) => order.order_items ?? [])
          .map((item: any) => item?.variant_id)
          .filter((id: unknown): id is string => typeof id === "string" && id.length > 0),
      ),
    );
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: variants, error: variantsError } = variantIds.length
      ? await supabaseAdmin
          .from("product_variants")
          .select("id, product_id")
          .in("id", variantIds)
      : { data: [], error: null };
    if (variantsError) throw new Error(`Review eligibility unavailable: ${variantsError.message}`);
    const owned = (variants ?? []).some((variant: any) => variant.product_id === data.product_id);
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
    const { data: existing, error: existingError } = await supabase
      .from("wishlists")
      .select("id")
      .eq("user_id", userId)
      .eq("product_id", data.product_id)
      .maybeSingle();
    if (existingError) throw new Error(existingError.message);
    if (existing) {
      const { error } = await supabase.from("wishlists").delete().eq("id", existing.id);
      if (error) throw new Error(error.message);
      return { wished: false };
    }
    await assertPublicWishlistProduct(data.product_id);
    const { error } = await supabase
      .from("wishlists")
      .insert({ user_id: userId, product_id: data.product_id });
    if (error) throw new Error(error.message);
    return { wished: true };
  });

export const listWishlist = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as any;
    // Scope the private wishlist with the service client, then resolve product
    // data through the same public catalogue boundary as every other customer
    // surface. A removed item remains as a visible unavailable row, but its
    // private title, price, images and provenance are not recovered.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("wishlists")
      .select("id, product_id, created_at, alert_prefs")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    const products = await loadPublicWishlistProducts(rows.map((row: any) => row.product_id));
    return rows.map((row: any) => ({ ...row, products: products.get(row.product_id) ?? null }));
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
    await assertPublicWishlistProduct(data.product_id);
    // Suppression check
    const { data: sup } = await supabaseAdmin
      .from("suppressed_emails")
      .select("email")
      .eq("email", email)
      .maybeSingle();
    // F-#39: this endpoint takes no session, so answering "suppressed" told any stranger whether an
    // address is on the suppression list. The answer is now the same for everyone; the suppression
    // still holds, because the row is never written and no alert can be sent to that address.
    if (sup) return { saved: true as const };

    const prefs = {
      back_in_stock: data.alert_prefs?.back_in_stock ?? true,
      price_drop: data.alert_prefs?.price_drop ?? true,
      low_stock: data.alert_prefs?.low_stock ?? true,
    };
    // Upsert by (lower(guest_email), product_id) via manual check (partial index prevents dup)
    const { data: existing } = await supabaseAdmin
      .from("wishlists")
      .select("id")
      .is("user_id", null)
      .eq("product_id", data.product_id)
      .ilike("guest_email", email)
      .maybeSingle();
    if (existing) {
      // Idempotent re-save only. An unauthenticated caller who knows an
      // email + product pair must NOT receive the row's unsubscribe_token
      // (it is the bearer credential for /wishlist/manage) and must NOT be
      // able to rewrite the owner's alert_prefs. Proof of ownership is the
      // token itself, delivered only inside alert emails; the signed-in
      // member path (toggleWishlist) never touches guest rows.
      return { saved: true as const };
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
      .select("id, product_id, guest_email, alert_prefs")
      .eq("unsubscribe_token", data.token)
      .maybeSingle();
    if (!row) throw new Error("Invalid or expired link");
    const products = await loadPublicWishlistProducts([(row as any).product_id]);
    return { ...row, products: products.get((row as any).product_id) ?? null };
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
