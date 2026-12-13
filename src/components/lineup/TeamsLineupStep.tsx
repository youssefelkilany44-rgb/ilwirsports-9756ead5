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
 * An enabled lineup derives booking capacity from its canonical formation,
 * bench size and team count. Capacity stays at or below 200; occupied players
 * are protected by the atomic server RPC.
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
import { capacityForLineup, maxLineupBench } from "@/lib/lineup/capacity";
import { saveSessionLineupSettings, setSessionWhatsappLink } from "@/lib/lineup/lineup.functions";
import { useI18n } from "@/lib/i18n";
import { canonicalWhatsAppGroupInvite } from "@/lib/whatsapp-group-invite";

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
  return canonicalWhatsAppGroupInvite(url) ? null : WHATSAPP_LINK_MESSAGE;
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
  const confirmedDraftRef = useRef<TeamsLineupDraft>(savedDraft ?? DEFAULT_TEAMS_LINEUP);
  const [confirmedCapacity, setConfirmedCapacity] = useState(capacity);
  const savedNamesRef = useRef<string>(namesKey(savedDraft ?? DEFAULT_TEAMS_LINEUP));
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const saveRevisionRef = useRef(0);
  const [capacityPreview, setCapacityPreview] = useState<{ from: number; to: number } | null>(null);
  const [pendingCapacitySave, setPendingCapacitySave] = useState(false);
  const [capacitySaveError, setCapacitySaveError] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const stagedSaveInFlightRef = useRef(false);
  const failedCapacitySaveRef = useRef<{
    draft: TeamsLineupDraft;
    extra: { enabled?: boolean; capacity?: boolean };
  } | null>(null);
  const [linkTouched, setLinkTouched] = useState(false);
  const uid = useId();
  const { t } = useI18n();

  if (!lineupSportSupported(sportName)) return null;

  const draft = value ?? inner;
  const currentCapacity = saveSessionId ? confirmedCapacity : capacity;
  const formations = formationsFor(sportName, playFormat);
  const formation = resolveTeamsLineup(sportName, playFormat, draft);
  const limits = formation ? defaultLimits(formation, currentCapacity, draft.teamCount) : null;
  const linkError =
    linkTouched && whatsappLinkProblem(draft.whatsappUrl)
      ? t("sessions.lineup.setup.linkInvalid")
      : null;
  // The host sees the value that will be saved: their own choice, or the
  // capacity-derived default the server uses when none is sent.
  const maxBench = maxLineupBench(formation, draft.teamCount);
  const benchValue = Math.min(maxBench, draft.benchPerTeam ?? limits?.subCap ?? 0);
  const benchExceedsCapacityLimit =
    draft.benchPerTeam !== undefined && draft.benchPerTeam > maxBench;
  // The booking capacity is what the host is really choosing here: (starters + bench) x teams.
  // Shown as the number of spots, before the save, so a bench of three cannot quietly turn
  // into a session nobody expected.
  const spotsBeforeBench = capacityPreview?.from ?? currentCapacity;
  const spotsAfterBench =
    capacityPreview?.to ?? (limits ? (limits.startersPerTeam + benchValue) * limits.teamCount : currentCapacity);

  function patch(next: TeamsLineupDraft) {
    if (value === undefined) setInner(next);
    onChange?.(next);
  }

  function stageCapacityChange(next: TeamsLineupDraft) {
    const nextFormation = resolveTeamsLineup(sportName, playFormat, next);
    // `undefined` means "derive the bench for this shape" — never carry the
    // previous team count's derived sub cap into a new team count.
    const nextCapacity = capacityForLineup(
      nextFormation,
      next.teamCount,
      currentCapacity,
      next.benchPerTeam,
    );
    patch(next);
    if (nextCapacity) {
      setCapacityPreview({ from: currentCapacity, to: nextCapacity.capacity });
      if (saveSessionId) {
        setPendingCapacitySave(true);
        setCapacitySaveError(false);
        failedCapacitySaveRef.current = null;
      }
    }
  }

  /** Saves the lineup settings. `enabled` is sent only for the on/off switch; `names` only for team names. */
  async function saveNow(
    next: TeamsLineupDraft,
    extra: { enabled?: boolean; names?: boolean; capacity?: boolean } = {},
  ): Promise<boolean> {
    if (!saveSessionId) return false;
    const requestDraft =
      extra.names && pendingCapacitySave
        ? { ...confirmedDraftRef.current, teamNames: next.teamNames }
        : next;
    const fields = lineupSaveFields(sportName, playFormat, requestDraft);
    if (!fields) {
      toast.error(t("sessions.lineup.setup.needFormat"));
      return false;
    }
    if (!extra.capacity) delete fields.bench_per_team;
    const data: Record<string, unknown> = { session_id: saveSessionId, ...fields };
    // Only a bench, team-count or formation change is a capacity change. A name,
    // link or on/off save must never rewrite the host's booking capacity.
    const nextFormation = resolveTeamsLineup(sportName, playFormat, requestDraft);
    const nextCapacity = extra.capacity
      ? capacityForLineup(
          nextFormation,
          requestDraft.teamCount,
          currentCapacity,
          requestDraft.benchPerTeam,
        )
      : null;
    if (extra.capacity) {
      if (!nextCapacity) {
        toast.error("This lineup would exceed the 200-player session limit.");
        return false;
      }
      data.bench_per_team = nextCapacity.benchPerTeam;
      data.capacity = nextCapacity.capacity;
    }
    if (extra.enabled !== undefined) data.enabled = extra.enabled;
    if (extra.names) data.teams = namesForSave(requestDraft);
    const revision = ++saveRevisionRef.current;
    setIsSaving(true);
    setCapacitySaveError(false);
    failedCapacitySaveRef.current = null;
    const job = saveQueueRef.current.then(async () => {
      try {
        const res: any = await saveFn({ data: data as any });
        return { ok: res?.ok === true, message: res?.message as string | undefined };
      } catch {
        return { ok: false, message: undefined };
      }
    });
    saveQueueRef.current = job.then(() => undefined, () => undefined);
    const result = await job;
    if (revision === saveRevisionRef.current) {
      setIsSaving(false);
      if (result.ok) {
        toast.success(t("sessions.lineup.setup.saved"));
        if (extra.capacity) {
          const savedCapacity = capacityForLineup(
            nextFormation,
            requestDraft.teamCount,
            currentCapacity,
            requestDraft.benchPerTeam,
          );
          if (savedCapacity) setConfirmedCapacity(savedCapacity.capacity);
          setPendingCapacitySave(false);
          setCapacityPreview(null);
          confirmedDraftRef.current = next;
        } else if (extra.enabled !== undefined) {
          confirmedDraftRef.current = next;
        } else if (extra.names) {
          confirmedDraftRef.current = {
            ...confirmedDraftRef.current,
            teamNames: next.teamNames,
          };
        }
      } else {
        if (extra.capacity) {
          setCapacitySaveError(true);
          failedCapacitySaveRef.current = { draft: next, extra };
        }
        if (result.message) toast.error(result.message);
        else toast.error(t("sessions.lineup.setup.saveFailed"), {
          description: t("sessions.lineup.setup.retry"),
        });
      }
    }
    return result.ok;
  }

  function commit(
    next: TeamsLineupDraft,
    extra: { enabled?: boolean; names?: boolean; capacity?: boolean } = {},
  ) {
    if (extra.capacity) {
      stageCapacityChange(next);
      if (saveSessionId) return;
    } else {
      patch(next);
    }
    void saveNow(next, extra);
  }

  function capacityDraft(next: TeamsLineupDraft): TeamsLineupDraft {
    // Only an explicit bench (the host's +/- choice or the saved row) travels
    // with a team-count or formation change. A derived bench stays undefined
    // so the new shape recomputes it from the current booking capacity.
    if (next.benchPerTeam === undefined) return next;
    const nextFormation = resolveTeamsLineup(sportName, playFormat, next);
    const max = maxLineupBench(nextFormation, next.teamCount);
    return { ...next, benchPerTeam: Math.min(max, next.benchPerTeam) };
  }

  function discardCapacityChange() {
    const confirmed = confirmedDraftRef.current;
    patch(confirmed);
    setPendingCapacitySave(false);
    setCapacitySaveError(false);
    setCapacityPreview(null);
    failedCapacitySaveRef.current = null;
  }

  function saveCapacityChange() {
    if (!pendingCapacitySave || isSaving || stagedSaveInFlightRef.current) return;
    stagedSaveInFlightRef.current = true;
    const extra = {
      capacity: true,
      ...(draft.enabled !== confirmedDraftRef.current.enabled ? { enabled: draft.enabled } : {}),
    };
    void saveNow(draft, extra).finally(() => {
      stagedSaveInFlightRef.current = false;
    });
  }

  function retryCapacityChange() {
    if (!failedCapacitySaveRef.current || isSaving || stagedSaveInFlightRef.current) return;
    const failed = failedCapacitySaveRef.current;
    stagedSaveInFlightRef.current = true;
    void saveNow(failed.draft, failed.extra).finally(() => {
      stagedSaveInFlightRef.current = false;
    });
  }

  /** Team names save on blur, and only when they differ from what is saved. */
  async function saveNames() {
    if (!saveSessionId) return;
    const key = namesKey(draft);
    if (key === savedNamesRef.current) return;
    const ok = await saveNow(draft, { names: true });
    if (ok) savedNamesRef.current = key;
  }

  /**
   * Plus/minus step. The booking capacity is (starters + bench) x teams, so a
   * bench change is a capacity change. The host editor sends it to the server
   * in the same authorized call; the creation wizard keeps it in form state.
   */
  function stepBench(delta: number) {
    const nextValue = Math.max(0, Math.min(maxBench, benchValue + delta));
    if (nextValue === benchValue) return;
    const next = { ...draft, benchPerTeam: nextValue };
    stageCapacityChange(next);
  }

  async function saveLink() {
    if (!saveSessionId) return;
    setLinkTouched(true);
    if (whatsappLinkProblem(draft.whatsappUrl)) return;
    const url = canonicalWhatsAppGroupInvite(draft.whatsappUrl);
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
  const benchCapacityId = `${uid}-bench-capacity`;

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
          disabled={isSaving || pendingCapacitySave}
          onClick={() => {
            const enabled = !draft.enabled;
            const next = enabled ? capacityDraft({ ...draft, enabled }) : { ...draft, enabled };
            if (enabled && saveSessionId) {
              const target = capacityForLineup(
                resolveTeamsLineup(sportName, playFormat, next),
                next.teamCount,
                currentCapacity,
                next.benchPerTeam,
              );
              if (target && target.capacity !== currentCapacity) {
                stageCapacityChange(next);
                return;
              }
              patch(next);
              void saveNow(next, { enabled: true });
              return;
            }
            commit(next, { enabled, ...(enabled && !saveSessionId ? { capacity: true } : {}) });
          }}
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
                  disabled={isSaving}
                  onClick={() => commit(capacityDraft({ ...draft, teamCount: n }), { capacity: true })}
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
                    disabled={isSaving}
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
                      disabled={isSaving}
                      onClick={() =>
                        commit(capacityDraft({ ...draft, formationName: f.name }), { capacity: true })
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
                  aria-describedby={`${benchId} ${benchCapacityId}`}
                  disabled={benchValue <= 0 || isSaving}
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
                  aria-describedby={`${benchId} ${benchCapacityId}`}
                  disabled={benchValue >= maxBench || isSaving}
                  onClick={() => stepBench(1)}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border bg-card/60 text-pearl transition-colors motion-reduce:transition-none disabled:opacity-40"
                >
                  <Plus className="size-4" />
                </button>
                <span className="text-[11px] text-mist">
                  {t("sessions.lineup.setup.benchHint")}
                </span>
              </div>
              <p
                id={benchCapacityId}
                aria-live="polite"
                className="text-[11px] text-mist"
                data-testid="bench-capacity-preview"
              >
                {spotsAfterBench === spotsBeforeBench
                  ? `${spotsAfterBench} spots: ${limits.startersPerTeam} starters and ${benchValue} bench on each of ${draft.teamCount} teams.`
                  : `Bench ${benchValue} on each of ${draft.teamCount} teams makes this session ${spotsAfterBench} spots (was ${spotsBeforeBench}).`}
              </p>
              {benchExceedsCapacityLimit && (
                <p role="alert" className="text-[11px] text-amber-300">
                  The saved bench size exceeds the 200-player limit. Reduce it before saving.
                </p>
              )}
              {(limits.startersPerTeam + benchValue) * limits.teamCount < limits.startersNeeded && (
                <p className="text-[11px] text-amber-400">
                  Capacity is below the {limits.startersNeeded} starting spots.
                </p>
              )}
              {saveSessionId && pendingCapacitySave && (
                <div className="space-y-2 rounded-xl border border-emerald-core/30 bg-emerald-core/5 p-3">
                  <p className="text-xs text-pearl">
                    Saving changes the number of spots from {spotsBeforeBench} to {spotsAfterBench}. Review it, then save the lineup and booking limit together.
                  </p>
                  {capacitySaveError && (
                    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-300">
                      <span>The last save did not complete. Your confirmed lineup is unchanged.</span>
                      <button type="button" onClick={retryCapacityChange} disabled={isSaving} className="min-h-11 rounded-xl border border-amber-300/40 px-3 font-semibold disabled:opacity-40">
                        Retry save
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={saveCapacityChange}
                      disabled={isSaving}
                      aria-busy={isSaving}
                      className="min-h-11 rounded-xl bg-emerald-core px-4 text-sm font-bold text-background disabled:opacity-50"
                    >
                      Save lineup changes
                    </button>
                    <button type="button" onClick={discardCapacityChange} disabled={isSaving} className="min-h-11 rounded-xl border border-border px-4 text-sm font-semibold text-mist disabled:opacity-50">
                      Discard changes
                    </button>
                  </div>
                  {isSaving && (
                    <span role="status" className="sr-only">
                      Saving lineup…
                    </span>
                  )}
                </div>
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
