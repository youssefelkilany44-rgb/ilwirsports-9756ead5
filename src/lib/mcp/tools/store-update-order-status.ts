import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { storeUpdateOrderStatus, storeToolResult } from "@/lib/store-order-ops.server";
import { ORDER_STATUSES } from "@/lib/order-transitions";

export default defineTool({
  name: "store_update_order_status",
  title: "Store: move an order along (pack, ship, deliver, cancel)",
  description:
    "Staff only. Moves an order through fulfilment using the store's own state machine (e.g. paid → packed → shipped with tracking → delivered, or cancel before shipping). Illegal moves are refused with the reason; 'paid' can't be set by hand and 'refunded' goes through store_refund_order. The customer is notified like in the admin. Preview shows current → next; apply with confirm=true.",
  inputSchema: {
    order_id: z.string().uuid(),
    status: z.enum(ORDER_STATUSES),
    tracking_number: z.string().trim().max(120).optional(),
    carrier: z.string().trim().max(60).optional(),
    tracking_url: z.string().trim().url().max(500).optional(),
    notes: z.string().trim().max(1000).optional(),
    dry_run: z.boolean().default(false),
    confirm: z.boolean().default(false),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  handler: async (input, ctx) => storeToolResult(await storeUpdateOrderStatus(ctx, input), "order_status"),
});
