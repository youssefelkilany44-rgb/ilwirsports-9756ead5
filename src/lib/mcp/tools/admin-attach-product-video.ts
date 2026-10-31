import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";

const ASPECT: Record<string, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };

export default defineTool({
  name: "admin_attach_product_video",
  title: "Admin: attach product video",
  description:
    "Staff only. Attaches an MP4/HLS video URL to an existing product, records the aspect ratio and video role, and writes an audit row. It does not fabricate a poster or force the video to be the hero.",
  inputSchema: {
    product_id: z.string().uuid(),
    video_url: z.string().url().max(2048).refine((u) => /^https:\/\//i.test(u), "Use an https URL"),
    video_type: z.enum(["hero_background", "pdp_feature", "instructional"]).default("pdp_feature"),
    aspect_ratio: z.enum(["16:9", "9:16", "1:1"]).default("16:9"),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole();
    const { data: before, error: readError } = await sb
      .from("products")
      .select("id, title, metadata")
      .eq("id", input.product_id)
      .maybeSingle();
    if (readError || !before) return errorResult("Product not found.", "not_found");
    const metadata = {
      ...((before.metadata as Record<string, unknown> | null) ?? {}),
      video_type: input.video_type,
    };
    const { error } = await sb
      .from("products")
      .update({
        video_url: input.video_url,
        video_aspect: ASPECT[input.aspect_ratio],
        metadata,
      } as any)
      .eq("id", input.product_id);
    if (error) return errorResult(`Could not attach the video: ${error.message}`, "video_update_failed");
    await sb.from("store_audit_log").insert({
      actor: guard.userId,
      action: "mcp.admin_attach_product_video",
      entity: "products",
      entity_id: input.product_id,
      after: { video_url: input.video_url, video_type: input.video_type, aspect_ratio: input.aspect_ratio },
    });
    return jsonResult(
      { product_id: input.product_id, video_url: input.video_url, video_type: input.video_type, aspect_ratio: input.aspect_ratio },
      "product_video",
    );
  },
});
