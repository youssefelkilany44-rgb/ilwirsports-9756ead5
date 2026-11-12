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
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";

const TOOL_NAME = "store_set_article_status";

/** Daily editorial capacity is counted by UTC `published_at` dates. */
const MAX_DAILY_PUBLICATIONS = 5;

function utcDate(value: string | null): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

/**
 * Up to five qualifying articles per UTC date. Query at most five siblings to
 * detect a full day; never interpret a database failure as free capacity.
 */
async function findSlotOccupant(
  sb: ReturnType<typeof supabaseServiceRole>,
  articleId: string,
  date: string,
): Promise<
  { ok: true; count: number; row: { id: string; slug: string | null; title: string | null } | null } | { ok: false; message: string }
> {
  const start = `${date}T00:00:00.000Z`;
  const end = new Date(Date.parse(start) + 86_400_000).toISOString();
  const { data, error } = await sb
    .from("articles")
    .select("id, slug, title")
    .neq("id", articleId)
    .in("status", ["published", "scheduled"])
    .gte("published_at", start)
    .lt("published_at", end)
    .limit(MAX_DAILY_PUBLICATIONS);
  if (error) return { ok: false, message: "Could not check the publication slot. Nothing was changed." };
  const peers = (data ?? []) as Array<{ id: string; slug: string | null; title: string | null }>;
  return { ok: true, count: peers.length, row: peers[0] ?? null };
}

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
    "Staff only (admin/super_admin/store_manager). Sets an article's status to draft, published or scheduled, by id OR slug. Publishing and scheduling are two-step: call once to preview the target date and receive a confirm_token, then call again with that token. Publishing and scheduling require SEO readiness score >= 60; scheduling also requires published_at. Up to five articles per UTC day; a full date is refused as slot_taken without silently rescheduling. Publishing stamps published_at only when it is currently null. Audited. Returns the updated row.",
  inputSchema: {
    id: z.string().uuid().optional(),
    slug: z.string().min(1).max(200).optional(),
    status: z.enum(["draft", "published", "scheduled"]),
    published_at: z.string().min(1).max(64).optional().nullable(),
    reason: z.string().trim().min(8).max(500).optional(),
    confirm_token: z.string().max(512).optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ id, slug, status, published_at, reason, confirm_token, trace_id }, ctx) => {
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
      "metadata" in existing;

    let readinessScore: number | null = null;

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
      readinessScore = readiness.score;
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

    // 025 / A93: at most five articles newly assigned to a UTC day. Do not
    // silently re-slot; already assigned articles remain editable even if a
    // legacy campaign created more than five on one date.
    const targetPublishedAt =
      (patch.published_at as string | undefined) ?? (existing.published_at as string | null) ?? null;
    if ((status === "published" || status === "scheduled") && targetPublishedAt) {
      const slot = utcDate(targetPublishedAt);
      const currentSlot = utcDate((existing.published_at as string | null) ?? null);
      if (slot && slot !== currentSlot) {
        const occupant = await findSlotOccupant(sb, existing.id, slot);
        if (!occupant.ok) return errorResult(occupant.message, "read_failed");
        if (occupant.count >= MAX_DAILY_PUBLICATIONS && occupant.row) {
          return errorResult(
            `The ${slot} slot is already taken by "${occupant.row.title ?? occupant.row.slug ?? occupant.row.id}". ` +
              "The daily limit is five articles. Choose another date; no article was moved.",
            "slot_taken",
          );
        }
      }
    }

    // 025 S005 — publishing and scheduling both need the preview token. It binds the
    // article, the target status, the target date and the readiness score, so a
    // re-scored article or a changed date invalidates it. A first publish with no
    // explicit date is stamped "now" by the server, so that case binds the SLOT (the
    // UTC date) rather than a timestamp that changes between the preview and the
    // confirm; a date the caller named is bound exactly.
    if (status === "published" || status === "scheduled") {
      const namedDate = published_at ?? (existing.published_at as string | null) ?? null;
      const fingerprint = fingerprintConfirmState({
        id: existing.id,
        status,
        slot: utcDate(namedDate ?? new Date().toISOString()),
        ...(namedDate ? { published_at: namedDate } : {}),
        readiness: readinessScore,
      });
      if (!confirm_token) {
        const token = issueConfirmToken({
          actorId: guard.userId,
          tool: TOOL_NAME,
          target: existing.id,
          fingerprint,
        });
        return jsonResult(
          {
            mode: "preview",
            confirmation_required: true,
            confirm_token: token,
            article: {
              id: existing.id,
              slug: existing.slug,
              title: existing.title,
              status: existing.status,
              published_at: targetPublishedAt,
              readiness_score: readinessScore,
            },
            next_action:
              "Show the status and the publication date to the owner. Call again with this confirm_token to change it.",
          },
          "article_status_preview",
        );
      }
      const verified = await redeemConfirmTokens(sb, {
        actorId: guard.userId,
        tool: TOOL_NAME,
        entries: [{ token: confirm_token, target: existing.id, fingerprint }],
      });
      if (!verified.ok) {
        return errorResult(
          `Article status refused (${verified.code}). Request a fresh preview first.`,
          verified.code,
        );
      }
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
