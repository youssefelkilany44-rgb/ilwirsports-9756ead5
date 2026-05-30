import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Activity, AlertTriangle, ChevronLeft } from "lucide-react";
import { listMonitoring, listRecentFailures, cancelCampaign } from "@/lib/campaigns.functions";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/notifications/monitoring")({
  head: () => ({ meta: [{ title: "Delivery Monitoring · ILWIR Admin" }] }),
  component: MonitoringPage,
});

type Row = {
  id: string;
  title: string;
  status: string;
  scheduled_at: string | null;
  sent_at: string | null;
  sent_count: number;
  delivered_count: number;
  opened_count: number;
  clicked_count: number;
  failed_count: number;
  category: string | null;
  created_at: string;
  is_test: boolean | null;
};

function pct(n: number, d: number) {
  if (!d) return "—";
  return Math.round((n / d) * 100) + "%";
}

function MonitoringPage() {
  const monFn = useServerFn(listMonitoring);
  const failsFn = useServerFn(listRecentFailures);
  const cancelFn = useServerFn(cancelCampaign);

  const { data, refetch } = useQuery({
    queryKey: ["mon-list"],
    queryFn: () => monFn({ data: { limit: 100 } }),
    refetchInterval: 15_000,
  });
  const { data: failures } = useQuery({
    queryKey: ["mon-failures"],
    queryFn: () => failsFn({ data: { limit: 30 } }),
    refetchInterval: 30_000,
  });

  const rows = (data?.campaigns ?? []) as Row[];
  const trend = data?.trend24h ?? [];
  const maxBucket = Math.max(1, ...trend);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 pb-24">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to={"/admin/notifications" as never} className="text-emerald-200/60 hover:text-emerald-200">
            <ChevronLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="font-display text-2xl font-black text-emerald-50">Delivery Monitoring</h1>
            <p className="text-sm text-emerald-100/60">Live campaign performance · last 100 campaigns</p>
          </div>
        </div>
        <Link
          to={"/admin/notifications/campaigns" as never}
          className="rounded-lg border border-emerald-500/30 px-3 py-1.5 text-xs text-emerald-200 hover:bg-emerald-500/10"
        >
          New campaign
        </Link>
      </header>

      <section className="rounded-2xl border border-emerald-500/15 bg-[#04100c] p-6">
        <div className="flex items-center gap-2 text-sm text-emerald-100/80">
          <Activity className="h-4 w-4 text-emerald-300" /> Deliveries (last 24h)
        </div>
        <div className="mt-4 flex h-32 items-end gap-1">
          {trend.map((v, i) => (
            <div
              key={i}
              className="flex-1 rounded-t bg-gradient-to-t from-emerald-700/40 to-emerald-400/80"
              style={{ height: `${(v / maxBucket) * 100}%`, minHeight: 2 }}
              title={`${v} delivered`}
            />
          ))}
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-emerald-500/15">
        <table className="w-full text-left text-sm">
          <thead className="bg-emerald-500/5 text-xs uppercase tracking-wider text-emerald-200/60">
            <tr>
              <th className="px-3 py-2">Campaign</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Sent</th>
              <th className="px-3 py-2">Delivered</th>
              <th className="px-3 py-2">Opened</th>
              <th className="px-3 py-2">Clicked</th>
              <th className="px-3 py-2">Failed</th>
              <th className="px-3 py-2">CTR</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-500/10 text-emerald-100/80">
            {rows.map((c) => (
              <tr key={c.id} className={c.is_test ? "opacity-60" : ""}>
                <td className="px-3 py-2">
                  <div className="font-medium text-emerald-50">{c.title}</div>
                  <div className="text-[10px] uppercase tracking-wider text-emerald-200/40">
                    {c.category ?? "general"} · {new Date(c.created_at).toLocaleString()}
                  </div>
                </td>
                <td className="px-3 py-2 text-emerald-200/70">{c.status}</td>
                <td className="px-3 py-2">{c.sent_count}</td>
                <td className="px-3 py-2">{c.delivered_count}</td>
                <td className="px-3 py-2">{c.opened_count}</td>
                <td className="px-3 py-2">{c.clicked_count}</td>
                <td className="px-3 py-2 text-rose-200/80">{c.failed_count}</td>
                <td className="px-3 py-2">{pct(c.clicked_count, c.delivered_count)}</td>
                <td className="px-3 py-2 text-right">
                  {["draft", "queued", "scheduled"].includes(c.status) && (
                    <button
                      onClick={async () => {
                        try {
                          await cancelFn({ data: { id: c.id } });
                          toast.success("Cancelled");
                          refetch();
                        } catch (e) {
                          toast.error((e as Error).message);
                        }
                      }}
                      className="text-xs text-rose-300 hover:underline"
                    >
                      Cancel
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-6 text-center text-emerald-200/40">
                  No campaigns yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="rounded-2xl border border-rose-500/15 bg-[#100404] p-6">
        <div className="flex items-center gap-2 text-sm text-rose-100/80">
          <AlertTriangle className="h-4 w-4 text-rose-300" /> Recent delivery failures
        </div>
        <ul className="mt-3 space-y-1 text-xs text-rose-100/70">
          {(failures?.rows ?? []).map((f) => {
            const row = f as { id: string; title: string | null; category: string | null; delivered_at: string };
            return (
              <li key={row.id} className="font-mono">
                {new Date(row.delivered_at).toLocaleString()} · {row.category ?? "?"} · {row.title}
              </li>
            );
          })}
          {(!failures || failures.rows.length === 0) && (
            <li className="text-rose-200/40">No failures in the last batch.</li>
          )}
        </ul>
      </section>
    </div>
  );
}
