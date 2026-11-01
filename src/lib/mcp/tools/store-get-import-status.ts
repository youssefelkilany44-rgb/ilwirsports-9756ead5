import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { importStatusFor } from "@/lib/mcp/import-status.server";

export default defineTool({
  name: "store_get_import_status",
  title: "Check the status of a product import",
  description:
    "Admin-only, read-only. Reports whether an import request produced a private draft, and what still blocks publishing.",
  inputSchema: { request_id: z.string().uuid() },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ request_id }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const result = await importStatusFor(supabaseServiceRole(), request_id);
    if (!result.ok) {
      return errorResult(
        "store_get_import_status: Could not read the import status. — Retry once; if it repeats, ask an admin to check database access.",
        result.error.code,
      );
    }
    return jsonResult(result.value);
  },
});
