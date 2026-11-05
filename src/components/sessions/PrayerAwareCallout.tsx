/**
 * PrayerAwareCallout — small, respectful prayer-aware note shown to both
 * host and player on the session detail page.
 *
 * Data source: reuses `getVenuePrayerContext` (server fn already used by
 * the reminder engine and by PrayerContextPanel). No new fetch path, no
 * new provider, no fake data. When the context isn't ready or fails we
 * simply render nothing — the session page never blocks on this.
 *
 * Rules encoded here:
 *  - Session > 2 days away → "Prayer reminders begin closer to kickoff."
 *  - Prayer within 90 min before kickoff → prayer-first nudge
 *      · Host   : "Consider a short prayer break window."
 *      · Player : "Pray {prayer} first, then play."
 *  - If that prayer is Maghrib/Isha → add an evening-planning line.
 *  - Never claim "prayer space at venue" (no venue field proves it).
 */
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { MoonStar } from "lucide-react";
import { getVenuePrayerContext, type VenuePrayerContext } from "@/lib/rsvp.functions";

type Props = {
  sessionId: string;
  isHost: boolean;
};

function formatIn(mins: number): string {
  if (mins <= 0) return "now";
  if (mins < 60) return `in ${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h < 24) return m ? `in ${h}h ${m}m` : `in ${h}h`;
  const days = Math.round(h / 24);
  return `in ~${days} day${days === 1 ? "" : "s"}`;
}

export function PrayerAwareCallout({ sessionId, isHost }: Props) {
  const fetcher = useServerFn(getVenuePrayerContext);
  const [ctx, setCtx] = useState<VenuePrayerContext | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const onOnline = () => {
      setCtx(null);
      setRefresh((value) => value + 1);
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setCtx(null);
    fetcher({ data: { session_id: sessionId } })
      .then((c) => {
        if (!cancelled) setCtx(c);
      })
      .catch(() => {
        /* silent — this card is optional guidance, never blocking */
      });
    return () => {
      cancelled = true;
    };
  }, [fetcher, sessionId, refresh]);

  if (!ctx) return null;

  const minsUntil = ctx.minutes_until_kickoff ?? null;

  // Far-out sessions: keep it calm and honest.
  if (minsUntil != null && minsUntil > 60 * 24 * 2) {
    return (
      <section
        aria-label="Prayer-aware session note"
        className="rounded-2xl border border-indigo-400/20 bg-indigo-500/5 px-3 py-2"
      >
        <p className="flex items-center gap-2 text-[12px] leading-relaxed text-indigo-100/90">
          <MoonStar className="h-3.5 w-3.5 shrink-0 text-indigo-200" aria-hidden />
          Prayer reminders begin closer to kickoff.
        </p>
      </section>
    );
  }

  const hasPrayer = ctx.before_kickoff && ctx.label && ctx.time;
  const minsBefore =
    typeof ctx.minutes_before_kickoff === "number" && ctx.minutes_before_kickoff >= 0
      ? ctx.minutes_before_kickoff
      : null;

  if (!hasPrayer || minsBefore == null || minsBefore > 90) return null;

  const evening = ctx.prayer === "maghrib" || ctx.prayer === "isha";
  const eveningLine = evening
    ? isHost
      ? "Evening kickoff — please leave a small window for players to pray."
      : "Evening session — plan to pray before you play."
    : null;

  const primary = isHost
    ? "Consider a short prayer break window before kickoff."
    : `Pray ${ctx.label} first, then play.`;

  return (
    <section
      aria-label="Prayer-aware session note"
      className="rounded-2xl border border-gold/25 bg-gradient-to-br from-gold/10 to-transparent px-3 py-2.5"
    >
      <div className="flex items-start gap-2">
        <MoonStar className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden />
        <div className="min-w-0 text-[12.5px] leading-relaxed text-pearl">
          <div className="font-semibold">
            {ctx.label} at {ctx.time}
            <span className="ml-1 text-mist"> · {formatIn(minsBefore)} before kickoff</span>
          </div>
          <p className="mt-0.5 text-mist">{primary}</p>
          {eveningLine && <p className="mt-0.5 text-[11.5px] text-mist/85">{eveningLine}</p>}
        </div>
      </div>
    </section>
  );
}
