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
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let q = supabaseAdmin
      .from("products")
      .select("id, slug, title, description, price_cents, currency, status, metadata, spin_frames, video_url, video_poster_url, video_aspect, primary_media, club_id, created_at, early_access_until, product_images(url, position)")
      .eq("is_active", true)
      .limit(data.limit);
    if (data.q) q = q.ilike("title", `%${data.q}%`);
    if (data.club_id) q = q.eq("club_id", data.club_id);
    if (data.sort === "price_asc") q = q.order("price_cents", { ascending: true });
    else if (data.sort === "price_desc") q = q.order("price_cents", { ascending: false });
    else q = q.order("created_at", { ascending: false });
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

// PUBLIC: PDPs must load for guests (share links, ads).
export const getProduct = createServerFn({ method: "GET" })
  .inputValidator((d: { slug: string }) => z.object({ slug: z.string().min(1).max(120) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: product, error } = await supabaseAdmin
      .from("products")
      .select("*, product_images(*), product_variants(*), clubs(id, name, slug, logo_url)")
      .eq("slug", data.slug)
      .eq("is_active", true)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!product) throw new Error("Product not found");

    const { data: reviews } = await supabaseAdmin
      .from("reviews")
      .select("id, rating, body, photo_url, created_at, user_id, profiles:user_id(display_name, avatar_url)")
      .eq("product_id", (product as any).id)
      .order("created_at", { ascending: false })
      .limit(20);

    // Related — same club first, else newest — max 4, excluding current.
    let relQ = supabaseAdmin
      .from("products")
      .select("id, slug, title, price_cents, currency, product_images(url, position)")
      .eq("is_active", true)
      .neq("id", (product as any).id)
      .limit(4);
    if ((product as any).club_id) relQ = relQ.eq("club_id", (product as any).club_id);
    const { data: relatedSameClub } = await relQ;
    const related: any[] = relatedSameClub ?? [];
    if (related.length < 4) {
      const { data: fillers } = await supabaseAdmin
        .from("products")
        .select("id, slug, title, price_cents, currency, product_images(url, position)")
        .eq("is_active", true)
        .neq("id", (product as any).id)
        .order("created_at", { ascending: false })
        .limit(4);
      const seen = new Set(related.map((r: any) => r.id));
      for (const f of fillers ?? []) {
        if (related.length >= 4) break;
        if (!seen.has(f.id)) related.push(f);
      }
    }

    return { product, reviews: reviews ?? [], related };
  });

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
        { user_id: userId, product_id: data.product_id, rating: data.rating, body: data.body ?? null },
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
      .select("product_id, created_at, products:product_id(id, slug, title, price_cents, currency, product_images(url, position))")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });
