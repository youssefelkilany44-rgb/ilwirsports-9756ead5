import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { storeRefundOrder, storeToolResult } from "@/lib/store-order-ops.server";

export default defineTool({
  name: "store_refund_order",
  title: "Store: refund an order",
  description:
    "Admin or store manager only. HitPay refunds are NOT issued from here: refunds are issued in the HitPay dashboard, so for a HitPay-paid order this tool refuses with dashboard_only and moves no money. After the refund is issued in the dashboard, the admin records it with 'Mark as refunded' on the order page. Orders paid by manual DuitNow keep the preview/confirm flow: call once without confirm to read back the amount and receive a refund_token, then confirm with that exact token after the owner agrees. Status is reported exactly; 'UNVERIFIED' or 'processing' means NOT confirmed.",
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
