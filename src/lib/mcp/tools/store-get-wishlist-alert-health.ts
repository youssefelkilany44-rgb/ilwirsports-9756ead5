import { defineTool } from "@lovable.dev/mcp-js";
import { requireAdmin, guardError, errorResult, jsonResult } from "./_admin";
import {
  readWishlistAlertHealth,
  wishlistAlertHealthSchema,
} from "@/lib/wishlist-alert-health.server";
export default defineTool({
  name: "store_get_wishlist_alert_health",
  title: "Wishlist: current delivery queue, retries and receipt health",
  description:
    "Admin only. Actual queue and bounded sanitized receipt summaries, not an email-send operation. New provider acceptance differs from inbox delivery; legacy sends are unverified. No recipient emails or tokens.",
  inputSchema: {},
  outputSchema: { wishlist_alert_health: wishlistAlertHealthSchema },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      return jsonResult(await readWishlistAlertHealth(), "wishlist_alert_health");
    } catch {
      return errorResult(
        "Wishlist alert receipts unavailable.",
        "wishlist_alert_health_unavailable",
      );
    }
  },
});
