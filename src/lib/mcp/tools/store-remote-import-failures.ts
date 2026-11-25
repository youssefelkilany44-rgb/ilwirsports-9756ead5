import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { safeStoreToolError } from "./_safe-store-error";
import { encodeAuditPageCursor, decodeAuditPageCursor, auditPageFilter } from "./_audit-page-cursor";

const IMPORT_TOOLS = [
  "import_product_url_as_draft", "store_import_marketplace_product",
  "store_create_product_from_json", "store_retry_import",
] as const;

const PUBLIC_ERROR_CODES = new Set([
  "unauthenticated", "forbidden", "role_check_failed", "rate_limited",
  "invalid_product", "invalid_input", "invalid_url", "invalid_json",
  "import_request_conflict", "draft_import_unconfirmed", "draft_variants_unconfirmed",
  "network_error", "provider_timeout", "timeout", "read_failed",
  "import_failed", "extraction_failed", "not_found", "duplicate_request",
  "stale_preview", "confirm_token_used", "confirm_token_expired",
]);

function safeCode(value: unknown): string {
  return typeof value === "string" && PUBLIC_ERROR_CODES.has(value)
    ? value : "unclassified_error";
}

export default defineTool({
  name: "store_remote_import_failures",
  title: "Show failed authenticated merchant import calls without exposing supplier data",
  description:
    "Merchant staff read-only. List bounded failures recorded by hosted MCP telemetry for four canonical import tools, newest first, with safe error codes and timestamps. By default shows ONLY the requesting actor; admins/super-admins can explicitly choose all_staff to inspect store-level failures, never raw payloads. This is NOT a comprehensive asynchronous provider-job queue; absence here does not prove every import succeeded.",
  inputSchema: {
    days: z.number().int().min(1).max(30).default(7),
    limit: z.number().int().min(1).max(50).default(20),
    scope: z.enum(["own", "all_staff"]).default("own"),
    // Opaque v1 (timestamp, UUID) page cursor; ISO-only legacy cursors are refused rather than silently skipping ties.
    before: z.string().min(12).max(256).optional(),
  },
  outputSchema: { import_failures: z.object({
    schema_version: z.literal("1.0"), source: z.literal("mcp_tool_calls"),
    scope: z.enum(["own","all_staff"]), failures: z.array(z.object({
      receipt_id: z.string(), tool: z.enum(IMPORT_TOOLS), failed_at: z.string(),
      error_code: z.string(), duration_ms: z.number().nullable(),
    })), returned: z.number().int().nonnegative(), has_more: z.boolean(),
    next_before: z.string().nullable(), provider_job_status: z.literal("not_covered"),
  }) },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ days, limit, scope, before }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    if (scope === "all_staff" && guard.role !== "admin" && guard.role !== "super_admin") {
      return errorResult("All-staff import telemetry requires an administrator role.", "forbidden");
    }
    const cursor = before ? decodeAuditPageCursor(before) : null;
    if (before && !cursor) return errorResult("Invalid audit pagination cursor.", "invalid_cursor");
    try {
      const floor = new Date(Date.now() - (days ?? 7) * 86_400_000).toISOString();
      let query = supabaseServiceRole().from("mcp_tool_calls")
        .select("id,tool,created_at,error_code,duration_ms")
        .in("tool", [...IMPORT_TOOLS])
        .eq("ok", false)
        .gte("created_at", floor)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit((limit ?? 20) + 1);
      if (scope !== "all_staff") query = query.eq("user_id", guard.userId);
      if (cursor) query = query.or(auditPageFilter(cursor));
      const { data, error } = await query;
      if (error) return safeStoreToolError("store_remote_import_failures", "read sanitized import failures", error, "read_failed");
      const rows = data ?? [];
      const page = rows.slice(0, limit ?? 20);
      return jsonResult({
        schema_version: "1.0",
        source: "mcp_tool_calls",
        scope,
        failures: page.map((row) => ({
          receipt_id: row.id, tool: row.tool,
          failed_at: row.created_at, error_code: safeCode(row.error_code),
          duration_ms: row.duration_ms,
        })),
        returned: page.length,
        has_more: rows.length > (limit ?? 20),
        next_before: rows.length > (limit ?? 20) && page.length ? encodeAuditPageCursor(page[page.length - 1]) : null,
        provider_job_status: "not_covered",
      }, "import_failures");
    } catch {
      return safeStoreToolError("store_remote_import_failures", "read sanitized import failures", {}, "read_failed");
    }
  },
});
