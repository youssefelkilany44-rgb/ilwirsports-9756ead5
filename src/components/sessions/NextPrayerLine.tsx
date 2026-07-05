/**
 * NextPrayerLine — shared display for the "next prayer / prayer near session"
 * line used by PremiumSessionMap and PrayerContextPanel.
 *
 * Both surfaces route through this so name, time, tz label and delta phrase
 * are always formatted the same way (formatters live in `src/lib/prayer-next.ts`).
 */
import { MoonStar } from "lucide-react";
import {
  to12h,
  tzShortName,
  formatMinutesUntil,
  formatMinutesBeforeKickoff,
} from "@/lib/prayer-next";

export type NextPrayerLineProps = {
  /** Prayer name, e.g. "Maghrib". */
  name: string;
  /** Wall-clock time "HH:mm" for the prayer in the venue tz. */
  timeHHmm: string | null | undefined;
  /** Venue IANA tz — powers the short label (e.g. "GMT+8"). Optional. */
  tz?: string | null;
  /**
   * "until"          → "in Xh Ym" (map: prayer strictly after reference)
   * "before-kickoff" → "Xh Ym before kickoff" (panel: closest before kickoff)
   */
  deltaMode: "until" | "before-kickoff";
  /** Minutes gap. Null when unknown / not applicable. Must be non-negative. */
  deltaMinutes: number | null;
  /** "Prayer near session" (anchored) vs "Next prayer" (floating). */
  anchoredToSession?: boolean;
  /** Optional dense variant used by the map's chip. */
  variant?: "chip" | "inline";
  /** Show the MoonStar eyebrow (chip only). */
  showEyebrow?: boolean;
};

export function NextPrayerLine(props: NextPrayerLineProps) {
  const {
    name,
    timeHHmm,
    tz,
    deltaMode,
    deltaMinutes,
    anchoredToSession,
    variant = "inline",
    showEyebrow = variant === "chip",
  } = props;

  const tzLabel = tzShortName(tz ?? null);
  const timeLabel = to12h(timeHHmm ?? null);
  const eyebrow = anchoredToSession ? "Prayer near session" : "Next prayer";
  const delta =
    deltaMinutes != null && deltaMinutes >= 0
      ? deltaMode === "until"
        ? formatMinutesUntil(deltaMinutes)
        : formatMinutesBeforeKickoff(deltaMinutes)
      : null;

  if (variant === "chip") {
    return (
      <>
        {showEyebrow && (
          <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
            <MoonStar className="h-3 w-3" aria-hidden />
            {eyebrow}
          </div>
        )}
        <div className="mt-1 font-display text-base font-bold text-pearl">
          {name} · {timeLabel}
          {tzLabel && (
            <span className="ml-1 text-[10px] font-medium text-mist">{tzLabel}</span>
          )}
        </div>
        {delta && <div className="text-[11px] text-mist">{delta}</div>}
      </>
    );
  }

  // inline (panel) — plain semantic markup, host styles decide colours.
  return (
    <span className="tabular-nums">
      <span className="font-semibold">{name}</span>
      <span> · </span>
      <span>{timeLabel}</span>
      {tzLabel && <span className="ml-1 text-[10px] font-medium opacity-80">{tzLabel}</span>}
      {delta && <span className="ml-2 text-[10px] font-normal opacity-80">({delta})</span>}
    </span>
  );
}
