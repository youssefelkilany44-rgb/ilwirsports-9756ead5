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
import {
  fingerprintConfirmState,
  issueConfirmToken,
  verifyConfirmToken,
  verifyConfirmTokenEnvelope,
} from "./_confirm-token";

const TOOL_NAME = "admin_broadcast_product_launch";

type CampaignReconciliationResult = {
  found?: boolean;
  ok?: boolean;
  code?: string;
  campaign_id?: string;
  status?: string;
  scheduled_at?: string | null;
  channels_queued?: string[];
  channels_not_queued?: string[];
  target_segment?: string;
  already_queued?: boolean;
};

type CampaignQueueResult = {
  ok?: boolean;
  code?: string;
  message?: string;
  campaign_id?: string;
  status?: string;
  scheduled_at?: string | null;
  already_queued?: boolean;
};

function parseRpcRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function parseCampaignReconciliationResult(value: unknown): CampaignReconciliationResult | null {
  const raw = parseRpcRecord(value);
  if (!raw) return null;
  return {
    found: typeof raw.found === "boolean" ? raw.found : undefined,
    ok: typeof raw.ok === "boolean" ? raw.ok : undefined,
    code: typeof raw.code === "string" ? raw.code : undefined,
    campaign_id: typeof raw.campaign_id === "string" ? raw.campaign_id : undefined,
    status: typeof raw.status === "string" ? raw.status : undefined,
    scheduled_at: typeof raw.scheduled_at === "string" || raw.scheduled_at === null
      ? raw.scheduled_at
      : undefined,
    channels_queued: Array.isArray(raw.channels_queued)
      ? raw.channels_queued.filter((channel): channel is string => typeof channel === "string")
      : undefined,
    channels_not_queued: Array.isArray(raw.channels_not_queued)
      ? raw.channels_not_queued.filter((channel): channel is string => typeof channel === "string")
      : undefined,
    target_segment: typeof raw.target_segment === "string" ? raw.target_segment : undefined,
    already_queued: typeof raw.already_queued === "boolean" ? raw.already_queued : undefined,
  };
}

function parseCampaignQueueResult(value: unknown): CampaignQueueResult | null {
  const raw = parseRpcRecord(value);
  if (!raw) return null;
  return {
    ok: typeof raw.ok === "boolean" ? raw.ok : undefined,
    code: typeof raw.code === "string" ? raw.code : undefined,
    message: typeof raw.message === "string" ? raw.message : undefined,
    campaign_id: typeof raw.campaign_id === "string" ? raw.campaign_id : undefined,
    status: typeof raw.status === "string" ? raw.status : undefined,
    scheduled_at: typeof raw.scheduled_at === "string" || raw.scheduled_at === null
      ? raw.scheduled_at
      : undefined,
    already_queued: typeof raw.already_queued === "boolean" ? raw.already_queued : undefined,
  };
}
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
    "Admin only. Previews and queues a push product-launch campaign for a published, active, catalog-visible product. Dispatch requires explicit promo consent, minimal-mode eligibility, and quiet-hour eligibility, and shares a maximum of two promo events per recipient per rolling 24 hours; quiet-hour recipients are skipped rather than deferred. Marketing email consent is not used because this tool queues push only. A service-role RPC atomically serializes this tool's confirms, checks its once-per-day admin campaign cap, creates the push campaign, and records its audit and confirm nonce. Other campaign creators do not use that admin cap lock, so no cross-path one-campaign-per-day guarantee is claimed. Also enforces the PII guard and MYT quiet-hours scheduling.",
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
    const sb = supabaseServiceRole();

    // Reconcile a previous success before re-reading mutable product, cap, or
    // audience state. This RPC is read-only; any new write still requires the
    // current inputs to pass verifyConfirmToken below.
    if (val.confirm_token) {
      const envelope = verifyConfirmTokenEnvelope({
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: val.product_id,
        token: val.confirm_token,
      });
      if (!envelope.ok) {
        return errorResult(
          `Token expired or invalid — request a new plan (${envelope.code})`,
          envelope.code,
        );
      }

      let reconciliation: CampaignReconciliationResult | null = null;
      try {
        const { data, error } = await sb.rpc(
          "admin_reconcile_product_launch_campaign_confirmation",
          { p_actor_id: guard.userId, p_confirm_nonce: envelope.nonce },
        );
        if (error) {
          return errorResult(
            "Could not reconcile the prior confirmation. Repeat the same token later; do not start a new campaign until its result is known.",
            "campaign_reconciliation_unavailable",
          );
        }
        reconciliation = parseCampaignReconciliationResult(data);
      } catch {
        return errorResult(
          "Could not reconcile the prior confirmation. Repeat the same token later; do not start a new campaign until its result is known.",
          "campaign_reconciliation_unavailable",
        );
      }

      if (!reconciliation || typeof reconciliation.found !== "boolean") {
        return errorResult(
          "Could not verify the prior confirmation state. Repeat the same token later; do not start a new campaign until its result is known.",
          "campaign_reconciliation_unavailable",
        );
      }
      if (reconciliation.found) {
        if (reconciliation.ok !== true || !reconciliation.campaign_id || !reconciliation.status) {
          const message = `The confirmation was previously recorded${reconciliation.campaign_id ? ` for campaign ${reconciliation.campaign_id}` : ""}, but its campaign or audit result could not be verified. Do not retry; inspect the campaign and audit logs.`;
          return errorResult(message, "campaign_reconciliation_required");
        }
        return jsonResult(
          {
            ok: true,
            broadcast_id: reconciliation.campaign_id,
            status: reconciliation.status,
            scheduled_at: reconciliation.scheduled_at ?? null,
            already_queued: true,
            channels_queued: reconciliation.channels_queued ?? ["push"],
            ...(reconciliation.channels_not_queued?.length
              ? { channels_not_queued: reconciliation.channels_not_queued }
              : {}),
            target_segment: reconciliation.target_segment ?? "unknown",
            campaign_cap_scope:
              "Product-launch confirmations are serialized against one another. Other promo campaign creators do not share this lock.",
            estimated_recipients: null,
            estimated_audience_users: null,
            recipient_estimate_unavailable: true,
          },
          "broadcast_result",
        );
      }
    }

    if (channelsToQueue.length === 0) {
      return errorResult(
        `No campaign was created. Product-launch broadcasts currently queue push only; requested channels (${channelsNotQueued.join(", ")}) were not queued. Include push to create a campaign.`,
        "unsupported_channels",
      );
    }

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

    // Preview precheck only. Confirmation runs the authoritative cap count
    // under the RPC transaction lock so overlapping confirms cannot both pass.
    if (!val.confirm_token) {
      const dayAgoIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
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
        if (cap.count >= 1) {
          return errorResult(
            "Daily promo cap (1/day) already reached in the last 24 hours — wait before broadcasting another launch",
            "promo_daily_cap_reached",
          );
        }
      } catch {
        return errorResult(
          "Could not verify the daily promo cap. No campaign was queued; retry after campaign data is available.",
          "promo_daily_cap_unavailable",
        );
      }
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
          campaign_cap_scope:
            "Product-launch confirmations are serialized against one another. Other promo campaign creators do not share this lock.",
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

    const verified = verifyConfirmToken({
      actorId: guard.userId,
      tool: TOOL_NAME,
      target: val.product_id,
      fingerprint,
      token: val.confirm_token,
    });
    if (!verified.ok) {
      return errorResult(
        `Token expired or does not match this plan — request a new plan (${verified.code})`,
        verified.code,
      );
    }

    let queued: CampaignQueueResult | null = null;
    try {
      const { data, error } = await sb.rpc("admin_queue_product_launch_campaign", {
        p_actor_id: guard.userId,
        p_confirm_nonce: verified.nonce,
        p_product_id: product.id,
        p_title: title,
        p_body: body,
        p_url: url,
        p_audience: audience as Json,
        p_target_segment: val.target_segment,
        p_scheduled_at: inQuietHours ? nextMytEightAmIso : null,
        p_reason: previewState.reason,
        p_channels_queued: channelsToQueue as Json,
        p_channels_not_queued: channelsNotQueued as Json,
      });
      if (error) {
        const databaseMessage = error.message ?? "campaign queue RPC failed";
        if (databaseMessage.includes("PROMO_DAILY_CAP_REACHED")) {
          return errorResult(
            "Product-launch confirmation cap reached; no campaign was created. Other promo creation paths do not share this RPC lock.",
            "promo_daily_cap_reached",
          );
        }
        if (databaseMessage.includes("PROMO_DAILY_CAP_UNAVAILABLE")) {
          return errorResult(
            "Could not verify the daily promo cap atomically. No campaign was created; retry after campaign data is available.",
            "promo_daily_cap_unavailable",
          );
        }
        if (databaseMessage.includes("PRODUCT_LAUNCH_ADMIN_REQUIRED")) {
          return errorResult(
            "The actor supplied for campaign confirmation is not an admin.",
            "forbidden",
          );
        }
        if (databaseMessage.includes("PRODUCT_LAUNCH_PRODUCT_NOT_PUBLISHED")) {
          return errorResult(
            "The product changed before confirmation; it must remain published, active, visible, and not a draft.",
            "product_not_published",
          );
        }
        if (databaseMessage.includes("PRODUCT_LAUNCH_AUDIT_WRITE_FAILED")) {
          return errorResult(
            "No campaign was created because the required audit insert failed in the same transaction. Retry this same confirmation token after audit storage is available.",
            "audit_write_failed",
          );
        }
        if (databaseMessage.includes("PRODUCT_LAUNCH_CONFIRM_TOKEN_USED")) {
          return errorResult(
            "This confirmation token has already been used without a recoverable campaign result; inspect the campaign and audit logs before requesting another plan.",
            "confirm_token_used",
          );
        }
        return errorResult(
          "The queue result could not be verified. Repeat the identical confirmation with the same token to reconcile; do not start a new campaign until its result is known.",
          "campaign_queue_outcome_unknown",
        );
      }
      queued = parseCampaignQueueResult(data);
    } catch {
      return errorResult(
        "The queue result could not be verified. Repeat the identical confirmation with the same token to reconcile; do not start a new campaign until its result is known.",
        "campaign_queue_outcome_unknown",
      );
    }

    if (queued?.code === "campaign_reconciliation_required") {
      const message = `The confirmation was previously recorded for campaign ${queued.campaign_id ?? "unknown"}, but that campaign row is missing. Do not retry; inspect the campaign and audit logs.`;
      return errorResult(message, "campaign_reconciliation_required");
    }
    if (queued?.ok !== true || !queued.campaign_id || !queued.status) {
      return errorResult(
        "The queue result could not be verified. Repeat the identical confirmation with the same token to reconcile; do not start a new campaign until its result is known.",
        "campaign_queue_outcome_unknown",
      );
    }

    return jsonResult(
      {
        ok: true,
        broadcast_id: queued.campaign_id,
        status: queued.status,
        scheduled_at: queued.scheduled_at ?? null,
        already_queued: queued.already_queued === true,
        channels_queued: channelsToQueue,
        ...(channelsNotQueued.length > 0 ? { channels_not_queued: channelsNotQueued } : {}),
        target_segment: val.target_segment,
        campaign_cap_scope:
          "Product-launch confirmations are serialized against one another. Other promo campaign creators do not share this lock.",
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
