import { defineTool } from "@lovable.dev/mcp-js";
import {
  stockLocationListInputSchema,
  stockLocationListResultSchema,
} from "@/lib/store/stock-location-contract";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { jsonResult, errorResult } from "./_admin";

export default defineTool({
  name: "store_list_locations",
  title: "List the stock-location directory",
  description:
    "Store staff only (admin, super_admin, store_manager). Read existing location identities, names and active status. Defaults to active locations; include_inactive also returns inactive locations. UUID keyset pages contain current metadata, not a frozen multi-page snapshot or chronological order. A verified empty page means the selected directory page is empty; read failure is unavailable. Coverage is location_directory_only: there are no allocated stock quantities, incoming purchase orders or implied warehouses. This read does not prove whether an earlier uncertain operation committed.",
  inputSchema: stockLocationListInputSchema.shape,
  outputSchema: { result: stockLocationListResultSchema },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const parsed = stockLocationListInputSchema.safeParse(input);
    if (!parsed.success)
      return errorResult("Supply canonical directory filters, cursor and limit.", "invalid_input");
    try {
      const { listStockLocations, StockLocationError } =
        await import("@/lib/store/stock-location.server");
      try {
        return jsonResult(await listStockLocations(guard.userId, parsed.data), "result");
      } catch (error) {
        if (error instanceof StockLocationError) return errorResult(error.message, error.code);
        throw error;
      }
    } catch {
      return errorResult(
        "The location directory is unavailable. Try the read again.",
        "backend_unavailable",
      );
    }
  },
});
