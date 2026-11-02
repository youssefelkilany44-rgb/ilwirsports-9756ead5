/**
 * Admin-only promo campaign creation. A normal invocation returns an exact,
 * actor-bound preview; a second invocation must confirm that preview once.
 */
import { randomUUID } from "node:crypto";
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { AudienceSchema } from "@/lib/campaigns.functions";
import { checkNoPii } from "@/lib/notification-matrix";
import type { Json, TablesInsert } from "@/integrations/supabase/types";
import { logAdminMutation } from "./_admin-audit";
import {
  errorResult,
  guardError,
  jsonResult,
  requireAdmin,
  supabaseServiceRole,
} from "./_admin";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
} from "./_confirm-token";

const TOOL_NAME = "admin_send_promo_campaign";
const TARGET = "promo:create";

function isSafePromoUrl(url: string): boolean {
  if (/^https:\/\//i.test(url)) return true;
  return url.startsWith("/") && !url.startsWith("//") && !url.includes("\\");
}

export default defineTool({
  name: TOOL_NAME,
  title: "Admin: create promo campaign (preview & confirm)",
  description:
    "Admin-only. Creates a promo/store push campaign (category=promos). First call previews the exact audience and timing and returns a 15-minute actor-bound confirm_token; the second call must repeat the exact inputs and token. Push dispatch requires notif_promos=true and applies minimal mode and quiet-hour filters, but does not enforce a per-recipient promo daily cap and skips quiet-hour recipients rather than deferring them. Writes an MCP audit row and reports audit failure with a trace_id. Blocks emails, phone numbers, and auth tokens in copy.",
  inputSchema: {
    title: z.string().trim().min(1).max(120),
    body: z.string().trim().min(1).max(500),
    url: z.string().trim().max(500).optional(),
    audience: AudienceSchema.optional(),
    scheduled_at: z
      .string()
      .datetime({ offset: true })
      .refine((value) => new Date(value).getTime() > Date.now() + 30_000, {
        message: "scheduled_at must be at least 30 seconds in the future",
      })
      .optional(),
    dry_run: z.boolean().optional(),
    reason: z.string().trim().min(8).max(500),
    confirm_token: z.string().max(512).optional(),
    trace_id: z.string().max(120).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);

    const url = input.url ?? null;
    if (url && !isSafePromoUrl(url)) {
      return errorResult("Promo URL must be https:// or an internal path starting with '/'.", "invalid_input");
    }
    const pii = checkNoPii({ title: input.title, body: input.body, url });
    if (!pii.ok) {
      return errorResult(
        `Payload rejected: ${pii.reason} in ${pii.field}. Promo pushes must not contain emails, phone numbers, or tokens.`,
        "pii_check_failed",
      );
    }

    const audience = input.audience ?? { type: "all" as const };
    const payload: TablesInsert<"push_campaigns"> = {
      title: input.title,
      body: input.body,
      url,
      category: "promos",
      status: input.dry_run ? "draft" : input.scheduled_at ? "scheduled" : "queued",
      audience: audience as Json,
      deep_link_target: { type: "store", id: null } as Json,
      scheduled_at: input.scheduled_at ?? null,
      created_by: guard.userId,
      is_test: false,
    };

    if (input.dry_run) return jsonResult({ dry_run: true, would_insert: payload });

    const previewState = {
      action: "create_promo" as const,
      payload,
      reason: input.reason,
    };
    const fingerprint = fingerprintConfirmState(previewState);
    if (!input.confirm_token) {
      const confirm_token = issueConfirmToken({
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: TARGET,
        fingerprint,
      });
      return jsonResult({
        mode: "preview",
        requires_confirmation: true,
        reason: input.reason,
        preview: payload,
        compliance: {
          quiet_hours_myt:
            "22:00-08:00 Asia/Kuala_Lumpur; push recipients in quiet hours are skipped, not deferred",
          per_user_daily_cap_enforced: false,
          per_user_daily_cap_note: "Not enforced by the push-campaign dispatcher.",
          opt_in_required: true,
        },
        confirm_token,
        next_action: "Re-call admin_send_promo_campaign with the exact same inputs and confirm_token to create the campaign.",
      });
    }

    const sb = supabaseServiceRole();
    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target: TARGET, fingerprint }],
    });
    if (!redeemed.ok) {
      return errorResult(
        `Promo campaign refused (${redeemed.code}). Request a fresh preview before confirming.`,
        redeemed.code,
      );
    }

    const traceId = input.trace_id ?? randomUUID();
    try {
      const { data, error } = await sb
        .from("push_campaigns")
        .insert(payload)
        .select("id,status,scheduled_at")
        .single();
      if (error || !data) {
        return errorResult(`Insert failed: ${error?.message ?? "no campaign row returned"}`, "campaign_insert_failed");
      }

      try {
        const campaignLog: TablesInsert<"notification_campaigns"> = {
          title: input.title,
          body: input.body,
          link: url,
          category: "promos",
          audience: audience as Json,
          scheduled_for: payload.scheduled_at ?? null,
          status: "queued",
          created_by: guard.userId,
        };
        await sb.from("notification_campaigns").insert(campaignLog);
      } catch {
        /* best-effort mirror to notification_campaigns */
      }

      let auditFailed = false;
      try {
        await logAdminMutation(sb, guard.userId, "campaign.create_promo", {
          tool: TOOL_NAME,
          table: "push_campaigns",
          traceId,
          rowCount: 1,
          patch: { ...previewState, confirm_token: undefined },
          extra: { reason: input.reason, campaign_id: (data as { id: string }).id },
        });
      } catch {
        auditFailed = true;
      }
      return jsonResult({
        ok: true,
        mode: "confirmed",
        trace_id: traceId,
        audit_failed: auditFailed,
        campaign: data,
      });
    } catch {
      return errorResult("Promo campaign could not be created.", "campaign_insert_failed");
    }
  },
});
