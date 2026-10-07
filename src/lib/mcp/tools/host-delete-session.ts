import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { hostDeleteSession, hostToolResult } from "@/lib/session-host-ops.server";

export default defineTool({
  name: "host_delete_session",
  title: "Host: permanently delete an unused session",
  description:
    "Session host or admin only (co-hosts can never delete). Permanently deletes a session ONLY if it never got used: start time in the future, no players other than the host, no payments, no attendance/check-ins, no Flex/league/tournament links and no child sessions. Anything else is refused with code has_history — use host_cancel_session instead (it notifies players and records refunds owed). Preview first; delete only with confirm=true after the host agrees.",
  inputSchema: {
    session_id: z.string().uuid(),
    dry_run: z.boolean().default(false),
    confirm: z.boolean().default(false),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => hostToolResult(await hostDeleteSession(ctx, input), "session_delete"),
});
