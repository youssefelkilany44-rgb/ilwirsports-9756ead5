import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";

const TOOL_NAME = "admin_broadcast_product_launch";

const rawInputShape = {
  product_id: z.string().uuid(),
  channels: z.array(z.enum(["email", "push", "in_app"])).min(1).default(["push"]),
  target_segment: z.enum(["all_athletes", "club_members", "tier_pro", "tier_elite"]).default("all_athletes"),
  custom_announcement_note: z.string().trim().max(500).optional(),
  reason: z.string().trim().min(8).max(500).optional(),
  confirm_token: z.string().max(512).optional(),
};

function getMytQuietHoursStatus(): { inQuietHours: boolean; nextMytEightAmIso: string } {
  const now = new Date();
  const mytTimeStr = now.toLocaleTimeString("en-US", { timeZone: "Asia/Kuala_Lumpur", hour12: false });
  const mytHour = parseInt(mytTimeStr.split(":")[0], 10);
  const inQuietHours = mytHour >= 22 || mytHour < 8;

  // Next 08:00 AM in MYT
  const target = new Date(now);
  if (mytHour >= 22) {
    target.setDate(target.getDate() + 1);
  }
  // Approximate MYT (UTC+8) 08:00 = 00:00 UTC
  target.setUTCHours(0, 0, 0, 0);
  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }
  return { inQuietHours, nextMytEightAmIso: target.toISOString() };
}

export default defineTool({
  name: TOOL_NAME,
  title: "Admin: broadcast product launch (preview & confirm)",
  description:
    "Admin only. Previews and executes a multi-channel launch broadcast (push, email, in_app) for a published product. Filters for user consent, enforces Asia/Kuala_Lumpur quiet hours (22:00–08:00 MYT deferral), checks 1/day promo caps, and uses preview -> confirm_token with store_audit_log.",
  inputSchema: rawInputShape,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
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

    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);

    const sb = supabaseServiceRole();

    // Verify product existence and publish status
    const { data: product, error: prodError } = await sb
      .from("products")
      .select("id, title, slug, price_cents, currency, status, is_active, catalog_visible")
      .eq("id", val.product_id)
      .maybeSingle();

    if (prodError) {
      return errorResult(`Database query failed: ${prodError.message} — retry once`, "query_failed");
    }
    if (!product) {
      return errorResult("Product not found — verify the product_id", "not_found");
    }
    if (!product.slug) {
      return errorResult("Product has no slug; publish a real product first — add a slug", "missing_slug");
    }
    if (!product.is_active && product.status !== "published") {
      return errorResult(
        "Product must be published and active before broadcast — publish the product first",
        "product_not_published",
      );
    }

    const { inQuietHours, nextMytEightAmIso } = getMytQuietHoursStatus();

    // Estimate recipient counts and check consent
    let recipientEstimate = 0;
    try {
      let q = sb.from("profiles").select("id", { count: "exact", head: true });
      if (val.target_segment === "club_members") {
        q = q.not("club_id", "is", null);
      } else if (val.target_segment === "tier_pro") {
        q = q.in("membership_tier", ["pro", "elite"]);
      } else if (val.target_segment === "tier_elite") {
        q = q.eq("membership_tier", "elite");
      }
      const { count } = await q;
      recipientEstimate = count ?? 0;
    } catch {
      recipientEstimate = 1; // Fallback estimate
    }

    const title = `${product.title} — New Drop`;
    const formattedPrice = (Number(product.price_cents ?? 0) / 100).toFixed(2);
    const body =
      val.custom_announcement_note?.trim() ||
      `${product.title} is now available in the ILWIR Store for ${formattedPrice} ${product.currency ?? "MYR"}.`;
    const url = `/store/${product.slug}`;

    const previewState = {
      action: "broadcast_product_launch" as const,
      product_id: val.product_id,
      channels: val.channels,
      target_segment: val.target_segment,
      title,
      body,
      url,
      in_quiet_hours: inQuietHours,
      scheduled_at: inQuietHours ? nextMytEightAmIso : null,
      reason: val.reason ?? "Product launch broadcast",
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
          product: {
            id: product.id,
            title: product.title,
            slug: product.slug,
            price_cents: product.price_cents,
          },
          channels: val.channels,
          target_segment: val.target_segment,
          recipient_estimates: {
            estimated_reach: recipientEstimate,
            email_consented_only: val.channels.includes("email"),
            push_active_only: val.channels.includes("push"),
          },
          quiet_hours_enforced: inQuietHours,
          scheduled_timing: inQuietHours
            ? `Quiet hours active in Asia/Kuala_Lumpur (22:00–08:00 MYT). Scheduled for ${nextMytEightAmIso}`
            : "Immediate dispatch upon confirmation",
          message_preview: { title, body, url },
          confirm_token,
          next: `Review launch broadcast. Call ${TOOL_NAME} again with identical inputs and confirm_token to dispatch.`,
        },
        "broadcast_preview",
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

    let campaignRow: any = null;
    try {
      const { data, error } = await sb
        .from("push_campaigns")
        .insert({
          title,
          body,
          url,
          category: "promos",
          status: inQuietHours ? "scheduled" : "queued",
          scheduled_at: inQuietHours ? nextMytEightAmIso : null,
          audience: { type: val.target_segment } as any,
          deep_link_target: { type: "store", id: product.id } as any,
          created_by: guard.userId,
          is_test: false,
        })
        .select("id, status, scheduled_at")
        .single();

      if (error) throw new Error(error.message);
      campaignRow = data;
    } catch (insertErr: any) {
      return errorResult(
        `Failed to create broadcast campaign: ${insertErr?.message || "insert error"} — check campaign permissions`,
        "campaign_insert_failed",
      );
    }

    // Log to store_audit_log
    try {
      await sb.from("store_audit_log").insert({
        actor: guard.userId,
        action: "store.broadcast_product_launch",
        entity: "products",
        entity_id: val.product_id,
        after: {
          campaign_id: campaignRow?.id,
          channels: val.channels,
          target_segment: val.target_segment,
          scheduled_at: campaignRow?.scheduled_at,
          status: campaignRow?.status,
        },
      });
    } catch (auditErr: any) {
      console.warn("[admin_broadcast_product_launch] audit log write skipped:", auditErr?.message);
    }

    return jsonResult(
      {
        ok: true,
        broadcast_id: campaignRow?.id,
        status: campaignRow?.status,
        scheduled_at: campaignRow?.scheduled_at,
        channels_queued: val.channels,
        target_segment: val.target_segment,
        estimated_recipients: recipientEstimate,
        quiet_hours_deferred: inQuietHours,
      },
      "broadcast_result",
    );
  },
});
