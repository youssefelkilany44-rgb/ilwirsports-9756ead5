import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  verifyConfirmToken,
  verifyConfirmTokenEnvelope,
} from "@/lib/mcp/tools/_confirm-token";
import { checkNoPii } from "@/lib/notification-matrix";
import { normalizeMarketingLink } from "@/lib/email/campaign-link-policy";
import {
  pushApprovalInput,
  pushApprovalSnapshot,
  pushApprovalReceipt,
  sameApprovalSchedule,
  type PushApprovalInput,
} from "@/lib/push-campaign-approval-policy";

const TOOL = "push_campaign_approval";
const safeErrors = new Set([
  "push_approval_forbidden",
  "push_campaign_not_found",
  "push_campaign_draft_required",
  "push_campaign_schedule_invalid",
  "push_campaign_category_invalid",
  "push_test_self_only",
  "push_audience_over_5000",
  "push_approval_policy_unavailable",
  "push_approval_activation_disabled",
  "push_campaign_changed",
  "push_campaign_preview_changed",
  "push_approval_replay_mismatch",
  "push_approval_invalid_audience",
  "push_campaign_approval_required",
  "mcp_product_launch_cap_reached",
  "mcp_product_launch_cap_unavailable",
  "mcp_product_launch_source_changed",
  "mcp_product_launch_source_invalid",
  "mcp_product_launch_draft_immutable",
]);
async function call(name: string, args: Record<string, unknown>) {
  let result: { data: unknown; error: { message?: string; code?: string } | null };
  try {
    result = await supabaseAdmin.rpc(name as never, args as never);
  } catch {
    throw new Error("push_approval_service_unavailable");
  }
  if (result.error) {
    const error = result.error as { message?: string; code?: string };
    if (error.code === "PGRST202" || error.code === "42883")
      throw new Error("push_approval_not_deployed");
    throw new Error(
      error.message && safeErrors.has(error.message)
        ? error.message
        : "push_approval_service_unavailable",
    );
  }
  return result.data;
}
function receipt(raw: unknown, id: string, fingerprint: string) {
  const parsed = pushApprovalReceipt.safeParse(raw);
  if (
    !parsed.success ||
    parsed.data.campaign_id !== id ||
    parsed.data.approval_fingerprint !== fingerprint
  )
    throw new Error("push_approval_receipt_unavailable");
  const { approval_fingerprint: _fingerprint, ...safe } = parsed.data;
  return {
    state: "confirmed" as const,
    ...safe,
    provider_acceptance: "not_read" as const,
    device_delivery: "not_read" as const,
  };
}

/** Strict admin is checked by each entry point and again transactionally by SQL. */
export async function runPushCampaignApproval(actorId: string, raw: PushApprovalInput) {
  const input = pushApprovalInput.parse(raw);
  if (!actorId) throw new Error("push_approval_forbidden");
  const target = input.id;
  if (input.confirm_token) {
    const envelope = verifyConfirmTokenEnvelope({
      actorId,
      tool: TOOL,
      target,
      token: input.confirm_token,
    });
    if (!envelope.ok) throw new Error(envelope.code);
    const recorded = await call("omni_get_push_campaign_approval", {
      p_actor: actorId,
      p_campaign_id: input.id,
      p_nonce: envelope.nonce,
    });
    if (recorded !== null) {
      const saved = receipt(recorded, input.id, envelope.fingerprint);
      if (!sameApprovalSchedule(saved.scheduled_at, input.scheduled_at ?? null))
        throw new Error("confirm_token_stale");
      return saved;
    }
    if (envelope.expired) throw new Error("confirm_token_expired");
  }

  const rawSnapshot = await call("omni_preview_push_campaign_approval", {
    p_actor: actorId,
    p_campaign_id: input.id,
    p_scheduled_at: input.scheduled_at ?? null,
  });
  const parsed = pushApprovalSnapshot.safeParse(rawSnapshot);
  if (
    !parsed.success ||
    parsed.data.campaign_id !== input.id ||
    !sameApprovalSchedule(parsed.data.payload.scheduled_at, input.scheduled_at ?? null)
  )
    throw new Error("push_approval_preview_unavailable");
  const snapshot = parsed.data;
  const url = normalizeMarketingLink(snapshot.payload.url);
  if (!checkNoPii({ title: snapshot.payload.title, body: snapshot.payload.body, url }).ok)
    throw new Error("campaign_pii_rejected");
  const fingerprint = fingerprintConfirmState({
    campaign_id: snapshot.campaign_id,
    revision: snapshot.revision,
    payload: snapshot.payload,
    candidate_recipients: snapshot.candidate_recipients,
    excluded_recipients: snapshot.excluded_recipients,
    approved_users: snapshot.approved_users,
  });
  const enabled = process.env.ILWIR_PUSH_RECEIPTS_V2_ENABLED === "1" && snapshot.policy_enabled;
  if (!input.confirm_token) {
    return {
      state: "preview" as const,
      confirm_token: issueConfirmToken({ actorId, tool: TOOL, target, fingerprint }),
      preview: {
        campaign_id: snapshot.campaign_id,
        revision: snapshot.revision,
        payload: snapshot.payload,
        candidate_recipients: snapshot.candidate_recipients,
        eligible_recipients: snapshot.eligible_recipients,
        excluded_recipients: snapshot.excluded_recipients,
        activation: enabled ? ("enabled" as const) : ("disabled" as const),
        basis: "approved_accounts_before_dispatch_checks" as const,
      },
    };
  }
  if (!enabled) throw new Error("push_approval_activation_disabled");
  if (!snapshot.eligible_recipients) throw new Error("push_approval_no_eligible_recipients");
  const verified = verifyConfirmToken({
    actorId,
    tool: TOOL,
    target,
    fingerprint,
    token: input.confirm_token,
  });
  if (!verified.ok) throw new Error(verified.code);
  const committed = await call("omni_confirm_push_campaign_approval", {
    p_actor: actorId,
    p_campaign_id: input.id,
    p_revision: snapshot.revision,
    p_payload: snapshot.payload,
    p_users: snapshot.approved_users,
    p_scheduled_at: input.scheduled_at ?? null,
    p_nonce: verified.nonce,
    p_fingerprint: fingerprint,
  });
  const result = receipt(committed, input.id, fingerprint);
  if (
    result.approved_recipients !== snapshot.eligible_recipients ||
    !sameApprovalSchedule(result.scheduled_at, snapshot.payload.scheduled_at)
  )
    throw new Error("push_approval_receipt_unavailable");
  return result;
}

/** The existing explicit "test to me" action is already a content/target approval. */
export async function approveExplicitSelfTest({
  actorId,
  campaignId,
}: {
  actorId: string;
  campaignId: string;
}) {
  const preview = await runPushCampaignApproval(actorId, { id: campaignId });
  if (preview.state !== "preview") throw new Error("push_approval_preview_unavailable");
  const payload = preview.preview.payload;
  const audience = payload.audience as { type?: unknown; user_ids?: unknown };
  if (
    payload.is_test !== true ||
    payload.created_by !== actorId ||
    audience.type !== "tokens" ||
    !Array.isArray(audience.user_ids) ||
    audience.user_ids.length !== 1 ||
    audience.user_ids[0] !== actorId
  ) {
    throw new Error("push_test_self_only");
  }
  return runPushCampaignApproval(actorId, { id: campaignId, confirm_token: preview.confirm_token });
}
