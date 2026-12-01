/**
 * PrayerContextPanel — host-visible transparency for the prayer window
 * injected into the auto-reminder copy at T-90m / T-60m / T-45m.
 *
 * HOST-ONLY diagnostic. The parent (src/routes/sessions.$sessionId.tsx)
 * mounts this behind `{isHost && ...}` — players never see the reminder
 * internals, only the friendly prayer note that lands in the actual
 * reminder notification.
 *
 * Pure consumer of getVenuePrayerContext (the canonical compute used by
 * the reminder engine). No new fetch path.
 */
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Moon } from "lucide-react";
import { getVenuePrayerContext, type VenuePrayerContext } from "@/lib/rsvp.functions";
import { NextPrayerLine } from "@/components/sessions/NextPrayerLine";
import { describePrayerProvenance } from "@/lib/prayer-provenance";

function friendlyWindow(w: "T-90m" | "T-60m" | "T-45m"): string {
  if (w === "T-90m")
    return "Next reminder about 90 min before kickoff — first nudge to pending players.";
  if (w === "T-60m")
    return "Next reminder about 60 min before kickoff — quick re-confirm to everyone who said yes.";
  return "Next reminder about 45 min before kickoff — the final call.";
}

export function PrayerContextPanel({ sessionId }: { sessionId: string }) {
  const fetcher = useServerFn(getVenuePrayerContext);
  const [ctx, setCtx] = useState<VenuePrayerContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const onOnline = () => {
      setCtx(null);
      setError(null);
      setLoading(true);
      setAttempt((value) => value + 1);
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setCtx(null);
    fetcher({ data: { session_id: sessionId } })
      .then((c) => {
        if (cancelled) return;
        if (c?.reason === "unavailable") {
          setCtx(null);
          setError("Prayer context is unavailable. Please retry.");
        } else setCtx(c);
      })
      .catch(() => {
        if (cancelled) return;
        setCtx(null);
        setError("Prayer context is unavailable. Please retry.");
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [fetcher, sessionId, attempt]);

  const reasonCopy = (r?: VenuePrayerContext["reason"] | null): string => {
    if (r === "no_venue") return "Add a venue and kickoff time so we can line up prayer reminders.";
    if (r === "no_coords")
      return "This venue is missing coordinates, so we can't line up prayer times just yet.";
    if (r === "unavailable")
      return "Prayer times couldn't be fetched on our last check — we'll try again automatically.";
    return "No prayer falls within 6 hours before kickoff at this venue, so no prayer line will be added.";
  };

  return (
    <section
      aria-label="Prayer context used for reminders"
      className="rounded-3xl border border-indigo-500/30 bg-indigo-500/10 p-4 [.light_&]:border-indigo-300 [.light_&]:bg-indigo-50"
    >
      <header className="flex items-center gap-2">
        <Moon className="h-4 w-4 text-indigo-300 [.light_&]:text-indigo-700" aria-hidden />
        <h3 className="font-display text-sm font-bold text-foreground">Prayer context</h3>
      </header>
      <p className="mt-1 text-[11px] leading-relaxed text-indigo-100/90 [.light_&]:text-indigo-950/85">
        We highlight the prayer closest to kickoff so players can pray before they play — this note
        rides along with your reminders, 90, 60 &amp; 45 minutes before kickoff.
      </p>

      {loading && (
        <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2
            className="h-3.5 w-3.5 animate-spin motion-reduce:[animation:none]"
            aria-hidden
          />
          Loading…
        </div>
      )}
      {error && (
        <div role="alert" className="mt-3 text-xs text-coral">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="mt-2 min-h-11 rounded-lg border border-current px-3"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && ctx && (
        <div className="mt-3 space-y-2 text-xs text-indigo-100/90 [.light_&]:text-indigo-950/90">
          <p data-testid="prayer-context-source">{describePrayerProvenance(ctx)}</p>
          {typeof ctx.fetched_at === "number" && Number.isFinite(ctx.fetched_at) && (
            <p data-testid="prayer-context-freshness" data-fetched-at={ctx.fetched_at}>
              Fetched {new Date(ctx.fetched_at).toLocaleString()}.
            </p>
          )}
          {ctx.before_kickoff && ctx.label && ctx.time ? (
            <>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-indigo-50 [.light_&]:text-indigo-950">
                <dt className="text-[10px] uppercase tracking-wider text-indigo-200/75 [.light_&]:text-indigo-700">Prayer</dt>
                <dd>
                  <NextPrayerLine
                    variant="inline"
                    name={ctx.label}
                    timeHHmm={ctx.time}
                    deltaMode="before-kickoff"
                    deltaMinutes={
                      ctx.matched_reminder_window &&
                      typeof ctx.minutes_before_kickoff === "number" &&
                      ctx.minutes_before_kickoff >= 0
                        ? ctx.minutes_before_kickoff
                        : null
                    }
                  />
                </dd>
                <dt className="text-[10px] uppercase tracking-wider text-indigo-200/75 [.light_&]:text-indigo-700">Venue</dt>
                <dd className="text-indigo-50 [.light_&]:text-indigo-950">{ctx.venue_name ?? "—"}</dd>
              </dl>
              <p className="rounded-xl border border-indigo-400/25 bg-indigo-500/10 p-2 text-[11px] leading-relaxed text-indigo-50/90 [.light_&]:border-indigo-200 [.light_&]:bg-indigo-100/70 [.light_&]:text-indigo-950">
                {ctx.matched_reminder_window
                  ? friendlyWindow(ctx.matched_reminder_window)
                  : "Prayer reminders, when sent, are timed relative to kickoff."}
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
