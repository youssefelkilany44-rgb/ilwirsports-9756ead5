import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  stockLocationListInputSchema,
  stockLocationManageInputSchema,
  type StockLocationManageFunctionResult,
  type StockLocationRefusal,
} from "./stock-location-contract";

export const listStockLocations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => stockLocationListInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { listStockLocations: readDirectory } = await import("./stock-location.server");
    return readDirectory(context.userId, data);
  });

export const manageStockLocations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const parsed = stockLocationManageInputSchema.safeParse(input);
    return parsed.success
      ? { valid: true as const, input: parsed.data }
      : { valid: false as const };
  })
  .handler(async ({ data, context }): Promise<StockLocationManageFunctionResult> => {
    if (!data.valid) {
      return {
        mode: "refused",
        attempt_outcome: "not_applied",
        error: {
          code: "invalid_input",
          message: "Supply the exact mode, location request and confirmation fields.",
        },
      };
    }
    try {
      const { manageStockLocation, StockLocationError } = await import("./stock-location.server");
      try {
        return await manageStockLocation(context.userId, data.input);
      } catch (error) {
        if (error instanceof StockLocationError && error.attemptOutcome === "not_applied") {
          const refusal: StockLocationRefusal = {
            mode: "refused",
            attempt_outcome: "not_applied",
            error: { code: error.code, message: error.message },
          };
          return refusal;
        }
        throw error;
      }
    } catch {
      throw new Error(
        "The location operation outcome could not be verified. Retry the identical approval while its token is valid. A later refusal does not resolve an earlier unknown outcome; expired-token receipt recovery is not available.",
      );
    }
  });
