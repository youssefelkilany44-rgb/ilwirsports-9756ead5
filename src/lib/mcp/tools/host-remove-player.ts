import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { hostRemovePlayer, hostToolResult } from "@/lib/session-host-ops.server";

export default defineTool({
  name: "host_remove_player",
  title: "Host: remove a player from my session",
  description:
    "Host (or admin) only. Removes one player (by user_id or participant_id from host_get_roster) and frees their spot; the next waitlisted player is promoted automatically and notified. Refuses removing the host and players who already checked in (attendance is QR-backed). For a player who PAID, you must say whether a refund is owed (refund_owed=true/false) — this only records the refund owed for the admin funnel, it never moves money. The removed player gets a neutral, respectful notice. Call without confirm to preview, then confirm=true after the host agrees. dry_run=true never writes.",
  inputSchema: {
    session_id: z.string().uuid(),
    user_id: z.string().uuid().optional(),
    participant_id: z.string().uuid().optional(),
    reason: z.string().trim().min(3).max(280).describe("Why — kept in the audit trail, not shown to the player."),
    refund_owed: z.boolean().optional().describe("Required for players with an approved payment."),
    dry_run: z.boolean().default(false),
    confirm: z.boolean().default(false),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => hostToolResult(await hostRemovePlayer(ctx, input), "player_removal"),
});
