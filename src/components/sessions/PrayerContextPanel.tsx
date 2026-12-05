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
import { useI18n } from "@/lib/i18n";
import { getVenuePrayerContext, type VenuePrayerContext } from "@/lib/rsvp.functions";
import { NextPrayerLine } from "@/components/sessions/NextPrayerLine";
import { describePrayerProvenance } from "@/lib/prayer-provenance";

export function PrayerContextPanel({ sessionId }: { sessionId: string }) {
  const { t } = useI18n();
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
          setError("unavailable");
        } else setCtx(c);
      })
      .catch(() => {
        if (cancelled) return;
        setCtx(null);
        setError("unavailable");
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [fetcher, sessionId, attempt]);

  const reasonCopy = (r?: VenuePrayerContext["reason"] | null): string => {
    if (r === "no_venue") return t("pcp.r.no_venue");
    if (r === "no_coords") return t("pcp.r.no_coords");
    if (r === "unavailable") return t("pcp.r.unavailable");
    return t("pcp.r.none");
  };

  return (
    <section
      aria-label={t("pcp.aria")}
      className="rounded-3xl border border-indigo-500/30 bg-indigo-500/10 p-4 [.light_&]:border-indigo-300 [.light_&]:bg-indigo-50"
    >
      <header className="flex items-center gap-2">
        <Moon className="h-4 w-4 text-indigo-300 [.light_&]:text-indigo-700" aria-hidden />
        <h3 className="font-display text-sm font-bold text-foreground">{t("pcp.title")}</h3>
      </header>
      <p className="mt-1 text-[11px] leading-relaxed text-indigo-100/90 [.light_&]:text-indigo-950/85">
        {t("pcp.intro")}
      </p>

      {loading && (
        <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2
            className="h-3.5 w-3.5 animate-spin motion-reduce:[animation:none]"
            aria-hidden
          />
          {t("pcp.loading")}
        </div>
      )}
      {error && (
        <div role="alert" className="mt-3 text-xs text-coral">
          <p>{t("pcp.unavailable")}</p>
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="mt-2 min-h-11 rounded-lg border border-current px-3"
          >
            {t("pcp.retry")}
          </button>
        </div>
      )}

      {!loading && !error && ctx && (
        <div className="mt-3 space-y-2 text-xs text-indigo-100/90 [.light_&]:text-indigo-950/90">
          <p data-testid="prayer-context-source">{describePrayerProvenance(ctx, t)}</p>
          {typeof ctx.fetched_at === "number" && Number.isFinite(ctx.fetched_at) && (
            <p data-testid="prayer-context-freshness" data-fetched-at={ctx.fetched_at}>
              {t("pcp.fetched", { when: new Date(ctx.fetched_at).toLocaleString() })}
            </p>
          )}
          {ctx.before_kickoff && ctx.label && ctx.time ? (
            <>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-indigo-50 [.light_&]:text-indigo-950">
                <dt className="text-[10px] uppercase tracking-wider text-indigo-200/75 [.light_&]:text-indigo-700">{t("pcp.prayer")}</dt>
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
                <dt className="text-[10px] uppercase tracking-wider text-indigo-200/75 [.light_&]:text-indigo-700">{t("pcp.venue")}</dt>
                <dd className="text-indigo-50 [.light_&]:text-indigo-950">{ctx.venue_name ?? "—"}</dd>
              </dl>
              <p className="rounded-xl border border-indigo-400/25 bg-indigo-500/10 p-2 text-[11px] leading-relaxed text-indigo-50/90 [.light_&]:border-indigo-200 [.light_&]:bg-indigo-100/70 [.light_&]:text-indigo-950">
                {ctx.matched_reminder_window
                  ? t(
                      ctx.matched_reminder_window === "T-90m"
                        ? "pcp.w90"
                        : ctx.matched_reminder_window === "T-60m"
                          ? "pcp.w60"
                          : "pcp.w45",
                    )
                  : t("pcp.wDefault")}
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
