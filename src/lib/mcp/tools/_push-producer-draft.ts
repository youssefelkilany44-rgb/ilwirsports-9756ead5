import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { pushApprovalPayload } from "@/lib/push-campaign-approval-policy";
import {
  fingerprintConfirmState,
  verifyConfirmToken,
  verifyConfirmTokenEnvelope,
} from "./_confirm-token";

export const promoDraftTitle = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine((value) => !/[\r\n]/.test(value), "Push titles must fit on one line.");
export const promoDraftBody = z.string().trim().min(1).max(240);
export const productLaunchSource = z
  .object({
    id: z.string().uuid(),
    title: z.string().min(1),
    slug: z.string().min(1),
    price_cents: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    currency: z.enum(["MYR", "SGD", "USD"]),
    status: z.literal("published"),
    is_active: z.literal(true),
    catalog_visible: z.literal(true),
    archived_at: z.null(),
    draft_of: z.null(),
  })
  .strict();
export type ProductLaunchSource = z.infer<typeof productLaunchSource>;
export type PushProducerTool = "admin_send_promo_campaign" | "admin_broadcast_product_launch";

export const producerDraftPayload = pushApprovalPayload
  .extend({
    title: promoDraftTitle,
    body: promoDraftBody,
    category: z.literal("promos"),
    is_test: z.literal(false),
    created_by: z.string().uuid(),
    icon_url: z.null(),
    image_url: z.null(),
  })
  .strict();
export type ProducerDraftPayload = z.infer<typeof producerDraftPayload>;

const draftReceipt = z
  .object({
    campaign_id: z.string().uuid(),
    campaign_status: z.enum([
      "draft",
      "queued",
      "scheduled",
      "sending",
      "sent",
      "failed",
      "cancelled",
      "completed",
      "done",
    ]),
    scheduled_at: z.string().datetime({ offset: true }).nullable(),
    requested_scheduled_at: z.string().datetime({ offset: true }).nullable(),
    audit_id: z.string().uuid(),
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    intent_fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    source_product_id: z.string().uuid().nullable(),
    channels_not_queued: z.array(z.enum(["email", "in_app", "whatsapp"])).max(3),
    target_segment: z.enum(["all_athletes", "club_members", "tier_pro", "tier_elite"]).nullable(),
    reason: z.string().min(8).max(500),
    replayed: z.boolean(),
  })
  .strict();
export type PushProducerDraftReceipt = z.infer<typeof draftReceipt>;

export class PushProducerDraftError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}
const safeErrors = new Set([
  "push_approval_forbidden",
  "mcp_push_draft_input_invalid",
  "mcp_push_draft_audience_over_5000",
  "mcp_push_draft_token_used",
  "mcp_push_draft_replay_mismatch",
  "mcp_push_draft_receipt_unavailable",
  "mcp_push_draft_audit_failed",
  "mcp_push_draft_schedule_invalid",
  "mcp_product_launch_source_changed",
  "mcp_product_launch_source_invalid",
  "mcp_product_launch_cap_reached",
  "mcp_product_launch_cap_unavailable",
  "mcp_product_launch_draft_immutable",
]);
async function rpc(
  sb: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  let result: { data: unknown; error: { message?: string; code?: string } | null };
  try {
    result = await sb.rpc(name, args);
  } catch {
    throw new PushProducerDraftError("mcp_push_draft_outcome_unknown");
  }
  if (result.error) {
    if (["PGRST202", "42883", "42P01"].includes(result.error.code ?? "")) {
      throw new PushProducerDraftError("mcp_push_draft_not_deployed");
    }
    throw new PushProducerDraftError(
      safeErrors.has(result.error.message ?? "")
        ? result.error.message!
        : "mcp_push_draft_outcome_unknown",
    );
  }
  return result.data;
}
function parseReceipt(
  raw: unknown,
  fingerprint: string,
  intentFingerprint: string,
  productId: string | null,
) {
  const result = draftReceipt.safeParse(raw);
  if (
    !result.success ||
    result.data.fingerprint !== fingerprint ||
    result.data.intent_fingerprint !== intentFingerprint ||
    result.data.source_product_id !== productId ||
    (!result.data.replayed && result.data.campaign_status !== "draft")
  ) {
    throw new PushProducerDraftError("mcp_push_draft_receipt_unavailable");
  }
  return result.data;
}
export function producerDraftFingerprint(args: {
  intentFingerprint: string;
  payload: ProducerDraftPayload;
  source: ProductLaunchSource | null;
}) {
  return fingerprintConfirmState({ scope: "save_push_draft_v1", ...args });
}

export async function readProductLaunchCap(sb: SupabaseClient, actorId: string) {
  const raw = await rpc(sb, "omni_preview_mcp_product_launch_cap", { p_actor: actorId });
  const parsed = z
    .object({ recent_campaigns: z.number().int().nonnegative(), limit: z.literal(1) })
    .strict()
    .safeParse(raw);
  if (!parsed.success) throw new PushProducerDraftError("mcp_product_launch_cap_unavailable");
  if (parsed.data.recent_campaigns >= parsed.data.limit)
    throw new PushProducerDraftError("mcp_product_launch_cap_reached");
  return parsed.data;
}

/** Read-only recovery. An expired token can recover its own committed draft only. */
export async function reconcileProducerDraft(
  sb: SupabaseClient,
  args: {
    actorId: string;
    tool: PushProducerTool;
    target: string;
    token: string;
    intentFingerprint: string;
    productId: string | null;
  },
): Promise<PushProducerDraftReceipt | null> {
  const envelope = verifyConfirmTokenEnvelope({
    actorId: args.actorId,
    tool: args.tool,
    target: args.target,
    token: args.token,
  });
  if (!envelope.ok) throw new PushProducerDraftError(envelope.code);
  const raw = await rpc(sb, "omni_get_mcp_push_draft", {
    p_actor: args.actorId,
    p_tool: args.tool,
    p_nonce: envelope.nonce,
    p_fingerprint: envelope.fingerprint,
    p_intent_fingerprint: args.intentFingerprint,
  });
  if (raw !== null)
    return parseReceipt(raw, envelope.fingerprint, args.intentFingerprint, args.productId);
  if (envelope.expired) throw new PushProducerDraftError("confirm_token_expired");
  return null;
}

/** One transaction owns the nonce, draft, immutable receipt and mandatory audit. */
export async function saveProducerDraft(
  sb: SupabaseClient,
  args: {
    actorId: string;
    tool: PushProducerTool;
    target: string;
    token: string;
    intentFingerprint: string;
    payload: ProducerDraftPayload;
    source: ProductLaunchSource | null;
    targetSegment: PushProducerDraftReceipt["target_segment"];
    channelsNotQueued: string[];
    reason: string;
    traceId: string;
  },
): Promise<PushProducerDraftReceipt> {
  const payload = producerDraftPayload.parse(args.payload);
  const fingerprint = producerDraftFingerprint({
    intentFingerprint: args.intentFingerprint,
    payload,
    source: args.source,
  });
  const verified = verifyConfirmToken({
    actorId: args.actorId,
    tool: args.tool,
    target: args.target,
    token: args.token,
    fingerprint,
  });
  if (!verified.ok) throw new PushProducerDraftError(verified.code);
  const raw = await rpc(sb, "omni_save_mcp_push_draft", {
    p_actor: args.actorId,
    p_tool: args.tool,
    p_nonce: verified.nonce,
    p_fingerprint: fingerprint,
    p_intent_fingerprint: args.intentFingerprint,
    p_payload: payload,
    p_source_product_id: args.source?.id ?? null,
    p_source_snapshot: args.source,
    p_target_segment: args.targetSegment,
    p_channels_not_queued: args.channelsNotQueued,
    p_reason: args.reason,
    p_trace_id: args.traceId,
  });
  return parseReceipt(raw, fingerprint, args.intentFingerprint, args.source?.id ?? null);
}

export function producerDraftResult(receipt: PushProducerDraftReceipt) {
  const needsApproval = receipt.campaign_status === "draft";
  return {
    ok: true,
    state: "draft_saved" as const,
    mode: receipt.replayed ? "reconciled" : "confirmed",
    confirmation_scope: "save_draft_only",
    draft_saved: true,
    replayed: receipt.replayed,
    campaign_id: receipt.campaign_id,
    campaign: {
      id: receipt.campaign_id,
      status: receipt.campaign_status,
      scheduled_at: receipt.scheduled_at,
    },
    audit_id: receipt.audit_id,
    audit_failed: false,
    approval_required: needsApproval,
    dispatch_approval: "not_read",
    channels_queued: [],
    channels_not_queued: receipt.channels_not_queued,
    queued_by_this_action: false,
    provider_acceptance: "not_read",
    device_delivery: "not_read",
    next_tool: needsApproval
      ? {
          name: "admin_campaign_action",
          arguments: {
            action: "schedule",
            campaign_id: receipt.campaign_id,
            scheduled_at: receipt.requested_scheduled_at,
            reason: receipt.reason,
          },
        }
      : null,
    next_action: needsApproval
      ? "Draft and required audit saved. Explicitly request next_tool to review the canonical saved revision, content, schedule and frozen eligible recipients. Confirm its separate token only after review. This action queued no push. If the requested schedule has passed, choose a future schedule or null in that new preview."
      : "Recovered the original draft receipt and current campaign status. Read the canonical approval and delivery metrics to inspect later actions; this replay queued no push.",
  };
}

export function producerDraftError(
  error: unknown,
  previewOnly = false,
): { message: string; code: string } {
  const failureCode =
    error instanceof PushProducerDraftError ? error.code : "mcp_push_draft_outcome_unknown";
  const code =
    previewOnly && failureCode === "mcp_push_draft_outcome_unknown"
      ? "mcp_push_draft_preview_unavailable"
      : failureCode;
  const messages: Record<string, string> = {
    mcp_push_draft_preview_unavailable:
      "The read-only preview is unavailable. No draft was created; retry after the confirmation service is available.",
    mcp_push_draft_input_invalid:
      "The draft failed canonical validation. No new draft was saved; request a corrected preview.",
    mcp_push_draft_audience_over_5000:
      "The draft audience exceeds the 5,000-account approval ceiling. Choose a narrower audience and request a fresh preview.",
    mcp_push_draft_not_deployed:
      "Draft confirmation authority is not deployed. The migration must follow push receipts and approval; no queue fallback is permitted.",
    mcp_push_draft_audit_failed:
      "The required audit failed, so the draft and nonce rolled back. Retry the identical confirmation token after audit storage is available.",
    mcp_product_launch_cap_reached:
      "The product-launch rolling 24-hour admission cap is reached. No new draft or approval was recorded.",
    mcp_product_launch_cap_unavailable:
      "The product-launch cap could not be verified. No new draft was recorded.",
    mcp_product_launch_source_changed:
      "The product changed after preview. Request a fresh plan from the current published product.",
    mcp_product_launch_source_invalid:
      "Product title, slug, publication, price or currency could not be verified. No draft was created.",
    mcp_push_draft_schedule_invalid:
      "The requested schedule must be at least 30 seconds and no more than 90 days ahead. Request a fresh preview.",
    push_approval_forbidden: "The authenticated actor no longer has admin authority.",
    confirm_token_stale:
      "The confirmation does not match this draft or source. Request a fresh preview.",
    confirm_token_expired: "The token expired without a recorded draft. Request a fresh preview.",
    confirm_token_invalid: "The confirmation token is invalid for this actor, tool or target.",
    mcp_push_draft_replay_mismatch:
      "The confirmation was already bound to different inputs. Repeat the original request to reconcile it.",
    mcp_push_draft_token_used:
      "The nonce is already recorded without a matching draft receipt. Inspect the existing audit; do not create another campaign.",
  };
  return {
    code,
    message:
      messages[code] ??
      "The draft result could not be verified. Retry the identical request and token to reconcile it; do not create a second campaign while its outcome is unknown.",
  };
}
