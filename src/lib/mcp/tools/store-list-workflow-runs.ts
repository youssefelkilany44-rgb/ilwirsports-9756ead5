import { workflowHistoryFilter, workflowReadResultSchema } from "@/lib/omni-workflow-policy";
import { z } from "zod";
import { defineTool } from "@lovable.dev/mcp-js";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
export default defineTool({
  name: "store_list_workflow_runs",
  title: "Store: inspect workflows and actual run receipts",
  description:
    "Admin-only read of persistent workflow configurations, cursor-paginated and filterable history, step receipts, budgets and unacknowledged dead letters. Supply request_id to inspect your exact previously recorded command receipt after a timeout. Does not execute or activate workflows.",
  inputSchema: {
    request_id: z.string().uuid().optional(),
    filter: workflowHistoryFilter.optional(),
  },
  outputSchema: { workflow_inventory: workflowReadResultSchema },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ request_id, filter }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const sb = supabaseServiceRole();
    const { data, error } = await sb.rpc("omni_workflow_control", {
      p_actor: guard.userId,
      p_op: request_id ? "receipt" : "list",
      p_body: request_id ? { request_id } : (filter ?? {}),
    });
    if (error || !data) return errorResult("Workflow ledger unavailable.", "backend_unavailable");
    const parsed = workflowReadResultSchema.safeParse(data);
    if (!parsed.success) return errorResult("Workflow receipt invalid.", "backend_unavailable");
    return jsonResult(parsed.data, "workflow_inventory");
  },
});
