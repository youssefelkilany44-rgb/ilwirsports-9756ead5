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
