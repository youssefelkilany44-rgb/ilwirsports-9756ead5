import {newArticleAuthor} from "@/lib/article-author-identity";
/**
 * Spec 022 T058 (FR-027) — staff-only article creation with readiness gate and preview -> confirm_token.
 *
 * Creates an article draft (`status: "draft"` or `"scheduled"` when `schedule_at` is supplied),
 * evaluates `buildReadinessReport`, refuses `schedule_at` when `readiness.score < 60` or slop
 * flags exist, requires a two-step `confirm_token` before writing, and records an audit row via
 * `logAdminMutation`.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { buildReadinessReport } from "@/lib/admin-articles.functions";
import { classifyToolError, safeDatabaseError } from "../_telemetry";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { guardStaffError, requireStaff, STORE_ROLES } from "./_staff";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";

const TOOL_NAME = "store_create_article";

export const ARTICLE_CONFIRM_TTL_MS = 15 * 60 * 1000;

/**
 * Legacy article token helpers. The store_create_article handler no longer uses them
 * (it uses _confirm-token); store_delete_article still imports them, so they stay until
 * that tool is migrated. Same server secret. No fallback: a missing secret refuses the tool.
 */
function signingKey(): string {
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!key) throw new Error("article confirm unavailable: service key not configured");
  return key;
}

export function fingerprintArticleAction(payload: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(payload) ?? "null")
    .digest("hex");
}

export function issueConfirmationToken(args: {
  action: string;
  actorId: string;
  payload: unknown;
  nowMs?: number;
}): string {
  const fp = fingerprintArticleAction({
    action: args.action,
    actorId: args.actorId,
    payload: args.payload,
  });
  const exp = (args.nowMs ?? Date.now()) + ARTICLE_CONFIRM_TTL_MS;
  const body = `${args.action}.${fp}.${exp}`;
  const sig = createHmac("sha256", signingKey()).update(body).digest("hex");
  return `${body}.${sig}`;
}

export function consumeConfirmationToken(args: {
  token: string;
  action: string;
  actorId: string;
  payload: unknown;
  nowMs?: number;
}): { ok: true } | { ok: false; code: string } {
  const parts = args.token.split(".");
  if (parts.length !== 4) return { ok: false, code: "confirm_token_invalid" };
  const [action, fp, expRaw, sig] = parts;
  if (action !== args.action) return { ok: false, code: "confirm_token_invalid" };
  const expectedFp = fingerprintArticleAction({
    action: args.action,
    actorId: args.actorId,
    payload: args.payload,
  });
  if (fp !== expectedFp) return { ok: false, code: "confirm_token_stale" };
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp <= (args.nowMs ?? Date.now())) {
    return { ok: false, code: "confirm_token_expired" };
  }
  const expectedSig = createHmac("sha256", signingKey())
    .update(`${action}.${fp}.${expRaw}`)
    .digest("hex");
  try {
    if (!timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(expectedSig, "hex"))) {
      return { ok: false, code: "confirm_token_invalid" };
    }
  } catch {
    return { ok: false, code: "confirm_token_invalid" };
  }
  return { ok: true };
}

function classifyDbError(err: unknown, fallbackCode: string) {
  const classified = classifyToolError(err);
  if (classified.code !== "uncaught") return classified;
  const sqlstate = err && typeof err === "object" ? (err as { code?: unknown }).code : undefined;
  return safeDatabaseError(sqlstate, fallbackCode);
}

const faqItemSchema = z.object({
  q: z.string().min(1).max(300),
  a: z.string().min(1).max(2000),
});

export default defineTool({
  name: "store_create_article",
  title: "Create or schedule a store/SEO article (two-step)",
  description:
    "Staff only (admin/super_admin/store_manager). Evaluates SEO readiness via buildReadinessReport, refuses schedule_at if readiness score < 60, returns a preview + confirm_token on the first call, and persists the article draft/scheduled row on confirm with an audit log entry.",
  inputSchema: {
    slug: z
      .string()
      .trim()
      .min(1)
      .max(160)
      .regex(/^[a-z0-9-]+$/, "lowercase + dashes only"),
    title: z.string().trim().min(1).max(200),
    body_md: z.string().max(200_000).default(""),
    excerpt: z.string().max(500).optional().nullable(),
    hero_url: z.string().max(2000).optional().nullable(),
    author_name: z.string().max(120).optional().nullable(),
    sport_slug: z.string().max(60).optional().nullable(),
    country_code: z.string().max(8).optional().nullable(),
    city: z.string().max(120).optional().nullable(),
    product_id: z.string().uuid().optional().nullable(),
    seo_title: z.string().max(200).optional().nullable(),
    meta_description: z.string().max(320).optional().nullable(),
    faq: z.array(faqItemSchema).max(20).default([]),
    metadata: z.record(z.unknown()).optional().nullable(),
    featured: z.boolean().default(false),
    schedule_at: z.string().min(1).max(64).optional().nullable(),
    reason: z.string().trim().min(8).max(500),
    confirm_token: z.string().max(512).optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    const normalizedReason = typeof input.reason === "string" ? input.reason.trim() : "";
    if (normalizedReason.length < 8) {
      return errorResult("A reason of at least 8 characters is required.", "invalid_input");
    }

    const scheduleAt = input.schedule_at ? String(input.schedule_at).trim() : null;
    if (scheduleAt && Number.isNaN(Date.parse(scheduleAt))) {
      return errorResult("schedule_at must be a valid ISO-8601 timestamp.", "invalid_input");
    }

    const targetStatus: "draft" | "scheduled" = scheduleAt ? "scheduled" : "draft";
    const faq = Array.isArray(input.faq) ? input.faq : [];
    const authorName = newArticleAuthor(input.author_name);
    const metadataObj =
      input.metadata && typeof input.metadata === "object" && !Array.isArray(input.metadata)
        ? { ...input.metadata, auto: false }
        : { auto: false };

    const slopFlags = Number((metadataObj as Record<string, unknown>).slop_flags ?? 0);
    if (targetStatus === "scheduled" && Number.isFinite(slopFlags) && slopFlags > 0) {
      return errorResult(
        `Cannot schedule article with unresolved slop flags (${slopFlags}).`,
        "readiness_below_threshold",
      );
    }

    const readiness = await buildReadinessReport({
      slug: input.slug,
      title: input.title,
      body_md: input.body_md ?? "",
      hero_url: input.hero_url ?? null,
      author_name: authorName,
      faq,
      sport_slug: input.sport_slug ?? null,
      country_code: input.country_code ?? null,
      city: input.city ?? null,
    });

    if (targetStatus === "scheduled" && (readiness.score < 60 || readiness.verdict === "block")) {
      return errorResult(
        `Cannot schedule article — SEO Readiness score ${readiness.score}/100 (need >= 60).`,
        "readiness_below_threshold",
      );
    }

    const tokenPayload = {
      slug: input.slug,
      title: input.title,
      body_md: input.body_md ?? "",
      status: targetStatus,
      schedule_at: scheduleAt,
      sport_slug: input.sport_slug ?? null,
      country_code: input.country_code ?? null,
      city: input.city ?? null,
      product_id: input.product_id ?? null,
      author_name: authorName,
      excerpt: input.excerpt ?? null,
      hero_url: input.hero_url ?? null,
      seo_title: input.seo_title ?? null,
      meta_description: input.meta_description ?? null,
      faq,
      metadata: metadataObj,
      featured: Boolean(input.featured),
      reason: normalizedReason,
    };

    if (!input.confirm_token) {
      let confirmToken: string;
      try {
        confirmToken = issueConfirmToken({
          actorId: guard.userId,
          tool: TOOL_NAME,
          target: input.slug,
          fingerprint: fingerprintConfirmState(tokenPayload),
        });
      } catch {
        return errorResult("Article preview unavailable: confirm signing is not configured.", "confirm_unavailable");
      }
      return jsonResult(
        {
          mode: "preview",
          confirmation_required: true,
          confirm_token: confirmToken,
          draft: {
            slug: input.slug,
            title: input.title,
            author_name: authorName,
            status: targetStatus,
            published_at: scheduleAt,
            sport_slug: input.sport_slug ?? null,
            country_code: input.country_code ?? null,
            city: input.city ?? null,
          },
          readiness: {
            score: readiness.score,
            verdict: readiness.verdict,
            valid: readiness.valid,
            blockers: readiness.blockers,
          },
          next_action:
            "Review the readiness report and call store_create_article again with confirm_token to persist the article.",
        },
        "article_create_preview",
      );
    }

    const sb = supabaseServiceRole();
    let redeemed: Awaited<ReturnType<typeof redeemConfirmTokens>>;
    try {
      redeemed = await redeemConfirmTokens(sb, {
        actorId: guard.userId,
        tool: TOOL_NAME,
        entries: [{ token: input.confirm_token, target: input.slug, fingerprint: fingerprintConfirmState(tokenPayload) }],
      });
    } catch {
      return errorResult("Article confirm unavailable: confirm signing is not configured.", "confirm_unavailable");
    }
    if (!redeemed.ok) {
      return errorResult(
        `Article creation refused (${redeemed.code}). Request a fresh preview first.`,
        redeemed.code,
      );
    }

    const nowIso = new Date().toISOString();
    const rowPayload: Record<string, unknown> = {
      slug: input.slug,
      title: input.title,
      body_md: input.body_md ?? "",
      excerpt: input.excerpt ?? null,
      hero_url: input.hero_url ?? null,
      author_name: authorName,
      sport_slug: input.sport_slug ?? null,
      country_code: input.country_code ?? null,
      city: input.city ?? null,
      product_id: input.product_id ?? null,
      seo_title: input.seo_title ?? null,
      meta_description: input.meta_description ?? null,
      faq,
      metadata: { ...metadataObj, readiness_score: readiness.score },
      featured: Boolean(input.featured),
      status: targetStatus,
      published_at: scheduleAt,
      updated_at: nowIso,
    };

    const { data, error } = await sb
      .from("articles")
      .insert(rowPayload as never)
      .select(
        "id, slug, title, author_name, status, product_id, sport_slug, country_code, city, published_at, updated_at",
      )
      .single();

    if (error) {
      const safe = classifyDbError(error, "create_failed");
      return errorResult(safe.message, safe.code);
    }

    try {
      await logAdminMutation(sb, guard.userId, "mcp.store_create_article", {
        tool: "store_create_article",
        table: "articles",
        traceId: input.trace_id ?? null,
        patch: {
          slug: input.slug,
          title: input.title,
          author_name: authorName,
          status: targetStatus,
          published_at: scheduleAt,
        },
        rowCount: 1,
        extra: {
          article_id: (data as { id?: string })?.id ?? null,
          slug: input.slug,
          status: targetStatus,
          readiness_score: readiness.score,
          reason: normalizedReason,
        },
      });
    } catch {
      return errorResult(
        "Article created, but the audit log entry could not be recorded.",
        "audit_failed",
      );
    }

    return jsonResult(
      {
        mode: "applied",
        article: data,
        readiness: {
          score: readiness.score,
          verdict: readiness.verdict,
          valid: readiness.valid,
        },
      },
      "article",
    );
  },
});
