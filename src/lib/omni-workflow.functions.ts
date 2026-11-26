import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  workflowCommand,
  validateConfig,
  workflowInventorySchema,
  workflowMutationReceiptSchema,
  type WorkflowCommand,
} from "@/lib/omni-workflow-policy";
export const controlOmniWorkflow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: WorkflowCommand) => workflowCommand.parse(input))
  .handler(async ({ data, context }) => {
    const { assertAdmin } = await import("@/lib/staff-guard.server");
    await assertAdmin((context as { userId: string }).userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if ((data.op === "create" || data.op === "edit") && !validateConfig(data.body))
      throw new Error("Invalid workflow configuration.");
    const { data: result, error } = await supabaseAdmin.rpc(
      "omni_workflow_control" as never,
      {
        p_actor: (context as { userId: string }).userId,
        p_op: data.op,
        p_body:
          data.op === "list" ? (data.body ?? {}) : { ...data.body, request_id: data.request_id },
      } as never,
    );
    if (error) {
      const safe = [
        "conflict",
        "invalid_config",
        "pause_before_edit",
        "product_required",
        "test_budget",
        "workflow_limit",
        "idempotency_conflict",
        "request_id_required",
        "busy",
        "retry_not_eligible",
        "workflow_changed",
        "invalid_input",
      ].find((code) => error.message === code);
      throw new Error(safe ?? "Workflow service unavailable.");
    }
    if (result === null) throw new Error("Workflow receipt unavailable.");
    return (
      data.op === "list"
        ? {
            ...workflowInventorySchema.parse(result),
            runtime_enabled:
              process.env.ILWIR_OMNI_WORKFLOWS_ENABLED === "1" &&
              process.env.ILWIR_AGENT_DRY_RUN !== "1",
          }
        : workflowMutationReceiptSchema.parse(result)
    ) as import("@/integrations/supabase/types").Json;
  });
