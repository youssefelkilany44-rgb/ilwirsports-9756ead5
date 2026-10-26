/**
 * Spec 023 FR-024 — staff-only regeneration of one session's automatic story prose.
 *
 * Resets `metadata.ai_status` to 'pending' (keeping `auto`) so the existing publish hook rewrites the
 * article from its own DB facts. Prose locked by a staff edit (`metadata.auto === false`) is refused.
 * Preview -> confirm_token; the token is single use and bound to the exact article state previewed.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { guardStaffError, requireStaff, STORE_ROLES } from "./_staff";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";

const TOOL_NAME = "admin_regenerate_session_article";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export default defineTool({
  name: "admin_regenerate_session_article",
  title: "Staff: regenerate a session story article (two-step)",
  description:
    "Staff only (admin, super_admin, store_manager). Asks the automatic session article writer to rewrite one session's story from its own facts. First call (no confirm_token) returns a preview and confirm_token; second call with the same session_id, reason and confirm_token resets the article to pending so the publish hook rewrites it. Refuses prose locked by a staff edit (auto=false). Reason of at least 8 characters is required. Audited.",
  inputSchema: {
    session_id: z.string().uuid(),
    reason: z.string().trim().min(8).max(500),
    confirm_token: z.string().max(512).optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ session_id, reason, confirm_token, trace_id }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    const normalizedReason = typeof reason === "string" ? reason.trim() : "";
    if (normalizedReason.length < 8) {
      return errorResult("A reason of at least 8 characters is required.", "invalid_input");
    }

    const sb = supabaseServiceRole();
    const { data: row, error: readErr } = await sb
      .from("articles")
      .select("id, slug, status, metadata")
      .eq("session_id", session_id)
      .maybeSingle();
    if (readErr) return errorResult("Could not read the session article.", "read_failed");
    if (!row || !isRecord(row.metadata) || row.metadata.session_article !== true) {
      return errorResult(
        "This session has no story article to regenerate.",
        "session_article_not_found",
      );
    }

    const meta = row.metadata;
    if (meta.auto === false) {
      return errorResult(
        "This article's prose is locked by a staff edit (auto=false), so it will not be regenerated.",
        "staff_locked_prose",
      );
    }

    const previousAiStatus = typeof meta.ai_status === "string" ? meta.ai_status : null;
    // Bound to the exact state the preview showed: any change since then makes the token stale.
    const fingerprint = fingerprintConfirmState({
      session_id,
      article_id: row.id,
      status: row.status,
      ai_status: previousAiStatus,
      indexable: meta.indexable ?? null,
      facts_hash: meta.facts_hash ?? null,
      auto: meta.auto ?? null,
    });
    const target = `session-article:${String(row.id)}`;

    if (!confirm_token) {
      const token = issueConfirmToken({
        actorId: guard.userId,
        tool: TOOL_NAME,
        target,
        fingerprint,
      });
      return jsonResult(
        {
          mode: "preview",
          confirmation_required: true,
          confirm_token: token,
          article: { id: row.id, slug: row.slug, status: row.status, ai_status: previousAiStatus },
          next_action:
            "Call admin_regenerate_session_article again with the same session_id, reason and confirm_token to queue the rewrite.",
        },
        "session_article_preview",
      );
    }

    // Spent BEFORE the write: a replay of this token is refused with confirm_token_used.
    const verified = await redeemConfirmTokens(sb as any, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: confirm_token, target, fingerprint }],
    });
    if (!verified.ok) {
      return errorResult(
        `Regeneration refused (${verified.code}). Request a fresh preview first.`,
        verified.code,
      );
    }

    // Pending means "no index decision yet", so the old indexable/index_reason are cleared with it.
    const nextMetadata: Record<string, unknown> = { ...meta, ai_status: "pending" };
    delete nextMetadata.indexable;
    delete nextMetadata.index_reason;
    const { error: updErr } = await sb
      .from("articles")
      .update({ metadata: nextMetadata, updated_at: new Date().toISOString() } as never)
      .eq("id", row.id)
      .select("id, slug, status")
      .single();
    if (updErr) return errorResult("Could not queue the session article rewrite.", "update_failed");

    try {
      await logAdminMutation(sb, guard.userId, "mcp.admin_regenerate_session_article", {
        tool: TOOL_NAME,
        table: "articles",
        traceId: trace_id ?? null,
        patch: { ai_status: "pending" },
        rowCount: 1,
        extra: {
          article_id: row.id,
          session_id,
          slug: row.slug,
          previous_ai_status: previousAiStatus,
          reason: normalizedReason,
        },
      });
    } catch {
      return errorResult(
        "Rewrite queued, but the audit log entry could not be recorded.",
        "audit_failed",
      );
    }

    return jsonResult(
      { mode: "applied", ok: true, article_id: row.id, slug: row.slug, ai_status: "pending" },
      "session_article_regenerate",
    );
  },
});
