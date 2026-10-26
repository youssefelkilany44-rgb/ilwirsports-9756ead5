/**
 * Spec 023 T13 (FR-016): one team's pitch, drawn from the formation geometry.
 *
 * Pure presentation: props in, `onPick` out. Geometry comes from
 * `src/lib/lineup/formations.ts`; nothing is redefined here. Text mirrors in RTL,
 * the pitch does not (slot x/y are physical left/top percentages).
 *
 * `anonymous` replaces every player name with "Taken" (private sessions, guest
 * preview). Guests never see names there and never get pick buttons (`canPick`).
 */
import {
  FORMATIONS,
  formationsFor,
  type Formation,
  type FormationSlot,
} from "@/lib/lineup/formations";
import {
  TONE_CLASSES,
  teamTone,
  type LineupSpot,
  type LineupView,
} from "@/components/lineup/types";
import { useI18n } from "@/lib/i18n";

export type LineupPitchMode = "view" | "pick";

export type LineupPitchProps = {
  view: LineupView;
  teamIndex: number;
  mode: LineupPitchMode;
  /** Guests get false: no buttons are drawn, whatever the mode. */
  canPick?: boolean;
  /** Replace every name with "Taken". */
  anonymous?: boolean;
  /** Sport and format name, for example "Futsal" and "5v5". Optional. */
  sport?: string | null;
  format?: string | null;
  onPick?: (teamIndex: number, slot: string) => void;
};

/**
 * The formation to draw. Prefers the sport and format when given. Otherwise it
 * searches every format for the name, and picks the candidate whose slot keys
 * cover the most stored spots (so "1-2-1" resolves to futsal when the keys say so).
 */
function resolveFormation(
  view: LineupView,
  sport?: string | null,
  format?: string | null,
): Formation | null {
  const spotKeys = new Set(view.spots.map((s) => s.slot).filter((k) => k !== "SUB"));
  let candidates: Formation[] = formationsFor(sport, format).filter(
    (f) => f.name === view.formation,
  );
  if (candidates.length === 0) {
    candidates = [];
    for (const bySport of Object.values(FORMATIONS)) {
      for (const list of Object.values(bySport)) {
        for (const f of list) if (f.name === view.formation) candidates.push(f);
      }
    }
  }
  if (candidates.length === 0) return null;
  const covered = (f: Formation) => f.slots.filter((s) => spotKeys.has(s.key)).length;
  return [...candidates].sort((a, b) => covered(b) - covered(a))[0] ?? null;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");
}

/** Ordinal of a slot among slots that share its role, for the list text. */
function roleOrdinals(slots: readonly FormationSlot[]): Map<string, number> {
  const seen = new Map<string, number>();
  const out = new Map<string, number>();
  for (const s of slots) {
    const n = (seen.get(s.role) ?? 0) + 1;
    seen.set(s.role, n);
    out.set(s.key, n);
  }
  return out;
}

export function LineupPitch({
  view,
  teamIndex,
  mode,
  canPick = false,
  anonymous = false,
  sport,
  format,
  onPick,
}: LineupPitchProps) {
  const { t } = useI18n();
  const formation = resolveFormation(view, sport, format);
  const team = view.teams.find((candidate) => candidate.index === teamIndex);
  const teamName = team?.name ?? t("sessions.lineup.teamFallback", { n: teamIndex + 1 });
  const tone = TONE_CLASSES[teamTone(team?.color)];
  const pickable = mode === "pick" && canPick && typeof onPick === "function";

  const teamSpots = view.spots.filter((s) => s.teamIndex === teamIndex);
  const bySlot = new Map<string, LineupSpot>();
  for (const s of teamSpots) if (s.slot !== "SUB") bySlot.set(s.slot, s);
  const bench = teamSpots.filter((s) => s.slot === "SUB");
  const benchCap = view.positionLimits.SUB ?? null;
  const benchFull = benchCap !== null && bench.length >= benchCap;
  const benchTotal = benchCap ?? bench.length + 1;
  const benchOpen = Math.max(0, benchTotal - bench.length);

  const slots = formation?.slots ?? [];
  const ordinals = roleOrdinals(slots);
  const mine = view.mySpot;
  const isMine = (key: string) => mine?.teamIndex === teamIndex && mine.slot === key;

  const nameOf = (s: LineupSpot) => (anonymous ? t("sessions.lineup.taken") : s.displayName);
  const tickText = (s: LineupSpot) => (s.tick ? `${s.tick.symbol} ${s.tick.label}` : "");
  const subPrefix = t("sessions.lineup.sub");
  const openLower = t("sessions.lineup.openLower");

  const listItems: string[] = [
    ...slots.map((slot) => {
      const head = `${t("sessions.lineup.slotPrefix")} ${slot.role} ${ordinals.get(slot.key)}`;
      const spot = bySlot.get(slot.key);
      if (!spot) return `${head} — ${openLower}`;
      return `${head} — ${[nameOf(spot), tickText(spot)].filter(Boolean).join(" ")}`;
    }),
    ...bench.map(
      (s, i) => `${subPrefix} ${i + 1} — ${[nameOf(s), tickText(s)].filter(Boolean).join(" ")}`,
    ),
    ...Array.from(
      { length: benchOpen },
      (_, i) => `${subPrefix} ${bench.length + i + 1} — ${openLower}`,
    ),
  ];

  const slotStyle = (x: number, y: number) => ({ left: `${x}%`, top: `${y}%` });

  return (
    <div className="w-full" data-lineup-pitch data-team={teamIndex}>
      <div
        className="relative mx-auto aspect-[3/4] w-full max-w-sm overflow-hidden rounded-3xl border border-border bg-card/60"
        aria-hidden={mode === "view" ? true : undefined}
      >
        <svg
          viewBox="0 0 100 133"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full text-pearl/25"
          aria-hidden="true"
        >
          <g fill="none" stroke="currentColor" strokeWidth="0.6" vectorEffect="non-scaling-stroke">
            <rect x="2" y="2" width="96" height="129" />
            <line x1="2" y1="66.5" x2="98" y2="66.5" />
            <circle cx="50" cy="66.5" r="12" />
            <rect x="30" y="2" width="40" height="16" />
            <rect x="30" y="115" width="40" height="16" />
          </g>
        </svg>

        {slots.map((slot) => {
          const spot = bySlot.get(slot.key);
          const mineHere = isMine(slot.key);
          if (spot) {
            const name = nameOf(spot);
            return (
              <div
                key={slot.key}
                data-pitch-slot={slot.key}
                data-state="filled"
                data-mine={mineHere ? "true" : undefined}
                className="absolute flex w-20 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
                style={slotStyle(slot.x, slot.y)}
              >
                <span
                  aria-hidden="true"
                  className={`grid h-11 w-11 place-items-center rounded-full border-2 text-xs font-bold text-pearl ${tone.ring} ${tone.fill} ${mineHere ? "ring-2 ring-emerald-glow ring-offset-2 ring-offset-background" : ""}`}
                >
                  {anonymous ? "·" : initials(spot.displayName)}
                </span>
                <span className="max-w-full truncate text-[11px] font-semibold text-pearl">
                  {name}
                </span>
                {spot.tick && (
                  <span
                    aria-hidden="true"
                    className="rounded-full bg-background/80 px-1.5 text-[10px] text-pearl"
                  >
                    {spot.tick.symbol}
                  </span>
                )}
              </div>
            );
          }
          return (
            <div
              key={slot.key}
              data-pitch-slot={slot.key}
              data-state="open"
              data-mine={mineHere ? "true" : undefined}
              className="absolute flex w-20 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
              style={slotStyle(slot.x, slot.y)}
            >
              {pickable ? (
                <button
                  type="button"
                  aria-label={t("sessions.lineup.pickIn", { slot: slot.label, team: teamName })}
                  onClick={() => onPick?.(teamIndex, slot.key)}
                  className={`grid min-h-11 min-w-11 place-items-center rounded-full border-2 border-dashed border-pearl/40 text-lg text-pearl transition-colors hover:border-gold hover:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold`}
                >
                  <span aria-hidden="true">+</span>
                </button>
              ) : (
                <span className="grid h-11 w-11 place-items-center rounded-full border-2 border-dashed border-pearl/30 text-[10px] text-mist">
                  {t("sessions.lineup.open")}
                </span>
              )}
              <span className="text-[10px] uppercase tracking-[0.18em] text-mist">
                {slot.label}
              </span>
            </div>
          );
        })}
      </div>

      {teamSpots.length === 0 && (
        <p className="mt-3 text-center text-xs text-mist">{t("sessions.lineup.empty")}</p>
      )}

      <div className="mt-4" data-lineup-bench>
        <p className="text-center text-[10px] uppercase tracking-[0.25em] text-mist">
          {t("sessions.lineup.bench")}
          {benchCap !== null ? ` ${bench.length}/${benchCap}` : ""}
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {bench.map((s, i) => (
            <div
              key={`${s.userId}-${i}`}
              data-bench-slot="SUB"
              data-state="filled"
              className="flex min-h-11 min-w-11 flex-col items-center justify-center rounded-2xl border border-border px-2 py-1 text-[11px] text-pearl"
            >
              <span className="max-w-[88px] truncate">{nameOf(s)}</span>
              {s.tick && (
                <span aria-hidden="true" className="text-[10px]">
                  {s.tick.symbol}
                </span>
              )}
            </div>
          ))}
          {benchFull && pickable && (
            <button
              type="button"
              disabled
              aria-disabled="true"
              className="min-h-11 rounded-2xl border border-border px-3 text-[11px] text-mist disabled:cursor-not-allowed disabled:opacity-60"
            >
              {t("sessions.lineup.benchFull")}
            </button>
          )}
          {benchFull && !pickable && (
            <span className="min-h-11 px-2 py-2 text-[11px] text-mist">
              {t("sessions.lineup.benchFull")}
            </span>
          )}
          {!benchFull &&
            Array.from({ length: benchOpen }, (_, i) =>
              pickable ? (
                <button
                  key={`open-${i}`}
                  type="button"
                  data-bench-slot="SUB"
                  data-state="open"
                  aria-label={t("sessions.lineup.pickBench", {
                    n: bench.length + i + 1,
                    team: teamName,
                  })}
                  onClick={() => onPick?.(teamIndex, "SUB")}
                  className="min-h-11 min-w-11 rounded-2xl border border-dashed border-pearl/40 px-3 text-lg text-pearl transition-colors hover:border-gold hover:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                >
                  <span aria-hidden="true">+</span>
                </button>
              ) : (
                <span
                  key={`open-${i}`}
                  data-bench-slot="SUB"
                  data-state="open"
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-2xl border border-dashed border-pearl/30 px-2 text-[11px] text-mist"
                >
                  {t("sessions.lineup.open")}
                </span>
              ),
            )}
        </div>
      </div>

      <ul aria-label={`${t("sessions.lineup.listLabel")}, ${teamName}`} className="sr-only">
        {listItems.map((text, i) => (
          <li key={i}>{text}</li>
        ))}
      </ul>
    </div>
  );
}
