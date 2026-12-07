/**
 * Pure keyword harvester: Google Autocomplete suggestions as DEMAND SIGNALS.
 *
 * A suggestion is not traffic evidence and not a factual source. Rows carry
 * zero clicks/impressions on purpose. Raw suggestions are never placed into
 * prompts, slugs, titles or metadata (same rule as article-editorial-gsc-queue).
 */
import { SPORT, UNSAFE, type KeywordSignal } from "@/lib/article-editorial-opportunities";
import { FORBIDDEN } from "@/lib/article-editorial-gsc-queue";
import type { HarvestMarket } from "@/lib/article-keyword-seeds";

export type HarvestedSignal = KeywordSignal & {
  source: "google_autocomplete";
  market: HarvestMarket;
  seed: string;
};

/** Per-seed outcome so a quiet harvest is diagnosable from the run log/response. */
export type HarvestSeedOutcome = {
  seed: string;
  gl: string;
  raw: number;
  kept: number;
  error?: string;
};

export const HARVEST_MIN_DELAY_MS = 150;
export const HARVEST_TIMEOUT_MS = 5_000;

export function suggestUrl(seed: string, market: HarvestMarket): string {
  return (
    "https://suggestqueries.google.com/complete/search?client=firefox&hl=" +
    encodeURIComponent(market.hl) + "&gl=" + encodeURIComponent(market.gl) +
    "&q=" + encodeURIComponent(seed)
  );
}

/** Parses the firefox-client tuple: [query, [suggestion, ...], ...]. Anything else yields []. */
export function parseSuggestions(payload: unknown): string[] {
  if (!Array.isArray(payload) || !Array.isArray(payload[1])) return [];
  return payload[1].filter((v): v is string => typeof v === "string").slice(0, 20);
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** One seed, one market. Throws on network/HTTP failure so the caller can fail closed per seed. */
export async function harvestSuggestions(
  seed: string,
  market: HarvestMarket,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<string[]> {
  const res = await fetchFn(suggestUrl(seed, market), {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(HARVEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error("suggest_http_" + res.status);
  return parseSuggestions(await res.json());
}

export function normalizeQuery(q: string): string {
  return q.toLowerCase().trim().replace(/\s+/g, " ");
}

/** Same predicates as the GSC research path: no PII/URLs, a known sport, safe educational intent, bounded length. */
export function screenSuggestions(list: readonly string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const raw of list) {
    if (typeof raw !== "string") continue;
    const q = normalizeQuery(raw);
    if (q.length < 6 || q.length > 100) continue;
    if (UNSAFE.test(q) || FORBIDDEN.test(q)) continue;
    if (!SPORT.test(q)) continue;
    if (!/^[\p{L}\p{N}\s\-&+'.,]+$/u.test(q)) continue;
    if (seen.has(q)) continue;
    seen.add(q);
    kept.push(q);
  }
  return kept;
}

export async function harvestPlan(
  plan: ReadonlyArray<{ seed: string; market: HarvestMarket }>,
  fetchFn: typeof fetch = globalThis.fetch,
  sleep: (ms: number) => Promise<void> = defaultSleep,
): Promise<{ signals: HarvestedSignal[]; harvested: number; failedSeeds: number; outcomes: HarvestSeedOutcome[] }> {
  const signals: HarvestedSignal[] = [];
  const outcomes: HarvestSeedOutcome[] = [];
  let harvested = 0;
  let failedSeeds = 0;
  for (let i = 0; i < plan.length; i++) {
    if (i > 0) await sleep(HARVEST_MIN_DELAY_MS);
    const { seed, market } = plan[i];
    try {
      const raw = await harvestSuggestions(seed, market, fetchFn);
      harvested += raw.length;
      const kept = screenSuggestions(raw);
      for (const query of kept) {
        signals.push({ query, clicks: 0, impressions: 0, ctr: 0, position: 0, source: "google_autocomplete", market, seed });
      }
      outcomes.push({ seed, gl: market.gl, raw: raw.length, kept: kept.length });
    } catch (e) {
      failedSeeds++; // fail closed: this seed contributes nothing, but the failure stays visible
      outcomes.push({
        seed,
        gl: market.gl,
        raw: 0,
        kept: 0,
        error: e instanceof Error ? e.message : "unknown",
      });
    }
  }
  return { signals, harvested, failedSeeds, outcomes };
}
