/**
 * Football11v11Pitch — the team sheet as a pitch, not a checklist.
 *
 * The squad model has no per-fixture positions: a player's position is a
 * roster attribute (GK/DEF/MID/FWD), and a fixture names starters vs bench.
 * So the pitch does the one honest thing available: it LAYS OUT the named
 * starters in their real position rows and lets the captain tap-to-swap a
 * starter with a bench player before the roster lock. It never invents a
 * formation the captain did not name — the label under the pitch is the
 * actual shape, computed from the selection.
 */
import { useState } from "react";
import { motion } from "framer-motion";
import { Hand } from "lucide-react";
import { squadShape, type SquadPosition } from "@/lib/league-roster";

export type PitchPlayer = {
  user_id: string;
  shirt_number: number | null;
  position: string | null;
  display_name: string;
  avatar_url: string | null;
};

const ROW_ORDER: SquadPosition[] = ["FWD", "MID", "DEF", "GK"];
const ROW_RING: Record<SquadPosition, string> = {
  GK: "ring-gold/50",
  DEF: "ring-emerald-core/40",
  MID: "ring-emerald-glow/40",
  FWD: "ring-emerald-deep/60",
};

function formationLabel(starters: PitchPlayer[]): string {
  const shape = squadShape(
    starters.map((p) => ({ position: p.position, isStarter: true })),
  );
  if (starters.length === 11 && shape.GK === 1 && shape.none === 0) {
    return `${shape.DEF}-${shape.MID}-${shape.FWD}`;
  }
  const parts = ["GK", "DEF", "MID", "FWD"]
    .filter((p) => shape[p as SquadPosition] > 0)
    .map((p) => `${shape[p as SquadPosition]} ${p}`);
  if (shape.none > 0) parts.push(`${shape.none} unassigned`);
  return parts.length ? parts.join(" · ") : "No starters named";
}

export function Football11v11Pitch({
  roster,
  selection,
  canEdit,
  onSwap,
}: {
  roster: PitchPlayer[];
  /** user_id -> is_starter, same map the team sheet edits. */
  selection: Map<string, boolean>;
  canEdit: boolean;
  /** Called with (a, b) when the captain swaps two players' sheet slots. */
  onSwap: (a: string, b: string) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);

  const starters = roster.filter((p) => selection.get(p.user_id) === true);
  const bench = roster.filter((p) => selection.get(p.user_id) === false);

  const tap = (userId: string) => {
    if (!canEdit) return;
    if (picked === null) {
      setPicked(userId);
      return;
    }
    if (picked === userId) {
      setPicked(null);
      return;
    }
    onSwap(picked, userId);
    setPicked(null);
  };

  const renderBadge = (p: PitchPlayer, isStarter: boolean) => {
    const active = picked === p.user_id;
    return (
      <motion.button
        key={p.user_id}
        type="button"
        onClick={() => tap(p.user_id)}
        disabled={!canEdit}
        whileTap={canEdit ? { scale: 0.92 } : undefined}
        transition={{ type: "spring", duration: 0.3, bounce: 0 }}
        aria-pressed={active}
        aria-label={`${p.display_name}${isStarter ? ", starter" : ", substitute"}${
          p.shirt_number != null ? `, number ${p.shirt_number}` : ""
        }`}
        className={`group flex w-14 shrink-0 flex-col items-center gap-1 disabled:cursor-default ${
          isStarter ? "" : "w-12"
        }`}
      >
        <span
          className={`relative grid place-items-center overflow-hidden rounded-full font-mono text-[13px] font-bold tabular-nums transition-shadow ${
            isStarter ? "size-10" : "size-8 text-[11px]"
          } ${
            active
              ? "bg-amber-400 text-slate-950 ring-2 ring-amber-300 ring-offset-2 ring-offset-[#0b1310] shadow-[0_0_16px_oklch(0.78_0.12_82/0.6)]"
              : `bg-[#0e1916] text-white ring-1 ${
                  isStarter
                    ? ROW_RING[(p.position as SquadPosition) ?? "DEF"] ?? "ring-white/25"
                    : "ring-white/20"
                }`
          }`}
        >
          {p.avatar_url ? (
            <>
              <img
                src={p.avatar_url}
                alt=""
                className="absolute inset-0 size-full object-cover opacity-80"
              />
              <span className="relative rounded-full bg-black/65 px-1 text-white">
                {p.shirt_number ?? "·"}
              </span>
            </>
          ) : (
            p.shirt_number ?? "·"
          )}
        </span>
        <span
          className={`w-full truncate text-center leading-tight text-slate-200 ${
            isStarter ? "text-[9px]" : "text-[8px]"
          }`}
        >
          {p.display_name}
        </span>
        {isStarter && p.position && (
          <span className="font-mono text-[7px] font-bold uppercase tracking-[0.2em] text-emerald-300">
            {p.position}
          </span>
        )}
      </motion.button>
    );
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-emerald-700/40 bg-gradient-to-b from-[#0f241c] via-[#0a1411] to-[#08120f] text-white shadow-[inset_0_0_60px_oklch(0.42_0.12_160/0.12)]">
      {/* Markings: halfway line + centre circle + boxes, in emerald mist. */}
      <div className="relative px-3 pb-2 pt-3" aria-hidden>
        <div className="pointer-events-none absolute inset-x-6 top-1/2 h-px bg-emerald-400/20" />
        <div className="pointer-events-none absolute left-1/2 top-1/2 size-14 -translate-x-1/2 -translate-y-1/2 rounded-full border border-emerald-400/20" />
        <div className="pointer-events-none absolute inset-x-10 -top-px h-8 rounded-b-xl border border-t-0 border-emerald-400/15" />
        <div className="pointer-events-none absolute inset-x-10 -bottom-px h-8 rounded-t-xl border border-b-0 border-emerald-400/15" />
      </div>

      <div className="relative -mt-1 space-y-3 px-3 pb-3">
        {ROW_ORDER.map((row) => {
          const line = [
            ...starters.filter((p) => p.position === row),
            ...(row === "FWD" ? starters.filter((p) => !p.position) : []),
          ];
          return (
            <div key={row} className="flex min-h-[3.25rem] flex-wrap items-start justify-center gap-x-1.5 gap-y-2">
              {line.length > 0 ? (
                line.map((p) => renderBadge(p, true))
              ) : (
                <span className="font-mono text-[9px] uppercase tracking-[0.28em] text-slate-300/80">
                  {row}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Bench rail — the seven (or however many) who are not starting. */}
      <div className="border-t border-emerald-400/15 bg-black/45 px-3 py-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <p className="font-mono text-[9px] font-bold uppercase tracking-[0.28em] text-slate-300">
            Bench · {bench.length}
          </p>
          {canEdit && (
            <p className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.2em] text-amber-300">
              <Hand className="size-3" />
              {picked ? "Tap a second player to swap" : "Tap two to swap"}
            </p>
          )}
        </div>
        {bench.length > 0 ? (
          <div className="flex gap-2.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {bench.map((p) => renderBadge(p, false))}
          </div>
        ) : (
          <p className="text-[11px] text-slate-300">Nobody on the bench.</p>
        )}
      </div>

      <p className="border-t border-emerald-400/15 bg-black/60 px-3 py-2 text-center font-mono text-[11px] font-bold uppercase tracking-[0.3em] text-emerald-300">
        {formationLabel(starters)}
      </p>
    </div>
  );
}
