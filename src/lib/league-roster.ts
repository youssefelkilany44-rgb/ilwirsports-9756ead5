/**
 * Matchday squad rules, in one place.
 *
 * A Team League squad freezes two hours before kick-off. That rule is enforced
 * by `tg_league_fixture_squads_guard` in the database (migration
 * 20260831050000) — this module is the same rule expressed for the UI, so a
 * captain sees the countdown and the disabled state instead of discovering the
 * lock by being refused.
 *
 * Keep SQUAD_LOCK_MINUTES_BEFORE_KICKOFF and `league_squad_lock_window()` in
 * step. `league-roster.test.ts` pins that they agree.
 */

export const SQUAD_LOCK_MINUTES_BEFORE_KICKOFF = 120;

export type SquadPosition = "GK" | "DEF" | "MID" | "FWD";

export const SQUAD_POSITIONS: readonly SquadPosition[] = ["GK", "DEF", "MID", "FWD"];

export type SquadLockState = {
  /** True when the squad can no longer be changed, for any reason. */
  locked: boolean;
  /** Why it is locked — or why it is not yet. */
  reason: "captain_locked" | "kickoff_window" | "open" | "unscheduled";
  /** Milliseconds until the automatic lock. Null when there is no kick-off. */
  msUntilLock: number | null;
  /** The instant the squad freezes on its own. Null when unscheduled. */
  autoLockAt: Date | null;
};

/**
 * When a fixture's squad freezes on its own. Null when the organizer has not
 * scheduled the fixture yet — an unscheduled fixture never auto-locks, which
 * is why the captain can also lock deliberately.
 */
export function squadAutoLockAt(scheduledAt: string | Date | null | undefined): Date | null {
  if (!scheduledAt) return null;
  const kickoff = scheduledAt instanceof Date ? scheduledAt : new Date(scheduledAt);
  if (Number.isNaN(kickoff.getTime())) return null;
  return new Date(kickoff.getTime() - SQUAD_LOCK_MINUTES_BEFORE_KICKOFF * 60_000);
}

export function squadLockState(args: {
  scheduledAt: string | Date | null | undefined;
  lockedAt: string | Date | null | undefined;
  now?: Date;
}): SquadLockState {
  const now = args.now ?? new Date();
  const autoLockAt = squadAutoLockAt(args.scheduledAt);

  if (args.lockedAt) {
    return { locked: true, reason: "captain_locked", msUntilLock: 0, autoLockAt };
  }
  if (!autoLockAt) {
    // No kick-off time means no countdown to show. The captain may still lock.
    return { locked: false, reason: "unscheduled", msUntilLock: null, autoLockAt: null };
  }
  const msUntilLock = autoLockAt.getTime() - now.getTime();
  if (msUntilLock <= 0) {
    return { locked: true, reason: "kickoff_window", msUntilLock: 0, autoLockAt };
  }
  return { locked: false, reason: "open", msUntilLock, autoLockAt };
}

/** "Locks in 3h 12m" / "Locked" — short enough for a chip. */
export function squadLockLabel(state: SquadLockState): string {
  if (state.locked) {
    return state.reason === "captain_locked" ? "Locked by captain" : "Locked for kick-off";
  }
  if (state.reason === "unscheduled") return "No kick-off set";
  const mins = Math.max(0, Math.round((state.msUntilLock ?? 0) / 60_000));
  if (mins < 60) return `Locks in ${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `Locks in ${h}h` : `Locks in ${h}h ${m}m`;
}

export type SquadCount = Record<SquadPosition | "none", number>;

/** How the named starters break down by position — the balance pill. */
export function squadShape(
  players: ReadonlyArray<{ position?: string | null; isStarter?: boolean }>,
): SquadCount {
  const out: SquadCount = { GK: 0, DEF: 0, MID: 0, FWD: 0, none: 0 };
  for (const p of players) {
    if (p.isStarter === false) continue;
    const pos = p.position as SquadPosition | null | undefined;
    if (pos && SQUAD_POSITIONS.includes(pos)) out[pos] += 1;
    else out.none += 1;
  }
  return out;
}

export function squadShapeLabel(shape: SquadCount): string {
  const parts = SQUAD_POSITIONS.filter((p) => shape[p] > 0).map((p) => `${shape[p]} ${p}`);
  if (shape.none > 0) parts.push(`${shape.none} unassigned`);
  return parts.length ? parts.join(" · ") : "No starters named";
}

/**
 * A team with no goalkeeper is the complaint every pickup organiser has. Say
 * it before kick-off rather than at it.
 */
export function squadWarnings(shape: SquadCount, starters: number): string[] {
  const out: string[] = [];
  if (starters === 0) out.push("No starters named yet.");
  else if (shape.GK === 0) out.push("No goalkeeper named.");
  if (shape.GK > 1) out.push(`${shape.GK} goalkeepers named.`);
  return out;
}
