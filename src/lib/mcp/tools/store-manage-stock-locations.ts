import { defineTool } from "@lovable.dev/mcp-js";
import {
  stockLocationManageFields,
  stockLocationManageInputSchema,
  stockLocationManageResultSchema,
} from "@/lib/store/stock-location-contract";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { jsonResult, errorResult } from "./_admin";

export default defineTool({
  name: "store_manage_stock_locations",
  title: "Preview or confirm stock-location metadata",
  description:
    "Store staff only (admin, super_admin, store_manager). Preview creating an actual location, editing its name, deactivating it or reactivating it. Confirm only after owner approval, echoing the complete returned request and signed confirmation_token. Codes are immutable lowercase ASCII and remain reserved when inactive. No delete, stock allocation, quantity change, receiving or procurement is provided. Preview only reads. Confirm binds the verified actor, this fixed tool, target and exact snapshot/request; a generic confirm flag is insufficient. The immutable operation receipt describes the original change, including on replay, and is not proof of current metadata. After an unknown result, retry the identical request while its 15-minute token is valid. Expired-token receipt recovery is not supported; a fresh preview is a new decision, not reconciliation of the old outcome.",
  inputSchema: stockLocationManageFields,
  outputSchema: { result: stockLocationManageResultSchema },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const parsed = stockLocationManageInputSchema.safeParse(input);
    if (!parsed.success)
      return errorResult(
        "Supply the exact mode, location request and confirmation fields.",
        "invalid_input",
      );
    try {
      const { manageStockLocation, StockLocationError } =
        await import("@/lib/store/stock-location.server");
      try {
        return jsonResult(await manageStockLocation(guard.userId, parsed.data), "result");
      } catch (error) {
        if (error instanceof StockLocationError) return errorResult(error.message, error.code);
        throw error;
      }
    } catch {
      return errorResult(
        "The location operation result is unavailable. Retry the identical approval while its token is valid; expired-token receipt recovery is not available.",
        "backend_unavailable",
      );
    }
  },
});
