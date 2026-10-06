import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { hostGetRoster, hostToolResult } from "@/lib/session-host-ops.server";

export default defineTool({
  name: "host_get_roster",
  title: "Host: see who joined my session",
  description:
    "Host (or admin) only. Returns the roster of one session you host: each player's display name, handle and status (joined / attended / waitlist) plus counts. Never returns phone numbers or emails.",
  inputSchema: {
    session_id: z.string().uuid().describe("From host_list_my_sessions."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => hostToolResult(await hostGetRoster(ctx, input), "roster"),
});
