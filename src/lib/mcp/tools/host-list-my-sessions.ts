import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { hostListMySessions, hostToolResult } from "@/lib/session-host-ops.server";

export default defineTool({
  name: "host_list_my_sessions",
  title: "Host: list the sessions I host",
  description:
    "Signed-in hosts only. Lists sessions where YOU are the host: upcoming plus recent (default last 14 days), with id, title, start_at, status, joins_locked, capacity and joined count. Use this first to find the session_id for the other host_* tools. Returns real rows only.",
  inputSchema: {
    recent_days: z.number().int().min(0).max(90).default(14).describe("How many past days of sessions to include."),
    limit: z.number().int().min(1).max(50).default(30),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => hostToolResult(await hostListMySessions(ctx, input), "hosted_sessions"),
});
