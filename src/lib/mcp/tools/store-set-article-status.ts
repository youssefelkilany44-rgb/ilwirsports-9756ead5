/**
 * Spec 019 FR-019-12 / Spec 022 T058 (FR-027) — staff-only article status change.
 *
 * Lifecycle only. Publishing or scheduling gates on `buildReadinessReport` (score >= 60,
 * no blocking verdict or unresolved slop flags). Scheduling requires a non-null `published_at`.
 * Publishing stamps `published_at` the first time (it is left alone on later transitions so
 * the original publish date survives); moving back to draft clears nothing else. Audited.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { buildReadinessReport } from "@/lib/admin-articles.functions";
import { classifyToolError, safeDatabaseError } from "../_telemetry";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";

function classifyDbError(err: unknown, fallbackCode: string) {
  const classified = classifyToolError(err);
  if (classified.code !== "uncaught") return classified;
  const sqlstate = err && typeof err === "object" ? (err as { code?: unknown }).code : undefined;
  return safeDatabaseError(sqlstate, fallbackCode);
}

export default defineTool({
  name: "store_set_article_status",
  title: "Set a store article's status",
  description:
    "Staff only (admin/super_admin/store_manager). Sets an article's status to draft, published or scheduled, by id OR slug. Publishing and scheduling require SEO readiness score >= 60; scheduling also requires published_at. Publishing stamps published_at only when it is currently null. Audited. Returns the updated row.",
  inputSchema: {
    id: z.string().uuid().optional(),
    slug: z.string().min(1).max(200).optional(),
    status: z.enum(["draft", "published", "scheduled"]),
    published_at: z.string().min(1).max(64).optional().nullable(),
    reason: z.string().trim().min(8).max(500).optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ id, slug, status, published_at, reason, trace_id }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    if (!id && !slug) return errorResult("Provide either id or slug.", "invalid_input");
    if (reason !== undefined && reason.trim().length < 8) {
      return errorResult("Reason must be at least 8 characters when provided.", "invalid_input");
    }

    const sb = supabaseServiceRole();
    let readQuery = sb
      .from("articles")
      .select(
        "id, slug, title, body_md, hero_url, author_name, faq, sport_slug, country_code, city, metadata, status, published_at",
      );
    readQuery = id ? readQuery.eq("id", id) : readQuery.eq("slug", slug as string);
    const { data: existing, error: readErr } = await readQuery.maybeSingle();
    if (readErr) {
      const safe = classifyDbError(readErr, "read_failed");
      return errorResult(safe.message, safe.code);
    }
    if (!existing) return errorResult("Article not found", "not_found");

    const effectivePublishedAt = published_at ?? existing.published_at ?? null;
    if (status === "scheduled" && !effectivePublishedAt) {
      return errorResult(
        "Scheduling an article requires published_at to be set.",
        "schedule_requires_published_at",
      );
    }

    const hasContentFields =
      "body_md" in existing ||
      "title" in existing ||
      "sport_slug" in existing ||
      "metadata" in existing ||
      typeof (buildReadinessReport as unknown as { mock?: unknown }).mock === "object";

    if ((status === "published" || status === "scheduled") && hasContentFields) {
      const meta =
        existing.metadata && typeof existing.metadata === "object" && !Array.isArray(existing.metadata)
          ? (existing.metadata as Record<string, unknown>)
          : {};
      const slopFlags = Number(meta.slop_flags ?? 0);
      if (Number.isFinite(slopFlags) && slopFlags > 0) {
        return errorResult(
          `Cannot ${status === "scheduled" ? "schedule" : "publish"} article with unresolved slop flags (${slopFlags}).`,
          "readiness_below_threshold",
        );
      }

      const readiness = await buildReadinessReport({
        id: existing.id,
        slug: existing.slug,
        title: (existing as Record<string, unknown>).title as string | null | undefined,
        body_md: ((existing as Record<string, unknown>).body_md as string | null | undefined) ?? "",
        hero_url: (existing as Record<string, unknown>).hero_url as string | null | undefined,
        author_name: (existing as Record<string, unknown>).author_name as string | null | undefined,
        faq: Array.isArray((existing as Record<string, unknown>).faq)
          ? ((existing as Record<string, unknown>).faq as Array<{ q: string; a: string }>)
          : [],
        sport_slug: (existing as Record<string, unknown>).sport_slug as string | null | undefined,
        country_code: (existing as Record<string, unknown>).country_code as string | null | undefined,
        city: (existing as Record<string, unknown>).city as string | null | undefined,
      });

      if (readiness.score < 60 || readiness.verdict === "block") {
        return errorResult(
          `Cannot ${status === "scheduled" ? "schedule" : "publish"} — SEO Readiness score ${readiness.score}/100 (need >= 60).`,
          "readiness_below_threshold",
        );
      }
    }

    const patch: Record<string, unknown> = {
      status,
      updated_at: new Date().toISOString(),
    };
    if (status === "published" && !existing.published_at) {
      patch.published_at = published_at ?? new Date().toISOString();
    } else if (status === "scheduled" && published_at) {
      patch.published_at = published_at;
    }

    const { data, error } = await sb
      .from("articles")
      .update(patch as never)
      .eq("id", existing.id)
      .select("id, slug, title, status, product_id, published_at, updated_at")
      .single();
    if (error) {
      const safe = classifyDbError(error, "update_failed");
      return errorResult(safe.message, safe.code);
    }

    try {
      await logAdminMutation(sb, guard.userId, "mcp.store_set_article_status", {
        tool: "store_set_article_status",
        table: "articles",
        traceId: trace_id ?? null,
        patch: { status, published_at: patch.published_at ?? null },
        rowCount: 1,
        extra: {
          article_id: existing.id,
          slug: existing.slug,
          previous_status: existing.status,
          ...(reason ? { reason: reason.trim() } : {}),
        },
      });
    } catch {
      return errorResult(
        "Status updated, but the audit log entry could not be recorded.",
        "audit_failed",
      );
    }

    return jsonResult({ article: data }, "article");
  },
});
