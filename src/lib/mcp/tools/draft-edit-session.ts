/**
 * Phase 2 draft-write tool. Proposes an edit to a session. Nothing is written
 * to sessions — the patch is recorded in store_audit_log as
 * action="draft.session_edit" and can be resolved/applied by a Phase 3 tool.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { classifyToolError } from "../_telemetry";

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask an admin to check this operation.";
  return errorResult(`draft_edit_session: ${mapped.message} — ${hint}`, mapped.code);
}

const ALLOWED_FIELDS = [
  "title",
  "description",
  "start_at",
  "end_at",
  "capacity",
  "status",
  "visibility",
  "venue_id",
  "sport_id",
  "metadata",
] as const;

export default defineTool({
  name: "draft_edit_session",
  title: "Draft: edit session",
  description:
    "Admin-only. Propose a patch to a session. No live rows change — the patch is stored in store_audit_log as a draft for later confirmation. Supports dry_run.",
  inputSchema: {
    session_id: z.string().uuid(),
    patch: z
      .record(z.enum(ALLOWED_FIELDS), z.any())
      .refine((p) => Object.keys(p).length > 0, "patch must not be empty"),
    reason: z.string().max(400).optional(),
    dry_run: z.boolean().default(false),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async ({ session_id, patch, reason, dry_run, trace_id }, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    const sb = supabaseServiceRole();
    const { data: sess, error: readErr } = await sb
      .from("sessions")
      .select("id, title, start_at, end_at")
      .eq("id", session_id)
      .maybeSingle();
    if (readErr) return safeDatabaseError("read the session", readErr);
    if (!sess) return errorResult("Session not found", "not_found");
    if (dry_run) {
      return jsonResult(
        {
          dry_run: true,
          session_id,
          would_patch: patch,
          current: sess,
          trace_id: trace_id ?? null,
        },
        "draft",
      );
    }
    const { data, error } = await sb
      .from("store_audit_log")
      .insert({
        actor: g.userId,
        action: "draft.session_edit",
        entity: "sessions",
        entity_id: session_id,
        after: {
          kind: "draft.session_edit",
          session_id,
          patch,
          reason: reason ?? null,
          trace_id: trace_id ?? null,
        },
      })
      .select("id, created_at")
      .single();
    if (error) return safeDatabaseError("save the session draft", error);
    return jsonResult(
      { draft_id: data.id, created_at: data.created_at, session_id, patch },
      "draft",
    );
  },
});
