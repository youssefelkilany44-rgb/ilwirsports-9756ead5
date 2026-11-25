import { defineTool } from "@lovable.dev/mcp-js";
import { backgroundJobsInput, backgroundJobsResultObject } from "@/lib/store/background-jobs";
import { errorResult, guardError, jsonResult, requireAdmin } from "./_admin";

export default defineTool({
  name: "store_get_background_jobs",
  title: "Read paid-order message jobs",
  description:
    "Admin-only bounded read of the existing paid-delivery job ledger. " +
    "Explicit family=paid_delivery; other job families are not covered. Recorded states and observed lease expiry " +
    "do not verify worker execution or inbox delivery. No raw diagnostics, recipient, order or lease identifiers. " +
    "No dispatch, retry, schedule change or message send.",
  inputSchema: backgroundJobsInput.shape,
  outputSchema: backgroundJobsResultObject.shape,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    try {
      const { readStoreBackgroundJobs } = await import("@/lib/store/background-jobs.server");
      return jsonResult(await readStoreBackgroundJobs(guard.userId, input));
    } catch (error) {
      if (error instanceof Error && error.message === "BACKGROUND_JOBS_CURSOR_INVALID")
        return errorResult("Invalid job-history cursor.", "invalid_cursor");
      if (error instanceof Error && error.message === "Admin access required")
        return errorResult("Current admin access is required.", "forbidden");
      if (error instanceof Error && error.message === "BACKGROUND_JOBS_INVALID")
        return errorResult("Job records could not be verified.", "backend_contract_error");
      return errorResult("Job history is unavailable.", "backend_unavailable");
    }
  },
});
