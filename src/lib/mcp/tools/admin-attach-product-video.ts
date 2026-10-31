import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";

const TOOL_NAME = "admin_attach_product_video";

const ASPECT: Record<string, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };

const rawInputShape = {
  product_id: z.string().uuid(),
  video_url: z.string().url().max(2048).refine((u) => /^https:\/\//i.test(u), "Use an https URL"),
  video_type: z.enum(["hero_background", "pdp_feature", "instructional"]).default("pdp_feature"),
  aspect_ratio: z.enum(["16:9", "9:16", "1:1"]).default("16:9"),
  confirm_token: z.string().max(512).optional(),
};

export default defineTool({
  name: TOOL_NAME,
  title: "Admin: attach product video (preview & confirm)",
  description:
    "Staff only (admin/super_admin/store_manager). Two-step workflow to attach an MP4/HLS video URL to an existing product with role and aspect ratio. First call returns a preview and a 15-minute confirm_token; second call updates the product and writes to store_audit_log.",
  inputSchema: rawInputShape,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input: unknown, ctx) => {
    const strictValidator = z.object(rawInputShape).strict();
    const parsed = strictValidator.safeParse(input);
    if (!parsed.success) {
      return errorResult(
        `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")} — check parameters`,
        "invalid_input",
      );
    }
    const val = parsed.data;

    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    const sb = supabaseServiceRole();

    // Verify product existence
    const { data: before, error: readError } = await sb
      .from("products")
      .select("id, title, video_url, video_aspect, metadata")
      .eq("id", val.product_id)
      .maybeSingle();

    if (readError) {
      return errorResult(
        `Database query failed: ${readError.message} — retry once`,
        "query_failed",
      );
    }
    if (!before) {
      return errorResult("Product not found — verify the product_id", "not_found");
    }

    // SSRF validation
    try {
      const { assertSafeUrl } = await import("@/lib/ssrf-guard.server");
      await assertSafeUrl(val.video_url);
    } catch (err) {
      return errorResult(
        "Video URL cannot be fetched safely — provide a public HTTPS URL from a trusted host",
        "url_blocked",
      );
    }

    const previewState = {
      action: "attach_product_video" as const,
      product_id: val.product_id,
      video_url: val.video_url,
      video_type: val.video_type,
      aspect_ratio: val.aspect_ratio,
    };
    const fingerprint = fingerprintConfirmState(previewState);

    // Preview step
    if (!val.confirm_token) {
      const confirm_token = issueConfirmToken({
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: val.product_id,
        fingerprint,
      });
      return jsonResult(
        {
          mode: "preview",
          product_id: val.product_id,
          title: before.title,
          current: {
            video_url: before.video_url ?? null,
            video_aspect: before.video_aspect ?? null,
            video_type: ((before.metadata as Record<string, unknown> | null) ?? {}).video_type ?? null,
          },
          proposed: {
            video_url: val.video_url,
            video_type: val.video_type,
            aspect_ratio: val.aspect_ratio,
          },
          confirm_token,
          next: `Review video attachment plan. Call ${TOOL_NAME} again with identical inputs and confirm_token to execute.`,
        },
        "product_video_preview",
      );
    }

    // Execution step: redeem confirm token
    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: val.confirm_token, target: val.product_id, fingerprint }],
    });
    if (!redeemed.ok) {
      return errorResult(`Token expired or used — request a new plan (${redeemed.code})`, redeemed.code);
    }

    const updatedMetadata = {
      ...((before.metadata as Record<string, unknown> | null) ?? {}),
      video_type: val.video_type,
    };

    const { error: updateError } = await sb
      .from("products")
      .update({
        video_url: val.video_url,
        video_aspect: ASPECT[val.aspect_ratio],
        metadata: updatedMetadata,
      } as any)
      .eq("id", val.product_id);

    if (updateError) {
      return errorResult(
        `Could not attach video to product: ${updateError.message} — retry once`,
        "video_update_failed",
      );
    }

    try {
      await sb.from("store_audit_log").insert({
        actor: guard.userId,
        action: "mcp.admin_attach_product_video",
        entity: "products",
        entity_id: val.product_id,
        before: {
          video_url: before.video_url,
          video_aspect: before.video_aspect,
          video_type: ((before.metadata as Record<string, unknown> | null) ?? {}).video_type,
        },
        after: {
          video_url: val.video_url,
          video_aspect: ASPECT[val.aspect_ratio],
          video_type: val.video_type,
          aspect_ratio: val.aspect_ratio,
        },
      });
    } catch (auditErr: any) {
      console.warn("[admin_attach_product_video] audit log write skipped:", auditErr?.message);
    }

    return jsonResult(
      {
        product_id: val.product_id,
        video_url: val.video_url,
        video_type: val.video_type,
        aspect_ratio: val.aspect_ratio,
        updated: true,
      },
      "product_video",
    );
  },
});
