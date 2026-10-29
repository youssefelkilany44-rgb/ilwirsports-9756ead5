/**
 * PositionPicker — one-tap GK / DEF / MID / FWD selector for match-day pickup
 * sessions, with a live squad-shape pill so a player can see what the game
 * actually needs before choosing.
 *
 * Purely presentational (controlled `value` / `onChange`, squad passed in), so
 * it renders in a test without the session stack and can be mounted on the RSVP
 * flow the moment `session_participants` can store a position.
 */
import {
  formatSquadCounts,
  summariseSquad,
  POSITIONS,
  type SquadSummary,
} from "@/lib/squad-composition";
import type { PickupPosition } from "@/lib/position-balance";
import { Hand, Shield, Target, Zap, type LucideIcon } from "lucide-react";

// Icons, not emoji — DESIGN.md bans emoji as iconography.
const META: Record<PickupPosition, { icon: LucideIcon; name: string }> = {
  GK: { icon: Hand, name: "Goalkeeper" },
  DEF: { icon: Shield, name: "Defender" },
  MID: { icon: Zap, name: "Midfielder" },
  FWD: { icon: Target, name: "Forward" },
};

const VERDICT_TONE: Record<SquadSummary["verdict"], string> = {
  balanced: "border-primary/40 bg-primary/10 text-primary",
  no_keeper: "border-gold/50 bg-gold/10 text-gold",
  stacked: "border-gold/50 bg-gold/10 text-gold",
  thin: "border-border bg-card text-mist",
  empty: "border-border bg-card text-mist",
};

export function PositionPicker({
  value,
  onChange,
  squad,
  disabled = false,
}: {
  /** The caller's current pick, or null before they choose. */
  value: PickupPosition | null;
  onChange: (position: PickupPosition) => void;
  /** Positions already taken by everyone in the session (including the caller). */
  squad: Array<PickupPosition | string | null>;
  disabled?: boolean;
}) {
  const summary = summariseSquad(squad);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-[0.28em] text-mist">
          Your position
        </span>
        {/* Live squad shape — the reason a player picks DEF over a fifth FWD. */}
        <span
          className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold tabular-nums ${
            VERDICT_TONE[summary.verdict]
          }`}
        >
          {summary.total > 0
            ? `Squad: ${formatSquadCounts(summary.counts)} (${summary.label})`
            : summary.label}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {POSITIONS.map((p) => {
          const selected = value === p;
          const Icon = META[p].icon;
          return (
            <button
              key={p}
              type="button"
              disabled={disabled}
              onClick={() => onChange(p)}
              aria-pressed={selected}
              aria-label={META[p].name}
              className={`flex min-h-11 flex-col items-center gap-0.5 rounded-xl border px-1 py-2 transition-colors disabled:opacity-50 ${
                selected ? "border-primary bg-primary/10" : "border-border bg-card/60"
              }`}
            >
              <Icon
                aria-hidden
                className={`h-4 w-4 ${selected ? "text-primary" : "text-mist"}`}
              />
              <span
                className={`text-[11px] font-bold tracking-wide ${
                  selected ? "text-primary" : "text-pearl"
                }`}
              >
                {p}
              </span>
              <span className="text-[9px] leading-none text-mist">{META[p].name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
