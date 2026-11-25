import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { storeSalesReport, storeToolResult } from "@/lib/store-order-ops.server";
import { salesReportSchema } from "../order-read-contracts.server";
import { errorResult } from "./_admin";

export default defineTool({
  name: "store_sales_report",
  title: "Store: sales report",
  description:
    "Staff only. Atomic live merchandise capture ledger, net of confirmed full/partial refunds, grouped by MYT order creation day or pre-discount product line value. Separate currencies; free, sandbox and unverified money excluded. This is not bank settlement. Half-open date range; incomplete evidence returns an error without totals.",
  inputSchema: {
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
    group_by: z.enum(["day", "product"]).default("day"),
  },
  outputSchema: { sales_report: salesReportSchema },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    try {
      const result = await storeSalesReport(ctx, input);
      if (!result.ok) return storeToolResult(result, "sales_report");
      const checked = salesReportSchema.safeParse(result.data);
      if (!checked.success)
        return errorResult(
          "Sales report evidence could not be validated. Narrow the range or inspect reconciliation.",
          "report_incomplete",
        );
      return storeToolResult({ ok: true, data: checked.data }, "sales_report");
    } catch {
      return errorResult("Could not verify the sales report.", "read_failed");
    }
  },
});
