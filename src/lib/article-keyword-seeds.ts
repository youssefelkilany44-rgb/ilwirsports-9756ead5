/**
 * Seed matrix for the keyword harvester. Pure and deterministic.
 *
 * Seeds keep a Malaysia context for guide production. Market variants (gl/hl)
 * widen what the harvester LISTENS to; they never create market pages.
 */
export const SEED_SPORTS = ["futsal", "football", "badminton", "padel", "pickleball", "basketball"] as const;
export const SEED_CONTEXTS = ["malaysia", "kuala lumpur", "petaling jaya", "subang", "penang", "johor bahru"] as const;
/**
 * Autocomplete prefix matrix. Google Autocomplete completes prefixes people
 * are still typing; a fully typed-out phrase returns []. Live proof
 * (2026-12-07): the old "sport + city + intent" long-tail seeds harvested
 * zero suggestions across two daily runs, while the shapes below return
 * 4-10 suggestions each (verified against suggestqueries.google.com):
 *   - sport + context          ("futsal malaysia")
 *   - how to organize {sport}
 *   - {sport} for beginners
 *   - {sport} kit
 */
/**
 * Sport × city alignment (QA diagnosis 2026-12-09): pair sports only with
 * places that have real clubs/sessions. Badminton pairs with Petaling Jaya
 * (its real scene); padel/pickleball/basketball are held out of Kuala Lumpur
 * until real clubs/sessions exist there. Non-city contexts ("malaysia")
 * stay for every sport.
 */
const SPORT_CONTEXT_PAIRS: ReadonlyArray<readonly [string, string]> = SEED_SPORTS.flatMap((sport) =>
  SEED_CONTEXTS.filter((ctx) => {
    if (ctx === "malaysia") return true;
    if (sport === "badminton") return ctx === "petaling jaya";
    if ((sport === "padel" || sport === "pickleball" || sport === "basketball") && ctx === "kuala lumpur") return false;
    return true;
  }).map((ctx) => [sport, ctx] as const),
);

export const SEED_MATRIX: readonly string[] = [
  ...SPORT_CONTEXT_PAIRS.map(([sport, ctx]) => `${sport} ${ctx}`),
  ...SEED_SPORTS.map((sport) => `how to organize ${sport}`),
  ...SEED_SPORTS.map((sport) => `${sport} for beginners`),
  ...SEED_SPORTS.map((sport) => `${sport} kit`),
  // Facet-shaped prefixes (R236). The editorial lane can only turn an observed
  // suggestion into a topic when the phrase names one of its fixed facets, and
  // the plain "sport + place" seeds above never do. These prefixes ask
  // Autocomplete for the phrasings the facet templates actually answer, so real
  // demand can refill the queue instead of the curated bank running dry.
  ...SEED_SPORTS.flatMap((sport) => [
    `${sport} rotation`,
    `${sport} substitutions`,
    `${sport} warm up`,
    `${sport} referee`,
  ]),
];

export type HarvestMarket = { gl: string; hl: string };
export const DEFAULT_HARVEST_MARKETS: readonly HarvestMarket[] = [
  { gl: "my", hl: "en" }, { gl: "my", hl: "ms" }, { gl: "sg", hl: "en" }, { gl: "id", hl: "id" },
  { gl: "au", hl: "en" }, { gl: "gb", hl: "en" }, { gl: "us", hl: "en" }, { gl: "ae", hl: "en" },
  { gl: "sa", hl: "en" }, { gl: "sa", hl: "ar" },
];

export const DEFAULT_SEEDS_PER_RUN = 40;
export const MAX_SEEDS_PER_RUN = 120;

export function seedsPerRun(value: string | undefined): number {
  if (value === undefined || value.trim() === "") return DEFAULT_SEEDS_PER_RUN;
  if (!/^[0-9]+$/.test(value.trim())) return DEFAULT_SEEDS_PER_RUN;
  return Math.max(1, Math.min(MAX_SEEDS_PER_RUN, Number(value)));
}

/** ILWIR_KEYWORD_HARVEST_MARKETS: JSON array of {gl,hl}. Invalid input falls back to the default list. */
export function parseHarvestMarkets(value: string | undefined): readonly HarvestMarket[] {
  if (!value || !value.trim()) return DEFAULT_HARVEST_MARKETS;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return DEFAULT_HARVEST_MARKETS;
    const ok = parsed.filter(
      (m): m is HarvestMarket =>
        !!m && typeof m === "object" &&
        typeof (m as HarvestMarket).gl === "string" && /^[a-z]{2}$/.test((m as HarvestMarket).gl) &&
        typeof (m as HarvestMarket).hl === "string" && /^[a-z]{2}(-[A-Za-z]{2})?$/.test((m as HarvestMarket).hl),
    ).slice(0, 20);
    return ok.length ? ok : DEFAULT_HARVEST_MARKETS;
  } catch {
    return DEFAULT_HARVEST_MARKETS;
  }
}

export function dayOfYear(date: Date): number {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  return Math.floor((date.getTime() - start) / 86_400_000);
}

/**
 * The day's work: `count` (seed, market) pairs. Markets rotate across the run
 * and seeds advance by day-of-year, so the matrix is covered across days.
 */
export function planHarvest(
  day: number,
  count: number,
  markets: readonly HarvestMarket[] = DEFAULT_HARVEST_MARKETS,
): Array<{ seed: string; market: HarvestMarket }> {
  const n = Math.max(0, Math.min(MAX_SEEDS_PER_RUN, Math.floor(count)));
  if (!markets.length) return [];
  const out: Array<{ seed: string; market: HarvestMarket }> = [];
  for (let i = 0; i < n; i++) {
    const idx = (day * n + i) % SEED_MATRIX.length;
    // Shift the market by day so a seed is heard in different markets over time.
    out.push({ seed: SEED_MATRIX[idx], market: markets[(i + day) % markets.length] });
  }
  return out;
}

