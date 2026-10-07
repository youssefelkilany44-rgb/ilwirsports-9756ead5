import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { hostMarkRefund, hostToolResult } from "@/lib/session-host-ops.server";

export default defineTool({
  name: "host_mark_refund",
  title: "Host: record a refund owed to a player",
  description:
    "Host (or admin) only. Records that a player's APPROVED session payment must be refunded (e.g. they left, or the host is making it right). It writes the refund-owed ledger and sends the payment to the admin refund funnel — it never moves money itself. Idempotent per payment. dry_run=true shows the payment without writing.",
  inputSchema: {
    session_id: z.string().uuid(),
    user_id: z.string().uuid(),
    reason: z.string().trim().min(3).max(500),
    dry_run: z.boolean().default(false),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => hostToolResult(await hostMarkRefund(ctx, input), "refund_owed"),
});
