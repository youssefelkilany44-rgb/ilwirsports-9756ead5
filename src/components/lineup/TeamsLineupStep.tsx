/**
 * FR-011 "Teams & lineup" block. Used in the create wizard (step 2, Format)
 * and in the edit-session sheet. Football and Futsal only; every other sport
 * renders nothing.
 *
 * Two modes:
 * - Controlled (wizard): pass `value` and `onChange`. The parent keeps the
 *   choice in form state and saves it after the session exists.
 * - Self-managed (edit sheet): pass `saveSessionId` and `savedDraft` (the lineup
 *   that is saved now). Lineup changes save at once; team names save on blur;
 *   the WhatsApp link saves with its own button.
 *
 * Capacity never blocks. A team count that needs more starters than the
 * capacity shows a plain warning and the choice still saves.
 *
 * Lineup off = today's app. The wizard sends nothing when off, so no settings
 * row exists and the join flow is unchanged. The edit sheet saves enabled:false.
 */
import { useId, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { defaultLimits, formationsFor, type Formation } from "@/lib/lineup/formations";
import { saveSessionLineupSettings, setSessionWhatsappLink } from "@/lib/lineup/lineup.functions";

export type TeamsLineupDraft = {
  enabled: boolean;
  teamCount: 2 | 3 | 4;
  /** Formation name (outfield only, e.g. "4-3-3"). Null means the sport/format default. */
  formationName: string | null;
  /** Optional team names, one per team, max 24 characters. Blank means the default name. */
  teamNames?: string[];
  /** Optional WhatsApp group invite link. Blank means no link. */
  whatsappUrl?: string;
};

export const DEFAULT_TEAMS_LINEUP: TeamsLineupDraft = {
  enabled: true,
  teamCount: 2,
  formationName: null,
};

/** FR-011: a team name is at most 24 characters after trimming. */
export const TEAM_NAME_MAX_LENGTH = 24;

const DEFAULT_TEAM_NAMES = ["Team Green", "Team Gold", "Team White", "Team Graphite"] as const;
const WHATSAPP_INVITE = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,}$/;
export const WHATSAPP_LINK_MESSAGE =
  "Enter a valid WhatsApp group invite link. It starts with https://chat.whatsapp.com/";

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
 * The team count and formation for this draft, whether or not the lineup is on. Null when the sport
 * has no lineups or the format has no formation yet. The edit sheet uses this to save enabled:false.
 */
export function lineupSaveFields(
  sport: string | null | undefined,
  format: string | null | undefined,
  draft: TeamsLineupDraft | null | undefined,
): { team_count: number; formation: string } | null {
  if (!lineupSportSupported(sport)) return null;
  const d = draft ?? DEFAULT_TEAMS_LINEUP;
  const formation = resolveTeamsLineup(sport, format, d);
  if (!formation) return null;
  return { team_count: d.teamCount, formation: formation.name };
}

/**
 * The payload the wizard's lineup save takes, or null when nothing should be saved
 * (sport without lineups, lineup off, or no formation for the format yet).
 */
export function lineupSavePayload(
  sport: string | null | undefined,
  format: string | null | undefined,
  draft: TeamsLineupDraft | null | undefined,
): { team_count: number; formation: string } | null {
  const d = draft ?? DEFAULT_TEAMS_LINEUP;
  if (!d.enabled) return null;
  return lineupSaveFields(sport, format, d);
}

/**
 * The `teams` field for the wizard's save. Undefined when no name was typed, so the server uses the
 * defaults. A blank name inside a typed list is sent as "" and the server fills in the default.
 */
export function lineupTeamsPayload(
  draft: TeamsLineupDraft,
  teamCount: number,
): Array<{ name: string }> | undefined {
  const names = (draft.teamNames ?? []).slice(0, teamCount).map((name) => (name ?? "").trim());
  if (!names.some(Boolean)) return undefined;
  return names.map((name) => ({ name }));
}

/** The client check for a WhatsApp invite link. Blank is valid (no link). Same rule as the server. */
export function whatsappLinkProblem(raw: string | null | undefined): string | null {
  const url = (raw ?? "").trim();
  if (!url) return null;
  return WHATSAPP_INVITE.test(url) ? null : WHATSAPP_LINK_MESSAGE;
}

/** The trimmed names for each team, as one comparable string. Used to skip no-change saves. */
function namesKey(draft: TeamsLineupDraft): string {
  return JSON.stringify(
    Array.from({ length: draft.teamCount }, (_, i) => (draft.teamNames?.[i] ?? "").trim()),
  );
}

/** Every team's name for the server. Blank stays blank, and the server uses the default for it. */
function namesForSave(draft: TeamsLineupDraft): Array<{ name: string }> {
  return Array.from({ length: draft.teamCount }, (_, i) => ({
    name: (draft.teamNames?.[i] ?? "").trim(),
  }));
}

type Props = {
  sportName: string | null | undefined;
  playFormat: string | null | undefined;
  capacity: number;
  /** Controlled value (wizard). Omit to let the component keep its own state. */
  value?: TeamsLineupDraft;
  onChange?: (next: TeamsLineupDraft) => void;
  /** Edit sheet: save changes for this session. */
  saveSessionId?: string;
  /** Edit sheet: the lineup saved now, shown on open. Read once when the block mounts. */
  savedDraft?: TeamsLineupDraft;
};

const pillBase =
  "min-h-11 rounded-xl border px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow motion-reduce:transition-none";
const pillOn = "border-emerald-core bg-emerald-core/15 text-emerald-glow";
const pillOff = "border-border bg-background text-mist hover:text-pearl";
const fieldBase =
  "min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-pearl placeholder:text-mist/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow";

export function TeamsLineupStep({
  sportName,
  playFormat,
  capacity,
  value,
  onChange,
  saveSessionId,
  savedDraft,
}: Props) {
  const saveFn = useServerFn(saveSessionLineupSettings);
  const linkFn = useServerFn(setSessionWhatsappLink);
  const [inner, setInner] = useState<TeamsLineupDraft>(savedDraft ?? DEFAULT_TEAMS_LINEUP);
  const savedNamesRef = useRef<string>(namesKey(savedDraft ?? DEFAULT_TEAMS_LINEUP));
  const [linkTouched, setLinkTouched] = useState(false);
  const uid = useId();

  if (!lineupSportSupported(sportName)) return null;

  const draft = value ?? inner;
  const formations = formationsFor(sportName, playFormat);
  const formation = resolveTeamsLineup(sportName, playFormat, draft);
  const limits = formation ? defaultLimits(formation, capacity, draft.teamCount) : null;
  const linkError = linkTouched ? whatsappLinkProblem(draft.whatsappUrl) : null;

  function patch(next: TeamsLineupDraft) {
    if (value === undefined) setInner(next);
    onChange?.(next);
  }

  /** Saves the lineup settings. `enabled` is sent only for the on/off switch; `names` only for team names. */
  async function saveNow(
    next: TeamsLineupDraft,
    extra: { enabled?: boolean; names?: boolean } = {},
  ): Promise<boolean> {
    if (!saveSessionId) return false;
    const fields = lineupSaveFields(sportName, playFormat, next);
    if (!fields) {
      toast.error("Choose a play format to save the lineup");
      return false;
    }
    const data: Record<string, unknown> = { session_id: saveSessionId, ...fields };
    if (extra.enabled !== undefined) data.enabled = extra.enabled;
    if (extra.names) data.teams = namesForSave(next);
    try {
      const res: any = await saveFn({ data: data as any });
      if (res?.ok) {
        toast.success("Lineup saved");
        return true;
      }
      toast.error(res?.message ?? "Couldn't save the lineup");
      return false;
    } catch {
      toast.error("Couldn't save the lineup", { description: "Please try again." });
      return false;
    }
  }

  function commit(next: TeamsLineupDraft, extra: { enabled?: boolean } = {}) {
    patch(next);
    void saveNow(next, extra);
  }

  /** Team names save on blur, and only when they differ from what is saved. */
  async function saveNames() {
    if (!saveSessionId) return;
    const key = namesKey(draft);
    if (key === savedNamesRef.current) return;
    const ok = await saveNow(draft, { names: true });
    if (ok) savedNamesRef.current = key;
  }

  async function saveLink() {
    if (!saveSessionId) return;
    setLinkTouched(true);
    if (whatsappLinkProblem(draft.whatsappUrl)) return;
    const url = (draft.whatsappUrl ?? "").trim() || null;
    try {
      const res: any = await linkFn({ data: { session_id: saveSessionId, url } });
      if (res?.ok) toast.success(url ? "Group link saved" : "Group link removed");
      else toast.error(res?.message ?? "Couldn't save the group link");
    } catch {
      toast.error("Couldn't save the group link", { description: "Please try again." });
    }
  }

  const headingId = `${uid}-heading`;
  const teamsLegendId = `${uid}-teams`;
  const formationLegendId = `${uid}-formation`;
  const linkId = `${uid}-link`;
  const linkErrorId = `${uid}-link-error`;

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
          onClick={() => commit({ ...draft, enabled: !draft.enabled }, { enabled: !draft.enabled })}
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
            <legend className="text-xs font-semibold text-mist">Team names</legend>
            <p className="text-[11px] text-mist">
              Optional. Up to {TEAM_NAME_MAX_LENGTH} characters. Leave blank for the default name.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {Array.from({ length: draft.teamCount }, (_, index) => (
                <div key={index} className="flex items-center gap-2">
                  <span aria-hidden="true" className="w-14 shrink-0 text-xs text-mist">
                    Team {index + 1}
                  </span>
                  <input
                    type="text"
                    aria-label={`Team ${index + 1} name`}
                    placeholder={DEFAULT_TEAM_NAMES[index]}
                    maxLength={TEAM_NAME_MAX_LENGTH}
                    autoComplete="off"
                    value={draft.teamNames?.[index] ?? ""}
                    onChange={(e) => {
                      const next = Array.from({ length: draft.teamCount }, (_, i) =>
                        i === index ? e.target.value : (draft.teamNames?.[i] ?? ""),
                      );
                      patch({ ...draft, teamNames: next });
                    }}
                    onBlur={() => void saveNames()}
                    className={fieldBase}
                  />
                </div>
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

      <div className="space-y-2 border-t border-border pt-4">
        <label htmlFor={linkId} className="text-xs font-semibold text-mist">
          WhatsApp group link (optional)
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id={linkId}
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://chat.whatsapp.com/…"
            value={draft.whatsappUrl ?? ""}
            aria-invalid={linkError ? true : undefined}
            aria-describedby={linkError ? linkErrorId : undefined}
            onChange={(e) => patch({ ...draft, whatsappUrl: e.target.value })}
            onBlur={() => setLinkTouched(true)}
            className={cn(fieldBase, "flex-1")}
          />
          {saveSessionId && (
            <button
              type="button"
              onClick={() => void saveLink()}
              className={cn(pillBase, pillOff, "sm:w-auto")}
            >
              Save link
            </button>
          )}
        </div>
        {linkError && (
          <p id={linkErrorId} role="alert" className="text-xs text-red-300">
            {linkError}
          </p>
        )}
      </div>
    </section>
  );
}
