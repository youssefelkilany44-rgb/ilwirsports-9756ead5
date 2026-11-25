import { randomUUID } from "node:crypto";
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { checkNoPii } from "@/lib/notification-matrix";
import { normalizeMarketingLink } from "@/lib/email/campaign-link-policy";
import {
  AudienceSchema,
  resolveAudienceUserIds,
  type AudienceInput,
} from "@/lib/campaigns.functions";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken } from "./_confirm-token";
import {
  productLaunchSource,
  producerDraftPayload,
  producerDraftFingerprint,
  readProductLaunchCap,
  reconcileProducerDraft,
  saveProducerDraft,
  producerDraftResult,
  producerDraftError,
} from "./_push-producer-draft";

const TOOL_NAME = "admin_broadcast_product_launch";
const rawInputShape = {
  product_id: z.string().uuid(),
  channels: z
    .array(z.enum(["email", "push", "in_app", "whatsapp"]))
    .min(1)
    .max(4)
    .default(["push"]),
  target_segment: z
    .enum(["all_athletes", "club_members", "tier_pro", "tier_elite"])
    .default("all_athletes"),
  custom_announcement_note: z.string().trim().max(240).optional(),
  reason: z.string().trim().min(8).max(500).optional(),
  confirm_token: z.string().max(512).optional(),
};
type ProductLaunchSegment = z.infer<typeof rawInputShape.target_segment>;
function resolveProductLaunchAudience(segment: ProductLaunchSegment): AudienceInput {
  const selectors = {
    all_athletes: { type: "all" },
    club_members: { type: "club_members" },
    tier_pro: { type: "tiers", tiers: ["pro", "elite"] },
    tier_elite: { type: "tiers", tiers: ["elite"] },
  };
  return AudienceSchema.parse(selectors[segment]);
}
const CAP_SCOPE =
  "One product-launch draft or approval admission per rolling 24 hours, serialized with other launch confirmations. Other active promo creators are observed but do not share this lock.";

export default defineTool({
  name: TOOL_NAME,
  title: "Admin: save product-launch draft (preview & confirm)",
  description:
    "Admin-only. Previews a product-launch push draft from a published, active, catalog-visible, unarchived product with verified price/currency. The actor-bound token saves only a draft with atomic required audit and nonce. A separate explicit admin_campaign_action(action=schedule) preview/confirmation approves the exact saved revision, content, schedule and frozen eligible recipients. Product source and the existing rolling 24-hour launch cap are rechecked at approval; source is rechecked at each provider start. Email, in-app and WhatsApp are unsupported and never queued. Dispatch uses current promo consent, quiet hours, minimal mode and shared per-recipient caps. Drafts, approved queue, provider acceptance and device proof are distinct.",
  inputSchema: rawInputShape,
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    const parsed = z.object(rawInputShape).strict().safeParse(input);
    if (!parsed.success)
      return errorResult(
        "Invalid product-launch input; verify product UUID, channels, segment and copy up to 240 characters.",
        "invalid_input",
      );
    const val = parsed.data;
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const requestedChannels = [...new Set(val.channels)].sort();
    const channelsNotQueued = requestedChannels.filter((channel) => channel !== "push");
    if (!requestedChannels.includes("push"))
      return errorResult(
        "No draft was created. Only push drafts are supported; email, in-app and WhatsApp were not queued.",
        "unsupported_channels",
      );
    const reason = val.reason ?? "Product launch draft review";
    const intentFingerprint = fingerprintConfirmState({
      scope: "save_product_launch_draft_v1",
      product_id: val.product_id,
      channels: requestedChannels,
      target_segment: val.target_segment,
      custom_announcement_note: val.custom_announcement_note ?? null,
      reason,
    });
    const sb = supabaseServiceRole();
    try {
      if (val.confirm_token) {
        const prior = await reconcileProducerDraft(sb, {
          actorId: guard.userId,
          tool: TOOL_NAME,
          target: val.product_id,
          token: val.confirm_token,
          intentFingerprint,
          productId: val.product_id,
        });
        if (prior)
          return jsonResult(
            {
              ...producerDraftResult(prior),
              broadcast_id: prior.campaign_id,
              target_segment: prior.target_segment,
              campaign_cap_scope: CAP_SCOPE,
            },
            "broadcast_result",
          );
      }
      const productRead = await sb
        .from("products")
        .select(
          "id,title,slug,price_cents,currency,status,is_active,catalog_visible,archived_at,draft_of",
        )
        .eq("id", val.product_id)
        .maybeSingle();
      if (productRead.error)
        return errorResult(
          "Could not verify the current product. No draft was created.",
          "query_failed",
        );
      if (!productRead.data)
        return errorResult("Product not found; verify the product_id.", "not_found");
      const source = productLaunchSource.safeParse(productRead.data);
      if (!source.success)
        return errorResult(
          "Product must be published, active, visible and unarchived with a real slug, finite nonnegative integer price and supported MYR/SGD/USD currency. No price or currency default is used.",
          "product_source_unavailable",
        );
      const product = source.data;
      const title = `${product.title} — New Drop`;
      const body =
        val.custom_announcement_note?.trim() ||
        `${product.title} is now available in the ILWIR Store for ${(product.price_cents / 100).toFixed(2)} ${product.currency}.`;
      const url = `/product/${product.slug}`;
      try {
        normalizeMarketingLink(url);
      } catch {
        return errorResult(
          "The product slug does not produce a safe ILWIR link.",
          "product_source_unavailable",
        );
      }
      const pii = checkNoPii({ title, body, url });
      if (!pii.ok)
        return errorResult(
          `Broadcast copy rejected (${pii.reason} in ${pii.field}).`,
          "pii_check_failed",
        );
      const audience = resolveProductLaunchAudience(val.target_segment);
      const payloadRead = producerDraftPayload.safeParse({
        title,
        body,
        url,
        audience,
        category: "promos",
        deep_link_target: { type: "store", id: product.id },
        scheduled_at: null,
        created_by: guard.userId,
        is_test: false,
        icon_url: null,
        image_url: null,
      });
      if (!payloadRead.success)
        return errorResult(
          "Generated launch copy exceeds canonical push limits (title 80/body 240) or is invalid. Edit the product title or supply a shorter announcement note, then preview again; copy was not truncated.",
          "invalid_input",
        );
      const payload = payloadRead.data;
      if (!val.confirm_token) {
        const cap = await readProductLaunchCap(sb, guard.userId);
        let estimate: number | null = null;
        try {
          const ids = await resolveAudienceUserIds(audience);
          if (ids !== null) estimate = ids.length;
          else {
            const count = await sb.from("profiles").select("id", { count: "exact", head: true });
            if (count.error)
              return errorResult(
                "Could not verify the audience estimate; no draft was created.",
                "audience_resolution_failed",
              );
            estimate = count.count ?? null;
          }
        } catch {
          return errorResult(
            "Could not verify the selected audience; no draft was created.",
            "audience_resolution_failed",
          );
        }
        const fingerprint = producerDraftFingerprint({
          intentFingerprint,
          payload,
          source: product,
        });
        return jsonResult(
          {
            mode: "preview",
            requires_confirmation: true,
            confirmation_scope: "save_draft_only",
            approval_required: true,
            product,
            channels: requestedChannels,
            channels_to_save: ["push"],
            channels_queued: [],
            channels_not_queued: channelsNotQueued,
            target_segment: val.target_segment,
            campaign_cap_scope: CAP_SCOPE,
            campaign_cap: cap,
            recipient_estimates: {
              estimated_audience_users: estimate,
              estimated_reach: estimate,
              estimate_unavailable: estimate === null,
              estimate_scope:
                "Selected accounts only; no frozen eligible recipients or delivery estimate. Separate canonical approval checks exact current consent and registrations.",
            },
            message_preview: { title, body, url },
            requested_scheduled_at: null,
            scheduled_timing:
              "This confirmation saves a draft only. Choose an exact schedule, or null for the next eligible worker tick, in the separate canonical approval. Dispatch enforces 22:00–08:00 MYT and current recipient quiet hours.",
            confirm_token: issueConfirmToken({
              actorId: guard.userId,
              tool: TOOL_NAME,
              target: val.product_id,
              fingerprint,
            }),
            next: "Repeat identical inputs and confirm_token to save the audited draft. Afterwards explicitly request and review the separate canonical push approval; no launch is queued by this token.",
          },
          "broadcast_preview",
        );
      }
      const receipt = await saveProducerDraft(sb, {
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: val.product_id,
        token: val.confirm_token,
        intentFingerprint,
        payload,
        source: product,
        targetSegment: val.target_segment,
        channelsNotQueued,
        reason,
        traceId: randomUUID(),
      });
      return jsonResult(
        {
          ...producerDraftResult(receipt),
          broadcast_id: receipt.campaign_id,
          target_segment: receipt.target_segment,
          campaign_cap_scope: CAP_SCOPE,
        },
        "broadcast_result",
      );
    } catch (error: unknown) {
      const failure = producerDraftError(error, !val.confirm_token);
      return errorResult(failure.message, failure.code);
    }
  },
});
