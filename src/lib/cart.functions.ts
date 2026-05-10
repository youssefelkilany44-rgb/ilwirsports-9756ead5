import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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
    const cartId = await getOrCreateCartId(supabase, userId);
    const { data: items, error } = await supabase
      .from("cart_items")
      .select(
        "id, quantity, variant_id, created_at, product_variants:variant_id(id, size, color, price_cents, stock, products:product_id(id, slug, title, price_cents, currency, product_images(url, position)))",
      )
      .eq("cart_id", cartId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);

    const { data: rates } = await supabase.from("shipping_rates").select("*");
    const my = (rates ?? []).find((r: any) => r.region === "MY");
    const subtotal = (items ?? []).reduce(
      (a: number, it: any) =>
        a + (it.product_variants?.price_cents ?? it.product_variants?.products?.price_cents ?? 0) * it.quantity,
      0,
    );
    const freeAbove = my?.free_above_cents ?? null;
    const shipping =
      freeAbove != null && subtotal >= freeAbove ? 0 : my?.rate_cents ?? 0;
    return { cartId, items: items ?? [], subtotal, shipping, total: subtotal + shipping };
  });

export const addToCart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { variant_id: string; quantity?: number }) =>
    z
      .object({ variant_id: z.string().uuid(), quantity: z.number().int().min(1).max(20).default(1) })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const cartId = await getOrCreateCartId(supabase, userId);
    const { data: existing } = await supabase
      .from("cart_items")
      .select("id, quantity")
      .eq("cart_id", cartId)
      .eq("variant_id", data.variant_id)
      .maybeSingle();
    if (existing) {
      const { error } = await supabase
        .from("cart_items")
        .update({ quantity: existing.quantity + data.quantity })
        .eq("id", existing.id);
      if (error) throw new Error(error.message);
      return { ok: true };
    }
    const { error } = await supabase
      .from("cart_items")
      .insert({ cart_id: cartId, variant_id: data.variant_id, quantity: data.quantity });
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
      const { error } = await supabase.from("cart_items").delete().eq("id", data.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase
        .from("cart_items")
        .update({ quantity: data.quantity })
        .eq("id", data.id);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

export const clearCart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const cartId = await getOrCreateCartId(supabase, userId);
    await supabase.from("cart_items").delete().eq("cart_id", cartId);
    return { ok: true };
  });
