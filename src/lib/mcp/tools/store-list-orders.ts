import { defineTool } from "@lovable.dev/mcp-js";
import { storeListOrders, storeToolResult } from "@/lib/store-order-ops.server";
import { orderListInputSchema, orderListSchema } from "../order-read-contracts.server";
import { errorResult } from "./_admin";

export default defineTool({
  name: "store_list_orders",
  title: "Store: list orders",
  description:
    "Staff only (admin/super_admin/store_manager). Shared admin order classification and filters, default product orders; explicit free-claim/competition/league/membership/review categories and live/sandbox/free/unknown environments. Newest first with a unique tie-breaker. Separate line_count and quantity_count; legacy item_count means quantity. Masked contact and reduced address. Use next_before with unchanged filters; expired, changed-query, changed-permission or changed-dataset continuations are refused. Latest recorded payment is not verified capture. Incomplete reads return an error, not zero.",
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
