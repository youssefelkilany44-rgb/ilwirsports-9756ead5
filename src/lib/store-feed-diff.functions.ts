/**
 * Admin feed-diff loader. Runs `loadFeedItems()` (the exact source used by
 * Google / Meta / TikTok feed endpoints) plus a raw storefront read of the
 * same products, so the admin diff view can highlight any transformation
 * mismatch (title truncation, availability mapping, price formatting).
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { spacedStoreFeedAvailability } from "@/lib/store-feed-availability";

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Admin access required");
}

export const getFeedDiff = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);
    const { loadFeedItems } = await import("@/lib/store-feed.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { items, skipped } = await loadFeedItems();

    const ids = items.map((i) => i.itemGroupId);
    const { data: products } = await supabaseAdmin
      .from("products")
      .select("id, slug, title, description, price_cents, currency, product_variants(stock)")
      .in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    const byId = new Map<string, any>();
    for (const p of products ?? []) byId.set((p as any).id, p);

    const rows = items.map((it) => {
      const p = byId.get(it.itemGroupId);
      const storefront = p
        ? {
            title: p.title as string,
            price: `${((p.price_cents ?? 0) / 100).toFixed(2)} ${(p.currency ?? "MYR").toUpperCase()}`,
            stock: (p.product_variants ?? []).reduce((n: number, v: any) => n + (v.stock ?? 0), 0),
          }
        : null;
      const google = {
        title: it.title,
        price: it.price,
        availability: it.availability,
      };
      const spacedAvailability = spacedStoreFeedAvailability(it.availability);
      const meta = {
        title: it.title,
        price: it.price,
        availability: spacedAvailability,
      };
      const tiktok = {
        title: it.title,
        price: it.price,
        availability: spacedAvailability,
      };
      const warnings: string[] = [];
      if (storefront) {
        if (storefront.title !== it.title) warnings.push("Title differs from storefront");
        if (storefront.price !== it.price) warnings.push("Price differs from storefront");
        const feedAvailable = it.availability === "preorder" || it.availability === "in_stock";
        const storeAvailable = it.availability === "preorder" || (storefront.stock ?? 0) > 0;
        if (feedAvailable !== storeAvailable) warnings.push("Availability differs from live stock");
        if (it.title.length > 150) warnings.push("Title > 150 chars (Google max)");
        if (!it.imageLink) warnings.push("Missing image_link");
      }
      return { id: it.id, storefront, google, meta, tiktok, warnings };
    });

    return { rows, skipped };
  });
