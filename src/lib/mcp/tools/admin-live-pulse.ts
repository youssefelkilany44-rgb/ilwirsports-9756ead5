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
  name: "admin_live_pulse",
  title: "Admin: live player pulse",
  description:
    "Staff-only read of the live player pulse. Uses the server's real-player scope by default; optional internal/test inclusion follows the existing staff function's policy. Contact-like profile text is masked. Provide a reason of at least eight characters.",
  inputSchema: {
    reason: z.string().trim().min(8).max(500).describe("Why this operational pulse is needed; recorded in MCP call telemetry."),
    include_internal_test: z.boolean().default(false),
    window_hours: z.number().int().min(1).max(72).default(24),
    limit: z.number().int().min(1).max(200).default(60),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ include_internal_test, window_hours, limit }, ctx: ToolContext) => {
    if (!requestMatchesStaffContext(ctx)) return authContextMismatchResult();
    const includeInternalTest = include_internal_test ?? false;
    const windowHours = window_hours ?? 24;
    const pageLimit = limit ?? 60;
    try {
      const pulse = await getLivePlayerPulse({
        data: { includeInternalTest, windowHours, limit: pageLimit },
      });
      const events = Array.isArray(pulse.events) ? pulse.events.map(safePulseEvent).filter(Boolean) : [];
      return jsonResult({
        summary: safePulseSummary(pulse.summary),
        events,
        returned: events.length,
        more_events_may_exist: Array.isArray(pulse.events) && pulse.events.length >= pageLimit,
      });
    } catch (error) {
      return pulseFailureResult(error, "the live player pulse");
    }
  },
});
