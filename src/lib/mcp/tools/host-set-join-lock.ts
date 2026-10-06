import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { hostSetJoinLock, hostToolResult } from "@/lib/session-host-ops.server";

export default defineTool({
  name: "host_set_join_lock",
  title: "Host: lock or reopen joins",
  description:
    "Host (or admin) only. locked=true closes joins (squad finalized); locked=false reopens spots. Logged to session history and players are notified. Idempotent: setting the current value changes nothing. dry_run=true previews.",
  inputSchema: {
    session_id: z.string().uuid(),
    locked: z.boolean(),
    dry_run: z.boolean().default(false),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => hostToolResult(await hostSetJoinLock(ctx, input), "join_lock"),
});
