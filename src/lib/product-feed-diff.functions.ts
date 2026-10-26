/**
 * Per-product feed mapping diff. Reuses `loadFeedItems()` (the exact source
 * used by Google Merchant / Meta / TikTok endpoints) and returns per-channel
 * mismatches for a single product id, so the admin publish flow can block
 * on the same issues the ad channels reject.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { spacedStoreFeedAvailability } from "@/lib/store-feed-availability";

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
          hasVariants: ((prod as any).product_variants ?? []).length > 0,
        }
      : null;

    const rules = (it: any) => {
      const w: string[] = [];
      if (storefront) {
        const titleMatches = storefront.hasVariants
          ? it.title === storefront.title || it.title.startsWith(`${storefront.title} · `)
          : storefront.title === it.title;
        if (!titleMatches) w.push("Title differs from storefront");
        if (!storefront.hasVariants && storefront.price !== it.price)
          w.push("Price differs from storefront");
        if (!storefront.hasVariants && it.availability !== "preorder") {
          const feedInStock = it.availability === "in_stock";
          const storeInStock = (storefront.stock ?? 0) > 0;
          if (feedInStock !== storeInStock) w.push("Availability differs from live stock");
        }
      }
      if ((it.title ?? "").length > 150) w.push("Title > 150 chars (Google max)");
      if (!it.imageLink) w.push("Missing image_link");
      if (!it.productType) w.push("Missing product_type");
      if (!it.gtin && !it.mpn && it.identifierExists !== false)
        w.push("Identifier status not confirmed (no GTIN/MPN)");
      return w;
    };

    const it = forProduct[0];
    const allWarnings = Array.from(new Set(forProduct.flatMap(rules)));
    const channels = {
      google: {
        title: it.title,
        price: it.price,
        availability: it.availability,
        warnings: allWarnings,
      },
      meta: {
        title: it.title,
        price: it.price,
        availability: spacedStoreFeedAvailability(it.availability),
        warnings: allWarnings,
      },
      tiktok: {
        title: it.title,
        price: it.price,
        availability: spacedStoreFeedAvailability(it.availability),
        warnings: allWarnings,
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
