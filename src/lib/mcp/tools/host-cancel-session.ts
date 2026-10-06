import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { hostCancelSession, hostToolResult } from "@/lib/session-host-ops.server";

export default defineTool({
  name: "host_cancel_session",
  title: "Host: cancel my session",
  description:
    "Host (or admin) only. Cancels a session you host exactly like the app's cancel button: status becomes cancelled, chat is frozen, players are notified (in-app, push, email) and, for paid sessions, approved payments are recorded as refunds owed. A reason is required. Call first without confirm to see the preview; only call with confirm=true after the owner explicitly agrees. dry_run=true never writes.",
  inputSchema: {
    session_id: z.string().uuid(),
    reason: z.enum(["host", "weather", "venue", "other"]).describe("Why the session is cancelled."),
    note: z.string().trim().max(280).optional().describe("Shown to players when reason is host/other."),
    confirm: z.boolean().default(false),
    dry_run: z.boolean().default(false),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  handler: async (input, ctx) => hostToolResult(await hostCancelSession(ctx, input), "session_cancel"),
});
