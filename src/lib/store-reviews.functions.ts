// Verified-buyer product reviews.
//
// Trust model mirrors the app's "no QR, no points" ethos: only someone who
// actually bought the product (a fulfilled order containing a variant of it)
// can leave a review. No purchase → no review, so the wall can never fill with
// fabricated social proof. Uses the user-scoped client; RLS ("reviews insert
// own" = user_id = auth.uid(), "orders read own") enforces ownership server-side.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const FULFILLED = ["paid", "shipped", "delivered"] as const;

export const submitProductReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        product_id: z.string().uuid(),
        rating: z.number().int().min(1).max(5),
        body: z.string().trim().max(1000).optional().nullable(),
        photo_url: z.string().url().max(2048).optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;

    // Verified-buyer gate: a fulfilled order of this user containing a variant
    // whose product is the one being reviewed. RLS already scopes orders to the
    // user; the inner joins narrow to the exact product + fulfilled status.
    const { data: bought, error: buyErr } = await supabase
      .from("order_items")
      .select("id, orders!inner(status,user_id), product_variants!inner(product_id)")
      .in("orders.status", FULFILLED as unknown as string[])
      .eq("product_variants.product_id", data.product_id)
      .limit(1);

    if (buyErr) throw new Error("Couldn't verify your purchase — please try again.");
    if (!bought || bought.length === 0) {
      throw new Error("Only verified buyers can review this product.");
    }

    // One review per (product, user) — upsert so a buyer can refine their take.
    const { error } = await supabase.from("reviews").upsert(
      {
        product_id: data.product_id,
        user_id: userId,
        rating: data.rating,
        body: data.body?.trim() || null,
        photo_url: data.photo_url || null,
      },
      { onConflict: "product_id,user_id" },
    );

    if (error) throw new Error(error.message ?? "Couldn't save your review.");
    return { ok: true as const };
  });
