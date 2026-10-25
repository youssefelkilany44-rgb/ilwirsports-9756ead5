import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Loader2, BarChart3, TrendingUp, Download, X, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin/installs")({
  head: () => ({ meta: [{ title: "Install Analytics · ILWIR Admin" }] }),
  component: InstallAnalyticsPage,
});

type EventRow = {
  event: string;
  platform: string | null;
  browser: string | null;
  created_at: string;
};

const WINDOWS = [7, 30, 90] as const;

function InstallAnalyticsPage() {
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [windowDays, setWindowDays] = useState<(typeof WINDOWS)[number]>(30);
  const [tick, setTick] = useState(0);
  // 021 T030: the exact number of events in the window, from the same query as the rows the figures use.
  const [eventTotal, setEventTotal] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    setEvents(null);
    setEventTotal(null);
    void (async () => {
      try {
        const since = new Date(Date.now() - windowDays * 86400_000).toISOString();
        const { data, error: queryError, count } = await supabase
          .from("pwa_install_events")
          .select("event,platform,browser,created_at", { count: "exact" })
          .gte("created_at", since)
          .order("created_at", { ascending: false })
          .limit(5000);
        if (cancelled) return;
        if (queryError) {
          setError(true);
          return;
        }
        setEvents((data as EventRow[]) ?? []);
        setEventTotal(count ?? null);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [windowDays, tick]);

  const stats = useMemo(() => {
    if (!events) return null;
    const by = (key: string) => events.filter((e) => e.event === key).length;
    const byPlatform = (platform: string) =>
      events.filter((e) => e.event === "accepted" && (e.platform || "").toLowerCase() === platform)
        .length;
    const shown = by("shown");
    const accepted = by("accepted");
    const dismissed = by("dismissed");
    const deferred = by("maybe_later");
    const silenced = by("never");
    return {
      shown,
      accepted,
      dismissed,
      deferred,
      silenced,
      android: byPlatform("android"),
      ios: byPlatform("ios"),
      desktop: byPlatform("desktop") + byPlatform("windows") + byPlatform("macos"),
      conversionRate: shown > 0 ? Math.round((accepted / shown) * 100) : 0,
    };
  }, [events]);

  if (loading) {
    return (
      <div role="status" className="flex min-h-[50vh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading analytics…
      </div>
    );
  }

  if (error || events === null) {
    return (
      <div className="mx-auto grid min-h-[50vh] max-w-xl place-items-center p-6 text-center">
        <div role="alert" className="rounded-2xl border border-rose-500/30 bg-card p-6">
          <p className="font-semibold text-foreground">Unable to load install analytics. Try again.</p>
          <button
            type="button"
            onClick={() => setTick((tick) => tick + 1)}
            className="mt-4 min-h-11 rounded-full border border-border px-5 text-sm font-semibold text-foreground hover:border-emerald-400/50"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 p-6 pb-24">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-sky-500/15 text-foreground ring-1 ring-sky-400/30">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-black text-foreground">Install Analytics</h1>
            <p className="text-sm text-foreground/60">
              Last {windowDays} days · {events.length.toLocaleString()} rows loaded
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-xs text-muted-foreground">
            Period
            <select
              value={windowDays}
              onChange={(event) => setWindowDays(Number(event.target.value) as (typeof WINDOWS)[number])}
              className="min-h-11 rounded-xl border border-border bg-card px-3 text-sm text-foreground"
            >
              {WINDOWS.map((days) => (
                <option key={days} value={days}>{days} days</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => setTick((tick) => tick + 1)}
            aria-busy={loading}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:border-emerald-400/50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </header>

      <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
        These rows track prompt outcomes, not completed app installs.
      </p>

      {eventTotal != null && events && eventTotal > events.length && (
        <p role="status" className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-200">
          These figures come from the newest {events.length.toLocaleString()} of {eventTotal.toLocaleString()} install
          events in the last {windowDays} days. They are capped until an aggregate replaces the row read.
        </p>
      )}
      {stats && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Accepted prompts" value={stats.accepted} icon={Download} />
            <Stat label="Prompt views" value={stats.shown} icon={BarChart3} />
            <Stat label="Dismissals" value={stats.dismissed} icon={X} />
            <Stat
              label="Conversion"
              value={`${stats.conversionRate}%`}
              icon={TrendingUp}
              hint="accepted / shown"
            />
            <Stat label="Android acceptances" value={stats.android} />
            <Stat label="iOS acceptances" value={stats.ios} />
            <Stat label="Desktop acceptances" value={stats.desktop} />
            <Stat label="Deferred" value={stats.deferred} icon={RefreshCw} />
            <Stat label="Silenced" value={stats.silenced} />
          </div>

          <section>
            <h2 className="mb-3 font-display text-lg font-bold text-foreground">Recent events</h2>
            <div
              data-admin-scroll-region
              role="region"
              aria-label="Install events table"
              tabIndex={0}
              className="w-full overflow-x-auto rounded-2xl border border-emerald-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <table className="min-w-max text-left text-sm">
                <thead className="bg-emerald-500/5 text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2">When</th>
                    <th className="px-4 py-2">Event</th>
                    <th className="px-4 py-2">Platform</th>
                    <th className="px-4 py-2">Browser</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-500/10 text-foreground/80">
                  {events.slice(0, 50).map((e, i) => (
                    <tr key={i}>
                      <td className="whitespace-nowrap px-4 py-2 text-muted-foreground">
                        {new Date(e.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-2 font-medium">{e.event}</td>
                      <td className="px-4 py-2">{e.platform ?? "—"}</td>
                      <td className="px-4 py-2">{e.browser ?? "—"}</td>
                    </tr>
                  ))}
                  {events.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">
                        <span role="status">No install events in this period.</span>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  icon: Icon,
  hint,
}: {
  label: string;
  value: string | number;
  icon?: typeof BarChart3;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-emerald-500/15 bg-card p-4">
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </p>
        {Icon && <Icon className="h-4 w-4 text-emerald-300/50" />}
      </div>
      <p className="mt-2 font-display text-2xl font-black text-foreground">{value}</p>
      {hint && <p className="text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  );
}
