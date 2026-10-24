/**
 * Spec 022 T058 (FR-027) — staff-only article archive / draft deletion with preview -> confirm_token.
 *
 * Archives an article (`status: "archived"`) or deletes an unpublished draft when confirmed
 * via a two-step `confirm_token`, and writes a durable audit entry via `logAdminMutation`.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { classifyToolError, safeDatabaseError } from "../_telemetry";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { guardStaffError, requireStaff, STORE_ROLES } from "./_staff";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";

const TOOL_NAME = "store_delete_article";

function classifyDbError(err: unknown, fallbackCode: string) {
  const classified = classifyToolError(err);
  if (classified.code !== "uncaught") return classified;
  const sqlstate = err && typeof err === "object" ? (err as { code?: unknown }).code : undefined;
  return safeDatabaseError(sqlstate, fallbackCode);
}

export default defineTool({
  name: "store_delete_article",
  title: "Archive or delete a store/SEO article (two-step)",
  description:
    "Staff only (admin/super_admin/store_manager). Safely archives an article (or deletes a draft) by id or slug. First call returns a preview and confirm_token; second call with confirm_token executes the removal and writes an audit row.",
  inputSchema: {
    id: z.string().uuid().optional(),
    slug: z.string().min(1).max(200).optional(),
    mode: z.enum(["archive", "delete"]).default("archive").optional(),
    reason: z.string().trim().min(8).max(500),
    confirm_token: z.string().max(512).optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ id, slug, mode = "archive", reason, confirm_token, trace_id }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    if (!id && !slug) {
      return errorResult("Provide either id or slug.", "invalid_input");
    }
    const normalizedReason = typeof reason === "string" ? reason.trim() : "";
    if (normalizedReason.length < 8) {
      return errorResult("A reason of at least 8 characters is required.", "invalid_input");
    }

    const sb = supabaseServiceRole();
    let readQuery = sb
      .from("articles")
      .select("id, slug, title, status, published_at, product_id");
    readQuery = id ? readQuery.eq("id", id) : readQuery.eq("slug", slug as string);
    const { data: existing, error: readErr } = await readQuery.maybeSingle();
    if (readErr) {
      const safe = classifyDbError(readErr, "read_failed");
      return errorResult(safe.message, safe.code);
    }
    if (!existing) {
      return errorResult("Article not found", "not_found");
    }

    const effectiveMode =
      mode === "delete" && existing.status === "draft" ? "delete" : "archive";
    const tokenPayload = {
      id: existing.id,
      slug: existing.slug,
      status: existing.status,
      mode: effectiveMode,
    };
    // Phase C M3: actor + tool + article bound, single use (mcp_confirm_token_uses).
    const fingerprint = fingerprintConfirmState(tokenPayload);
    const target = String(existing.id);

    if (!confirm_token) {
      const token = issueConfirmToken({ actorId: guard.userId, tool: TOOL_NAME, target, fingerprint });
      return jsonResult(
        {
          mode: "preview",
          confirmation_required: true,
          confirm_token: token,
          article: existing,
          effective_action: effectiveMode,
          next_action:
            "Call store_delete_article again with confirm_token to confirm archiving/deleting this article.",
        },
        "article_delete_preview",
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
        `Article removal refused (${verified.code}). Request a fresh preview first.`,
        verified.code,
      );
    }

    const nowIso = new Date().toISOString();
    const tableRef = sb.from("articles") as unknown as {
      update: (patch: Record<string, unknown>) => {
        eq: (col: string, val: string) => {
          select: (cols: string) => { single: () => Promise<{ data: unknown; error: unknown }> };
        };
      };
      delete?: () => { eq: (col: string, val: string) => Promise<{ error: unknown }> };
    };

    if (effectiveMode === "delete" && typeof tableRef.delete === "function") {
      const { error: delErr } = await tableRef.delete().eq("id", existing.id);
      if (delErr) {
        const safe = classifyDbError(delErr, "delete_failed");
        return errorResult(safe.message, safe.code);
      }
    } else {
      const { error: updErr } = await tableRef
        .update({ status: "archived", updated_at: nowIso })
        .eq("id", existing.id)
        .select("id, slug, title, status, updated_at")
        .single();
      if (updErr) {
        const safe = classifyDbError(updErr, "delete_failed");
        return errorResult(safe.message, safe.code);
      }
    }

    try {
      await logAdminMutation(sb, guard.userId, "mcp.store_delete_article", {
        tool: "store_delete_article",
        table: "articles",
        traceId: trace_id ?? null,
        patch: { status: effectiveMode === "delete" ? "deleted" : "archived" },
        rowCount: 1,
        extra: {
          article_id: existing.id,
          slug: existing.slug,
          previous_status: existing.status,
          effective_action: effectiveMode,
          reason: normalizedReason,
        },
      });
    } catch {
      return errorResult(
        "Article archived, but the audit log entry could not be recorded.",
        "audit_failed",
      );
    }

    return jsonResult(
      {
        mode: "applied",
        ok: true,
        article_id: existing.id,
        slug: existing.slug,
        status: effectiveMode === "delete" ? "deleted" : "archived",
      },
      "article_delete",
    );
  },
});
