import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";
import { checkNoPii } from "@/lib/notification-matrix";
import {
  AudienceSchema,
  resolveAudienceUserIds,
  type AudienceInput,
} from "@/lib/campaigns.functions";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";

const TOOL_NAME = "admin_broadcast_product_launch";
const MYT_OFFSET_MS = 8 * 60 * 60 * 1000;

const rawInputShape = {
  product_id: z.string().uuid(),
  channels: z
    .array(z.enum(["email", "push", "in_app", "whatsapp"]))
    .min(1)
    .default(["push"]),
  target_segment: z
    .enum(["all_athletes", "club_members", "tier_pro", "tier_elite"])
    .default("all_athletes"),
  custom_announcement_note: z.string().trim().max(500).optional(),
  reason: z.string().trim().min(8).max(500).optional(),
  confirm_token: z.string().max(512).optional(),
};

type ProductLaunchSegment = "all_athletes" | "club_members" | "tier_pro" | "tier_elite";

function resolveProductLaunchAudience(segment: ProductLaunchSegment): AudienceInput {
  const candidate = (() => {
    switch (segment) {
      case "all_athletes":
        return { type: "all" as const };
      case "club_members":
        return { type: "club_members" as const };
      case "tier_pro":
        return { type: "tiers" as const, tiers: ["pro", "elite"] as const };
      case "tier_elite":
        return { type: "tiers" as const, tiers: ["elite"] as const };
    }
  })();

  return AudienceSchema.parse(candidate);
}

const SUPPORTED_LAUNCH_CHANNELS: ReadonlySet<string> = new Set(["push"]);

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
    "Admin only. Previews and queues a push product-launch campaign for a published, active, catalog-visible product. Push dispatch applies each recipient's notification preferences and quiet hours. No independent email, in-app, or WhatsApp queue is created by this tool. Enforces PII guard, MYT quiet-hours scheduling, a one-campaign-per-24-hours promo cap, and preview -> confirm_token; the tool attempts a store_audit_log insert after queueing.",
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

    const requestedChannels = [...new Set(val.channels)];
    const channelsToQueue = requestedChannels.filter((channel) =>
      SUPPORTED_LAUNCH_CHANNELS.has(channel),
    );
    const channelsNotQueued = requestedChannels.filter(
      (channel) => !SUPPORTED_LAUNCH_CHANNELS.has(channel),
    );
    if (channelsToQueue.length === 0) {
      return errorResult(
        `No campaign was created. Product-launch broadcasts currently queue push only; requested channels (${channelsNotQueued.join(", ")}) were not queued. Include push to create a campaign.`,
        "unsupported_channels",
      );
    }

    const sb = supabaseServiceRole();

    const { data: product, error: prodError } = await sb
      .from("products")
      .select(
        "id, title, slug, price_cents, currency, status, is_active, catalog_visible, archived_at, draft_of",
      )
      .eq("id", val.product_id)
      .maybeSingle();

    if (prodError) {
      return errorResult(
        `Database query failed: ${prodError.message} — retry once`,
        "query_failed",
      );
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
    if (
      !product.is_active ||
      product.status !== "published" ||
      !product.catalog_visible ||
      product.archived_at ||
      product.draft_of
    ) {
      return errorResult(
        "Product must be published, active, catalog-visible, not archived, and not a draft before broadcast.",
        "product_not_published",
      );
    }

    // 1/day promo broadcast cap check
    const dayAgoIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    let recentPromosCount: number | null = null;
    try {
      const cap = await sb
        .from("push_campaigns")
        .select("id", { count: "exact", head: true })
        .eq("category", "promos")
        .eq("is_test", false)
        .in("status", ["queued", "sending", "sent", "scheduled"])
        .gte("created_at", dayAgoIso);
      if (cap.error || cap.count === null || cap.count === undefined) {
        return errorResult(
          "Could not verify the daily promo cap. No campaign was queued; retry after campaign data is available.",
          "promo_daily_cap_unavailable",
        );
      }
      recentPromosCount = cap.count;
    } catch {
      return errorResult(
        "Could not verify the daily promo cap. No campaign was queued; retry after campaign data is available.",
        "promo_daily_cap_unavailable",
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

    const audience = resolveProductLaunchAudience(val.target_segment);
    let recipientEstimate: number | null = null;
    try {
      const audienceUserIds = await resolveAudienceUserIds(audience);
      if (audienceUserIds !== null) {
        recipientEstimate = audienceUserIds.length;
      } else {
        const { count, error } = await sb
          .from("profiles")
          .select("id", { count: "exact", head: true });
        if (!error && count !== null && count !== undefined) recipientEstimate = count;
      }
    } catch {
      return errorResult(
        "Could not verify the selected product-launch audience. No campaign was queued; retry after audience data is available.",
        "audience_resolution_failed",
      );
    }
    const estimateUnavailable = recipientEstimate === null;

    const { inQuietHours, nextMytEightAmIso } = getMytQuietHoursStatus();
    // Deterministic intent fingerprint (excludes wall-clock quiet-hours flags so confirming across 22:00 MYT never mismatches)
    const previewState = {
      action: "broadcast_product_launch" as const,
      product_id: val.product_id,
      channels: requestedChannels,
      target_segment: val.target_segment,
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
          channels_to_queue: channelsToQueue,
          ...(channelsNotQueued.length > 0 ? { channels_not_queued: channelsNotQueued } : {}),
          target_segment: val.target_segment,
          recipient_estimates: {
            estimated_reach: recipientEstimate,
            estimated_audience_users: recipientEstimate,
            estimate_scope:
              "Selected audience accounts only; registered push tokens, notification preferences, quiet-hour filtering, and delivery outcomes are applied by the dispatcher.",
            ...(estimateUnavailable ? { estimate_unavailable: true } : {}),
          },
          quiet_hours_enforced: inQuietHours,
          scheduled_timing: inQuietHours
            ? `Quiet hours active in Asia/Kuala_Lumpur (22:00–08:00 MYT). Deferring until ${nextMytEightAmIso}`
            : "Push campaign will be queued for the next dispatcher run after confirmation; delivery is not confirmed.",
          message_preview: { title, body, url },
          confirm_token,
          next: `Review launch broadcast. Call ${TOOL_NAME} again with identical inputs and confirm_token to queue it.`,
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

    let campaignRow: { id: string; status: string; scheduled_at: string | null } | null = null;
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
          deep_link_target: { type: "store", id: product.id } as Json,
          created_by: guard.userId,
          is_test: false,
        })
        .select("id, status, scheduled_at")
        .single();

      if (error) throw new Error(error.message);
      if (!data) throw new Error("Campaign insert returned no row.");
      campaignRow = data;
    } catch (insertErr: unknown) {
      return errorResult(
        `Failed to create broadcast campaign: ${insertErr instanceof Error ? insertErr.message : "insert error"} — check campaign permissions`,
        "campaign_insert_failed",
      );
    }

    if (!campaignRow) {
      return errorResult(
        "Campaign insert returned no row — no launch campaign was queued",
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
          channels_queued: channelsToQueue,
          channels_not_queued: channelsNotQueued,
          target_segment: val.target_segment,
          scheduled_at: campaignRow?.scheduled_at,
          status: campaignRow?.status,
          reason: previewState.reason,
        },
      });
    } catch (auditErr: unknown) {
      console.warn(
        "[admin_broadcast_product_launch] audit log write skipped:",
        auditErr instanceof Error ? auditErr.message : String(auditErr),
      );
    }

    return jsonResult(
      {
        ok: true,
        broadcast_id: campaignRow?.id,
        status: campaignRow?.status,
        scheduled_at: campaignRow?.scheduled_at,
        channels_queued: channelsToQueue,
        ...(channelsNotQueued.length > 0 ? { channels_not_queued: channelsNotQueued } : {}),
        target_segment: val.target_segment,
        estimated_recipients: recipientEstimate,
        estimated_audience_users: recipientEstimate,
        ...(estimateUnavailable ? { recipient_estimate_unavailable: true } : {}),
        recipient_estimate_scope:
          "Selected audience accounts only; registered push tokens, notification preferences, quiet-hour filtering, and delivery outcomes are applied by the dispatcher.",
        quiet_hours_deferred: inQuietHours,
      },
      "broadcast_result",
    );
  },
});
