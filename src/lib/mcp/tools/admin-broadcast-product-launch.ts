import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, supabaseServiceRole } from "./_admin";
import promoCampaignTool from "./admin-send-promo-campaign";

/**
 * Product-launch wrapper around the existing promo-campaign tool.
 *
 * The push rail is wired through the proven preview -> confirm-token path.
 * Email and WhatsApp are accepted as requested channels but are reported as
 * not sent until their connector/template gates are approved; this tool never
 * pretends they were delivered.
 */
export default defineTool({
  name: "admin_broadcast_product_launch",
  title: "Admin: broadcast product launch",
  description:
    "Admin only. Builds a product-launch push campaign from a real product, then uses the existing preview -> confirm-token flow. Email/WhatsApp are reported as not wired until their connectors are approved; no message is claimed sent.",
  inputSchema: {
    product_id: z.string().uuid(),
    channels: z.array(z.enum(["email", "whatsapp"])).default(["email"]),
    target_segment: z.enum(["all_athletes", "club_members", "tier_pro", "tier_elite"]).default("all_athletes"),
    custom_announcement_note: z.string().trim().max(300).optional(),
    reason: z.string().trim().min(8).max(500),
    confirm_token: z.string().max(512).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const sb = supabaseServiceRole();
    const { data: product, error } = await sb
      .from("products")
      .select("id, title, slug, price_cents, currency, status, is_active")
      .eq("id", input.product_id)
      .maybeSingle();
    if (error || !product) return errorResult("Product not found.", "not_found");
    if (!product.slug) return errorResult("Product has no slug; publish a real product first.", "missing_slug");

    const body =
      input.custom_announcement_note?.trim() ||
      `${product.title} is live in the ILWIR Store. ${(Number(product.price_cents ?? 0) / 100).toFixed(2)} ${product.currency ?? "MYR"}.`;
    const result = await (promoCampaignTool as any).handler(
      {
        title: `${product.title} — new drop`,
        body,
        url: `/store/${product.slug}`,
        audience: { type: "all" },
        reason: input.reason,
        confirm_token: input.confirm_token,
      },
      ctx,
    );
    return {
      ...result,
      channels_requested: input.channels,
      channels_sent: ["push"],
      channels_not_sent: input.channels,
      note: "Push is wired. Email/WhatsApp need their connector/template gates before they can be claimed as sent.",
    };
  },
});
