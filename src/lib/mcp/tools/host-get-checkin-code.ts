import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { hostGetCheckinCode, hostToolResult } from "@/lib/session-host-ops.server";

export default defineTool({
  name: "host_get_checkin_code",
  title: "Host: current check-in code",
  description:
    "Host (or admin) only. Returns the current 6-character rotating check-in code for a session you host (rotates every 15 seconds) and the link to the host scan page. Players type the code on their check-in screen. This tool never marks anyone as attended.",
  inputSchema: {
    session_id: z.string().uuid(),
  },
  annotations: { readOnlyHint: true, idempotentHint: false, openWorldHint: false },
  handler: async (input, ctx) => hostToolResult(await hostGetCheckinCode(ctx, input), "checkin_code"),
});
