import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";
import {
  workflowCommand,
  validateConfig,
  workflowManageResultSchema,
  workflowMutationReceiptSchema,
} from "@/lib/omni-workflow-policy";
const TOOL = "store_manage_workflow";
export default defineTool({
  name: TOOL,
  title: "Store: manage persistent workflows (preview and confirm)",
  description:
    "Admin-only. Creates or edits a draft, activates or pauses an exact workflow version, queues an isolated dry-run test, cancels a queued run, retries a dead-lettered local run once, acknowledges an internal failure or changes the bounded execution budget. First preview the exact command; then repeat with its signed one-use token after owner approval. Only allow-listed workflow actions are supported; no customer messages or financial changes. A queued test is not an executed test. Read store_list_workflow_runs after any timeout.",
  inputSchema: { command: workflowCommand, confirm_token: z.string().max(512).optional() },
  outputSchema: { workflow_command: workflowManageResultSchema },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async ({ command, confirm_token }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    if (command.op === "list")
      return errorResult("Use store_list_workflow_runs for reads.", "invalid_input");
    if ((command.op === "create" || command.op === "edit") && !validateConfig(command.body))
      return errorResult("Invalid workflow configuration.", "invalid_input");
    const sb = supabaseServiceRole();
    const target = command.request_id;
    const fingerprint = fingerprintConfirmState(command);
    if (!confirm_token) {
      try {
        return jsonResult(
          {
            mode: "preview",
            command,
            confirm_token: issueConfirmToken({
              actorId: guard.userId,
              tool: TOOL,
              target,
              fingerprint,
            }),
            expires_in_seconds: 900,
            note: "No changes made. Approve the exact command; version conflicts are rejected. Tests run only when the hosted worker executes.",
          },
          "workflow_command",
        );
      } catch {
        return errorResult("Confirmation service unavailable.", "backend_unavailable");
      }
    }
    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL,
      entries: [{ token: confirm_token, target, fingerprint }],
    });
    if (!redeemed.ok)
      return errorResult(
        "Confirmation rejected; inspect workflow receipts before retry.",
        redeemed.code,
      );
    const { data, error } = await sb.rpc("omni_workflow_control", {
      p_actor: guard.userId,
      p_op: command.op,
      p_body: { ...command.body, request_id: command.request_id },
    });
    if (error || !data) {
      const reason = [
        "conflict",
        "idempotency_conflict",
        "invalid_config",
        "pause_before_edit",
        "product_required",
        "test_budget",
        "workflow_limit",
        "busy",
        "retry_not_eligible",
        "workflow_changed",
        "invalid_input",
      ].find((code) => error?.message === code);
      return errorResult(
        reason ?? "Workflow outcome unavailable; inspect receipts before retry.",
        reason ?? "backend_unavailable",
      );
    }
    const parsed = workflowMutationReceiptSchema.safeParse(data);
    if (!parsed.success)
      return errorResult(
        "Workflow receipt invalid; inspect saved state before retry.",
        "backend_unavailable",
      );
    return jsonResult(
      {
        request_id: command.request_id,
        receipt: parsed.data,
        note: "Saved command receipt; see run history for execution.",
      },
      "workflow_command",
    );
  },
});
