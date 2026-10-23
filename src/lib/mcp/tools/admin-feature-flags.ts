import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import {
  setFeatureFlags,
  type FeatureFlagWrite,
} from "@/lib/feature-flags.functions";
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

const FlagRowSchema = z.object({
  key: z.string().trim().min(1).max(64),
  enabled: z.boolean().optional(),
  status: z.enum(["coming_soon", "maintenance"]).optional(),
  title: z.string().max(160).nullable().optional(),
  message: z.string().max(500).nullable().optional(),
});

export default defineTool({
  name: "admin_feature_flags",
  title: "ILWIR Admin: feature flags (list & preview/confirm set)",
  description:
    "Admin-only feature flag tool. 'list' reads current feature_flags rows; 'set' uses a two-step preview -> confirm_token handshake, delegates writes to setFeatureFlags in feature-flags.functions.ts, and records an audit entry.",
  inputSchema: {
    action: z
      .enum(["list", "set"])
      .describe("Whether to 'list' current feature flags or 'set' one or more flags."),
    reason: z
      .string()
      .trim()
      .min(8)
      .max(500)
      .describe("Audit reason (8-500 chars) recorded in MCP telemetry and store_audit_log."),
    key: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .optional()
      .describe("Single feature flag key when setting one flag."),
    enabled: z.boolean().optional(),
    status: z.enum(["coming_soon", "maintenance"]).optional(),
    title: z.string().max(160).nullable().optional(),
    message: z.string().max(500).nullable().optional(),
    flags: z
      .array(FlagRowSchema)
      .min(1)
      .max(50)
      .optional()
      .describe("Batch of feature flag writes (1-50 items) when setting multiple flags."),
    confirm_token: z
      .string()
      .max(512)
      .optional()
      .describe("Confirmation token returned by a prior preview call for the exact same flag update."),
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
        const sb = supabaseServiceRole();
        const { data, error } = await sb
          .from("feature_flags")
          .select("key, enabled, status, title, message, updated_at, updated_by")
          .order("key", { ascending: true });
        if (error) {
          return errorResult(
            "Could not load feature flags.",
            "feature_flags_read_failed",
          );
        }
        return jsonResult({
          ok: true,
          action: "list",
          flags: data ?? [],
          count: (data ?? []).length,
        });
      } catch (err: any) {
        return errorResult(
          err?.message || "Could not load feature flags.",
          "feature_flags_read_failed",
        );
      }
    }

    const flags: FeatureFlagWrite[] =
      input.flags && input.flags.length > 0
        ? input.flags
        : input.key
          ? [
              {
                key: input.key,
                ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
                ...(input.status !== undefined ? { status: input.status } : {}),
                ...(input.title !== undefined ? { title: input.title } : {}),
                ...(input.message !== undefined ? { message: input.message } : {}),
              },
            ]
          : [];

    if (flags.length === 0) {
      return errorResult(
        "set requires either 'key' or a non-empty 'flags' array.",
        "invalid_input",
      );
    }

    const targetId = `feature_flags:${flags.map((f) => f.key).sort().join(",")}`;
    const previewPayload = {
      action: "set" as const,
      flags,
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
        action: "set",
        target_id: targetId,
        reason: input.reason,
        preview: previewPayload,
        confirm_token,
        next_action:
          "Re-call admin_feature_flags with the exact same parameters and confirm_token to apply the feature flag changes.",
      });
    }

    const verified = verifyPublishConfirmToken({
      token: input.confirm_token,
      productId: targetId,
      fingerprint,
    });
    if (!verified.ok) {
      return errorResult(
        `Feature flag update refused (${verified.code}). Request a fresh preview before confirming.`,
        verified.code,
      );
    }

    try {
      const result = await setFeatureFlags({
        data: { flags },
      });

      const sb = supabaseServiceRole();
      await logAdminMutation(sb, guard.userId, "feature_flags.set", {
        tool: "admin_feature_flags",
        table: "feature_flags",
        traceId: input.trace_id ?? null,
        rowCount: flags.length,
        patch: { flags },
        extra: {
          reason: input.reason,
          keys: flags.map((f) => f.key),
        },
      });

      return jsonResult({
        ok: true,
        mode: "confirmed",
        action: "set",
        flags,
        reason: input.reason,
        result,
      });
    } catch (err: any) {
      return errorResult(
        err?.message || "Feature flag update failed.",
        "feature_flags_write_failed",
      );
    }
  },
});
