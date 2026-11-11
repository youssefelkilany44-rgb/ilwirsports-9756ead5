/** Admin-only, two-step article hero generation for ChatGPT/Gemini/Antigravity.
 * Reuses the existing leased provider runner and branded storage convention.
 * Never rewrites the manually authored body or publishes an article.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";
import { heroMcpConfirmState, heroMcpEligibility, buildHeroMcpPrompt, type EditableHeroArticle } from "@/lib/article-hero-mcp-plan";
import { runArticleHeroJob } from "@/lib/article-hero-job.server";

const TOOL = "admin_article_generate_hero";
const STALE_MS = 5 * 60_000;

export default defineTool({
  name: TOOL,
  title: "Admin: generate a premium article hero (preview then confirm)",
  description:
    "Authenticated ILWIR admin/super_admin only. Read hero status, or generate ONE 1536x1024 editorial image for an existing draft/scheduled ILWIR article. Call action=status for an existing image/job state. For action=generate, first receive a source-grounded preview with quality, current image and 15-minute actor-bound single-use confirm_token; only call again with the exact token after the owner approves spending provider image credits. Low/medium quality only. Uses the app's existing lease-fenced hero runner, published branding storage and status tracking; stale jobs may be retried, but concurrent jobs are refused. Never changes article body/SEO copy, never invents a photographed match, never publishes, and never implies Google's indexing is automatic. Check status after a timeout before retrying.",
  inputSchema: {
    article_id: z.string().uuid(),
    action: z.enum(["status", "generate"]).default("status"),
    quality: z.enum(["low", "medium"]).default("low"),
    angle: z.string().trim().max(500).optional().nullable(),
    reason: z.string().trim().max(300).optional(),
    confirm_token: z.string().max(512).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  handler: async ({ article_id, action, quality, angle, reason, confirm_token }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const sb = supabaseServiceRole();
    const { data: dbArticle, error: readError } = await sb.from("articles")
      .select("id,slug,title,status,updated_at,hero_url,hero_job_status,hero_job_started_at,sport_slug,city,country_code")
      .eq("id", article_id).maybeSingle();
    if (readError) return errorResult("Could not read article status.", "article_unavailable");
    if (!dbArticle) return errorResult("Article not found.", "not_found");
    const article = dbArticle as EditableHeroArticle;
    if (action === "status") {
      return jsonResult({
        id: article.id, title: article.title, slug: article.slug, status: article.status,
        hero_url: article.hero_url ?? null, hero_job_status: article.hero_job_status ?? "idle",
        hero_job_started_at: article.hero_job_started_at ?? null,
        can_generate: heroMcpEligibility(article).allowed,
      });
    }
    const eligibility = heroMcpEligibility(article);
    if (!eligibility.allowed) return errorResult(eligibility.reason, "hero_not_eligible");
    const normalizedReason = String(reason ?? "").trim();
    if (normalizedReason.length < 8) {
      return errorResult("Provide an editorial reason of at least eight characters.", "reason_required");
    }
    if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(angle ?? "")) {
      return errorResult("Remove personal email addresses from image directions.", "sensitive_prompt");
    }
    const state = heroMcpConfirmState(article, { quality, angle, reason: normalizedReason });
    const fingerprint = fingerprintConfirmState(state);
    if (!confirm_token) {
      let token: string;
      try {
        token = issueConfirmToken({
          actorId: guard.userId, tool: TOOL, target: article.id, fingerprint,
        });
      } catch {
        return errorResult("Confirmation service unavailable.", "confirm_unavailable");
      }
      return jsonResult({
        preview: {
          article_id: article.id, title: article.title, slug: article.slug,
          existing_hero_url: article.hero_url ?? null,
          replaces_existing_hero: Boolean(article.hero_url),
          quality, image_count: 1, size: "1536x1024",
          provider_cost: "An AI image request consumes configured workspace credits; exact cost not quoted.",
          prompt: buildHeroMcpPrompt(article, angle),
          body_and_publication_unchanged: true, audit_reason: normalizedReason,
        },
        confirm_token: token,
        next_step: "Ask the owner to approve the exact preview, then repeat with confirm_token.",
      });
    }
    const redemption = await redeemConfirmTokens(sb, {
      actorId: guard.userId, tool: TOOL,
      entries: [{ token: confirm_token, target: article.id, fingerprint }],
    });
    if (!redemption.ok) return errorResult("Confirmation failed or was already used.", redemption.code);

    // Make the audit durable BEFORE any credit-bearing provider call.
    try {
      await logAdminMutation(sb, guard.userId, "article_hero_generate_requested", {
        tool: TOOL, table: "articles", rowCount: 1,
        extra: { article_id: article.id, quality, reason: normalizedReason, previous_hero: Boolean(article.hero_url) },
      });
    } catch {
      return errorResult("Audit write failed; no generation was started.", "audit_unavailable");
    }

    const started = new Date().toISOString();
    const cutoff = new Date(Date.now() - STALE_MS).toISOString();
    let claim = sb.from("articles")
      .update({ hero_job_status: "processing", hero_job_started_at: started, hero_job_error: null })
      .eq("id", article.id).in("status", ["draft", "scheduled"])
      .or(`hero_job_status.is.null,hero_job_status.neq.processing,hero_job_started_at.lt.${cutoff},hero_job_started_at.is.null`);
    claim = article.updated_at ? claim.eq("updated_at", article.updated_at) : claim.is("updated_at", null);
    const { data: claimed, error: claimError } = await claim.select("id").maybeSingle();
    if (claimError) return errorResult("Hero job could not be claimed.", "lease_unavailable");
    if (!claimed) return errorResult("Article changed or a hero job is already running. Refresh its status.", "stale_or_processing");

    try {
      const outcome = await runArticleHeroJob(buildHeroMcpPrompt(article, angle), quality, {
        apiKey: process.env.LOVABLE_API_KEY,
        fetch,
        isCurrent: async () => {
          const { data, error } = await sb.from("articles").select("id")
            .eq("id", article.id).eq("hero_job_started_at", started)
            .eq("hero_job_status", "processing").in("status", ["draft", "scheduled"]).maybeSingle();
          if (error) throw new Error("Hero lease could not be verified.");
          return Boolean(data);
        },
        upload: async (bytes) => {
          const filePath = `article-hero/${article.slug}-${crypto.randomUUID()}.png`;
          const stored = await sb.storage.from("branding").upload(filePath, bytes, {
            contentType: "image/png", upsert: false,
          });
          if (stored.error || !stored.data?.path) throw new Error("Hero storage unavailable.");
          return sb.storage.from("branding").getPublicUrl(stored.data.path).data.publicUrl;
        },
        finish: async (status, error, url) => {
          const { data, error: updateError } = await sb.from("articles")
            .update({ hero_job_status: status, hero_job_error: error, ...(url ? { hero_url: url } : {}) })
            .eq("id", article.id).eq("hero_job_started_at", started).eq("hero_job_status", "processing")
            .in("status", ["draft", "scheduled"]).select("id").maybeSingle();
          if (updateError) throw new Error("Hero result could not be saved.");
          return Boolean(data);
        },
      });
      const { data: latest } = await sb.from("articles")
        .select("hero_job_status,hero_url").eq("id", article.id).maybeSingle();
      return jsonResult({
        article_id: article.id,
        outcome,
        hero_url: outcome === "completed" ? (latest?.hero_url ?? null) : null,
        published: false,
        note: outcome === "failed"
          ? "Image request failed; use action=status to check the persisted error before retrying."
          : outcome === "superseded"
            ? "The article changed while generating; check status before retrying."
            : "Hero generated and attached to the saved draft. Article copy and publishing remain unchanged.",
      });
    } catch {
      return errorResult("Hero request outcome could not be confirmed. Check action=status before retrying.", "hero_status_uncertain");
    }
  },
});
