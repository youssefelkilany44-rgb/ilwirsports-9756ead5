import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { storeListOrders, storeToolResult } from "@/lib/store-order-ops.server";
import { ORDER_STATUSES } from "@/lib/order-transitions";

export default defineTool({
  name: "store_list_orders",
  title: "Store: list orders",
  description:
    "Staff only (admin/super_admin/store_manager). Lists recent store orders, newest first: id, date, status, total, item count, fulfilment/tracking and payment provider + status. Filter by order status, payment status, a since date, or q (order-id prefix or guest email). Emails/phones are masked and addresses are reduced to city + postcode. Real rows only.",
  inputSchema: {
    status: z.enum(ORDER_STATUSES).optional(),
    payment_status: z.enum(["pending", "succeeded", "failed", "refunded", "pending_review"]).optional(),
    since: z.string().datetime({ offset: true }).optional(),
    q: z.string().trim().min(2).max(120).optional(),
    limit: z.number().int().min(1).max(50).default(20),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => storeToolResult(await storeListOrders(ctx, input), "orders"),
});
