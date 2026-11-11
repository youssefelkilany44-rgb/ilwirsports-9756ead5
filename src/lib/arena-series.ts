/** Offline-only, standalone Arena multi-game ledger. No network or session writes. */
import type { ArenaLocalEvent } from "@/lib/arena-local-events";
import { isArenaGoal, isArenaPlayer, type ArenaGoal, type ArenaPlayer } from "@/lib/arena-player-goals";

export type ArenaGameRecord = {
  game: number;
  leftName: string;
  rightName: string;
  leftColor: string;
  rightColor: string;
  leftScore: number;
  rightScore: number;
  leftFouls: number;
  rightFouls: number;
  leftReds: number;
  rightReds: number;
  history: ArenaLocalEvent[];
  leftPlayers?: ArenaPlayer[];
  rightPlayers?: ArenaPlayer[];
  goals?: ArenaGoal[];
  duration: number;
  completed: boolean;
  savedAt: number;
};
export type ArenaSource = Omit<ArenaGameRecord, "completed" | "savedAt"> & {
  gameCompleted?: boolean;
};
export type ArenaStanding = {
  name: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
};
const safeScore = (v: number) => Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
export function captureArenaGame(state: ArenaSource, completed = Boolean(state.gameCompleted), at = Date.now()): ArenaGameRecord {
  return {
    game: state.game,
    leftName: state.leftName,
    rightName: state.rightName,
    leftColor: state.leftColor,
    rightColor: state.rightColor,
    leftScore: safeScore(state.leftScore),
    rightScore: safeScore(state.rightScore),
    leftFouls: safeScore(state.leftFouls),
    rightFouls: safeScore(state.rightFouls),
    leftReds: safeScore(state.leftReds),
    rightReds: safeScore(state.rightReds),
    history: [...state.history],
    leftPlayers: [...(state.leftPlayers ?? [])],
    rightPlayers: [...(state.rightPlayers ?? [])],
    goals: [...(state.goals ?? [])],
    duration: state.duration,
    completed,
    savedAt: at,
  };
}
export function upsertArenaGame(existing: ArenaGameRecord[], record: ArenaGameRecord): ArenaGameRecord[] {
  return [...existing.filter((game) => game.game !== record.game), record].sort((a, b) => a.game - b.game);
}
/** Remove one local result; callers recalculate standings from the remaining completed games. */
export function removeArenaGame(existing: readonly ArenaGameRecord[], gameNumber: number): ArenaGameRecord[] {
  return existing.filter((row) => row.game !== gameNumber);
}
/** Exclude an intentionally deleted empty current slot until the user starts a new play. */
export function visibleArenaGames(
  existing: readonly ArenaGameRecord[], current: ArenaSource, hideEmptyCurrentRecord: boolean,
): ArenaGameRecord[] {
  return hideEmptyCurrentRecord
    ? [...existing].sort((a, b) => a.game - b.game)
    : upsertArenaGame([...existing], captureArenaGame(current));
}
export function restoreArenaGame(record: ArenaGameRecord) {
  const { savedAt, completed, ...rest } = record;
  void savedAt;
  return {
    ...rest,
    history: [...record.history],
    leftPlayers: [...(record.leftPlayers ?? [])],
    rightPlayers: [...(record.rightPlayers ?? [])],
    goals: [...(record.goals ?? [])],
    gameCompleted: completed,
  };
}
export function arenaStandings(games: readonly ArenaGameRecord[]): ArenaStanding[] {
  const teams = new Map<string, ArenaStanding>();
  function entry(name: string): ArenaStanding {
    const normalized = name.trim().replace(/\s+/g, " ") || "Unnamed team";
    const key = normalized.toLocaleLowerCase("en");
    let team = teams.get(key);
    if (!team) {
      team = { name: normalized, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, gd: 0, points: 0 };
      teams.set(key, team);
    }
    return team;
  }
  for (const game of games) {
    if (!game.completed) continue; // An unfinished game must not change the standings.
    if (game.leftName.trim().toLocaleLowerCase("en") === game.rightName.trim().toLocaleLowerCase("en")) continue;
    const left = entry(game.leftName);
    const right = entry(game.rightName);
    if (left === right) continue; // Do not award points for an invalid same-team fixture.
    const home = safeScore(game.leftScore);
    const away = safeScore(game.rightScore);
    left.played++; right.played++;
    left.gf += home; left.ga += away;
    right.gf += away; right.ga += home;
    if (home > away) {
      left.won++; left.points += 3; right.lost++;
    } else if (home < away) {
      right.won++; right.points += 3; left.lost++;
    } else {
      left.drawn++; right.drawn++; left.points++; right.points++;
    }
  }
  return [...teams.values()].map(team => ({ ...team, gd: team.gf - team.ga }))
    .sort((a,b) => b.points - a.points || b.gd - a.gd || b.gf - a.gf || a.name.localeCompare(b.name));
}
export function isArenaGameRecord(value: unknown): value is ArenaGameRecord {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<ArenaGameRecord>;
  return Number.isInteger(v.game) && (v.game ?? 0) >= 1 &&
    typeof v.leftName === "string" && typeof v.rightName === "string" &&
    typeof v.leftColor === "string" && typeof v.rightColor === "string" &&
    Number.isFinite(v.leftScore) && Number.isFinite(v.rightScore) &&
    Number.isFinite(v.leftFouls) && Number.isFinite(v.rightFouls) &&
    Number.isFinite(v.leftReds) && Number.isFinite(v.rightReds) &&
    Number.isFinite(v.duration) && Array.isArray(v.history) && typeof v.completed === "boolean" &&
    (v.leftPlayers === undefined || (Array.isArray(v.leftPlayers) && v.leftPlayers.every(isArenaPlayer))) &&
    (v.rightPlayers === undefined || (Array.isArray(v.rightPlayers) && v.rightPlayers.every(isArenaPlayer))) &&
    (v.goals === undefined || (Array.isArray(v.goals) && v.goals.every(isArenaGoal)));
}
