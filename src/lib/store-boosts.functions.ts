/**
 * Store Power-Ups — user + admin reads for XP boost state.
 *
 * Boost activation is done server-side by a database trigger on `orders`
 * when status flips to `paid`; this module never awards boosts and never
 * touches `award_xp`.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type ActiveBoost = {
  id: string;
  multiplier: number;
  expiresAt: string;
  source: "store" | "membership";
  orderId: string | null;
  msRemaining: number;
};

export const getMyActiveBoost = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ActiveBoost | null> => {
    const { supabase, userId } = context as any;
    const { data, error } = await supabase
      .from("xp_boosts")
      .select("id, multiplier, expires_at, source, order_id")
      .eq("user_id", userId)
      .gt("expires_at", new Date().toISOString())
      .order("multiplier", { ascending: false })
      .order("expires_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return {
      id: data.id,
      multiplier: Number(data.multiplier),
      expiresAt: data.expires_at,
      source: data.source,
      orderId: data.order_id ?? null,
      msRemaining: Math.max(0, new Date(data.expires_at).getTime() - Date.now()),
    };
  });

export const adminListBoosts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId?: string; orderId?: string; limit?: number } | undefined) =>
    z
      .object({
        userId: z.string().uuid().optional(),
        orderId: z.string().uuid().optional(),
        limit: z.number().int().min(1).max(200).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Forbidden");

    let q = supabase
      .from("xp_boosts")
      .select("id, user_id, multiplier, expires_at, source, order_id, created_at")
      .order("created_at", { ascending: false })
      .limit(data.limit ?? 100);
    if (data.userId) q = q.eq("user_id", data.userId);
    if (data.orderId) q = q.eq("order_id", data.orderId);

    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return (rows ?? []).map((r: any) => ({
      id: r.id,
      userId: r.user_id,
      multiplier: Number(r.multiplier),
      expiresAt: r.expires_at,
      source: r.source,
      orderId: r.order_id ?? null,
      createdAt: r.created_at,
      active: new Date(r.expires_at).getTime() > Date.now(),
    }));
  });

export const adminGetOrderDetails = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orderId: string }) =>
    z.object({ orderId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Forbidden");

    const { data: order, error } = await supabase
      .from("orders")
      .select(
        "id, user_id, status, subtotal_cents, shipping_cents, total_cents, currency, created_at, updated_at, tracking_number, shipping_country, shipping_city",
      )
      .eq("id", data.orderId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!order) return null;

    const { data: items } = await supabase
      .from("order_items")
      .select("id, variant_id, quantity, unit_price_cents, product_title, variant_label")
      .eq("order_id", data.orderId);

    return {
      id: order.id,
      userId: order.user_id,
      status: order.status,
      subtotalCents: order.subtotal_cents,
      shippingCents: order.shipping_cents,
      totalCents: order.total_cents,
      currency: order.currency,
      createdAt: order.created_at,
      updatedAt: order.updated_at,
      trackingNumber: order.tracking_number,
      shippingCountry: order.shipping_country,
      shippingCity: order.shipping_city,
      items: (items ?? []).map((i: any) => ({
        id: i.id,
        variantId: i.variant_id,
        quantity: i.quantity,
        unitPriceCents: i.unit_price_cents,
        productTitle: i.product_title,
        variantLabel: i.variant_label,
      })),
    };
  });
