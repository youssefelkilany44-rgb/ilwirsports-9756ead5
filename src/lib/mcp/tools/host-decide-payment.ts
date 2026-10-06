import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { hostToolResult } from "@/lib/session-host-ops.server";
import { hostDecidePayment } from "@/lib/session-payment-ops.server";

export default defineTool({
  name: "host_decide_payment",
  title: "Host: approve or reject a player's payment",
  description:
    "Host (or admin) only. Approve a player's payment (confirms their spot), reject it, or ask for a clearer re-upload. A reason is required to reject or request a re-upload. The player is notified and the decision is audited. Idempotent: repeating the same decision changes nothing. Confirm with the host before rejecting. dry_run=true previews.",
  inputSchema: {
    payment_id: z.string().uuid(),
    decision: z.enum(["approved", "rejected", "reupload_requested"]),
    reason: z.string().trim().max(500).optional(),
    dry_run: z.boolean().default(false),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => hostToolResult(await hostDecidePayment(ctx, input), "payment_decision"),
});
