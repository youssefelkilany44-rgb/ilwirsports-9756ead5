import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { importStatusFor } from "@/lib/mcp/import-status.server";
import { importReadSchema, projectImportRead } from "@/lib/mcp/import-read-contract.server";

export default defineTool({
  name: "store_get_import_status",
  title: "Check the status of a product import",
  description:
    "Admin-only, read-only. Reads a persisted product-row observation for a request ID, redacted extraction summary and historical blockers. Does not verify original request identity or current publication readiness.",
  inputSchema: { request_id: z.string().uuid() },
  outputSchema:importReadSchema.shape,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ request_id }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    let result:Awaited<ReturnType<typeof importStatusFor>>;
    try{result = await importStatusFor(supabaseServiceRole(), request_id);}
    catch{return errorResult("Could not read import status.","read_failed");}
    if (!result.ok) {
      return errorResult(
        "store_get_import_status: Could not read the import status. — Retry once; if it repeats, ask an admin to check database access.",
        result.error.code,
      );
    }
    try {
      if(result.value.found && result.value.draft_id?.toLowerCase()!==request_id.toLowerCase())
        return errorResult("Could not verify the import row identity.","backend_contract_error");
      return jsonResult(projectImportRead(result.value));
    } catch {
      return errorResult("Could not validate import status.","backend_contract_error");
    }
  },
});
