import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ShieldAlert, RefreshCw, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/dm-security")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "DM & Realtime Security — Admin" }] }),
  component: DmSecurityPage,
});

type AuthEvent = {
  id: string;
  event: string;
  email: string | null;
  error_code: string | null;
  error_message: string | null;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
};

type Filter = "all" | "failures" | "dm" | "realtime";

function DmSecurityPage() {
  const [events, setEvents] = useState<AuthEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("failures");
  const [query, setQuery] = useState("");
  const debounced = useDebouncedValue(query, 200);

  async function load() {
    setLoading(true);
    setError(null);
    const { data, error } = await supabase
      .from("auth_event_log")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) setError(error.message);
    else setEvents((data ?? []) as AuthEvent[]);
    setLoading(false);
  }

  useEffect(() => { void load(); }, []);

  // Realtime subscription: live new auth/RLS events.
  useEffect(() => {
    const ch = supabase
      .channel("admin-dm-security")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "auth_event_log" },
        (payload) => {
          setEvents((prev) => [payload.new as AuthEvent, ...prev].slice(0, 200));
        },
      )
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, []);

  const filtered = useMemo(() => {
    const q = debounced.trim().toLocaleLowerCase();
    return events.filter((e) => {
      if (filter === "failures" && !e.error_code) return false;
      if (filter === "dm" && !/dm|message/i.test(e.event)) return false;
      if (filter === "realtime" && !/realtime|rls|channel/i.test(`${e.event} ${e.error_code ?? ""}`)) return false;
      if (!q) return true;
      return [e.event, e.email, e.error_code, e.error_message, e.ip]
        .some((v) => (v ?? "").toLocaleLowerCase().includes(q));
    });
  }, [events, debounced, filter]);

  const counts = useMemo(() => ({
    total: events.length,
    failures: events.filter(e => !!e.error_code).length,
  }), [events]);

  // Spike detection: compare failures-per-minute in the last 5 min vs the prior 25 min.
  // Alert when recent rate ≥ 3× baseline AND ≥ 10 failures in the last 5 min.
  const spike = useMemo(() => {
    const now = Date.now();
    const WIN_RECENT = 5 * 60_000;
    const WIN_BASE = 25 * 60_000;
    let recent = 0;
    let base = 0;
    for (const e of events) {
      if (!e.error_code) continue;
      const age = now - new Date(e.created_at).getTime();
      if (age <= WIN_RECENT) recent += 1;
      else if (age <= WIN_RECENT + WIN_BASE) base += 1;
    }
    const recentPerMin = recent / 5;
    const basePerMin = base / 25 || 0.0001;
    const ratio = recentPerMin / basePerMin;
    const threshold = 10;
    const active = recent >= threshold && ratio >= 3;
    return { active, recent, basePerMin, recentPerMin, ratio };
  }, [events]);



  return (
    <div className="min-h-screen bg-onyx text-pearl">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-gold/15 bg-onyx/95 px-3 py-3 backdrop-blur-md">
        <Link to="/admin" className="inline-flex h-9 w-9 items-center justify-center rounded-full text-mist hover:text-pearl">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="flex-1">
          <h1 className="flex items-center gap-2 text-sm font-semibold tracking-wide">
            <ShieldAlert className="h-4 w-4 text-emerald-glow" /> DM & Realtime Security
          </h1>
          <p className="text-[11px] text-mist">
            Live auth + RLS-rejection feed. {counts.failures}/{counts.total} failing events loaded.
          </p>
        </div>
        <button onClick={() => void load()} className="inline-flex h-9 w-9 items-center justify-center rounded-full text-mist hover:text-pearl" aria-label="Refresh">
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
        </button>
      </header>

      <div className="space-y-3 px-3 py-3">
        {spike.active && (
          <div role="alert" className="rounded-lg border border-red-500/50 bg-red-500/10 p-3 text-[12px] text-red-100">
            <p className="font-semibold">⚠ Spike detected</p>
            <p className="mt-0.5 text-red-200/90">
              {spike.recent} failing events in the last 5 min ({spike.recentPerMin.toFixed(1)}/min) —
              {" "}{spike.ratio.toFixed(1)}× the 25-min baseline ({spike.basePerMin.toFixed(2)}/min).
            </p>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {(["all", "failures", "dm", "realtime"] as Filter[]).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={cn(
                "rounded-full border px-3 py-1 text-[11px] capitalize transition",
                filter === f
                  ? "border-emerald-core/60 bg-emerald-core/15 text-pearl"
                  : "border-gold/20 bg-card text-mist hover:text-pearl",
              )}
            >
              {f}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 rounded-full border border-gold/20 bg-card px-3 py-1.5">
          <Search className="h-4 w-4 text-mist" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by event, email, IP, error…"
            className="flex-1 bg-transparent text-[13px] text-pearl placeholder:text-mist focus:outline-none"
          />
        </div>

        {error && <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-[12px] text-red-200">{error}</p>}

        <ul className="space-y-2">
          {filtered.length === 0 && !loading && (
            <li className="rounded-lg border border-gold/15 bg-card p-4 text-center text-[12px] text-mist">
              No events match these filters.
            </li>
          )}
          {filtered.map((e) => (
            <li key={e.id} className={cn(
              "rounded-lg border bg-card p-3 text-[12px]",
              e.error_code ? "border-red-500/40" : "border-gold/15",
            )}>
              <div className="flex items-start justify-between gap-3">
                <span className="font-semibold text-pearl">{e.event}</span>
                <time className="shrink-0 text-[10px] text-mist">{new Date(e.created_at).toLocaleString()}</time>
              </div>
              {e.error_code && (
                <p className="mt-1 text-red-300">
                  <span className="font-mono">{e.error_code}</span>
                  {e.error_message ? <> — {e.error_message}</> : null}
                </p>
              )}
              <p className="mt-1 text-mist">
                {e.email ?? "—"} · <span className="font-mono">{e.ip ?? "—"}</span>
              </p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
