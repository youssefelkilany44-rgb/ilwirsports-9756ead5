import type { ArticleRpcResult } from "@/lib/article-rpc-result";
/**
 * Durable, race-safe daily AI spending claims.
 *
 * Each day/kind has up to ten distinct slots. PostgreSQL UNIQUE(day,kind,slot)
 * rejects racing workers; the rejected worker advances to the next slot.
 * A failed/claimed/completed slot is NOT reusable. An AI attempt marked
 * "skipped" AFTER provider generation is also spent and MUST NOT be reclaimed.
 * Only an explicitly documented, pre-provider source-scan reservation is
 * eligible for recovery. Status alone never proves that an attempt was free.
 *
 * Must be paired with migration 20261110043500; before migration callers
 * fail closed rather than creating expensive parallel requests.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { ArticlePipelineWork } from "@/lib/article-pipeline-policy";

export type DailyArticleKind = "product" | "hub" | "review" | "hero";
export type DailyArticleClaim = { id: string; slot: number };
export function malaysiaDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const p = (kind: string) => parts.find((item) => item.type === kind)?.value ?? "";
  return `${p("year")}-${p("month")}-${p("day")}`;
}
export function boundedDailyLimit(value: number): number {
  return Math.min(10, Math.max(0, Number.isInteger(value) ? value : 0));
}
export async function claimDailyArticleSlot(
  db: typeof supabaseAdmin,
  kind: DailyArticleKind,
  day: string,
  limit: number,
  pipeline?: { work: ArticlePipelineWork; stage: "generation" | "revision" | "review" | "hero" },
): Promise<DailyArticleClaim | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Invalid agent spending day");
  if (pipeline) {
    const claim: ArticleRpcResult = await db.rpc(
      "omni_article_pipeline_budget" as never,
      {
        p_lease: pipeline.work.lease,
        p_kind: kind,
        p_stage: pipeline.stage,
        p_limit: boundedDailyLimit(limit),
        p_day: day,
      } as never,
    );
    if (claim.error) throw new Error("Article pipeline spending ledger unavailable");
    if (!claim.data) return null;
    const row = claim.data as { id?: unknown; slot?: unknown };
    if (typeof row.id !== "string" || !/^[0-9a-f-]{36}$/i.test(row.id) ||
        !Number.isInteger(row.slot) || (row.slot as number) < 1 || (row.slot as number) > 10) {
      throw new Error("Article pipeline spending receipt invalid");
    }
    return { id: row.id, slot: row.slot as number };
  }
  for (let slot = 1; slot <= boundedDailyLimit(limit); slot++) {
    const { data, error } = await db.from("article_agent_runs" as never)
      .insert({ run_day: day, kind, slot, status: "claimed" } as never)
      .select("id").maybeSingle();
    if (!error && data) return { id: (data as { id: string }).id, slot };
    if (error && error.code !== "23505") {
      throw new Error("Daily agent spending ledger unavailable or migration not applied");
    }
    if (kind === "product" && error?.code === "23505") {
      // Legacy product scans sometimes reserved a slot and only THEN found
      // no product candidate (without calling AI). Reclaim only that exact
      // receipt; "skipped" quality-gated AI guides are already CHARGED.
      // Never permit generic skipped status to bypass the daily spend cap.
      const prior = await db.from("article_agent_runs" as never)
        .update({ status: "claimed", claimed_at: new Date().toISOString(), finished_at: null, detail: null } as never)
        .eq("run_day", day).eq("kind", kind).eq("slot", slot).eq("status", "skipped")
        .eq("detail", "no_sourced_product_candidate")
        .select("id").maybeSingle();
      if (prior.error) throw new Error("Unspent AI slot could not be safely reclaimed");
      if (prior.data) return { id: (prior.data as { id: string }).id, slot };
    }
  }
  return null;
}

export type ArticleProviderUsage = { inputTokens: number; outputTokens: number; totalTokens: number };
export function articleProviderUsage(value: unknown): ArticleProviderUsage | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const usage = value as Record<string, unknown>;
  const input = usage.prompt_tokens, output = usage.completion_tokens, total = usage.total_tokens;
  if ([input, output, total].some(n => typeof n !== "number" || !Number.isSafeInteger(n) || n < 0 || n > 1_000_000) ||
      (input as number) + (output as number) !== total) return null;
  return { inputTokens: input as number, outputTokens: output as number, totalTokens: total as number };
}

export async function startArticleProviderAttempt(db: typeof supabaseAdmin, work: ArticlePipelineWork, id: string): Promise<void> {
  const result: ArticleRpcResult = await db.rpc(
    "omni_article_pipeline_provider_start" as never,
    { p_lease: work.lease, p_id: id } as never,
  );
  if (result.error || result.data !== true) throw new Error("Article provider reservation no longer current");
}

export async function finishArticlePipelineAttempt(
  db: typeof supabaseAdmin, work: ArticlePipelineWork, id: string,
  status: "completed" | "failed" | "skipped", detail: string,
  articleId: string | null = null, usage: ArticleProviderUsage | null = null,
): Promise<void> {
  const result: ArticleRpcResult = await db.rpc(
    "omni_article_pipeline_budget_finish" as never,
    {
      p_lease: work.lease,
      p_id: id,
      p_status: status,
      p_detail: detail.slice(0, 400),
      p_article: articleId,
      p_usage: usage,
    } as never,
  );
  if (result.error || result.data !== true) throw new Error("Article pipeline attempt receipt unavailable");
}
