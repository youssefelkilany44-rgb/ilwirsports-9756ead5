import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, RefreshCcw, BarChart3 } from "lucide-react";

export const Route = createFileRoute("/admin/import-verify")({
  head: () => ({ meta: [{ title: "Import Verify · Analytics · ILWIR" }] }),
  component: ImportVerifyPage,
});

type EventRow = {
  id: string;
  name: string;
  path: string | null;
  user_id: string | null;
  session_id: string | null;
  props: any;
  created_at: string;
};

function todayISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function ImportVerifyPage() {
  const [from, setFrom] = useState(todayISO(-30));
  const [to, setTo] = useState(todayISO(1));
  const [count, setCount] = useState<number | null>(null);
  const [rows, setRows] = useState<EventRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    setErr(null);
    try {
      const fromISO = new Date(from + "T00:00:00Z").toISOString();
      const toISO = new Date(to + "T23:59:59Z").toISOString();
      const { count: c, error: ce } = await supabase
        .from("analytics_events")
        .select("*", { count: "exact", head: true })
        .gte("created_at", fromISO)
        .lte("created_at", toISO);
      if (ce) throw ce;
      setCount(c ?? 0);

      const { data, error } = await supabase
        .from("analytics_events")
        .select("id,name,path,user_id,session_id,props,created_at")
        .gte("created_at", fromISO)
        .lte("created_at", toISO)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      setRows((data ?? []) as EventRow[]);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const byName = useMemo(() => {
    const m: Record<string, number> = {};
    (rows ?? []).forEach((r) => (m[r.name] = (m[r.name] ?? 0) + 1));
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [rows]);

  return (
    <div className="p-6 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-300/60">
            Verification
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-foreground">
            Imported Analytics Events
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Confirm imported rows and inspect recent events.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-muted-foreground">From</label>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground"
          />
          <label className="text-xs text-muted-foreground">To</label>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground"
          />
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-card"
          >
            <RefreshCcw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </header>

      {err && (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 text-sm text-rose-300">
          {err}
        </p>
      )}

      <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-2 text-muted-foreground text-xs uppercase tracking-[0.18em]">
            <BarChart3 className="h-3.5 w-3.5" /> Total events in range
          </div>
          <div className="mt-2 font-display text-3xl text-foreground">
            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : (count ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 md:col-span-2">
          <div className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
            Top event names (recent 200)
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {byName.length === 0 && <span className="text-xs text-muted-foreground">No events.</span>}
            {byName.map(([n, c]) => (
              <span
                key={n}
                className="rounded-full border border-border bg-emerald-500/5 px-2 py-1 text-xs text-foreground"
              >
                {n} <span className="text-emerald-300/70">{c}</span>
              </span>
            ))}
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-xs uppercase tracking-[0.2em] text-muted-foreground">
          Recent events (latest 200)
        </h2>
        <div
          data-admin-scroll-region
          role="region"
          aria-label="Import verification events table"
          tabIndex={0}
          className="w-full overflow-x-auto rounded-xl border border-border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <table className="min-w-max text-xs">
            <thead className="bg-card text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">When</th>
                <th className="px-3 py-2 text-left font-medium">Name</th>
                <th className="px-3 py-2 text-left font-medium">Path</th>
                <th className="px-3 py-2 text-left font-medium">User</th>
                <th className="px-3 py-2 text-left font-medium">Props</th>
              </tr>
            </thead>
            <tbody>
              {(rows ?? []).map((r) => (
                <tr key={r.id} className="border-t border-border align-top">
                  <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">
                    {new Date(r.created_at).toLocaleString()}
                  </td>
                  <td className="px-3 py-2 text-foreground">{r.name}</td>
                  <td className="px-3 py-2 text-muted-foreground">{r.path ?? "—"}</td>
                  <td className="px-3 py-2 font-mono text-muted-foreground">
                    {r.user_id ? r.user_id.slice(0, 8) : "anon"}
                  </td>
                  <td className="px-3 py-2 font-mono text-muted-foreground max-w-md truncate">
                    {r.props && Object.keys(r.props).length ? JSON.stringify(r.props) : "—"}
                  </td>
                </tr>
              ))}
              {!loading && rows && rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                    No events in this range.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
