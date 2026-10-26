/**
 * Contract C3 — the single source of truth for league standings ordering.
 *
 * Two independent sorts used to decide who sits where on the table and who
 * qualifies for the playoff: one inline in the standings render, one inline in
 * `closeLeagueSeason`. Two sorts deciding the same thing is one sort too many —
 * they can drift. This module is the one comparator both call, so the table a
 * captain sees and the seeds a playoff is built from can no longer disagree.
 *
 * This module orders standings; it never computes them. `recompute_league_standings`
 * owns the points arithmetic (S9). Do not move points math into TypeScript here.
 */

/** Bumped whenever the ordering rule changes; stamped onto every snapshot (N4). */
export const ORDERING_VERSION = "v1-pts-gd-gs-h2h";

/**
 * The minimum a row needs to be ordered. Both call sites carry more than this
 * (played/won/drawn/lost, team badges, …); the comparator reads only these.
 * `name` drives the alphabetical tie-break and is optional — a row without one
 * still orders deterministically because `team_id` is the ultimate discriminator.
 */
export interface StandingRow {
  team_id: string;
  points: number;
  goals_for: number;
  goals_against: number;
  name?: string | null;
}

/**
 * Head-to-head record between pairs of teams. `h2h[a][b]` is the number of
 * points team `a` took off team `b` across their direct meetings; `h2h[b][a]`
 * is the reverse. A pair with no meetings — or a level record — contributes
 * nothing, and ordering falls through to the next tie-break.
 *
 * Head-to-head is new behaviour (T2) with no live source yet: it is derived
 * from fixtures, which neither the render nor playoff seeding fetches today.
 * The comparator therefore takes it as an optional argument. When a caller
 * builds and supplies the index, it ranks; when none is supplied, the rule is
 * simply points → goal difference → goals scored → name.
 */
export type HeadToHeadIndex = Record<string, Record<string, number>>;

export interface FixtureWithScore {
  home_team_id?: string | null;
  away_team_id?: string | null;
  home_score?: number | null;
  away_score?: number | null;
  status?: string | null;
}

/**
 * The statuses that mean "this fixture happened and its score counts".
 *
 * `league_fixtures` stores **"played"** - every call site queries
 * `.eq("status", "played")` (season-close, leagues.functions, both MCP tools and
 * the league route). An earlier version of this filter accepted only
 * "completed", so every fixture the callers fetched was then discarded here and
 * the head-to-head index was silently empty everywhere. The unit test passed
 * because it hand-fed "completed" rows, which no query ever returns.
 *
 * Both words appear in the migrations, so both are accepted rather than picking
 * one and breaking the other.
 */
const PLAYED_FIXTURE_STATUSES = new Set(["played", "completed"]);

/**
 * Builds a pairwise HeadToHeadIndex from completed league fixtures.
 * Default winPts = 3, drawPts = 1 (can be configured by sport config).
 */
export function buildHeadToHeadIndex(
  fixtures: FixtureWithScore[] | null | undefined,
  winPts = 3,
  drawPts = 1,
): HeadToHeadIndex {
  const h2h: HeadToHeadIndex = {};
  if (!fixtures || !Array.isArray(fixtures)) return h2h;

  for (const f of fixtures) {
    if (f.status && !PLAYED_FIXTURE_STATUSES.has(f.status)) continue;
    if (f.home_score == null || f.away_score == null) continue;
    const h = f.home_team_id;
    const a = f.away_team_id;
    if (!h || !a) continue;

    h2h[h] ??= {};
    h2h[a] ??= {};
    h2h[h][a] ??= 0;
    h2h[a][h] ??= 0;

    if (f.home_score > f.away_score) {
      h2h[h][a] += winPts;
    } else if (f.home_score < f.away_score) {
      h2h[a][h] += winPts;
    } else {
      h2h[h][a] += drawPts;
      h2h[a][h] += drawPts;
    }
  }

  return h2h;
}

/**
 * Order two standings rows. Returns <0 when `a` ranks above `b`, >0 when below,
 * and 0 only for the same team.
 *
 * Rule (contract C3, S9, T2): points → goal difference → goals scored →
 * head-to-head → name. `team_id` is a final, unique discriminator so ties never
 * depend on the stability of the surrounding `Array.prototype.sort` (guarantee 3).
 */
export function compareStandings(
  a: StandingRow,
  b: StandingRow,
  h2h?: HeadToHeadIndex,
): number {
  // 1. Points — more is better.
  if (b.points !== a.points) return b.points - a.points;

  // 2. Goal difference.
  const gdA = a.goals_for - a.goals_against;
  const gdB = b.goals_for - b.goals_against;
  if (gdB !== gdA) return gdB - gdA;

  // 3. Goals scored.
  if (b.goals_for !== a.goals_for) return b.goals_for - a.goals_for;

  // 4. Head-to-head — only when the caller has built the index.
  if (h2h) {
    const aVsB = h2h[a.team_id]?.[b.team_id] ?? 0;
    const bVsA = h2h[b.team_id]?.[a.team_id] ?? 0;
    if (aVsB !== bVsA) return bVsA - aVsB;
  }

  // 5. Name — alphabetical, case-insensitive.
  const nameA = (a.name ?? "").toLowerCase();
  const nameB = (b.name ?? "").toLowerCase();
  if (nameA !== nameB) return nameA < nameB ? -1 : 1;

  // Ultimate discriminator: a unique, stable key so the order is a total order
  // and identical rows can never be reshuffled by an unstable sort.
  if (a.team_id !== b.team_id) return a.team_id < b.team_id ? -1 : 1;
  return 0;
}

// ─── v2 (spec 024 FR-037) ────────────────────────────────────────────────────
// Additive. v1 above is the default and is not touched. A season opts into v2
// through `league_seasons.tiebreak_version`; the caller passes that value here.

/** Version string for the v2 tie-break (points, GD, GS, head-to-head, fair play, staff). */
export const ORDERING_VERSION_V2 = "v2-pts-gd-gs-h2h-fairplay";

export type TiebreakVersion = typeof ORDERING_VERSION | typeof ORDERING_VERSION_V2;

/** A row that may carry card counts for the fair-play rung. Missing counts read as zero. */
export interface StandingRowV2 extends StandingRow {
  yellow_cards?: number | null;
  red_cards?: number | null;
}

/**
 * Fair-play points: one per yellow card, three per red (a red is treated as
 * three yellows, O-2). Fewer points ranks higher.
 */
export function fairPlayPoints(row: StandingRowV2): number {
  const yellows = Math.max(0, Number(row.yellow_cards) || 0);
  const reds = Math.max(0, Number(row.red_cards) || 0);
  return yellows + 3 * reds;
}

const goalDifference = (r: StandingRow) => r.goals_for - r.goals_against;

/** Points, then goal difference, then goals scored. Never reordered by v2. */
function countingCompare(a: StandingRow, b: StandingRow): number {
  if (b.points !== a.points) return b.points - a.points;
  const gd = goalDifference(b) - goalDifference(a);
  if (gd !== 0) return gd;
  return b.goals_for - a.goals_for;
}

/** Placeholder order for still-tied teams: name then team_id. Not a ranking decision. */
function placeholderCompare(a: StandingRow, b: StandingRow): number {
  const nameA = (a.name ?? "").toLowerCase();
  const nameB = (b.name ?? "").toLowerCase();
  if (nameA !== nameB) return nameA < nameB ? -1 : 1;
  if (a.team_id !== b.team_id) return a.team_id < b.team_id ? -1 : 1;
  return 0;
}

/** Splits an already-ordered list into runs where `same` holds between neighbours. */
function runsOf<T>(items: T[], same: (a: T, b: T) => boolean): T[][] {
  const runs: T[][] = [];
  for (const item of items) {
    const last = runs[runs.length - 1];
    if (last && same(last[0], item)) last.push(item);
    else runs.push([item]);
  }
  return runs;
}

type FlaggedRow<R> = R & { staff_decision_required: boolean };

/**
 * Orders one group of teams level on points, GD and GS.
 * 1. Head-to-head: each team's points against the others in the group (a mini
 *    league). Higher ranks first.
 * 2. Fair play: fewer fair-play points ranks first, within each head-to-head run.
 * 3. Anything still level is flagged `staff_decision_required` and listed in
 *    placeholder order.
 */
function resolveTieGroup<R extends StandingRowV2>(
  group: R[],
  h2h: HeadToHeadIndex | undefined,
): FlaggedRow<R>[] {
  if (group.length === 1) return [{ ...group[0], staff_decision_required: false }];

  const miniPoints = new Map<string, number>();
  for (const m of group) {
    let total = 0;
    for (const o of group) {
      if (o.team_id === m.team_id) continue;
      total += h2h?.[m.team_id]?.[o.team_id] ?? 0;
    }
    miniPoints.set(m.team_id, total);
  }

  const byH2H = [...group].sort(
    (a, b) => (miniPoints.get(b.team_id) ?? 0) - (miniPoints.get(a.team_id) ?? 0),
  );

  const out: FlaggedRow<R>[] = [];
  const sameMini = (a: R, b: R) => miniPoints.get(a.team_id) === miniPoints.get(b.team_id);
  for (const h2hRun of runsOf(byH2H, sameMini)) {
    const byFairPlay = [...h2hRun].sort((a, b) => fairPlayPoints(a) - fairPlayPoints(b));
    for (const fpRun of runsOf(byFairPlay, (a, b) => fairPlayPoints(a) === fairPlayPoints(b))) {
      if (fpRun.length === 1) {
        out.push({ ...fpRun[0], staff_decision_required: false });
      } else {
        const placeholder = [...fpRun].sort(placeholderCompare);
        for (const r of placeholder) out.push({ ...r, staff_decision_required: true });
      }
    }
  }
  return out;
}

export interface OrderStandingsOptions {
  /** Head-to-head index. Optional; without it the head-to-head rung is skipped. */
  h2h?: HeadToHeadIndex;
  /** Season tie-break version. Omitted means v1. */
  tiebreak_version?: TiebreakVersion;
}

/**
 * Orders standings for one season.
 *
 * - `v1` (default): exactly `[...rows].sort(compareStandings)`. Output is
 *   identical to the pre-v2 behaviour; rows are not flagged.
 * - `v2`: points, GD and GS are never reordered. Teams level on all three are
 *   ordered by head-to-head mini-league points, then by fair play (fewest
 *   cards, red = 3 yellows). Teams still level are flagged
 *   `staff_decision_required: true` and shown in placeholder order.
 *
 * Does not mutate `rows`.
 */
export function orderStandings<R extends StandingRowV2>(
  rows: readonly R[],
  options?: OrderStandingsOptions & { tiebreak_version?: typeof ORDERING_VERSION },
): R[];
export function orderStandings<R extends StandingRowV2>(
  rows: readonly R[],
  options: OrderStandingsOptions & { tiebreak_version: typeof ORDERING_VERSION_V2 },
): FlaggedRow<R>[];
export function orderStandings<R extends StandingRowV2>(
  rows: readonly R[],
  options: OrderStandingsOptions = {},
): R[] | FlaggedRow<R>[] {
  const { h2h, tiebreak_version } = options;

  if (tiebreak_version !== ORDERING_VERSION_V2) {
    return [...rows].sort((a, b) => compareStandings(a, b, h2h));
  }

  const sorted = [...rows].sort((a, b) => countingCompare(a, b) || placeholderCompare(a, b));
  const out: FlaggedRow<R>[] = [];
  for (const group of runsOf(sorted, (a, b) => countingCompare(a, b) === 0)) {
    out.push(...resolveTieGroup(group, h2h));
  }
  return out;
}
