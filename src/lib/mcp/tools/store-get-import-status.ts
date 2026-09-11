import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { importStatusFor } from "./_import-status";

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
    return jsonResult(await importStatusFor(supabaseServiceRole(), request_id));
  },
});
