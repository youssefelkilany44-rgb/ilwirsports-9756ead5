/**
 * Per-product feed mapping diff. Reuses `loadFeedItems()` (the exact source
 * used by Google Merchant / Meta / TikTok endpoints) and returns per-channel
 * mismatches for a single product id, so the admin publish flow can block
 * on the same issues the ad channels reject.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Admin access required");
}

export const getProductFeedDiff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) => z.object({ product_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { loadFeedItems } = await import("@/lib/store-feed.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { items, skipped } = await loadFeedItems();
    const forProduct = items.filter((i) => i.itemGroupId === data.product_id);
    const skippedForProduct = (skipped ?? []).filter(
      (s: any) => s.id === data.product_id || s.productId === data.product_id,
    );

    if (forProduct.length === 0) {
      return {
        product_id: data.product_id,
        included: false,
        channels: {} as Record<string, { warnings: string[] }>,
        skipped: skippedForProduct,
      };
    }

    const { data: prod } = await supabaseAdmin
      .from("products")
      .select("id, slug, title, price_cents, currency, product_variants(stock)")
      .eq("id", data.product_id)
      .maybeSingle();

    const storefront = prod
      ? {
          title: prod.title as string,
          price: `${(((prod as any).price_cents ?? 0) / 100).toFixed(2)} ${((prod as any).currency ?? "MYR").toUpperCase()}`,
          stock: ((prod as any).product_variants ?? []).reduce(
            (n: number, v: any) => n + (v.stock ?? 0),
            0,
          ),
        }
      : null;

    const rules = (it: any) => {
      const w: string[] = [];
      if (storefront) {
        if (storefront.title !== it.title) w.push("Title differs from storefront");
        if (storefront.price !== it.price) w.push("Price differs from storefront");
        const feedInStock = it.availability === "in_stock";
        const storeInStock = (storefront.stock ?? 0) > 0;
        if (feedInStock !== storeInStock) w.push("Availability differs from live stock");
      }
      if ((it.title ?? "").length > 150) w.push("Title > 150 chars (Google max)");
      if (!it.imageLink) w.push("Missing image_link");
      return w;
    };

    const it = forProduct[0];
    const channels = {
      google: {
        title: it.title,
        price: it.price,
        availability: it.availability,
        warnings: rules(it),
      },
      meta: {
        title: it.title,
        price: it.price,
        availability: it.availability === "in_stock" ? "in stock" : "out of stock",
        warnings: rules(it),
      },
      tiktok: {
        title: it.title,
        price: it.price,
        availability: it.availability === "in_stock" ? "in stock" : "out of stock",
        warnings: rules(it),
      },
    };
    const totalWarnings =
      channels.google.warnings.length +
      channels.meta.warnings.length +
      channels.tiktok.warnings.length;
    return {
      product_id: data.product_id,
      included: true,
      storefront,
      channels,
      totalWarnings,
      skipped: skippedForProduct,
    };
  });
