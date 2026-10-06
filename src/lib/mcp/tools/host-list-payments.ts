import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { hostToolResult } from "@/lib/session-host-ops.server";
import { hostListPayments } from "@/lib/session-payment-ops.server";

export default defineTool({
  name: "host_list_payments",
  title: "Host: payment console for my session",
  description:
    "Host (or admin) only. Lists player payments for a session: player name, method (receipt upload or pay-at-venue), status (pending / approved / rejected / reupload_requested), the AI receipt check result and any flags, with totals per status. Never returns phone numbers, emails or receipt images. Use host_decide_payment to approve or reject.",
  inputSchema: {
    session_id: z.string().uuid(),
    status: z.enum(["pending", "approved", "rejected", "reupload_requested"]).optional(),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => hostToolResult(await hostListPayments(ctx, input), "session_payments"),
});
