/**
 * Admin feed-diff loader. Runs `loadFeedItems()` (the exact source used by
 * Google / Meta / TikTok feed endpoints) plus a raw storefront read of the
 * same products, so the admin diff view can highlight any transformation
 * mismatch (title truncation, availability mapping, price formatting).
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { spacedStoreFeedAvailability } from "@/lib/store-feed-availability";
import { feedTitleMatchesStorefront, storefrontForFeedItem } from "@/lib/store-feed-storefront";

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
    const { items, skipped, error: feedError } = await loadFeedItems();
    if (feedError) throw new Error("Public catalogue feed is unavailable; no reconciliation was performed.");

    // D3-F6: itemGroupId is `<productUuid>:<packageCode>` for packaged products
    // (store-feed.server.ts). Passing the composite string into products.id made
    // PostgREST reject the whole read, so every packaged row rendered
    // "Product no longer live" and no mismatch was ever computed. Split first.
    const productIdOf = (groupId: string) => groupId.split(":")[0];
    const ids = [...new Set(items.map((i) => productIdOf(i.itemGroupId)))];
    const { data: products, error: productsError } = await supabaseAdmin
      .from("products")
      .select(
        "id, slug, title, description, price_cents, currency, product_variants(id, stock, price_cents)",
      )
      .in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    // Never discard the error: a silent null storefront is what hid this bug.
    if (productsError) throw new Error(productsError.message);
    const byId = new Map<string, any>();
    for (const p of products ?? []) byId.set((p as any).id, p);

    const rows = items.map((it) => {
      const p = byId.get(productIdOf(it.itemGroupId));
      const storefront = p ? storefrontForFeedItem(p, it.id) : null;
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
        if (!feedTitleMatchesStorefront(it.title, storefront.title))
          warnings.push("Title differs from storefront");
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
