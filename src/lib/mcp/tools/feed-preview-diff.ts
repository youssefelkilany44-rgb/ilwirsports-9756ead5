import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "feed_preview_diff",
  title: "Run product feed preview diff",
  description:
    "Compare live storefront product values against Google Merchant / Meta / TikTok mapped feed values and return any mismatches (title, price, availability, image). Admin only.",
  inputSchema: {
    only_mismatches: z.boolean().optional().describe("If true, only return rows with warnings."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ only_mismatches }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const { loadFeedItems } = await import("@/lib/store-feed.server");
    const { spacedStoreFeedAvailability } = await import("@/lib/store-feed-availability");
    const { storefrontForFeedItem, feedTitleMatchesStorefront } =
      await import("@/lib/store-feed-storefront");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const feed = await loadFeedItems();
    if (feed.error) return errorResult("Could not load product feed", "feed_failed");
    const { items, skipped } = feed;
    // itemGroupId is `<productUuid>:<packageCode>` for packaged products; the
    // products.id column only accepts the bare uuid.
    const productIdOf = (groupId: string) => groupId.split(":")[0];
    const ids = [...new Set(items.map((i) => productIdOf(i.itemGroupId)))];
    const { data: products, error: productsError } = await supabaseAdmin
      .from("products")
      .select("id, slug, title, price_cents, currency, product_variants(id, stock, price_cents)")
      .in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    if (productsError) return errorResult("Could not read products", "read_failed");
    const byId = new Map<string, any>();
    for (const p of products ?? []) byId.set((p as any).id, p);

    const rows = items.map((it) => {
      const p = byId.get(productIdOf(it.itemGroupId));
      const storefront = p ? storefrontForFeedItem(p, it.id) : null;
      const warnings: string[] = [];
      if (storefront) {
        const hasVariants = (p.product_variants ?? []).length > 0;
        const titleMatches = hasVariants
          ? feedTitleMatchesStorefront(it.title, storefront.title)
          : storefront.title === it.title;
        if (!titleMatches) warnings.push("Title differs from storefront");
        if (storefront.price !== it.price) warnings.push("Price differs from storefront");
        // Pre-orders sell without stock on hand, so live stock does not apply.
        const feedAvailable = it.availability === "preorder" || it.availability === "in_stock";
        const storeAvailable = it.availability === "preorder" || storefront.stock > 0;
        if (feedAvailable !== storeAvailable) warnings.push("Availability differs from live stock");
        if (it.title.length > 150) warnings.push("Title > 150 chars (Google max)");
        if (!it.imageLink) warnings.push("Missing image_link");
      }
      return {
        id: it.id,
        storefront,
        google: { title: it.title, price: it.price, availability: it.availability },
        meta: {
          title: it.title,
          price: it.price,
          availability: spacedStoreFeedAvailability(it.availability),
        },
        tiktok: {
          title: it.title,
          price: it.price,
          availability: spacedStoreFeedAvailability(it.availability),
        },
        warnings,
      };
    });
    const filtered = only_mismatches ? rows.filter((r) => r.warnings.length > 0) : rows;
    return jsonResult(
      {
        rows: filtered,
        skipped,
        total: rows.length,
        mismatches: rows.filter((r) => r.warnings.length > 0).length,
      },
      "diff",
    );
  },
});
