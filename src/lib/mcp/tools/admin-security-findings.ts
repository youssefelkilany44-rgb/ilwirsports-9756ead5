import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import {
  listSecurityFindings,
  updateSecurityFinding,
} from "@/lib/admin-security-findings.functions";
import {
  errorResult,
  guardError,
  jsonResult,
  requireAdmin,
  supabaseServiceRole,
} from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import {
  fingerprintPublishState,
  issuePublishConfirmToken,
  verifyPublishConfirmToken,
} from "./_store-publish-confirm";

const FindingStatusEnum = z.enum([
  "open",
  "fixed_in_app",
  "requires_supabase_config",
  "ignored",
]);
type FindingStatus = z.infer<typeof FindingStatusEnum>;

export default defineTool({
  name: "admin_security_findings",
  title: "ILWIR Admin: security findings (list & preview/confirm update)",
  description:
    "Admin-only tool wrapping admin-security-findings.functions.ts. 'list' returns tracked security findings; 'update' uses a two-step preview -> confirm_token handshake to update finding status/notes and writes an audit entry.",
  inputSchema: {
    action: z
      .enum(["list", "update"])
      .describe("Whether to 'list' security findings or 'update' one."),
    reason: z
      .string()
      .trim()
      .min(8)
      .max(500)
      .describe("Mandatory audit reason (8-500 chars) recorded in MCP telemetry and store_audit_log."),
    id: z
      .string()
      .uuid()
      .optional()
      .describe("Target finding UUID when action='update'."),
    finding_id: z
      .string()
      .uuid()
      .optional()
      .describe("Alias for id (target finding UUID)."),
    status: FindingStatusEnum.optional().describe(
      "Finding status (filter on 'list', or target status on 'update').",
    ),
    severity: z
      .enum(["error", "warn", "info"])
      .optional()
      .describe("Optional severity filter when action='list'."),
    notes: z
      .string()
      .max(1000)
      .nullable()
      .optional()
      .describe("Updated remediation notes when action='update'."),
    confirm_token: z
      .string()
      .max(512)
      .optional()
      .describe("Confirmation token returned by a prior preview call for the exact same update."),
    trace_id: z.string().max(120).optional(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);

    if (input.action === "list") {
      try {
        const res = await listSecurityFindings();
        let findings = Array.isArray(res?.findings) ? res.findings : [];
        if (input.status) {
          findings = findings.filter((f) => f.status === input.status);
        }
        if (input.severity) {
          findings = findings.filter((f) => f.severity === input.severity);
        }
        return jsonResult({
          ok: true,
          action: "list",
          findings,
          count: findings.length,
        });
      } catch (err: any) {
        return errorResult(
          err?.message || "Could not load security findings.",
          "security_findings_read_failed",
        );
      }
    }

    const findingId = input.id ?? input.finding_id;
    if (!findingId) {
      return errorResult(
        "update requires 'id' (or 'finding_id').",
        "invalid_input",
      );
    }

    if (input.status === undefined && input.notes === undefined) {
      return errorResult(
        "update requires at least one of 'status' or 'notes'.",
        "invalid_input",
      );
    }

    const targetId = `security_finding:${findingId}`;
    const previewPayload = {
      action: "update" as const,
      id: findingId,
      status: (input.status ?? null) as FindingStatus | null,
      notes: input.notes ?? null,
      reason: input.reason,
    };
    const fingerprint = fingerprintPublishState(previewPayload);

    if (!input.confirm_token) {
      const confirm_token = issuePublishConfirmToken({
        productId: targetId,
        fingerprint,
      });
      return jsonResult({
        mode: "preview",
        requires_confirmation: true,
        action: "update",
        id: findingId,
        reason: input.reason,
        preview: previewPayload,
        confirm_token,
        next_action:
          "Re-call admin_security_findings with the exact same parameters and confirm_token to apply the finding update.",
      });
    }

    const verified = verifyPublishConfirmToken({
      token: input.confirm_token,
      productId: targetId,
      fingerprint,
    });
    if (!verified.ok) {
      return errorResult(
        `Security finding update refused (${verified.code}). Request a fresh preview before confirming.`,
        verified.code,
      );
    }

    try {
      const result = await updateSecurityFinding({
        data: {
          id: findingId,
          status: input.status,
          notes: input.notes,
        },
      });

      const sb = supabaseServiceRole();
      await logAdminMutation(sb, guard.userId, "security_findings.update", {
        tool: "admin_security_findings",
        table: "admin_security_findings",
        traceId: input.trace_id ?? null,
        rowCount: 1,
        patch: previewPayload,
        extra: {
          reason: input.reason,
          finding_id: findingId,
        },
      });

      return jsonResult({
        ok: true,
        mode: "confirmed",
        action: "update",
        id: findingId,
        reason: input.reason,
        result,
      });
    } catch (err: any) {
      return errorResult(
        err?.message || "Security finding update failed.",
        "security_findings_update_failed",
      );
    }
  },
});
