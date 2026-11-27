import { defineTool } from "@lovable.dev/mcp-js";
import { storeListOrders, storeToolResult } from "@/lib/store-order-ops.server";
import { orderListInputSchema, orderListSchema } from "../order-read-contracts.server";
import { errorResult } from "./_admin";

export default defineTool({
  name: "store_list_orders",
  title: "Store: list orders",
  description:
    "Staff only (admin/super_admin/store_manager). Shared Admin legacy domain and exact persisted free-claim/review classification; additional read-only MCP family facets include membership, Flex League and Team League. paid_product means positive product order value, not capture. Default store_product retains legacy product domain including reconciliation rows. Filter recorded live/sandbox/free/unknown modes; noncanonical mode is unknown. Stable bounded full read with signed continuation, unchanged filters, rechecked dataset and current authorization. Incomplete reads are errors, never zero. Contact masked; quantity_count and line_count separate; latest recorded payment is not verified capture.",
  inputSchema: orderListInputSchema.shape,
  outputSchema: { orders: orderListSchema },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    try {
      const result = await storeListOrders(ctx, input);
      if (!result.ok) return storeToolResult(result, "orders");
      const checked = orderListSchema.safeParse(result.data);
      if (!checked.success)
        return errorResult(
          "Order evidence could not be validated. Narrow filters and retry.",
          "read_incomplete",
        );
      return storeToolResult({ ok: true, data: checked.data }, "orders");
    } catch {
      return errorResult("Could not verify the order list.", "read_failed");
    }
  },
});
