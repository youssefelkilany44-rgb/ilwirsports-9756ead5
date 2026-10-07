import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { storeSalesReport, storeToolResult } from "@/lib/store-order-ops.server";

export default defineTool({
  name: "store_sales_report",
  title: "Store: sales report",
  description:
    "Staff only. Sales from PAID orders only (paid/packed/shipped/delivered; free claims and refunds excluded) between from and to (default last 30 days), grouped by day (Malaysia time) or by product, per currency. Says 'No paid orders in range.' when there are none — never estimates.",
  inputSchema: {
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
    group_by: z.enum(["day", "product"]).default("day"),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => storeToolResult(await storeSalesReport(ctx, input), "sales_report"),
});
