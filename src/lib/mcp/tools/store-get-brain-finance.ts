import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult } from "./_admin";
import { readStoreBrainFinance } from "@/lib/store-brain-finance.server";
export default defineTool({
  name: "store_get_brain_finance",
  title: "Store Brain: reconciled weekly finance and account repeat buyers",
  description:
    "Admin only; actual orders, captures and confirmed refunds grouped by currency and Malaysia calendar week. Cohort basis is order creation date as of read, not cash-flow period or merchandise net sales. Account retention is current non-fully-refunded registered buyers also buying in comparable prior week. Unknown amounts stay null; no profit estimate without reliable historical costs.",
  inputSchema: { weeks_ago: z.number().int().min(0).max(3).default(0) },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ weeks_ago }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const report = await readStoreBrainFinance(weeks_ago);
    if (report.state === "unavailable")
      return errorResult(report.reason ?? "Finance report unavailable", "analytics_read_failed");
    return jsonResult(report, "brain_finance");
  },
});
