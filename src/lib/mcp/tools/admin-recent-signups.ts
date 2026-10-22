import { defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { getLivePlayerPulse } from "@/lib/admin-pulse.functions";
import { jsonResult } from "./_admin";
import {
  authContextMismatchResult,
  pulseFailureResult,
  requestMatchesStaffContext,
  safePulseEvent,
  safePulseSummary,
} from "./_admin-pulse";

export default defineTool({
  name: "admin_recent_signups",
  title: "Admin: recent signups",
  description:
    "Staff-only read of recently created member profiles, using the server's profiles.created_at pulse window. Internal/test accounts are excluded. Contact-like profile text is masked; the result notes when the shared pulse event pool may be truncated. Provide a reason of at least eight characters.",
  inputSchema: {
    reason: z.string().trim().min(8).max(500).describe("Why recent signups are needed; recorded in MCP call telemetry."),
    window_hours: z.number().int().min(1).max(72).default(24),
    limit: z.number().int().min(1).max(200).default(50),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ window_hours, limit }, ctx: ToolContext) => {
    if (!requestMatchesStaffContext(ctx)) return authContextMismatchResult();
    const windowHours = window_hours ?? 24;
    const signupLimit = limit ?? 50;
    try {
      // Ask for the maximum pulse page before filtering so other event types do not crowd out signups early.
      const pulse = await getLivePlayerPulse({ data: { includeInternalTest: false, windowHours, limit: 200 } });
      const pulseEvents = Array.isArray(pulse.events) ? pulse.events : [];
      const summary = safePulseSummary(pulse.summary);
      const signups = pulseEvents
        .filter((event: any) => event?.source === "profiles.created_at")
        .map(safePulseEvent)
        .filter(Boolean)
        .slice(0, signupLimit);
      return jsonResult({
        window_hours: windowHours,
        window_start: summary?.windowStart ?? null,
        window_end: summary?.windowEnd ?? null,
        returned: signups.length,
        signups,
        more_signups_may_exist: pulseEvents.length >= 200 || signups.length >= signupLimit,
      });
    } catch (error) {
      return pulseFailureResult(error, "recent signups");
    }
  },
});
