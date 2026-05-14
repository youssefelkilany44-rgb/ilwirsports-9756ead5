/**
 * Internal debug surface for the shared session-capacity realtime manager.
 *
 * Listens to the `ilwir:analytics` window event (already dispatched by
 * `track(...)`) and aggregates per-session refCount / peak fan-out / status.
 * No new instrumentation needed — this is a read-only view of the events
 * already emitted by `subscribeSessionCapacity` and `PremiumSessionCard`.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { AnalyticsEvent } from "@/lib/analytics";

export const Route = createFileRoute("/admin/realtime-debug")({
  component: RealtimeDebugPage,
});

type Row = {
  sessionId: string;
  refCount: number;
  peak: number;
  reused: number;
  duplicates: number;
  status: string;
  reason?: string;
  pollingActive: boolean;
  lastEventAt: number;
};

function RealtimeDebugPage() {
  const [rows, setRows] = useState<Map<string, Row>>(new Map());
  const [totalEvents, setTotalEvents] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onEvent = (e: Event) => {
      const evt = (e as CustomEvent<AnalyticsEvent>).detail;
      if (!evt?.name?.startsWith("session_card.capacity_")) return;
      const sid = (evt.props?.session_id as string | undefined) ?? "(unknown)";
      setTotalEvents((n) => n + 1);
      setRows((prev) => {
        const next = new Map(prev);
        const cur: Row = next.get(sid) ?? {
          sessionId: sid,
          refCount: 0,
          peak: 0,
          reused: 0,
          duplicates: 0,
          status: "—",
          pollingActive: false,
          lastEventAt: 0,
        };
        cur.lastEventAt = evt.ts;
        switch (evt.name) {
          case "session_card.capacity_sub_count":
            cur.refCount = Number(evt.props?.ref_count ?? cur.refCount);
            cur.peak = Math.max(cur.peak, Number(evt.props?.peak ?? cur.peak));
            break;
          case "session_card.capacity_sub_reused":
            cur.reused += 1;
            cur.refCount = Number(evt.props?.ref_count ?? cur.refCount);
            break;
          case "session_card.capacity_sub_duplicate_register":
            cur.duplicates += 1;
            break;
          case "session_card.capacity_sub_teardown":
            cur.refCount = 0;
            break;
          case "session_card.capacity_sub_status":
            cur.status = String(evt.props?.status ?? cur.status);
            cur.reason = evt.props?.reason as string | undefined;
            break;
          case "session_card.capacity_polling_started":
            cur.pollingActive = true;
            break;
          case "session_card.capacity_polling_stopped":
            cur.pollingActive = false;
            break;
        }
        next.set(sid, cur);
        return next;
      });
    };
    window.addEventListener("ilwir:analytics", onEvent);
    return () => window.removeEventListener("ilwir:analytics", onEvent);
  }, []);

  const sorted = Array.from(rows.values()).sort((a, b) => b.peak - a.peak);
  const totalRefs = sorted.reduce((sum, r) => sum + r.refCount, 0);
  const totalDup = sorted.reduce((sum, r) => sum + r.duplicates, 0);

  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Realtime channel debug</h1>
        <p className="text-sm text-muted-foreground">
          Live view of <code>session-capacity-realtime</code> fan-out per
          session. Numbers come from analytics events emitted in this tab —
          open the home / sessions screens in another tab to populate.
        </p>
      </header>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Sessions tracked" value={sorted.length} />
        <Stat label="Total active refs" value={totalRefs} />
        <Stat label="Duplicate registers" value={totalDup} tone={totalDup > 0 ? "bad" : "ok"} />
        <Stat label="Events seen" value={totalEvents} />
      </div>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Session</th>
              <th className="px-3 py-2">Refs</th>
              <th className="px-3 py-2">Peak</th>
              <th className="px-3 py-2">Reused</th>
              <th className="px-3 py-2">Dup. register</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Polling</th>
              <th className="px-3 py-2">Last event</th>
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">
                  Waiting for events…
                </td>
              </tr>
            ) : (
              sorted.map((r) => (
                <tr key={r.sessionId} className="border-t border-border">
                  <td className="px-3 py-2 font-mono text-xs">{r.sessionId.slice(0, 12)}…</td>
                  <td className="px-3 py-2 font-semibold">{r.refCount}</td>
                  <td className="px-3 py-2">{r.peak}</td>
                  <td className="px-3 py-2">{r.reused}</td>
                  <td className={`px-3 py-2 ${r.duplicates > 0 ? "text-red-400" : ""}`}>{r.duplicates}</td>
                  <td className="px-3 py-2">
                    <span
                      className={
                        r.status === "live"
                          ? "text-emerald-400"
                          : r.status === "error"
                            ? "text-red-400"
                            : "text-muted-foreground"
                      }
                    >
                      {r.status}
                      {r.reason ? ` (${r.reason})` : ""}
                    </span>
                  </td>
                  <td className="px-3 py-2">{r.pollingActive ? "yes" : "—"}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {new Date(r.lastEventAt).toLocaleTimeString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  tone = "ok",
}: {
  label: string;
  value: number;
  tone?: "ok" | "bad";
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`text-2xl font-semibold ${tone === "bad" ? "text-red-400" : ""}`}>{value}</div>
    </div>
  );
}
