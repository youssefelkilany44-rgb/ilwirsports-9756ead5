import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { storeGetOrder, storeToolResult } from "@/lib/store-order-ops.server";

export default defineTool({
  name: "store_get_order",
  title: "Store: order detail",
  description:
    "Staff only. Full detail of one order: items with variant/SKU and product kind, payments (provider + reference), digital entitlements, refunds, the status timeline and the statuses it can move to next. Contact data masked; address reduced to city + postcode.",
  inputSchema: {
    order_id: z.string().uuid(),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => storeToolResult(await storeGetOrder(ctx, input), "order"),
});
