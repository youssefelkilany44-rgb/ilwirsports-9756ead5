import { defineTool } from "@lovable.dev/mcp-js";
import { requireAdmin, guardError, jsonResult, errorResult } from "./_admin";

const PROD = "https://ilwirsports.app";

export default defineTool({
  name: "admin_get_channel_feed_status",
  title: "Admin: channel feed status",
  description:
    "Admin-only. Canonical Google/Meta/TikTok feed URLs + included/skipped counts and reason breakdown.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      const { loadFeedItems } = await import("@/lib/store-feed.server");
      const feed = await loadFeedItems();
      if (feed.error) return errorResult("Could not load feed status", "feed_failed");
      const reasons: Record<string, number> = {};
      for (const s of (feed.skipped ?? []) as any[]) {
        const r = s.reason ?? "unknown";
        reasons[r] = (reasons[r] ?? 0) + 1;
      }
      return jsonResult(
        {
          // Must match the served routes (src/routes/api.public.store-feed.*);
          // /api/public/feeds/* returns 404 and was handed to merchants.
          production: {
            google: `${PROD}/api/public/store-feed/google.xml`,
            meta: `${PROD}/api/public/store-feed/meta.csv`,
            tiktok: `${PROD}/api/public/store-feed/tiktok.csv`,
          },
          counts: { included: feed.items.length, skipped: (feed.skipped ?? []).length },
          skipped_reasons: reasons,
        },
        "feed_status",
      );
    } catch {
      return errorResult("Could not load feed status", "feed_failed");
    }
  },
});
