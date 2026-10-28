import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { storeRefundOrder, storeToolResult } from "@/lib/store-order-ops.server";

export default defineTool({
  name: "store_refund_order",
  title: "Store: refund an order",
  description:
    "Admin or store manager only. Refunds an order (full, or a partial amount in cents) through the store's refund engine: idempotent (retrying the same order+amount never refunds twice), capped at the captured amount, and sent to the payment environment the order was paid in. The result status is reported exactly — 'UNVERIFIED' or 'processing' means NOT confirmed. Call once without confirm to read back the amount and receive a refund_token; only call again with confirm=true and that exact refund_token after the owner clearly agrees to the amount. A different amount or order is refused as stale_preview before any provider call.",
  inputSchema: {
    order_id: z.string().uuid(),
    amount: z.number().int().positive().optional().describe("Cents. Omit for a full refund."),
    reason: z.string().trim().min(3).max(300),
    restock: z.boolean().optional(),
    dry_run: z.boolean().default(false),
    confirm: z.boolean().default(false),
    confirm_token: z.string().max(512).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  handler: async (input, ctx) => storeToolResult(await storeRefundOrder(ctx, input), "refund"),
});
