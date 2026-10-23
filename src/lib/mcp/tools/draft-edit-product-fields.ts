/**
 * Phase 2 draft-write tool. Proposes a field-level patch to a product WITHOUT
 * touching the live row. Stored as a snapshot in product_ai_drafts with
 * kind="field_patch" so Phase 3 (resolve/publish) can apply it after confirm.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { logAdminMutation } from "./_admin-audit";
import { classifyToolError } from "../_telemetry";

function safeDatabaseError(operation: string, error: unknown, failureCode?: string) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask an admin to check this operation.";
  const code = failureCode !== undefined && !postgresCode && mapped.code === "uncaught" ? failureCode : mapped.code;
  return errorResult(`draft_edit_product_fields: ${mapped.message} — ${hint}`, code);
}

export const ALLOWED_PATCH_FIELDS = [
  "title",
  "subtitle",
  "description",
  "price_cents",
  "currency",
  "status",
  "is_active",
  "slug",
  "metadata",
  "faq",
] as const;

const ALLOWED_FIELDS = ALLOWED_PATCH_FIELDS;

export default defineTool({
  name: "draft_edit_product_fields",
  title: "Draft: edit product fields",
  description:
    "Staff/Admin. Propose a field-level patch to a product. Nothing is written to the products table — the patch is saved as a draft snapshot for later review/publish. Supports dry_run.",
  inputSchema: {
    product_id: z.string().uuid(),
    patch: z
      .record(z.enum(ALLOWED_FIELDS), z.any())
      .refine((p) => Object.keys(p).length > 0, "patch must not be empty"),
    note: z.string().max(300).optional(),
    dry_run: z.boolean().default(false),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async ({ product_id, patch, note, dry_run, trace_id }, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);
    const sb = supabaseServiceRole();
    const { data: existing, error: readErr } = await sb
      .from("products")
      .select("id, title")
      .eq("id", product_id)
      .maybeSingle();
    if (readErr) return safeDatabaseError("read the product", readErr, "read_failed");
    if (!existing) return errorResult("Product not found", "not_found");
    if (dry_run) {
      return jsonResult(
        { dry_run: true, product_id, would_patch: patch, trace_id: trace_id ?? null },
        "draft",
      );
    }
    const snapshot = { kind: "field_patch", patch, note: note ?? null, trace_id: trace_id ?? null };
    const { data, error } = await sb
      .from("product_ai_drafts")
      .insert({ product_id, snapshot, note: note ?? null, created_by: g.userId })
      .select("id, created_at")
      .single();
    if (error) return safeDatabaseError("save the product draft", error, "draft_write_failed");

    // Wire audit logging (T022 / US5)
    try {
      await logAdminMutation(sb, g.userId, "draft_edit_fields", {
        tool: "draft_edit_product_fields",
        table: "products",
        traceId: trace_id ?? null,
        patch,
        rowCount: 1,
        extra: { draft_id: data.id, product_id },
      });
    } catch (auditErr: unknown) {
      return safeDatabaseError("write the product draft audit", auditErr, "audit_failed");
    }

    return jsonResult(
      { draft_id: data.id, created_at: data.created_at, product_id, patch },
      "draft",
    );
  },
});

