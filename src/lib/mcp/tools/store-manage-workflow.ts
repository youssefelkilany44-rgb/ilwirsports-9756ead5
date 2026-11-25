import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
  verifyConfirmToken,
  verifyConfirmTokenEnvelope,
} from "./_confirm-token";
import {
  workflowCommand,
  validateConfig,
  inspectStoredWorkflowCommandReceipt,
  validateWorkflowCommandReceipt,
  type WorkflowSavedReceipt,
} from "@/lib/omni-workflow-policy";
const TOOL = "store_manage_workflow";
export default defineTool({
  name: TOOL,
  title: "Store: manage persistent workflows (preview and confirm)",
  description:
    "Admin-only. Creates or edits a draft, activates or pauses an exact workflow version, queues an isolated dry-run test, cancels a queued run, retries a dead-lettered local run once, acknowledges an internal failure or changes the bounded execution budget. First preview the exact command; then repeat with its signed one-use token after owner approval. After a timeout repeat the identical command and token to read its saved receipt before any new write; an expired token can recover an existing receipt only. Keep the original request_id. Only allow-listed workflow actions are supported; no customer messages or financial changes. A saved command or queued test is not executed work; read store_list_workflow_runs for current execution.",
  inputSchema: { command: workflowCommand, confirm_token: z.string().max(512).optional() },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async ({ command: input, confirm_token }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const parsed = workflowCommand.safeParse(input);
    if (!parsed.success) return errorResult("Invalid workflow command.", "invalid_input");
    const command = parsed.data;
    if (command.op === "list")
      return errorResult("Use store_list_workflow_runs for reads.", "invalid_input");
    if ((command.op === "create" || command.op === "edit") && !validateConfig(command.body))
      return errorResult("Invalid workflow configuration.", "invalid_input");
    const sb = supabaseServiceRole();
    const target = command.request_id;
    const fingerprint = fingerprintConfirmState(command);
    if (!confirm_token) {
      try {
        return jsonResult({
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
        });
      } catch {
        return errorResult("Confirmation service unavailable.", "backend_unavailable");
      }
    }
    let envelope: ReturnType<typeof verifyConfirmTokenEnvelope>;
    try {
      envelope = verifyConfirmTokenEnvelope({
        token: confirm_token,
        actorId: guard.userId,
        tool: TOOL,
        target,
      });
    } catch {
      return errorResult("Confirmation service unavailable.", "confirm_token_unavailable");
    }
    if (!envelope.ok)
      return errorResult(
        "Confirmation rejected; use the original command and token.",
        envelope.code,
      );
    if (envelope.fingerprint !== fingerprint)
      return errorResult("Confirmation does not match the exact command.", "confirm_token_stale");

    const receiptError = (code: "workflow_receipt_unavailable" | "idempotency_conflict") =>
      errorResult(
        code === "idempotency_conflict"
          ? "The recorded result does not match this command. Reconcile using the original command and request_id."
          : "Workflow receipt unavailable. Keep this command, request_id and token for recovery; do not create a replacement request.",
        code,
      );
    const saved = (receipt: WorkflowSavedReceipt, mode: "confirmed" | "reconciled") =>
      jsonResult(
        {
          request_id: command.request_id,
          operation: command.op,
          mode,
          receipt,
          note:
            mode === "reconciled"
              ? "Recovered the original saved command receipt without another write. This is its historical result; read workflow history for current execution."
              : "Saved command receipt; read workflow history for current execution.",
        },
        "workflow_command",
      );
    const readReceipt = async () => {
      try {
        const { data, error } = await sb.rpc("omni_workflow_control", {
          p_actor: guard.userId,
          p_op: "receipt",
          p_body: { request_id: command.request_id },
        });
        if (error) return { state: "invalid", code: "workflow_receipt_unavailable" } as const;
        return inspectStoredWorkflowCommandReceipt(command, data);
      } catch {
        return { state: "invalid", code: "workflow_receipt_unavailable" } as const;
      }
    };
    const prior = await readReceipt();
    if (prior.state === "invalid") return receiptError(prior.code);
    if (prior.state === "recorded") return saved(prior.receipt, "reconciled");
    // Signature verification permits an expired capability only for the read
    // above. Every new write must still pass the normal live-token redemption.
    if (envelope.expired)
      return errorResult(
        "Confirmation expired and no command receipt is recorded. No write was attempted.",
        "confirm_token_expired",
      );
    let redeemed: Awaited<ReturnType<typeof redeemConfirmTokens>>;
    try {
      redeemed = await redeemConfirmTokens(sb, {
        actorId: guard.userId,
        tool: TOOL,
        entries: [{ token: confirm_token, target, fingerprint }],
      });
    } catch {
      redeemed = { ok: false, code: "confirm_token_unavailable" };
    }
    if (!redeemed.ok) {
      if (redeemed.code !== "confirm_token_used" && redeemed.code !== "confirm_token_unavailable")
        return errorResult(
          "Confirmation rejected; no workflow write was attempted.",
          redeemed.code,
        );
      // The other caller may have committed between the first read and nonce
      // redemption. One bounded lookup recovers it; no retry/write is issued.
      const raced = await readReceipt();
      if (raced.state === "invalid") return receiptError(raced.code);
      if (raced.state === "recorded") return saved(raced.receipt, "reconciled");
      return errorResult(
        "Workflow outcome is not recorded yet. Repeat this exact command and token to recover it; do not create a replacement request.",
        "workflow_outcome_unknown",
      );
    }

    // Nonce persistence is another awaited boundary. A token that expired
    // during that write may not initiate the workflow mutation afterwards.
    try {
      const live = verifyConfirmToken({
        token: confirm_token,
        actorId: guard.userId,
        tool: TOOL,
        target,
        fingerprint,
      });
      if (!live.ok)
        return errorResult(
          "Confirmation is no longer valid; no workflow write was attempted.",
          live.code,
        );
    } catch {
      return errorResult(
        "Confirmation service unavailable before workflow write.",
        "confirm_token_unavailable",
      );
    }

    let reason: string | undefined;
    try {
      const { data, error } = await sb.rpc("omni_workflow_control", {
        p_actor: guard.userId,
        p_op: command.op,
        p_body: { ...command.body, request_id: command.request_id },
      });
      if (!error) {
        const checked = validateWorkflowCommandReceipt(command, data);
        if (checked.ok) return saved(checked.receipt, "confirmed");
      }
      reason = [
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
    } catch {
      // A transport failure does not establish that the transaction failed.
    }
    const after = await readReceipt();
    if (after.state === "invalid") return receiptError(after.code);
    if (after.state === "recorded") return saved(after.receipt, "reconciled");
    return errorResult(
      reason ??
        "Workflow outcome is not recorded yet. Repeat this exact command and token to recover it; do not create a replacement request.",
      reason ?? "workflow_outcome_unknown",
    );
  },
});
