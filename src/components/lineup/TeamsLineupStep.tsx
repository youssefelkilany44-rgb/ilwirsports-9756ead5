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
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { defaultLimits, formationsFor, type Formation } from "@/lib/lineup/formations";
import { saveSessionLineupSettings, setSessionWhatsappLink } from "@/lib/lineup/lineup.functions";
import { useI18n } from "@/lib/i18n";

export type TeamsLineupDraft = {
  enabled: boolean;
  teamCount: 2 | 3 | 4;
  /** Formation name (outfield only, e.g. "4-3-3"). Null means the sport/format default. */
  formationName: string | null;
  /** Optional team names, one per team, max 24 characters. Blank means the default name. */
  teamNames?: string[];
  /** Optional WhatsApp group invite link. Blank means no link. */
  whatsappUrl?: string;
  /**
   * Optional host-chosen bench size per team, 0..99. Omitted keeps the
   * capacity-derived SUB cap. In the host editor, saving a bench size also
   * updates the session's booking capacity in the same transaction.
   */
  benchPerTeam?: number;
};

export const DEFAULT_TEAMS_LINEUP: TeamsLineupDraft = {
  enabled: true,
  teamCount: 2,
  formationName: null,
};

/** FR-011: a team name is at most 24 characters after trimming. */
export const TEAM_NAME_MAX_LENGTH = 24;

/** Placeholder keys for the default team names. The stored defaults are chosen on the server. */
const DEFAULT_TEAM_NAME_KEYS = [
  "sessions.lineup.teamName.green",
  "sessions.lineup.teamName.gold",
  "sessions.lineup.teamName.white",
  "sessions.lineup.teamName.graphite",
] as const;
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
): { team_count: number; formation: string; bench_per_team?: number } | null {
  if (!lineupSportSupported(sport)) return null;
  const d = draft ?? DEFAULT_TEAMS_LINEUP;
  const formation = resolveTeamsLineup(sport, format, d);
  if (!formation) return null;
  const fields: { team_count: number; formation: string; bench_per_team?: number } = {
    team_count: d.teamCount,
    formation: formation.name,
  };
  // Only an explicit host choice is sent. Omitted keeps the server's derived
  // SUB cap, so the session capacity stays the single source for that default.
  if (typeof d.benchPerTeam === "number" && Number.isInteger(d.benchPerTeam)) {
    fields.bench_per_team = d.benchPerTeam;
  }
  return fields;
}

/**
 * The payload the wizard's lineup save takes, or null when nothing should be saved
 * (sport without lineups, lineup off, or no formation for the format yet).
 */
export function lineupSavePayload(
  sport: string | null | undefined,
  format: string | null | undefined,
  draft: TeamsLineupDraft | null | undefined,
): { team_count: number; formation: string; bench_per_team?: number } | null {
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

/**
 * Where the host sits when `include_host` is on, or null when there is no team
 * sheet to sit on (sport without lineups, lineup off, or no formation yet).
 *
 * The wizard renders this picker and the submit path claims the same resolved
 * seat, so what the host saw selected is exactly what gets claimed.
 */
export function hostSeatFromDraft(
  sport: string | null | undefined,
  format: string | null | undefined,
  draft: TeamsLineupDraft | null | undefined,
  teamIndex: unknown,
  slotKey: unknown,
): { teamIndex: number; slot: string } | null {
  const d = draft ?? DEFAULT_TEAMS_LINEUP;
  if (!d.enabled || !lineupSportSupported(sport)) return null;
  const formation = resolveTeamsLineup(sport, format, d);
  if (!formation) return null;
  const teamCount = Math.max(2, Math.min(4, Number(d.teamCount) || 2));
  const raw = Number(teamIndex);
  const team = Number.isInteger(raw) ? Math.min(Math.max(0, raw), teamCount - 1) : 0;
  const allowed = [...formation.slots.map((s) => s.key), "SUB"];
  const slot = typeof slotKey === "string" && allowed.includes(slotKey) ? slotKey : allowed[0]!;
  return { teamIndex: team, slot };
}

/** The client check for a WhatsApp invite link. Blank is valid (no link). Same rule as the server. */export function whatsappLinkProblem(raw: string | null | undefined): string | null {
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

/** Clamp a typed bench value into the contract's 0..99 integer range. */
function clampBench(raw: string): number {
  const n = Math.trunc(Number(raw));
  if (!Number.isFinite(n)) return 0;
  return Math.min(99, Math.max(0, n));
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
  "min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-pearl placeholder:text-mist focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow";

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
  const savedBenchRef = useRef<number | undefined>(savedDraft?.benchPerTeam);
  const [linkTouched, setLinkTouched] = useState(false);
  const uid = useId();
  const { t } = useI18n();

  if (!lineupSportSupported(sportName)) return null;

  const draft = value ?? inner;
  const formations = formationsFor(sportName, playFormat);
  const formation = resolveTeamsLineup(sportName, playFormat, draft);
  const limits = formation ? defaultLimits(formation, capacity, draft.teamCount) : null;
  const linkError =
    linkTouched && whatsappLinkProblem(draft.whatsappUrl)
      ? t("sessions.lineup.setup.linkInvalid")
      : null;
  // The host sees the value that will be saved: their own choice, or the
  // capacity-derived default the server uses when none is sent.
  const benchValue = draft.benchPerTeam ?? limits?.subCap ?? 0;

  function patch(next: TeamsLineupDraft) {
    if (value === undefined) setInner(next);
    onChange?.(next);
  }

  /** Saves the lineup settings. `enabled` is sent only for the on/off switch; `names` only for team names. */
  async function saveNow(
    next: TeamsLineupDraft,
    extra: { enabled?: boolean; names?: boolean; capacity?: boolean } = {},
  ): Promise<boolean> {
    if (!saveSessionId) return false;
    const fields = lineupSaveFields(sportName, playFormat, next);
    if (!fields) {
      toast.error(t("sessions.lineup.setup.needFormat"));
      return false;
    }
    const data: Record<string, unknown> = { session_id: saveSessionId, ...fields };
    // Only a bench, team-count or formation change is a capacity change. A name,
    // link or on/off save must never rewrite the host's booking capacity.
    const nextLimits =
      extra.capacity && formation ? defaultLimits(formation, capacity, next.teamCount) : null;
    if (nextLimits) {
      const nextBench = next.benchPerTeam ?? nextLimits.subCap;
      data.capacity = (nextLimits.startersPerTeam + nextBench) * next.teamCount;
    }
    if (extra.enabled !== undefined) data.enabled = extra.enabled;
    if (extra.names) data.teams = namesForSave(next);
    try {
      const res: any = await saveFn({ data: data as any });
      if (res?.ok) {
        toast.success(t("sessions.lineup.setup.saved"));
        return true;
      }
      toast.error(res?.message ?? t("sessions.lineup.setup.saveFailed"));
      return false;
    } catch {
      toast.error(t("sessions.lineup.setup.saveFailed"), {
        description: t("sessions.lineup.setup.retry"),
      });
      return false;
    }
  }

  function commit(
    next: TeamsLineupDraft,
    extra: { enabled?: boolean; names?: boolean; capacity?: boolean } = {},
  ) {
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

  /** Bench size saves when the stepper changes it, and only when the host changed it. */
  async function saveBench(next: TeamsLineupDraft = draft) {
    if (!saveSessionId) return;
    if (next.benchPerTeam === undefined || next.benchPerTeam === savedBenchRef.current) return;
    const ok = await saveNow(next, { capacity: true });
    if (ok) savedBenchRef.current = next.benchPerTeam;
  }

  /**
   * Plus/minus step. The booking capacity is (starters + bench) x teams, so a
   * bench change is a capacity change. The host editor sends it to the server
   * in the same authorized call; the creation wizard keeps it in form state.
   */
  function stepBench(delta: number) {
    const nextValue = Math.max(0, Math.min(99, benchValue + delta));
    if (nextValue === benchValue) return;
    const next = { ...draft, benchPerTeam: nextValue };
    patch(next);
    if (saveSessionId) void saveBench(next);
  }

  async function saveLink() {
    if (!saveSessionId) return;
    setLinkTouched(true);
    if (whatsappLinkProblem(draft.whatsappUrl)) return;
    const url = (draft.whatsappUrl ?? "").trim() || null;
    try {
      const res: any = await linkFn({ data: { session_id: saveSessionId, url } });
      if (res?.ok) {
        toast.success(
          url ? t("sessions.lineup.setup.linkSaved") : t("sessions.lineup.setup.linkRemoved"),
        );
      } else {
        toast.error(res?.message ?? t("sessions.lineup.setup.linkFailed"));
      }
    } catch {
      toast.error(t("sessions.lineup.setup.linkFailed"), {
        description: t("sessions.lineup.setup.retry"),
      });
    }
  }

  const headingId = `${uid}-heading`;
  const teamsLegendId = `${uid}-teams`;
  const formationLegendId = `${uid}-formation`;
  const linkId = `${uid}-link`;
  const linkErrorId = `${uid}-link-error`;
  const benchId = `${uid}-bench`;

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4 rounded-2xl border border-border bg-card p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 id={headingId} className="font-display text-base font-semibold text-pearl">
          {t("sessions.lineup.setup.heading")}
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
          {draft.enabled ? t("sessions.lineup.setup.on") : t("sessions.lineup.setup.off")}
        </button>
      </div>

      {draft.enabled && (
        <>
          <fieldset className="space-y-2">
            <legend id={teamsLegendId} className="text-xs font-semibold text-mist">
              {t("sessions.lineup.setup.teams")}
            </legend>
            <div role="group" aria-labelledby={teamsLegendId} className="grid grid-cols-3 gap-1.5">
              {TEAM_COUNTS.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={draft.teamCount === n}
                  onClick={() => commit({ ...draft, teamCount: n }, { capacity: true })}
                  className={cn(pillBase, draft.teamCount === n ? pillOn : pillOff)}
                >
                  {t("sessions.lineup.setup.teamCount", { n })}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-mist">
              {t("sessions.lineup.setup.teamNames")}
            </legend>
            <p className="text-[11px] text-mist">
              {t("sessions.lineup.setup.teamNamesHint", { max: TEAM_NAME_MAX_LENGTH })}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {Array.from({ length: draft.teamCount }, (_, index) => (
                <div key={index} className="flex items-center gap-2">
                  <span aria-hidden="true" className="w-14 shrink-0 text-xs text-mist">
                    {t("sessions.lineup.teamFallback", { n: index + 1 })}
                  </span>
                  <input
                    type="text"
                    aria-label={t("sessions.lineup.setup.teamNameAria", { n: index + 1 })}
                    placeholder={
                      DEFAULT_TEAM_NAME_KEYS[index] ? t(DEFAULT_TEAM_NAME_KEYS[index]) : undefined
                    }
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
              {t("sessions.lineup.setup.formation")}
            </legend>
            {formations.length === 0 ? (
              <p className="text-xs text-mist">{t("sessions.lineup.setup.pickFormat")}</p>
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
                      onClick={() =>
                        commit({ ...draft, formationName: f.name }, { capacity: true })
                      }
                      className={cn(
                        pillBase,
                        "flex flex-col items-start justify-center py-2 text-left",
                        active ? pillOn : pillOff,
                      )}
                    >
                      <span>GK + {f.name}</span>
                      <span className="text-[11px] font-normal text-mist">
                        {t("sessions.lineup.setup.players", { count: f.slots.length })}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </fieldset>

          {formation && limits && (
            <div className="space-y-1.5">
              <span id={benchId} className="text-xs font-semibold text-mist">
                {t("sessions.lineup.setup.bench")}
              </span>
              <div role="group" aria-labelledby={benchId} className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Fewer bench players"
                  aria-describedby={benchId}
                  disabled={benchValue <= 0}
                  onClick={() => stepBench(-1)}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border bg-card/60 text-pearl transition-colors motion-reduce:transition-none disabled:opacity-40"
                >
                  <Minus className="size-4" />
                </button>
                <span
                  aria-live="polite"
                  data-testid="bench-value"
                  className="min-w-10 text-center text-lg font-semibold text-pearl"
                >
                  {benchValue}
                </span>
                <button
                  type="button"
                  aria-label="More bench players"
                  aria-describedby={benchId}
                  disabled={benchValue >= 99}
                  onClick={() => stepBench(1)}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border bg-card/60 text-pearl transition-colors motion-reduce:transition-none disabled:opacity-40"
                >
                  <Plus className="size-4" />
                </button>
                <span className="text-[11px] text-mist">
                  {t("sessions.lineup.setup.benchHint")}
                </span>
              </div>
              <p className="text-[11px] text-mist" data-testid="bench-capacity-preview">
                Capacity: {capacity} → {(limits.startersPerTeam + benchValue) * limits.teamCount}
              </p>
              {(limits.startersPerTeam + benchValue) * limits.teamCount < limits.startersNeeded && (
                <p className="text-[11px] text-amber-400">
                  Capacity is below the {limits.startersNeeded} starting spots.
                </p>
              )}
            </div>
          )}

          {formation && limits && (
            <div className="space-y-1.5 text-sm text-pearl">
              <p>
                {t("sessions.lineup.setup.summary", {
                  teams: limits.teamCount,
                  players: limits.startersPerTeam,
                  starters: limits.startersNeeded,
                  subs: benchValue,
                })}
              </p>
              {limits.emptyStartingSpots > 0 && (
                <p role="status" className="text-xs text-amber-300/90">
                  {t("sessions.lineup.setup.emptySpots", {
                    capacity,
                    teams: limits.teamCount,
                    players: limits.startersPerTeam,
                  })}
                </p>
              )}
            </div>
          )}
        </>
      )}

      <div className="space-y-2 border-t border-border pt-4">
        <label htmlFor={linkId} className="text-xs font-semibold text-mist">
          {t("sessions.lineup.setup.linkLabel")}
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
              {t("sessions.lineup.setup.saveLink")}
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
