/**
 * Admin-only preview of the public channel feeds. Returns counts + a
 * sample of the first N resolved feed items plus the first few skipped
 * products (with reasons). Reads via supabaseAdmin but only exposes
 * fields already public through `/product/$slug` and the feed endpoints.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { loadFeedItems, feedMeta } from "@/lib/store-feed.server";

export const getStoreFeedPreview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { limit?: number } | undefined) =>
    z.object({ limit: z.number().int().min(1).max(20).default(5) }).parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Forbidden");

    const { items, skipped, error } = await loadFeedItems();
    if (error) throw new Error("Public catalogue feed is unavailable; retry after source recovery.");
    const meta = feedMeta(items, "preview");
    return {
      included: items.length,
      skipped: skipped.length,
      etag: meta.etag,
      lastModified: meta.lastModified,
      sample: items.slice(0, data.limit).map((i) => ({
        id: i.id,
        title: i.title,
        price: i.price,
        availability: i.availability,
        link: i.link,
        imageLink: i.imageLink,
        size: i.size ?? null,
        color: i.color ?? null,
      })),
      skippedSample: skipped.slice(0, 10),
      skippedAll: skipped,
    };
  });
