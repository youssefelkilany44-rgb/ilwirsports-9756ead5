/**
 * The lock state of a matchday squad, as a chip that keeps counting.
 *
 * Squads freeze two hours before kick-off (migration 20260831050000). A
 * captain should watch that deadline arrive, not discover it by being refused,
 * so the countdown re-renders every 30s while it is still open.
 */
import { useEffect, useState } from "react";
import { Lock, LockOpen, CalendarOff } from "lucide-react";
import { squadLockLabel, squadLockState, type SquadLockState } from "@/lib/league-roster";

export function useSquadLock(
  scheduledAt: string | null | undefined,
  lockedAt: string | null | undefined,
): SquadLockState {
  const [now, setNow] = useState(() => new Date());
  const state = squadLockState({ scheduledAt, lockedAt, now });

  useEffect(() => {
    if (state.locked) return; // nothing left to count down to
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, [state.locked]);

  return state;
}

export function SquadLockChip({ state }: { state: SquadLockState }) {
  const urgent = !state.locked && state.msUntilLock !== null && state.msUntilLock < 60 * 60_000;
  const Icon = state.locked ? Lock : state.reason === "unscheduled" ? CalendarOff : LockOpen;

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] ${
        state.locked
          ? "border-gold/40 bg-gold/10 text-gold"
          : urgent
            ? "border-destructive/40 bg-destructive/10 text-destructive"
            : "border-emerald-glow/35 bg-emerald-glow/10 text-emerald-glow"
      }`}
    >
      <Icon className="size-3" aria-hidden />
      {squadLockLabel(state)}
    </span>
  );
}
