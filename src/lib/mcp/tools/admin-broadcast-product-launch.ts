import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { checkNoPii } from "@/lib/notification-matrix";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";

const TOOL_NAME = "admin_broadcast_product_launch";
const MYT_OFFSET_MS = 8 * 60 * 60 * 1000;

const rawInputShape = {
  product_id: z.string().uuid(),
  channels: z.array(z.enum(["email", "push", "in_app", "whatsapp"])).min(1).default(["push"]),
  target_segment: z
    .enum(["all_athletes", "club_members", "tier_pro", "tier_elite"])
    .default("all_athletes"),
  custom_announcement_note: z.string().trim().max(500).optional(),
  reason: z.string().trim().min(8).max(500).optional(),
  confirm_token: z.string().max(512).optional(),
};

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
    "Admin only. Previews and executes a multi-channel launch broadcast (push, email, in_app) for a published product. Enforces PII guard, Asia/Kuala_Lumpur quiet hours (22:00–08:00 MYT deferral), 1/day promo cap, and preview -> confirm_token with store_audit_log.",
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
    const { count: recentPromosCount, error: capErr } = await sb
      .from("push_campaigns")
      .select("id", { count: "exact", head: true })
      .eq("category", "promos")
      .eq("is_test", false)
      .in("status", ["queued", "sending", "sent", "scheduled"])
      .gte("created_at", dayAgoIso);

    if (!capErr && (recentPromosCount ?? 0) >= 1) {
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

    // Real DB count for target_segment (never invent fallback numbers)
    let recipientEstimate = 0;
    let estimateUnavailable = false;
    try {
      if (val.target_segment === "club_members") {
        const { count, error } = await sb
          .from("club_members")
          .select("user_id", { count: "exact", head: true });
        if (error) estimateUnavailable = true;
        else recipientEstimate = count ?? 0;
      } else if (val.target_segment === "tier_pro") {
        const { count, error } = await sb
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .in("display_tier", ["pro", "elite"]);
        if (error) estimateUnavailable = true;
        else recipientEstimate = count ?? 0;
      } else if (val.target_segment === "tier_elite") {
        const { count, error } = await sb
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("display_tier", "elite");
        if (error) estimateUnavailable = true;
        else recipientEstimate = count ?? 0;
      } else {
        const { count, error } = await sb
          .from("profiles")
          .select("id", { count: "exact", head: true });
        if (error) estimateUnavailable = true;
        else recipientEstimate = count ?? 0;
      }
    } catch {
      estimateUnavailable = true;
      recipientEstimate = 0;
    }

    const { inQuietHours, nextMytEightAmIso } = getMytQuietHoursStatus();
    const wiredChannels = val.channels.filter((c) => c === "push" || c === "in_app" || c === "email");
    const unwiredChannels = val.channels.filter((c) => c === "whatsapp");

    // Deterministic intent fingerprint (excludes wall-clock quiet-hours flags so confirming across 22:00 MYT never mismatches)
    const previewState = {
      action: "broadcast_product_launch" as const,
      product_id: val.product_id,
      channels: val.channels,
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
          channels: val.channels,
          channels_wired: wiredChannels,
          ...(unwiredChannels.length > 0 ? { channels_not_sent: unwiredChannels } : {}),
          target_segment: val.target_segment,
          recipient_estimates: {
            estimated_reach: recipientEstimate,
            ...(estimateUnavailable ? { estimate_unavailable: true } : {}),
            email_consented_only: val.channels.includes("email"),
            push_active_only: val.channels.includes("push"),
          },
          quiet_hours_enforced: inQuietHours,
          scheduled_timing: inQuietHours
            ? `Quiet hours active in Asia/Kuala_Lumpur (22:00–08:00 MYT). Deferring until ${nextMytEightAmIso}`
            : "Immediate dispatch upon confirmation",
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
        estimated_recipients: recipientEstimate,
        quiet_hours_deferred: inQuietHours,
      },
      "broadcast_result",
    );
  },
});
