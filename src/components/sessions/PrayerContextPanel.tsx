/**
 * PrayerContextPanel — host-visible transparency for the prayer window
 * injected into the auto-reminder copy at T-90m / T-60m / T-45m.
 *
 * Pure consumer of getVenuePrayerContext (the canonical compute used by
 * the reminder engine). No new fetch path.
 */
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Moon } from "lucide-react";
import { getVenuePrayerContext, type VenuePrayerContext } from "@/lib/rsvp.functions";

const INJECTION_WINDOWS = ["T-90m", "T-60m", "T-45m"];

export function PrayerContextPanel({ sessionId }: { sessionId: string }) {
  const fetcher = useServerFn(getVenuePrayerContext);
  const [ctx, setCtx] = useState<VenuePrayerContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetcher({ data: { session_id: sessionId } })
      .then((c) => !cancelled && setCtx(c))
      .catch((e) => !cancelled && setError(e?.message ?? "Couldn't load prayer context."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [fetcher, sessionId]);

  const reasonCopy = (r?: VenuePrayerContext["reason"] | null): string => {
    if (r === "no_venue") return "No venue or start time on this session.";
    if (r === "no_coords") return "Venue has no coordinates — can't compute prayer times.";
    if (r === "unavailable") return "Prayer-time service was unreachable on last check.";
    return "No fard prayer falls within 6h before kickoff at this venue.";
  };

  return (
    <section
      aria-label="Prayer context used for reminders"
      className="rounded-3xl border border-indigo-400/25 bg-indigo-500/5 p-4"
    >
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Moon className="h-4 w-4 text-indigo-200" aria-hidden />
          <h3 className="font-display text-sm font-bold text-pearl">Prayer context</h3>
        </div>
        <span className="text-[10px] uppercase tracking-wider text-indigo-200/80">
          Injected at {INJECTION_WINDOWS.join(" · ")}
        </span>
      </header>

      {loading && (
        <div className="mt-3 flex items-center gap-2 text-xs text-mist">
          <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:[animation:none]" aria-hidden />
          Loading…
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-xs text-coral">{error}</p>
      )}

      {!loading && !error && ctx && (
        <div className="mt-3 space-y-2 text-xs text-indigo-100/90">
          {ctx.before_kickoff && ctx.label && ctx.time ? (
            <>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                <dt className="text-[10px] uppercase tracking-wider text-indigo-200/70">Prayer</dt>
                <dd className="font-semibold text-indigo-50">{ctx.label}</dd>
                <dt className="text-[10px] uppercase tracking-wider text-indigo-200/70">Time</dt>
                <dd className="font-semibold text-indigo-50 tabular-nums">
                  {ctx.time}
                  {typeof ctx.minutes_before_kickoff === "number" && ctx.minutes_before_kickoff >= 0 && (
                    <span className="ml-2 text-[10px] font-normal text-indigo-200/80">
                      ({ctx.minutes_before_kickoff}m before kickoff)
                    </span>
                  )}
                </dd>
                <dt className="text-[10px] uppercase tracking-wider text-indigo-200/70">Venue</dt>
                <dd className="text-indigo-50">{ctx.venue_name ?? "—"}</dd>
                <dt className="text-[10px] uppercase tracking-wider text-indigo-200/70">Basis</dt>
                <dd className="text-indigo-50">Within 6h before kickoff (Maghrib / Isha preferred)</dd>
                <dt className="text-[10px] uppercase tracking-wider text-indigo-200/70">Window</dt>
                <dd className="text-indigo-50">
                  {ctx.matched_reminder_window ? (
                    <>
                      <span className="font-semibold">{ctx.matched_reminder_window}</span>
                      <span className="ml-2 text-[10px] text-indigo-200/80">
                        ({windowExplain(ctx.matched_reminder_window)})
                      </span>
                    </>
                  ) : (
                    <span className="text-indigo-200/70">
                      Outside reminder windows
                      {typeof ctx.minutes_until_kickoff === "number"
                        ? ` (T${ctx.minutes_until_kickoff >= 0 ? "-" : "+"}${Math.abs(ctx.minutes_until_kickoff)}m)`
                        : ""}
                    </span>
                  )}
                </dd>
              </dl>
              <p className="text-[11px] text-indigo-200/80">
                This line is appended to reminder copy at the windows above.
              </p>
            </>
          ) : (
            <p className="text-mist">{reasonCopy(ctx.reason)}</p>
          )}
        </div>
      )}
    </section>
  );
}

function windowExplain(w: "T-90m" | "T-60m" | "T-45m"): string {
  if (w === "T-90m") return "first nudge to pending players";
  if (w === "T-60m") return "re-confirm push to confirmed players";
  return "final call before kickoff";
}
