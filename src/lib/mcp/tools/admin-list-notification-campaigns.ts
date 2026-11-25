/**
 * Admin-only: list recent notification campaigns (queued / sending / sent).
 * Used by the campaigns dashboard and by support to inspect promo blasts.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseServiceRole, jsonResult, errorResult } from "./_admin";
import { PushMonitoringSchema } from "@/lib/push-metrics";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";

export default defineTool({
  name: "admin_list_notification_campaigns",
  title: "Admin: list notification campaigns",
  description:
    "Staff/Admin. Lists recent push_campaigns rows with title, category, status, audience, and scheduled_at. Supports optional category / status / limit filters.",
  inputSchema: {
    category: z.string().max(64).optional(),
    status: z
      .enum(["draft", "queued", "scheduled", "sending", "sent", "failed", "cancelled"])
      .optional(),
    limit: z.number().int().min(1).max(200).optional(),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ category, status, limit }, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);

    try {
      const sb = supabaseServiceRole();
      const result = await sb.rpc(
        "read_push_campaign_monitoring" as never,
        {
          p_limit: limit ?? 50,
          p_category: category ?? null,
          p_status: status ?? null,
        } as never,
      );
      if (result.error)
        return errorResult("Could not load verified campaign evidence", "campaigns_read_failed");
      const data = PushMonitoringSchema.parse(result.data);
      return jsonResult({
        count: data.campaigns.length,
        total_campaigns: data.total_campaigns,
        complete: data.complete,
        units: {
          provider_accepted_count: "devices",
          received_count: "distinct recipients per campaign",
          displayed_count: "distinct recipients per campaign",
          opened_count: "distinct recipients per campaign",
          clicked_count: "distinct recipients per campaign",
        },
        legacy_evidence: "unknown; legacy counters and inbox timestamps excluded",
        campaigns: data.campaigns,
      });
    } catch {
      return errorResult("Could not load campaigns", "campaigns_read_failed");
    }
  },
});
