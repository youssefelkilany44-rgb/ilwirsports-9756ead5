/** Confirmed creation saves an audited draft; dispatch needs separate canonical approval. */
import { randomUUID } from "node:crypto";
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { AudienceSchema } from "@/lib/campaigns.functions";
import { checkNoPii } from "@/lib/notification-matrix";
import { normalizeMarketingLink } from "@/lib/email/campaign-link-policy";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken } from "./_confirm-token";
import {
  promoDraftTitle,
  promoDraftBody,
  producerDraftPayload,
  producerDraftFingerprint,
  reconcileProducerDraft,
  saveProducerDraft,
  producerDraftResult,
  producerDraftError,
} from "./_push-producer-draft";

const TOOL_NAME = "admin_send_promo_campaign";
const TARGET = "promo:create";
const inputShape = {
  title: promoDraftTitle,
  body: promoDraftBody,
  url: z.string().trim().max(500).optional(),
  audience: AudienceSchema.optional(),
  scheduled_at: z.string().datetime({ offset: true }).optional(),
  dry_run: z.boolean().optional(),
  reason: z.string().trim().min(8).max(500),
  confirm_token: z.string().max(512).optional(),
  trace_id: z.string().max(120).optional(),
};

export default defineTool({
  name: TOOL_NAME,
  title: "Admin: save promo draft (preview & confirm)",
  description:
    "Admin-only. Read-only preview or dry_run shows draft content, audience selector and requested timing. Its actor-bound 15-minute token confirms only atomic draft, nonce and required audit creation. No push is queued. Then explicitly request admin_campaign_action(action=schedule) to review the canonical saved revision, content, schedule and frozen eligible accounts, and confirm that separate token. Dispatch uses current promo opt-in, minimal mode, quiet hours and the shared two-events-per-recipient rolling 24-hour cap. Provider acceptance and device receipts are separate evidence. Push limits: title 80/body 240; ILWIR links only; no PII in copy.",
  inputSchema: inputShape,
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const parsed = z.object(inputShape).strict().safeParse(input);
    if (!parsed.success)
      return errorResult(
        "Invalid promo draft input; use title up to 80 and body up to 240 characters, a valid audience and reason.",
        "invalid_input",
      );
    const val = parsed.data;
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);

    let url: string | null;
    try {
      url = normalizeMarketingLink(val.url);
    } catch {
      return errorResult(
        "Promo URL must be an ILWIR https:// link or a safe internal path.",
        "invalid_input",
      );
    }
    const pii = checkNoPii({ title: val.title, body: val.body, url });
    if (!pii.ok)
      return errorResult(`Payload rejected: ${pii.reason} in ${pii.field}.`, "pii_check_failed");

    const payload = producerDraftPayload.parse({
      title: val.title,
      body: val.body,
      url,
      category: "promos",
      audience: val.audience ?? { type: "all" },
      deep_link_target: { type: "store", id: null },
      scheduled_at: val.scheduled_at ? new Date(val.scheduled_at).toISOString() : null,
      created_by: guard.userId,
      is_test: false,
      icon_url: null,
      image_url: null,
    });
    const intentFingerprint = fingerprintConfirmState({
      scope: "save_promo_draft_v1",
      payload,
      reason: val.reason,
    });
    const preview = { ...payload, status: "draft" };
    if (val.dry_run)
      return jsonResult({
        dry_run: true,
        would_insert: preview,
        confirmation_scope: "save_draft_only",
        approval_required: true,
        queued_by_this_action: false,
      });

    try {
      const sb = supabaseServiceRole();
      if (val.confirm_token) {
        const prior = await reconcileProducerDraft(sb, {
          actorId: guard.userId,
          tool: TOOL_NAME,
          target: TARGET,
          token: val.confirm_token,
          intentFingerprint,
          productId: null,
        });
        if (prior) return jsonResult(producerDraftResult(prior));
      }
      if (
        payload.scheduled_at &&
        (Date.parse(payload.scheduled_at) < Date.now() + 30_000 ||
          Date.parse(payload.scheduled_at) > Date.now() + 90 * 24 * 60 * 60 * 1000)
      ) {
        return errorResult(
          "Choose a requested schedule between 30 seconds and 90 days ahead.",
          "invalid_input",
        );
      }
      const fingerprint = producerDraftFingerprint({ intentFingerprint, payload, source: null });
      if (!val.confirm_token)
        return jsonResult({
          mode: "preview",
          requires_confirmation: true,
          confirmation_scope: "save_draft_only",
          reason: val.reason,
          preview,
          approval_required: true,
          audience_basis:
            "Selector only; no frozen eligible recipient set until the separate canonical approval preview.",
          compliance: {
            quiet_hours_myt:
              "Promotional quiet hours 22:00–08:00 Asia/Kuala_Lumpur and current recipient preferences are rechecked by the dispatcher.",
            per_user_daily_cap_enforced: true,
            per_user_daily_cap: 2,
            per_user_daily_cap_window: "rolling_24_hours",
            per_user_daily_cap_note:
              "Existing shared durable reservations are consumed only by dispatch, never by this draft preview.",
            opt_in_required: true,
          },
          confirm_token: issueConfirmToken({
            actorId: guard.userId,
            tool: TOOL_NAME,
            target: TARGET,
            fingerprint,
          }),
          next_action:
            "Repeat identical inputs with this confirm_token to save the audited draft only. Afterwards explicitly request and review canonical push approval; this token cannot queue a push.",
        });
      const receipt = await saveProducerDraft(sb, {
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: TARGET,
        token: val.confirm_token,
        intentFingerprint,
        payload,
        source: null,
        targetSegment: null,
        channelsNotQueued: [],
        reason: val.reason,
        traceId: val.trace_id ?? randomUUID(),
      });
      return jsonResult(producerDraftResult(receipt));
    } catch (error: unknown) {
      const failure = producerDraftError(error, !val.confirm_token);
      return errorResult(failure.message, failure.code);
    }
  },
});
