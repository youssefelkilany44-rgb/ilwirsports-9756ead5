import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { runAutopilotTick } from "@/lib/article-autopilot.server";
import { malaysiaDate } from "@/lib/article-agent-budget.server";
import { parseArticlePipelinePolicy, parseArticlePublicationDay, type ArticlePipelineStage, type ArticlePipelineWork } from "@/lib/article-pipeline-policy";

type Db = typeof supabaseAdmin;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const stages: ArticlePipelineStage[] = ["generation", "review", "hero", "maintenance"];

export async function readArticlePublicationDay(db: Db, day = malaysiaDate()) {
  const read = await db.rpc("omni_article_publication_day" as never, { p_day: day } as never);
  if (read.error) return null;
  return parseArticlePublicationDay(read.data);
}

/** Same authenticated cron, one durable lease and at most one paid stage. */
export async function runArticlePipelineTick(db: Db = supabaseAdmin, env: Record<string, string | undefined> = process.env) {
  if (env.ILWIR_ARTICLE_PIPELINE_ENABLED !== "1" || env.ILWIR_AGENT_DRY_RUN === "1") return runAutopilotTick(db, env);
  if (env.ILWIR_OMNI_CANONICAL_EVENTS_ENABLED !== "1" || env.ILWIR_ARTICLE_SKILL_REVIEW_ENABLED !== "1") {
    return { pipeline: "blocked", reason: "canonical_sources_and_independent_review_required" };
  }
  const claimed = await db.rpc("omni_article_pipeline_claim" as never, {} as never);
  if (claimed.error) return { pipeline: "unavailable", reason: "pipeline_policy_or_lease_unavailable" };
  if (!claimed.data) return { pipeline: "busy_or_disabled" };
  const raw = claimed.data as { policy?: unknown; stage?: unknown; lease?: unknown; turn?: unknown; generationKind?: unknown };
  const policy = parseArticlePipelinePolicy(raw.policy);
  if (!policy || typeof raw.lease !== "string" || !UUID.test(raw.lease) ||
      !stages.includes(raw.stage as ArticlePipelineStage) || !["product", "hub"].includes(String(raw.generationKind)) || !Number.isSafeInteger(raw.turn) || (raw.turn as number) < 1) {
    return { pipeline: "unavailable", reason: "invalid_pipeline_lease_contract" };
  }
  const work: ArticlePipelineWork = { policy, stage: raw.stage as ArticlePipelineStage, generationKind: raw.generationKind as "product" | "hub", lease: raw.lease, turn: raw.turn as number, deadline: Date.now() + policy.maxTickDurationMs };
  let outcome = "failed";
  let diagnostics: Record<string, string> = { stage: work.stage, budget: "worker_failed" };
  try {
    const result = await runAutopilotTick(db, env, work);
    outcome = result.budget === "failed" ? "failed" : "completed";
    diagnostics = { stage: work.stage, budget: result.budget };
    if (result.editorial) diagnostics.editorial = result.editorial.state;
    if (result.hero) diagnostics.hero = result.hero.budget;
    const reviewState = (result.skillReview as { state?: unknown } | undefined)?.state;
    if (typeof reviewState === "string" && /^[a-z0-9_:]{1,100}$/.test(reviewState)) diagnostics.review = reviewState;
    return { ...result, pipeline: "ran", stage: work.stage, policy, publicationDay: await readArticlePublicationDay(db) };
  } finally {
    const finished = await db.rpc("omni_article_pipeline_finish" as never, { p_lease: work.lease, p_outcome: outcome, p_diagnostics: diagnostics } as never);
    if (finished.error || finished.data !== true) throw new Error("article_pipeline_completion_receipt_unavailable");
    // The DB reconciles the current and previous MYT day transactionally. No
    // browser, second scheduler, provider call or invented empty cron success.
  }
}
