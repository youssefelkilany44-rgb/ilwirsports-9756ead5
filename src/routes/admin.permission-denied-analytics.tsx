import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw, ShieldAlert, Loader2 } from "lucide-react";
import { requireAdminSession } from "@/lib/admin-guard";
import { getPermissionDeniedBreakdown } from "@/lib/permission-denied-breakdown.functions";

export const Route = createFileRoute("/admin/permission-denied-analytics")({
  head: () => ({
    meta: [
      { title: "Permission-Denied Analytics · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  beforeLoad: async ({ location }) => {
    try {
      await requireAdminSession(
        "admin.permission-denied-analytics",
        location.pathname,
      );
    } catch (e) {
      throw e instanceof Response || (e as any)?.isRedirect
        ? e
        : redirect({ to: "/admin/login" as never });
    }
  },
  component: AdminPermissionDeniedAnalyticsPage,
});

function AdminPermissionDeniedAnalyticsPage() {
  const fn = useServerFn(getPermissionDeniedBreakdown);
  const [days, setDays] = useState<number>(7);

  const q = useQuery({
    queryKey: ["admin", "permission-denied-breakdown", days],
    queryFn: () => fn({ data: { days } }),
    staleTime: 60_000,
  });

  const rows = q.data ?? [];
  const totals = rows.reduce(
    (acc, r) => {
      acc.events += Number(r.event_count) || 0;
      acc.users += Number(r.unique_users) || 0;
      acc.byIntent[r.intent] = (acc.byIntent[r.intent] || 0) + Number(r.event_count || 0);
      return acc;
    },
    { events: 0, users: 0, byIntent: {} as Record<string, number> },
  );

  return (
    <div className="min-h-dvh bg-background px-4 py-6 md:px-8">
      <header className="mb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-mist">
            Admin · Reliability
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">
            Permission-Denied Analytics
          </h1>
          <p className="mt-1 text-[13px] text-mist">
            42501 / RLS denials, bucketed by route + sub-case over the last {days} days.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-[11px] uppercase tracking-[0.18em] text-mist">
            Window
          </label>
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="h-9 rounded-md border border-border bg-card/60 px-3 text-sm text-pearl"
          >
            {[1, 7, 14, 30, 90].map((d) => (
              <option key={d} value={d}>{d}d</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => q.refetch()}
            className="inline-flex h-9 items-center gap-1 rounded-md border border-border bg-card/60 px-3 text-sm text-pearl"
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        </div>
      </header>

      {q.isLoading && (
        <div className="flex items-center gap-2 text-mist">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading breakdown…
        </div>
      )}

      {q.isError && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-amber-100">
          <ShieldAlert className="h-4 w-4" />
          <span className="text-sm">
            {(q.error as Error)?.message ?? "Couldn't load breakdown."}
          </span>
        </div>
      )}

      {q.isSuccess && (
        <>
          <section className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Events" value={totals.events} />
            <Stat label="Unique users" value={totals.users} />
            <Stat label="Login redirects" value={totals.byIntent["login"] ?? 0} />
            <Stat label="Host-only blocks" value={totals.byIntent["host-only"] ?? 0} />
          </section>

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-card/40 text-[11px] uppercase tracking-[0.18em] text-mist">
                <tr>
                  <th className="px-3 py-2">Route</th>
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Intent</th>
                  <th className="px-3 py-2 text-right">Events</th>
                  <th className="px-3 py-2 text-right">Users</th>
                  <th className="px-3 py-2">Last seen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 text-pearl">
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-mist">
                      No permission-denied events in this window.
                    </td>
                  </tr>
                )}
                {rows.map((r, i) => (
                  <tr key={i} className="hover:bg-card/30">
                    <td className="px-3 py-2 font-mono text-[12px]">{r.route}</td>
                    <td className="px-3 py-2">{r.code}</td>
                    <td className="px-3 py-2">{r.intent}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.event_count}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.unique_users}</td>
                    <td className="px-3 py-2 text-[12px] text-mist">
                      {new Date(r.last_seen).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-card/60 p-4">
      <p className="text-[10px] uppercase tracking-[0.18em] text-mist">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold tabular-nums text-pearl">
        {value.toLocaleString()}
      </p>
    </div>
  );
}
