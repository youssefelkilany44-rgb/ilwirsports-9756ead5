import type { ArticleRpcResult } from "@/lib/article-rpc-result";
import { observeArticlePublicEvidence } from "@/lib/article-public-evidence.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { articleStageFits, type ArticlePipelineWork } from "@/lib/article-pipeline-policy";
import { ARTICLE_RUNTIME_VERSION } from "@/lib/article-runtime-policy";
import {
  readArticlePageSignals,
  type ArticlePageSignals,
  type SearchSignals,
} from "@/lib/article-autopilot-gsc.server";
import { selectEditorialTopics } from "@/lib/article-editorial-opportunities";

type InventoryRow = {
  id: string;
  url: string;
  title: string;
  owned: boolean;
  publishedAt: string | null;
  heroUrl?: string;
};
type ObservationClaim = {
  key: string;
  kind: "daily" | "weekly" | "monthly";
  period: string;
  inventory: InventoryRow[];
  technical: unknown;
};

/** Missing top rows are unknown, not zero. Only overlapping measured pages can decay. */
export function articleDecayRecommendations(
  current: ArticlePageSignals,
  previous: ArticlePageSignals,
  inventory: InventoryRow[],
) {
  if (current.state !== "available" || previous.state !== "available")
    return { state: "unavailable", recommendations: [] };
  const before = new Map(previous.pages.map((p) => [p.url, p]));
  const published = new Map(inventory.map((p) => [p.url, p]));
  const recommendations = current.pages
    .flatMap((page) => {
      const prior = before.get(page.url),
        article = published.get(page.url);
      if (
        !prior ||
        !article ||
        prior.impressions < 100 ||
        prior.clicks < 10 ||
        page.clicks > prior.clicks * 0.7
      )
        return [];
      return [
        {
          articleId: article.id,
          url: page.url,
          currentClicks: page.clicks,
          previousClicks: prior.clicks,
          currentImpressions: page.impressions,
          previousImpressions: prior.impressions,
          action: article.owned ? "source_and_intent_refresh_review" : "manual_editor_review_only",
        },
      ];
    })
    .sort((a, b) => b.previousClicks - b.currentClicks - (a.previousClicks - a.currentClicks))
    .slice(0, 12);
  return { state: "observed_top_rows_only", recommendations };
}

/** Runs through the existing leased maintenance tick; writes planning evidence only. */
export async function runArticleRuntimeObservation(
  db: typeof supabaseAdmin,
  env: Record<string, string | undefined>,
  work: ArticlePipelineWork,
  signals: SearchSignals,
  request: typeof fetch = fetch,
) {
  if (!work.runtimeEnabled || work.stage !== "maintenance" || !articleStageFits(work, 20_000))
    return { state: "not_due" };
  const claimed: ArticleRpcResult = await db.rpc(
    "omni_article_runtime_observation_claim" as never,
    { p_lease: work.lease } as never,
  );
  if (claimed.error) return { state: "receipt_unavailable" };
  if (!claimed.data) return { state: "not_due" };
  const claim = claimed.data as ObservationClaim;
  const inventoryComplete = claim.inventory.length <= 1000;
  const offset = Math.floor(Date.now() / 86_400_000) % Math.max(1, claim.inventory.length);
  const technicalTarget = claim.kind === "daily" ? claim.inventory[offset] : undefined;
  const publicProbe = technicalTarget
    ? await observeArticlePublicEvidence(
        technicalTarget.url.split("/blog/")[1],
        technicalTarget.title,
        request,
        technicalTarget.heroUrl,
      )
    : null;
  let traffic: Record<string, unknown> = { state: "not_requested_for_daily_check" };
  if (claim.kind !== "daily") {
    const reads = await Promise.allSettled([
      readArticlePageSignals(env, 0, request),
      readArticlePageSignals(env, 1, request),
    ]);
    const current: ArticlePageSignals =
      reads[0].status === "fulfilled"
        ? reads[0].value
        : { state: "unavailable" as const, reason: "connector_error", pages: [] };
    const previous: ArticlePageSignals =
      reads[1].status === "fulfilled"
        ? reads[1].value
        : { state: "unavailable" as const, reason: "connector_error", pages: [] };
    traffic = {
      current,
      previous,
      decay: inventoryComplete
        ? articleDecayRecommendations(current, previous, claim.inventory)
        : { state: "inventory_incomplete", recommendations: [] },
    };
  }
  const clusters =
    signals.state === "available"
      ? selectEditorialTopics(signals.keywords, 8).map((topic) => ({
          query: topic.query,
          intent: topic.intent,
          sport: topic.sport,
          nextAction: topic.nextAction,
          impressions: topic.impressions,
          clicks: topic.clicks,
          coverage: inventoryComplete
            ? claim.inventory.some((a) => a.title.toLowerCase().includes(topic.query.toLowerCase()))
              ? "title_match_requires_intent_review"
              : "candidate_gap_requires_brief_review"
            : "unknown_inventory_incomplete",
        }))
      : [];
  const evidence = {
    version: ARTICLE_RUNTIME_VERSION,
    observedAt: new Date().toISOString(),
    period: claim.period,
    kind: claim.kind,
    geography: "site_wide_country_not_filtered",
    searchDateTimeZone: "America/Los_Angeles",
    inventoryComplete,
    inventoryScope: "published_articles",
    dailyPublicProbe: {
      coverage: "one_rotating_page_plus_all_new_publication_receipts_not_full_site_audit",
      result: publicProbe,
    },
    technical: claim.technical,
    traffic,
    clusters,
    keywordEvidence:
      signals.state === "available"
        ? { state: "observed_visibility_top_queries", start: signals.start, end: signals.end }
        : signals,
    organicRevenue: {
      state: "unavailable",
      reason: "verified_organic_session_to_authoritative_money_attribution_required",
    },
    strategy:
      "Review observed gaps and decaying pages; improve current source evidence and differentiated intent before requesting a bounded revision. No autonomous edit of existing manual or published prose.",
    indexing:
      "Public HTTP/SSR receipts show availability and indexability only. Sitemap submission is discovery; GSC observed impressions show search visibility, not exhaustive indexing or guaranteed ranking.",
  };
  // Keep private observations bounded; large page responses are summarized to
  // periods, measured-row counts and actual decay recommendations before save.
  if ("current" in traffic) {
    const summarize = (v: unknown) => {
      const s = v as ArticlePageSignals;
      return s.state === "available"
        ? {
            state: s.state,
            start: s.start,
            end: s.end,
            observedPages: s.pages.length,
            coverage: s.coverage,
          }
        : s;
    };
    traffic.current = summarize(traffic.current);
    traffic.previous = summarize(traffic.previous);
  }
  const saved: ArticleRpcResult = await db.rpc(
    "omni_article_runtime_observation_finish" as never,
    { p_lease: work.lease, p_key: claim.key, p_evidence: evidence } as never,
  );
  return {
    state: saved.error || saved.data !== true ? "receipt_unavailable" : "recorded",
    kind: claim.kind,
  };
}
