import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { hostToolResult } from "@/lib/session-host-ops.server";
import { hostGetPaymentReceipt, RECEIPT_LINK_TTL_SECONDS } from "@/lib/session-payment-ops.server";

/**
 * 023 FR-017 host_get_payment_receipt: a signed link to one receipt image, valid for 10 minutes.
 * Host or ILWIR admin only. Every read is audited, and no link is given when that audit cannot be written.
 */
export default defineTool({
  name: "host_get_payment_receipt",
  title: "Host: open a player's receipt (10-minute link)",
  description: `Host (or admin) only. Returns a signed link to one payment's receipt image that expires in ${RECEIPT_LINK_TTL_SECONDS / 60} minutes. Use the payment_id from host_find_payment or host_list_payments. Each read is audited. Open the link now; ask again after it expires.`,
  inputSchema: { payment_id: z.string().uuid() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) =>
    hostToolResult(await hostGetPaymentReceipt(ctx, input), "payment_receipt"),
});
