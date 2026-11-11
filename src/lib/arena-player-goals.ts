/** Local-only player and goal attribution for the standalone Arena.
 * No server/session coupling: all changes are synchronous, replayable data.
 */
import type { ArenaLocalEvent, ArenaSide } from "@/lib/arena-local-events";

export type ArenaPlayer = { id: string; name: string };
export type ArenaGoal = {
  id: string;
  side: ArenaSide;
  playerId: string | null;
  playerName: string | null;
  at: number;
};
export const MAX_ARENA_PLAYERS_PER_TEAM = 24;
export const MAX_ARENA_GOALS_PER_GAME = 200;

export function isArenaPlayer(value: unknown): value is ArenaPlayer {
  if (!value || typeof value !== "object") return false;
  const p = value as Partial<ArenaPlayer>;
  return typeof p.id === "string" && p.id.length > 0 && p.id.length <= 100 &&
    typeof p.name === "string" && p.name.trim().length > 0 && p.name.length <= 32;
}
export function isArenaGoal(value: unknown): value is ArenaGoal {
  if (!value || typeof value !== "object") return false;
  const g = value as Partial<ArenaGoal>;
  return typeof g.id === "string" && g.id.length > 0 && g.id.length <= 100 &&
    (g.side === "left" || g.side === "right") &&
    (g.playerId === null || typeof g.playerId === "string") &&
    (g.playerName === null || typeof g.playerName === "string") &&
    typeof g.at === "number" && Number.isFinite(g.at);
}

export type ArenaGoalState = {
  game: number;
  leftScore: number;
  rightScore: number;
  leftPlayers?: ArenaPlayer[];
  rightPlayers?: ArenaPlayer[];
  goals?: ArenaGoal[];
  history: ArenaLocalEvent[];
};
const nameOf = (value: string) => value.replace(/\s+/g, " ").trim().slice(0, 24);
const rosterKey = (side: ArenaSide) => side === "left" ? "leftPlayers" : "rightPlayers";
const scoreKey = (side: ArenaSide) => side === "left" ? "leftScore" : "rightScore";
const roster = (s: ArenaGoalState, side: ArenaSide) => s[rosterKey(side)] ?? [];
const log = (s: ArenaGoalState, event: ArenaLocalEvent) => [...s.history.slice(-99), event];

export function addArenaPlayer<T extends ArenaGoalState>(state: T, side: ArenaSide, rawName: string, id: string): T {
  const name = nameOf(rawName);
  const existing = roster(state, side);
  if (!name || !id || existing.length >= MAX_ARENA_PLAYERS_PER_TEAM ||
    existing.some(p => p.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return state;
  return { ...state, [rosterKey(side)]: [...existing, { id, name }] };
}

export function renameArenaPlayer<T extends ArenaGoalState>(
  state: T, side: ArenaSide, id: string, rawName: string,
): T {
  const name = nameOf(rawName);
  const players = roster(state, side);
  if (!name || !players.some(p => p.id === id) ||
    players.some(p => p.id !== id && p.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return state;
  return {
    ...state,
    [rosterKey(side)]: players.map(p => p.id === id ? { ...p, name } : p),
    goals: (state.goals ?? []).map(g =>
      g.side === side && g.playerId === id ? { ...g, playerName: name } : g),
  };
}

/** Removing a player never removes or decreases a scored goal. It unassigns their current goals. */
export function removeArenaPlayer<T extends ArenaGoalState>(state: T, side: ArenaSide, id: string): T {
  if (!roster(state, side).some(p => p.id === id)) return state;
  return {
    ...state,
    [rosterKey(side)]: roster(state, side).filter(p => p.id !== id),
    goals: (state.goals ?? []).map(g => g.side === side && g.playerId === id
      ? { ...g, playerId: null, playerName: null } : g),
  };
}

/** Increment scoreboard and create one unique goal event, optionally attributed to a player. */
export function recordArenaGoal<T extends ArenaGoalState>(
  state: T, side: ArenaSide, goalId: string,
  playerId: string | null = null, at = Date.now(),
): T {
  if (!goalId || (state.goals ?? []).length >= MAX_ARENA_GOALS_PER_GAME ||
    (state.goals ?? []).some(g => g.id === goalId)) return state;
  const player = playerId === null ? null : roster(state, side).find(p => p.id === playerId);
  if (playerId !== null && !player) return state;
  const key = scoreKey(side);
  const before = state[key];
  const goal: ArenaGoal = { id: goalId, side, playerId: player?.id ?? null, playerName: player?.name ?? null, at };
  return {
    ...state,
    [key]: before + 1,
    goals: [...(state.goals ?? []), goal],
    history: log(state, { kind: "goal", side, before, after: before + 1, game: state.game, at, goal }),
  };
}

/** Reassign a goal without changing the actual result or team totals. */
export function assignArenaGoal<T extends ArenaGoalState>(
  state: T, goalId: string, playerId: string | null,
): T {
  const goal = (state.goals ?? []).find(g => g.id === goalId);
  if (!goal) return state;
  const player = playerId === null ? null : roster(state, goal.side).find(p => p.id === playerId);
  if (playerId !== null && !player) return state;
  return {
    ...state,
    goals: (state.goals ?? []).map(g => g.id === goalId
      ? { ...g, playerId: player?.id ?? null, playerName: player?.name ?? null } : g),
    // Keep undo behavior consistent after attribution changes.
    history: state.history.map(e => e.goal?.id === goalId ? { ...e, goal: { ...goal, playerId: player?.id ?? null, playerName: player?.name ?? null } } : e),
  };
}

/** Remove any chosen goal and decrease its team's score; one Undo restores it. */
export function removeArenaGoal<T extends ArenaGoalState>(state: T, goalId: string, at = Date.now()): T {
  const goal = (state.goals ?? []).find(g => g.id === goalId);
  if (!goal) return state;
  const key = scoreKey(goal.side);
  const before = state[key];
  if (before <= 0) return state;
  return {
    ...state,
    [key]: before - 1,
    goals: (state.goals ?? []).filter(g => g.id !== goalId),
    history: log(state, { kind: "score correction", side: goal.side, before, after: before - 1,
      game: state.game, at, removedGoal: goal }),
  };
}

/** Existing large +/- scoreboard controls stay usable without player names. */
export function correctArenaScore<T extends ArenaGoalState>(
  state: T, side: ArenaSide, delta: -1 | 1, goalId: string, at = Date.now(),
): T {
  if (delta > 0) return recordArenaGoal(state, side, goalId, null, at);
  const key = scoreKey(side);
  if (state[key] <= 0) return state;
  const lastGoal = [...(state.goals ?? [])].reverse().find(g => g.side === side);
  if (lastGoal) return removeArenaGoal(state, lastGoal.id, at);
  const before = state[key];
  return {
    ...state,
    [key]: before - 1,
    history: log(state, { kind: "score correction", side, before, after: before - 1, game: state.game, at }),
  };
}

/** Local series top scorer: goal attribution is optional, never guessed from team score. */
export function arenaTopScorers(
  games: readonly { leftName: string; rightName: string; goals?: readonly ArenaGoal[] }[],
): { name: string; team: string; goals: number }[] {
  const totals = new Map<string, { name: string; team: string; goals: number }>();
  for (const game of games) {
    for (const goal of game.goals ?? []) {
      if (!isArenaGoal(goal) || !goal.playerId || !goal.playerName) continue;
      const team = (goal.side === "left" ? game.leftName : game.rightName).trim();
      const key = `${team.toLocaleLowerCase()}:${goal.playerId}`;
      const prev = totals.get(key);
      if (prev) prev.goals++;
      else totals.set(key, { name: goal.playerName, team, goals: 1 });
    }
  }
  return [...totals.values()].sort((a, b) =>
    b.goals - a.goals || a.name.localeCompare(b.name) || a.team.localeCompare(b.team));
}
