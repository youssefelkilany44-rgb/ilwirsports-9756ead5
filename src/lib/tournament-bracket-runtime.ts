/**
 * WORKER B (Wave 2 · W3 competition) — Tournament bracket RUNTIME composer.
 *
 * Pure, no I/O. `tournament-bracket.ts` was consumed at runtime only by
 * `knockoutWinner` (score advancement); `generateSingleElim`,
 * `generateRoundRobin`, `seededShuffle` and `groupStandings` had zero runtime
 * consumers — the DB bracket in `generateBracket` pairs insertion order with
 * no seeding ceremony and no preview. This module is the read-only consumer:
 * organizers preview the deterministic draw before generating it.
 *
 * Determinism contract (matches the pure module): same (teams, tournament id)
 * → same draw. No nondeterministic RNG, no clock reads. Input order is
 * normalized to (seed, id) so the preview agrees with itself regardless of
 * SELECT order.
 */
import {
  generateRoundRobin,
  generateSingleElim,
  groupStandings,
  type Bracket,
  type RoundRobinFixture,
  type SeedEntry,
} from "@/lib/tournament-bracket";

export interface PreviewTeam {
  id: string;
  name: string;
  /** Registration order (1-based). Doubles as the draw seed. */
  seed: number;
}

export function orderTeamsForDraw(teams: PreviewTeam[]): PreviewTeam[] {
  return [...teams].sort((a, b) => a.seed - b.seed || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export interface SingleElimPreview {
  kind: "single_elim";
  bracket: Bracket;
  /** Match ids that are first-round byes (single entrant advances). */
  byes: string[];
  /** Draw order, top seed first — byes belong to these first. */
  drawOrder: string[];
}

export interface RoundRobinPreview {
  kind: "round_robin";
  fixtures: RoundRobinFixture[];
  rounds: number;
}

export type BracketPreview = SingleElimPreview | RoundRobinPreview;

/**
 * Deterministic draw preview. `tournamentId` is the shuffle seed (stable per
 * tournament); explicit seed order (registration order) is honoured, so byes
 * go to the top seeds first — never random.
 */
export function previewDraw(
  tournamentId: string,
  format: "single_elim" | "round_robin",
  teams: PreviewTeam[],
  opts: { thirdPlace?: boolean; homeAndAway?: boolean } = {},
): BracketPreview {
  if (teams.length < 2) throw new Error("Need at least 2 teams");
  const ordered = orderTeamsForDraw(teams);
  const entrants: SeedEntry[] = ordered.map((t) => ({ id: t.id, name: t.name }));
  if (format === "single_elim") {
    const bracket = generateSingleElim(entrants, {
      seed: tournamentId,
      seedOrder: ordered.map((t) => t.id),
      thirdPlace: opts.thirdPlace,
    });
    return {
      kind: "single_elim",
      bracket,
      byes: bracket.matches.filter((m) => m.bye).map((m) => m.id),
      drawOrder: ordered.map((t) => t.id),
    };
  }
  const fixtures = generateRoundRobin(entrants, {
    seed: tournamentId,
    homeAndAway: opts.homeAndAway,
  });
  return {
    kind: "round_robin",
    fixtures,
    rounds: fixtures.length === 0 ? 0 : Math.max(...fixtures.map((f) => f.round)),
  };
}

/** Empty table for an unplayed round robin, ordered by seed (tie-break base). */
export function previewGroupTable(teams: PreviewTeam[], fixtures: RoundRobinFixture[]) {
  const ids = orderTeamsForDraw(teams).map((t) => t.id);
  return groupStandings(
    ids,
    fixtures,
    [],
    ids,
  );
}
