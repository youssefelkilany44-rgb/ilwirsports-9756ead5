/**
 * FR-011 "Teams & lineup" block. Used in the create wizard (step 2, Format)
 * and in the edit-session sheet. Football and Futsal only; every other sport
 * renders nothing.
 *
 * Two modes:
 * - Controlled (wizard): pass `value` and `onChange`. The parent keeps the
 *   choice in form state and saves it after the session exists.
 * - Self-managed (edit sheet): pass `saveSessionId`. Each change is saved at
 *   once through `saveSessionLineupSettings`.
 *
 * Capacity never blocks. A team count that needs more starters than the
 * capacity shows a plain warning and the choice still saves.
 */
import { useId, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { defaultLimits, formationsFor, type Formation } from "@/lib/lineup/formations";
import { saveSessionLineupSettings } from "@/lib/lineup/lineup.functions";

export type TeamsLineupDraft = {
  enabled: boolean;
  teamCount: 2 | 3 | 4;
  /** Formation name (outfield only, e.g. "4-3-3"). Null means the sport/format default. */
  formationName: string | null;
};

export const DEFAULT_TEAMS_LINEUP: TeamsLineupDraft = {
  enabled: true,
  teamCount: 2,
  formationName: null,
};

const TEAM_COUNTS = [2, 3, 4] as const;

export function lineupSportSupported(sport: string | null | undefined): boolean {
  return sport === "Football" || sport === "Futsal";
}

/** The formation a draft resolves to for this sport and format. Falls back to the default. */
export function resolveTeamsLineup(
  sport: string | null | undefined,
  format: string | null | undefined,
  draft: TeamsLineupDraft,
): Formation | null {
  const list = formationsFor(sport, format);
  return list.find((f) => f.name === draft.formationName) ?? list[0] ?? null;
}

/**
 * The payload the lineup save takes, or null when nothing should be saved
 * (sport without lineups, lineup off, or no formation for the format yet).
 */
export function lineupSavePayload(
  sport: string | null | undefined,
  format: string | null | undefined,
  draft: TeamsLineupDraft | null | undefined,
): { team_count: number; formation: string } | null {
  if (!lineupSportSupported(sport)) return null;
  const d = draft ?? DEFAULT_TEAMS_LINEUP;
  if (!d.enabled) return null;
  const formation = resolveTeamsLineup(sport, format, d);
  if (!formation) return null;
  return { team_count: d.teamCount, formation: formation.name };
}

type Props = {
  sportName: string | null | undefined;
  playFormat: string | null | undefined;
  capacity: number;
  /** Controlled value (wizard). Omit to let the component keep its own state. */
  value?: TeamsLineupDraft;
  onChange?: (next: TeamsLineupDraft) => void;
  /** Edit sheet: save each change immediately for this session. */
  saveSessionId?: string;
};

const pillBase =
  "min-h-11 rounded-xl border px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow motion-reduce:transition-none";
const pillOn = "border-emerald-core bg-emerald-core/15 text-emerald-glow";
const pillOff = "border-border bg-background text-mist hover:text-pearl";

export function TeamsLineupStep({
  sportName,
  playFormat,
  capacity,
  value,
  onChange,
  saveSessionId,
}: Props) {
  const saveFn = useServerFn(saveSessionLineupSettings);
  const [inner, setInner] = useState<TeamsLineupDraft>(DEFAULT_TEAMS_LINEUP);
  const uid = useId();

  if (!lineupSportSupported(sportName)) return null;

  const draft = value ?? inner;
  const formations = formationsFor(sportName, playFormat);
  const formation = resolveTeamsLineup(sportName, playFormat, draft);
  const limits = formation ? defaultLimits(formation, capacity, draft.teamCount) : null;

  async function saveNow(next: TeamsLineupDraft) {
    if (!saveSessionId) return;
    const payload = lineupSavePayload(sportName, playFormat, next);
    if (!payload) return;
    try {
      const res: any = await saveFn({ data: { session_id: saveSessionId, ...payload } });
      if (res?.ok) toast.success("Lineup saved");
      else toast.error(res?.message ?? "Couldn't save the lineup");
    } catch {
      toast.error("Couldn't save the lineup", { description: "Please try again." });
    }
  }

  function commit(next: TeamsLineupDraft) {
    if (value === undefined) setInner(next);
    onChange?.(next);
    void saveNow(next);
  }

  const headingId = `${uid}-heading`;
  const teamsLegendId = `${uid}-teams`;
  const formationLegendId = `${uid}-formation`;

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4 rounded-2xl border border-border bg-card p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 id={headingId} className="font-display text-base font-semibold text-pearl">
          Teams &amp; lineup
        </h3>
        <button
          type="button"
          role="switch"
          aria-checked={draft.enabled}
          aria-labelledby={headingId}
          onClick={() => commit({ ...draft, enabled: !draft.enabled })}
          className={cn(
            "min-h-11 min-w-11 rounded-xl border px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow motion-reduce:transition-none",
            draft.enabled ? pillOn : pillOff,
          )}
        >
          {draft.enabled ? "On" : "Off"}
        </button>
      </div>

      {draft.enabled && (
        <>
          <fieldset className="space-y-2">
            <legend id={teamsLegendId} className="text-xs font-semibold text-mist">
              Teams
            </legend>
            <div role="group" aria-labelledby={teamsLegendId} className="grid grid-cols-3 gap-1.5">
              {TEAM_COUNTS.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={draft.teamCount === n}
                  onClick={() => commit({ ...draft, teamCount: n })}
                  className={cn(pillBase, draft.teamCount === n ? pillOn : pillOff)}
                >
                  {n} teams
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend id={formationLegendId} className="text-xs font-semibold text-mist">
              Formation
            </legend>
            {formations.length === 0 ? (
              <p className="text-xs text-mist">Pick a play format above to see formations.</p>
            ) : (
              <div
                role="group"
                aria-labelledby={formationLegendId}
                className="grid grid-cols-2 gap-1.5 sm:grid-cols-3"
              >
                {formations.map((f) => {
                  const active = formation?.name === f.name;
                  return (
                    <button
                      key={f.name}
                      type="button"
                      aria-pressed={active}
                      onClick={() => commit({ ...draft, formationName: f.name })}
                      className={cn(
                        pillBase,
                        "flex flex-col items-start justify-center py-2 text-left",
                        active ? pillOn : pillOff,
                      )}
                    >
                      <span>GK + {f.name}</span>
                      <span className="text-[11px] font-normal text-mist">
                        {f.slots.length} players
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </fieldset>

          {formation && limits && (
            <div className="space-y-1.5 text-sm text-pearl">
              <p>
                {limits.teamCount} teams × {limits.startersPerTeam} players ={" "}
                {limits.startersNeeded} starters · {limits.subCap} subs
              </p>
              {limits.emptyStartingSpots > 0 && (
                <p role="status" className="text-xs text-amber-300/90">
                  ⚠ {capacity} players for {limits.teamCount} teams of {limits.startersPerTeam} —
                  some starting spots stay empty.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
