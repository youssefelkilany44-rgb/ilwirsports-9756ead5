/**
 * "Seat yourself" picker for the create wizard.
 *
 * Why this exists: `include_host` used to seat the host as a participant row
 * with no team and no slot, so the host counted in the total but never appeared
 * on the team sheet. The host is a player here — they pick a team and a
 * position like everyone else.
 *
 * Presentational only: the wizard owns the value and saves it after the session
 * exists (lineup settings must exist before a slot can be claimed).
 */
import { useEffect, useState } from "react";
import { useParams } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

export type HostSeatSlot = { key: string; label: string };

export function HostSeatPicker({
  teamCount,
  teamNames,
  slots,
  teamIndex,
  slotKey,
  onChange,
  className,
}: {
  teamCount: number;
  teamNames?: string[];
  slots: readonly HostSeatSlot[];
  teamIndex: number;
  slotKey: string | null;
  onChange: (next: { teamIndex: number; slotKey: string | null }) => void;
  className?: string;
}) {
  const teams = Array.from({ length: Math.max(0, teamCount) }, (_, i) => i);

  // A seat can only be claimed by a joined participant. On the session-manage
  // sheet the host can reach this picker without having joined the session;
  // saving then failed with "Join the session first". Check membership first
  // and show the join step instead of the picker until the viewer has joined.
  const params = useParams({ strict: false }) as { sessionId?: string } | undefined;
  const routeSessionId =
    typeof params?.sessionId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.sessionId)
      ? params.sessionId
      : null;
  const { user } = useAuth();
  const [joinedState, setJoinedState] = useState<"unknown" | "joined" | "not_joined">("unknown");
  useEffect(() => {
    if (!routeSessionId || !user?.id) {
      setJoinedState("unknown");
      return;
    }
    let cancelled = false;
    setJoinedState("unknown");
    (async () => {
      try {
        const { data } = await supabase
          .from("session_participants")
          .select("status")
          .eq("session_id", routeSessionId)
          .eq("user_id", user.id)
          .maybeSingle();
        if (cancelled) return;
        const status = (data as { status?: string } | null)?.status;
        setJoinedState(status === "joined" || status === "attended" ? "joined" : "not_joined");
      } catch {
        if (!cancelled) setJoinedState("unknown");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [routeSessionId, user?.id]);

  if (routeSessionId && joinedState === "not_joined") {
    return (
      <div
        className={cn("mt-3 rounded-2xl border border-amber-400/30 bg-amber-400/5 p-3", className)}
        data-testid="host-seat-join-first"
      >
        <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
          Seat yourself
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-mist">
          Join this session first, then pick your team and position.
        </p>
      </div>
    );
  }
  // While membership is still being checked on a session route, the choices
  // stay disabled so a tap can never fire the claim for a non-joined viewer.
  const locked = !!routeSessionId && joinedState !== "joined";

  return (
    <div className={cn("mt-3 rounded-2xl border border-border bg-card/60 p-3", className)}>
      <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
        Seat yourself
      </p>
      <p className="mt-1 text-[11px] leading-relaxed text-mist">
        You count as a player. Pick where you start so the team sheet matches the
        headcount.
      </p>

      <div className="mt-3 space-y-2.5">
        <div>
          <p className="mb-1.5 text-[9px] font-bold uppercase tracking-[0.24em] text-mist">
            Team
          </p>
          <div
            role="group"
            aria-label="Your team"
            className="flex flex-wrap gap-1.5"
          >
            {teams.map((i) => {
              const label = (teamNames?.[i] ?? "").trim() || `Team ${i + 1}`;
              const active = teamIndex === i;
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={active}
                  disabled={locked}
                  onClick={() => onChange({ teamIndex: i, slotKey })}
                  className={cn(
                    "min-h-11 rounded-xl border px-3 text-[11px] font-semibold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-50",
                    active
                      ? "border-emerald-core/60 bg-emerald-core/15 text-emerald-glow shadow-emerald-soft"
                      : "border-border bg-background text-pearl hover:border-emerald-core/40",
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-[9px] font-bold uppercase tracking-[0.24em] text-mist">
            Position
          </p>
          <div
            role="group"
            aria-label="Your position"
            className="flex flex-wrap gap-1.5"
          >
            {slots.map((s) => {
              const active = slotKey === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  aria-pressed={active}
                  disabled={locked}
                  onClick={() => onChange({ teamIndex, slotKey: s.key })}
                  className={cn(
                    "min-h-11 min-w-11 rounded-xl border px-2.5 text-[11px] font-semibold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-50",
                    active
                      ? "border-gold/60 bg-gold/15 text-gold"
                      : "border-border bg-background text-pearl hover:border-gold/40",
                  )}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Slot options for a formation: its starting slots plus SUB. */
export function hostSeatSlotOptions(
  formation: { slots: readonly { key: string; label: string }[] } | null | undefined,
): HostSeatSlot[] {
  if (!formation) return [];
  const starters = formation.slots.map((s) => ({ key: s.key, label: s.label }));
  return [...starters, { key: "SUB", label: "SUB" }];
}
