import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { hostToolResult } from "@/lib/session-host-ops.server";
import { hostFindPayment } from "@/lib/session-payment-ops.server";

/**
 * 023 FR-017 host_find_payment: one player's payment in one session, by name. Host or ILWIR admin.
 */
export default defineTool({
  name: "host_find_payment",
  title: "Host: find a player's payment by name",
  description:
    "Host (or admin) only. Finds one player's payment in this session by exact display name (or user_id). Returns whether a receipt was uploaded, the AI receipt check and its flags, whether it needs a manual review, and whether it is approved. An ambiguous name returns the candidate display names and asks which one: never guess. Never returns phone numbers, emails or receipt images; for the receipt use host_get_payment_receipt. Use host_decide_payment to approve or reject.",
  inputSchema: {
    session_id: z.string().uuid(),
    player_name: z.string().trim().min(1).max(60).optional(),
    user_id: z.string().uuid().optional(),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) =>
    hostToolResult(await hostFindPayment(ctx, input), "session_payment"),
});
