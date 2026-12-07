/**
 * Daily keyword harvest. Service-role, insert-only, NO AI calls, NO article writes.
 * Output is research rows in article_agent_memory, consumed (when the flag is on)
 * by article-editorial-autocomplete-policy.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sha256Hex } from "@/lib/sha256";
import { harvestPlan } from "@/lib/article-keyword-harvest";
import {
  dayOfYear, parseHarvestMarkets, planHarvest, seedsPerRun,
} from "@/lib/article-keyword-seeds";
import type { HarvestSeedOutcome } from "@/lib/article-keyword-harvest";

type Db = typeof supabaseAdmin;
export type KeywordHarvestResult = {
  seeds: number;
  harvested: number;
  kept: number;
  stored: number;
  failedSeeds: number;
  emptySeeds: number;
  outcomes: HarvestSeedOutcome[];
};

export const autocompleteTopicKey = (query: string): string =>
  "ac:" + sha256Hex(query.toLowerCase().trim()).slice(0, 18);

export async function runKeywordHarvest(
  db: Db = supabaseAdmin,
  env: Record<string, string | undefined> = process.env,
  fetchFn: typeof fetch = globalThis.fetch,
  now: Date = new Date(),
  sleep?: (ms: number) => Promise<void>,
): Promise<KeywordHarvestResult> {
  const count = seedsPerRun(env.ILWIR_KEYWORD_HARVEST_SEEDS);
  const markets = parseHarvestMarkets(env.ILWIR_KEYWORD_HARVEST_MARKETS);
  const plan = planHarvest(dayOfYear(now), count, markets);
  const { signals, harvested, failedSeeds, outcomes } = await harvestPlan(plan, fetchFn, sleep);
  const emptySeeds = outcomes.filter((o) => !o.error && o.kept === 0).length;

  // Visibility: a zero-yield run must be diagnosable from logs alone.
  const logLine = {
    seeds: plan.length,
    harvested,
    kept: signals.length,
    failedSeeds,
    emptySeeds,
    sampleErrors: outcomes.filter((o) => o.error).slice(0, 5).map((o) => `${o.seed}:${o.error}`),
  };
  if (failedSeeds > 0 || signals.length === 0) {
    console.warn("[keyword-harvest] low-yield run", logLine);
  } else {
    console.info("[keyword-harvest] run", logLine);
  }

  // One row per distinct query; first market that heard it wins.
  const byKey = new Map<string, (typeof signals)[number]>();
  for (const s of signals) {
    const key = autocompleteTopicKey(s.query);
    if (!byKey.has(key)) byKey.set(key, s);
  }
  const keys = [...byKey.keys()];
  const result: KeywordHarvestResult = {
    seeds: plan.length,
    harvested,
    kept: keys.length,
    stored: 0,
    failedSeeds,
    emptySeeds,
    outcomes,
  };
  if (!keys.length) return result;

  const { data: known, error: knownError } = await db
    .from("article_agent_memory" as never)
    .select("topic_key").in("topic_key", keys);
  if (knownError) throw new Error("keyword_harvest_dedupe_unavailable");
  const have = new Set(((known ?? []) as Array<{ topic_key: string }>).map((r) => r.topic_key));

  const next = new Date(now.getTime() + 24 * 3_600_000).toISOString();
  for (const key of keys) {
    if (have.has(key)) continue;
    const s = byKey.get(key)!;
    const { error } = await db.from("article_agent_memory" as never).insert({
      topic_key: key,
      kind: "research",
      state: "research",
      keywords: [s.query],
      last_action: "autocomplete_observed",
      last_reason: ("seed:" + s.seed + ";gl:" + s.market.gl).slice(0, 320),
      checked_at: now.toISOString(),
      next_review_at: next,
    } as never);
    if (!error) result.stored++;
    else if ((error as { code?: string }).code !== "23505") {
      console.warn("[keyword-harvest] insert failed", (error as { code?: string }).code ?? "unknown");
    }
  }
  return result;
}
