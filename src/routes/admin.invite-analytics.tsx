import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, RefreshCw, Search, Filter, Download } from "lucide-react";

export const Route = createFileRoute("/admin/invite-analytics")({
  head: () => ({ meta: [{ title: "Invite Share Analytics · ILWIR" }] }),
  component: InviteShareAnalyticsPage,
});

type Row = {
  id: string;
  name: string;
  props: Record<string, unknown> | null;
  user_id: string | null;
  path: string | null;
  created_at: string;
};

type Stage = "opened" | "completed" | "closed" | "cancelled";
const STAGES: Stage[] = ["opened", "completed", "closed", "cancelled"];

function toCsv(rows: Row[]) {
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    "created_at",
    "user_id",
    "path",
    "session_id",
    "invite_id",
    "stage",
    "method",
    "had_image",
    "desktop",
    "caption_edited",
    "shared_without_image",
  ];
  const lines = [header.join(",")];
  for (const r of rows) {
    const p = (r.props ?? {}) as Record<string, unknown>;
    lines.push(
      [
        r.created_at,
        r.user_id,
        r.path,
        p.session_id,
        p.invite_id,
        p.stage,
        p.method,
        p.had_image,
        p.desktop,
        p.caption_edited,
        p.shared_without_image,
      ]
        .map(esc)
        .join(","),
    );
  }
  return lines.join("\n");
}

function InviteShareAnalyticsPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState("");
  const [inviteId, setInviteId] = useState("");
  const [stage, setStage] = useState<"all" | Stage>("all");
  const [method, setMethod] = useState<string>("all");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      const { data, error } = await supabase
        .from("analytics_events")
        .select("id, name, props, user_id, path, created_at")
        .eq("name", "invite_share")
        .order("created_at", { ascending: false })
        .limit(500);
      if (cancelled) return;
      if (error) setError(error.message);
      else setRows((data ?? []) as unknown as Row[]);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [tick]);

  const filtered = useMemo(() => {
    if (!rows) return [];
    const sid = sessionId.trim().toLowerCase();
    const iid = inviteId.trim().toLowerCase();
    return rows.filter((r) => {
      const p = (r.props ?? {}) as Record<string, unknown>;
      if (sid && String(p.session_id ?? "").toLowerCase().indexOf(sid) === -1)
        return false;
      if (iid && String(p.invite_id ?? "").toLowerCase().indexOf(iid) === -1)
        return false;
      if (stage !== "all" && String(p.stage ?? "") !== stage) return false;
      if (method !== "all" && String(p.method ?? "") !== method) return false;
      return true;
    });
  }, [rows, sessionId, inviteId, stage, method]);

  const methods = useMemo(() => {
    const s = new Set<string>();
    for (const r of rows ?? []) {
      const m = (r.props as any)?.method;
      if (m) s.add(String(m));
    }
    return Array.from(s).sort();
  }, [rows]);

  const stats = useMemo(() => {
    const acc: Record<Stage, number> = {
      opened: 0,
      completed: 0,
      closed: 0,
      cancelled: 0,
    };
    for (const r of filtered) {
      const st = (r.props as any)?.stage as Stage | undefined;
      if (st && st in acc) acc[st]++;
    }
    return acc;
  }, [filtered]);

  function exportCsv() {
    const csv = toCsv(filtered);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `invite-share-events-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 text-pearl">
      <header className="mb-5 flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
            Debug
          </p>
          <h1 className="text-2xl font-black">Invite Share Analytics</h1>
          <p className="text-[12px] text-mist">
            Filter <code>invite_share</code> events by session, invite, stage,
            and method.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTick((t) => t + 1)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-[11px] font-bold uppercase tracking-[0.18em] text-mist hover:text-pearl"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button
            onClick={exportCsv}
            disabled={filtered.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-emerald-core/40 px-3 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-glow disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
        </div>
      </header>

      <section className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STAGES.map((s) => (
          <div
            key={s}
            className="rounded-2xl border border-border/70 bg-card/50 p-3"
          >
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
              {s}
            </p>
            <p className="text-xl font-black text-pearl">{stats[s]}</p>
          </div>
        ))}
      </section>

      <section className="mb-4 grid gap-2 sm:grid-cols-4">
        <label className="relative">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mist" />
          <input
            value={sessionId}
            onChange={(e) => setSessionId(e.target.value)}
            placeholder="session_id contains…"
            className="h-9 w-full rounded-full border border-border bg-card/50 pl-8 pr-3 text-[12px] outline-none focus:border-emerald-core/50"
          />
        </label>
        <label className="relative">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mist" />
          <input
            value={inviteId}
            onChange={(e) => setInviteId(e.target.value)}
            placeholder="invite_id contains…"
            className="h-9 w-full rounded-full border border-border bg-card/50 pl-8 pr-3 text-[12px] outline-none focus:border-emerald-core/50"
          />
        </label>
        <label className="relative">
          <Filter className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mist" />
          <select
            value={stage}
            onChange={(e) => setStage(e.target.value as "all" | Stage)}
            className="h-9 w-full rounded-full border border-border bg-card/50 pl-8 pr-3 text-[12px] outline-none focus:border-emerald-core/50"
          >
            <option value="all">All stages</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="relative">
          <Filter className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mist" />
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className="h-9 w-full rounded-full border border-border bg-card/50 pl-8 pr-3 text-[12px] outline-none focus:border-emerald-core/50"
          >
            <option value="all">All methods</option>
            {methods.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
      </section>

      {error && (
        <p className="mb-3 rounded-xl border border-rose-400/40 bg-rose-400/10 p-3 text-[12px] text-rose-200">
          {error}
        </p>
      )}

      {loading && !rows ? (
        <div className="grid place-items-center py-16 text-emerald-glow">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border/70">
          <table className="w-full text-left text-[11px]">
            <thead className="bg-card/60 text-mist">
              <tr>
                <th className="px-3 py-2">When</th>
                <th className="px-3 py-2">Stage</th>
                <th className="px-3 py-2">Method</th>
                <th className="px-3 py-2">Image</th>
                <th className="px-3 py-2">Session</th>
                <th className="px-3 py-2">Invite</th>
                <th className="px-3 py-2">User</th>
                <th className="px-3 py-2">Extras</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const p = (r.props ?? {}) as Record<string, unknown>;
                return (
                  <tr
                    key={r.id}
                    className="border-t border-border/40 align-top hover:bg-card/30"
                  >
                    <td className="whitespace-nowrap px-3 py-2 text-mist">
                      {new Date(r.created_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2 font-bold text-pearl">
                      {String(p.stage ?? "—")}
                    </td>
                    <td className="px-3 py-2">{String(p.method ?? "—")}</td>
                    <td className="px-3 py-2">
                      {p.had_image ? "✓" : "—"}
                    </td>
                    <td className="px-3 py-2 font-mono text-[10px] text-mist">
                      {String(p.session_id ?? "—").slice(0, 12)}
                    </td>
                    <td className="px-3 py-2 font-mono text-[10px] text-mist">
                      {String(p.invite_id ?? "—").slice(0, 12)}
                    </td>
                    <td className="px-3 py-2 font-mono text-[10px] text-mist">
                      {(r.user_id ?? "—").slice(0, 8)}
                    </td>
                    <td className="px-3 py-2 text-[10px] text-mist">
                      {p.caption_edited ? "edited " : ""}
                      {p.shared_without_image ? "no-image " : ""}
                      {p.desktop ? "desktop" : "mobile"}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="px-3 py-10 text-center text-[12px] text-mist"
                  >
                    No invite_share events match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-3 text-right text-[10px] text-mist">
        Showing {filtered.length} of {rows?.length ?? 0} (latest 500).
      </p>
    </main>
  );
}
