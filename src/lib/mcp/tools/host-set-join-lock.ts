import { defineTool } from "@lovable.dev/mcp-js";
import { hostSetJoinLock } from "@/lib/session-host-ops.server";
import {
  hostJoinLockFailure,
  hostJoinLockInputSchema,
  hostJoinLockResult,
  hostJoinLockSchema,
} from "../host-join-lock-contracts.server";

export default defineTool({
  name: "host_set_join_lock",
  title: "Host: lock or reopen joins",
  description:
    "Host (or admin) only. locked=true closes joins; locked=false reopens spots. dry_run=true previews. Setting the current value changes nothing. Applied success confirms the saved join setting; history, audit and player-message delivery remain unverified. If the outcome is unverified, inspect the current session before repeating the action.",
  inputSchema: hostJoinLockInputSchema.shape,
  outputSchema: { join_lock: hostJoinLockSchema },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    const parsed = hostJoinLockInputSchema.safeParse(input);
    if (!parsed.success) return hostJoinLockFailure("invalid_input");
    try {
      const result = await hostSetJoinLock(ctx, parsed.data);
      if (result.ok !== true) return hostJoinLockFailure(result.code);
      return hostJoinLockResult(result.data, parsed.data);
    } catch {
      return hostJoinLockFailure("join_lock_unverified");
    }
  },
});
