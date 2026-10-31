import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { AudienceSchema, resolveAudienceUserIds } from "@/lib/campaigns.functions";
import { checkNoPii } from "@/lib/notification-matrix";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";

const TOOL_NAME = "admin_broadcast_product_launch";
const MYT_OFFSET_MS = 8 * 60 * 60 * 1000;

const rawInputShape = {
  product_id: z.string().uuid(),
  channels: z.array(z.enum(["email", "push", "in_app", "whatsapp"])).min(1).default(["push"]),
  target_segment: z
    .enum(["all_athletes", "club_members", "tier_pro", "tier_elite"]),
  custom_announcement_note: z.string().trim().max(500).optional(),
  reason: z.string().trim().min(8).max(500).optional(),
  confirm_token: z.string().max(512).optional(),
};

type LaunchTargetSegment = z.infer<typeof rawInputShape.target_segment>;
type LaunchAudience = z.infer<typeof AudienceSchema>;

function audienceForTargetSegment(segment: LaunchTargetSegment): LaunchAudience | null {
  switch (segment) {
    case "tier_pro":
      return { type: "tiers", tiers: ["pro", "elite"] };
    case "tier_elite":
      return { type: "tiers", tiers: ["elite"] };
    case "all_athletes":
    case "club_members":
      return null;
  }
}

/**
 * Malaysia (`Asia/Kuala_Lumpur`) is permanently UTC+8 with no DST.
 * Quiet hours: 22:00–08:00 MYT. Next 08:00 MYT is 00:00 UTC of the corresponding MYT morning.
 */
function getMytQuietHoursStatus(now = new Date()): {
  inQuietHours: boolean;
  nextMytEightAmIso: string;
} {
  const mytNow = new Date(now.getTime() + MYT_OFFSET_MS);
  const mytHour = mytNow.getUTCHours();
  const inQuietHours = mytHour >= 22 || mytHour < 8;

  const mytTarget = new Date(mytNow.getTime());
  if (mytHour >= 8) {
    mytTarget.setUTCDate(mytTarget.getUTCDate() + 1);
  }
  mytTarget.setUTCHours(8, 0, 0, 0);
  const utcTarget = new Date(mytTarget.getTime() - MYT_OFFSET_MS);
  return { inQuietHours, nextMytEightAmIso: utcTarget.toISOString() };
}

export default defineTool({
  name: TOOL_NAME,
  title: "Admin: broadcast product launch (preview & confirm)",
  description:
    "Admin only. Previews and queues a published product launch through the canonical push dispatcher. Other requested channels are reported as not sent. Membership-tier audiences must map to the campaign schema; unsupported segments are refused. Enforces the PII guard, Malaysia quiet hours, daily promo cap, and preview -> confirm_token protocol.",
  inputSchema: rawInputShape,
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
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

    const audienceCandidate = audienceForTargetSegment(val.target_segment);
    if (!audienceCandidate) {
      return errorResult(
        `The ${val.target_segment} segment has no exact supported campaign audience. No broader audience was selected.`,
        "unsupported_target_segment",
      );
    }

    const parsedAudience = AudienceSchema.safeParse(audienceCandidate);
    if (!parsedAudience.success) {
      return errorResult(
        "The selected audience is not accepted by the push campaign dispatcher. No campaign was queued.",
        "audience_unsupported",
      );
    }
    const audience = parsedAudience.data;

    // This tool writes push_campaigns, whose canonical dispatcher sends FCM push only.
    const requestedChannels = [...new Set(val.channels)];
    const wiredChannels = requestedChannels.filter(
      (channel): channel is "push" => channel === "push",
    );
    const unwiredChannels = requestedChannels.filter((channel) => channel !== "push");
    if (wiredChannels.length === 0) {
      return errorResult(
        "No requested channel uses an implemented dispatcher. Only push can be queued here; no campaign was created.",
        "no_supported_channels",
      );
    }

    const sb = supabaseServiceRole();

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
      return errorResult(
        "Product has no slug; publish a real product first — add a slug",
        "missing_slug",
      );
    }
    if (!product.is_active && product.status !== "published") {
      return errorResult(
        "Product must be published and active before broadcast — publish the product first",
        "product_not_published",
      );
    }

    // 1/day promo broadcast cap check
    const dayAgoIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    let recentPromosCount: number;
    try {
      const capRead = await sb
        .from("push_campaigns")
        .select("id", { count: "exact", head: true })
        .eq("category", "promos")
        .eq("is_test", false)
        .in("status", ["queued", "sending", "sent", "scheduled"])
        .gte("created_at", dayAgoIso);
      if (capRead.error || capRead.count == null) {
        return errorResult(
          "The daily promo cap could not be verified. No campaign was queued; retry after the cap check is available.",
          "promo_cap_unavailable",
        );
      }
      recentPromosCount = capRead.count;
    } catch {
      return errorResult(
        "The daily promo cap could not be verified. No campaign was queued; retry after the cap check is available.",
        "promo_cap_unavailable",
      );
    }

    if (recentPromosCount >= 1) {
      return errorResult(
        "Daily promo cap (1/day) already reached in the last 24 hours — wait before broadcasting another launch",
        "promo_daily_cap_reached",
      );
    }

    const title = `${product.title} — New Drop`;
    const formattedPrice = (Number(product.price_cents ?? 0) / 100).toFixed(2);
    const body =
      val.custom_announcement_note?.trim() ||
      `${product.title} is now available in the ILWIR Store for ${formattedPrice} ${product.currency ?? "MYR"}.`;
    const url = `/product/${product.slug}`;

    const pii = checkNoPii({ title, body, url });
    if (!pii.ok) {
      return errorResult(
        `Broadcast copy rejected (${pii.reason} in ${pii.field}) — remove emails, phone numbers, or tokens`,
        "pii_check_failed",
      );
    }

    let recipientEstimate: number;
    try {
      const recipients = await resolveAudienceUserIds(audience);
      if (!Array.isArray(recipients)) {
        return errorResult(
          "The selected audience could not be resolved. No campaign was queued.",
          "audience_unavailable",
        );
      }
      recipientEstimate = recipients.length;
    } catch {
      return errorResult(
        "The selected audience could not be resolved. No campaign was queued.",
        "audience_unavailable",
      );
    }

    const { inQuietHours, nextMytEightAmIso } = getMytQuietHoursStatus();

    // Deterministic intent fingerprint (excludes wall-clock quiet-hours flags so confirming across 22:00 MYT never mismatches)
    const previewState = {
      action: "broadcast_product_launch" as const,
      product_id: val.product_id,
      channels_requested: requestedChannels,
      channels_queued: wiredChannels,
      channels_not_sent: unwiredChannels,
      target_segment: val.target_segment,
      audience,
      title,
      body,
      url,
      reason: val.reason ?? "Product launch broadcast",
    };
    const fingerprint = fingerprintConfirmState(previewState);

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
          channels: requestedChannels,
          channels_wired: wiredChannels,
          ...(unwiredChannels.length > 0 ? { channels_not_sent: unwiredChannels } : {}),
          target_segment: val.target_segment,
          audience,
          recipient_estimates: {
            estimated_reach: recipientEstimate,
          },
          quiet_hours_enforced: inQuietHours,
          scheduled_timing: inQuietHours
            ? `Quiet hours active in Asia/Kuala_Lumpur (22:00–08:00 MYT). The push campaign will be scheduled for ${nextMytEightAmIso}`
            : "The push campaign will be queued for the canonical dispatcher upon confirmation",
          message_preview: { title, body, url },
          confirm_token,
          next: `Review launch broadcast. Call ${TOOL_NAME} again with identical inputs and confirm_token to dispatch.`,
        },
        "broadcast_preview",
      );
    }

    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: val.confirm_token, target: val.product_id, fingerprint }],
    });
    if (!redeemed.ok) {
      return errorResult(
        `Token expired or used — request a new plan (${redeemed.code})`,
        redeemed.code,
      );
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
          audience,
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

    try {
      await sb.from("store_audit_log").insert({
        actor: guard.userId,
        action: "store.broadcast_product_launch",
        entity: "products",
        entity_id: val.product_id,
        after: {
          campaign_id: campaignRow?.id,
          channels_queued: wiredChannels,
          channels_not_sent: unwiredChannels,
          target_segment: val.target_segment,
          scheduled_at: campaignRow?.scheduled_at,
          status: campaignRow?.status,
          reason: previewState.reason,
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
        channels_queued: wiredChannels,
        ...(unwiredChannels.length > 0 ? { channels_not_sent: unwiredChannels } : {}),
        target_segment: val.target_segment,
        audience,
        estimated_recipients: recipientEstimate,
        quiet_hours_deferred: inQuietHours,
      },
      "broadcast_result",
    );
  },
});
