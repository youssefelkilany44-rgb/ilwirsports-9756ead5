/**
 * Standalone/offline ILWIR Arena corrections. This module cannot write to the
 * session Arena or any server API; every event lives only in localStorage.
 */
import type { ArenaGoal } from "@/lib/arena-player-goals";

export type ArenaSide = "left" | "right";
export type ArenaPenaltyKind = "foul" | "red card";
export type ArenaLocalEvent = {
  kind: "goal" | "score correction" | ArenaPenaltyKind;
  side: ArenaSide;
  before: number;
  after: number;
  game: number;
  at: number;
  goal?: ArenaGoal;
  removedGoal?: ArenaGoal;
};
type Counters = {
  leftScore: number;
  rightScore: number;
  leftFouls: number;
  rightFouls: number;
  leftReds: number;
  rightReds: number;
  game: number;
  history: ArenaLocalEvent[];
  goals?: ArenaGoal[];
};
export function penaltyKey(side: ArenaSide, kind: ArenaPenaltyKind): "leftFouls" | "rightFouls" | "leftReds" | "rightReds" {
  return kind === "foul"
    ? (side === "left" ? "leftFouls" : "rightFouls")
    : (side === "left" ? "leftReds" : "rightReds");
}
export function adjustLocalPenalty<T extends Counters>(
  state: T, side: ArenaSide, kind: ArenaPenaltyKind, delta: -1 | 1, at: number = Date.now(),
): T {
  const key = penaltyKey(side, kind);
  const before = state[key];
  const after = Math.max(0, before + delta);
  if (after === before) return state;
  return {
    ...state,
    [key]: after,
    history: [...state.history.slice(-99), { kind, side, before, after, game: state.game, at }],
  };
}
export function undoLastArenaEvent<T extends Counters>(state: T): T {
  const event = state.history.at(-1);
  if (!event || event.game !== state.game) return state;
  const key = event.kind === "goal" || event.kind === "score correction"
    ? (event.side === "left" ? "leftScore" : "rightScore")
    : penaltyKey(event.side, event.kind);
  const currentGoals = state.goals;
  const goals = Array.isArray(currentGoals)
    ? event.goal
      ? currentGoals.filter((g) => g.id !== event.goal?.id)
      : event.removedGoal && !currentGoals.some(g => g.id === event.removedGoal?.id)
        ? [...currentGoals, event.removedGoal]
        : currentGoals
    : undefined;
  return {
    ...state,
    [key]: event.before,
    ...(goals ? { goals } : {}),
    history: state.history.slice(0, -1),
  };
}
/** The 10-second stepper stays useful below 30s without allowing zero-length games. */
export function boundedArenaDuration(seconds: number): number {
  return Number.isFinite(seconds) ? Math.max(10, Math.min(3600, Math.round(seconds))) : 30;
}

/** Wall-clock deadline, not a decrement-per-tick counter (survives throttling). */
export function arenaDeadline(nowMs: number, secondsRemaining: number, selectedSeconds: number): number {
  const usable = Number.isFinite(secondsRemaining) && secondsRemaining > 0 ? secondsRemaining : selectedSeconds;
  return nowMs + Math.max(0, usable) * 1000;
}
export function arenaSecondsRemaining(deadlineMs: number, nowMs: number): number {
  return Math.max(0, Math.round((deadlineMs - nowMs) / 1000));
}
