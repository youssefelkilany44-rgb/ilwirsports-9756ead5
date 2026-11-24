/**
 * Phase 2 draft-write tool. Proposes an edit to a store_homepage_sections row.
 * No live rows change — the patch is recorded in store_audit_log as a draft.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { classifyToolError } from "../_telemetry";
import { HomepagePatchSchema, validateHomepagePatch } from "@/lib/store/homepage-theme";

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask an admin to check this operation.";
  return errorResult(`draft_edit_store_section: ${mapped.message} — ${hint}`, mapped.code);
}

export default defineTool({
  name: "draft_edit_store_section",
  title: "Draft: edit store homepage section",
  description:
    "Admin-only. Propose a patch to a store_homepage_sections row. No live rows change — the patch is stored in store_audit_log as a draft for later confirmation. Supports dry_run.",
  inputSchema: {
    section_id: z.string().uuid(),
    patch: HomepagePatchSchema,
    reason: z.string().max(400).optional(),
    dry_run: z.boolean().default(false),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async ({ section_id, patch, reason, dry_run, trace_id }, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    const sb = supabaseServiceRole();
    const { data: section, error: readErr } = await sb
      .from("store_homepage_sections")
      .select("id, title, sort, kind, status, payload, publish_at, updated_at")
      .eq("id", section_id)
      .maybeSingle();
    if (readErr) return safeDatabaseError("read the store section", readErr);
    if (!section) return errorResult("Store section not found", "not_found");
    try {
      const { updated_at: _updatedAt, ...current } = section;
      validateHomepagePatch(current, patch);
    } catch {
      return errorResult("Section settings are invalid or unsupported. Check the typed section fields and public artwork/link URLs.", "invalid_section_settings");
    }
    if (dry_run) {
      return jsonResult(
        {
          dry_run: true,
          section_id,
          would_patch: patch,
          current: section,
          trace_id: trace_id ?? null,
        },
        "draft",
      );
    }
    const { data, error } = await sb
      .from("store_audit_log")
      .insert({
        actor: g.userId,
        action: "draft.store_section_edit",
        entity: "store_homepage_sections",
        entity_id: section_id,
        after: {
          kind: "draft.store_section_edit",
          section_id,
          patch,
          reason: reason ?? null,
          trace_id: trace_id ?? null,
        },
      })
      .select("id, created_at")
      .single();
    if (error) return safeDatabaseError("save the store section draft", error);
    return jsonResult(
      { draft_id: data.id, created_at: data.created_at, section_id, patch },
      "draft",
    );
  },
});
