import { z } from "zod";
import { defineTool } from "@lovable.dev/mcp-js";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
export default defineTool({
  name: "store_list_workflow_runs",
  title: "Store: inspect workflows and actual run receipts",
  description:
    "Admin-only read of persistent workflow configurations, bounded recent run history, step receipts and dead-letter count. Supply request_id to inspect your exact previously recorded command receipt after a timeout. Does not execute or activate workflows.",
  inputSchema: { request_id: z.string().uuid().optional() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ request_id }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const sb = supabaseServiceRole();
    const { data, error } = await sb.rpc("omni_workflow_control", {
      p_actor: guard.userId,
      p_op: request_id ? "receipt" : "list",
      p_body: request_id ? { request_id } : {},
    });
    if (error || !data) return errorResult("Workflow ledger unavailable.", "backend_unavailable");
    return jsonResult(data, "workflow_inventory");
  },
});
