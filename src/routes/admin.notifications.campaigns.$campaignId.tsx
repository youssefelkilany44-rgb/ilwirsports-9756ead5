import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  Loader2,
  CheckCircle2,
  MailOpen,
  MousePointerClick,
  AlertTriangle,
  Send,
} from "lucide-react";
import { listCampaignDeliveries } from "@/lib/campaigns.functions";

export const Route = createFileRoute("/admin/notifications/campaigns/$campaignId")({
  head: () => ({ meta: [{ title: "Campaign Tracking · ILWIR Admin" }] }),
  component: CampaignTracking,
});

type StatusFilter = "all" | "delivered" | "failed" | "opened" | "clicked";

function timeAgo(iso: string | null): string {
  if (!iso) return "—";
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 60) return `${Math.floor(d)}s ago`;
  if (d < 3600) return `${Math.floor(d / 60)}m ago`;
  if (d < 86400) return `${Math.floor(d / 3600)}h ago`;
  return new Date(iso).toLocaleString();
}

function CampaignTracking() {
  const { campaignId } = Route.useParams();
  const [status, setStatus] = useState<StatusFilter>("all");
  const fetchFn = useServerFn(listCampaignDeliveries);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["campaign-deliveries", campaignId, status],
    queryFn: () => fetchFn({ data: { campaignId, status, limit: 200 } }),
    staleTime: 15_000,
  });

  const rows = data?.rows ?? [];
  const totals = data?.totals ?? { total: 0, delivered: 0, failed: 0, opened: 0, clicked: 0 };
  const openRate = totals.delivered ? Math.round((totals.opened / totals.delivered) * 100) : 0;
  const clickRate = totals.opened ? Math.round((totals.clicked / totals.opened) * 100) : 0;

  const filters: { key: StatusFilter; label: string }[] = useMemo(
    () => [
      { key: "all", label: `All (${totals.total})` },
      { key: "delivered", label: `Delivered (${totals.delivered})` },
      { key: "opened", label: `Opened (${totals.opened})` },
      { key: "clicked", label: `Clicked (${totals.clicked})` },
      { key: "failed", label: `Failed (${totals.failed})` },
    ],
    [totals],
  );

  return (
    <div className="space-y-6 px-4 py-6 sm:px-6">
      <div className="flex items-center gap-3">
        <Link
          to={"/admin/notifications/monitoring" as never}
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card/60 text-mist hover:text-pearl"
          aria-label="Back to monitoring"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            Campaign tracking
          </p>
          <h1 className="font-display text-xl font-bold text-pearl">Delivery progression</h1>
          <p className="text-[11px] text-mist mt-0.5">
            Live notification_history rows · {campaignId.slice(0, 8)}…
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat
          icon={<Send className="h-3.5 w-3.5" />}
          label="Total"
          value={totals.total}
          tone="mist"
        />
        <Stat
          icon={<CheckCircle2 className="h-3.5 w-3.5" />}
          label="Delivered"
          value={totals.delivered}
          tone="emerald"
        />
        <Stat
          icon={<MailOpen className="h-3.5 w-3.5" />}
          label={`Opened · ${openRate}%`}
          value={totals.opened}
          tone="gold"
        />
        <Stat
          icon={<MousePointerClick className="h-3.5 w-3.5" />}
          label={`Clicked · ${clickRate}%`}
          value={totals.clicked}
          tone="emerald"
        />
        <Stat
          icon={<AlertTriangle className="h-3.5 w-3.5" />}
          label="Failed"
          value={totals.failed}
          tone="rose"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {filters.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setStatus(f.key)}
            className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
              status === f.key
                ? "border-emerald-glow/60 bg-emerald-glow/15 text-pearl"
                : "border-border bg-card/40 text-mist hover:text-pearl"
            }`}
          >
            {f.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isFetching}
          className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-border bg-card/40 px-3 py-1.5 text-[11px] text-mist hover:text-pearl disabled:opacity-50"
        >
          {isFetching && <Loader2 className="h-3 w-3 animate-spin" />}
          Refresh
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card/40">
        <table className="w-full text-left text-[12px]">
          <thead className="bg-card/60 text-[10px] font-bold uppercase tracking-[0.18em] text-mist">
            <tr>
              <th className="px-3 py-2">Recipient</th>
              <th className="px-3 py-2">Title</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Delivered</th>
              <th className="px-3 py-2">Opened</th>
              <th className="px-3 py-2">Clicked</th>
            </tr>
          </thead>
          <tbody>
            {error ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-mist">
                  <p className="mb-2">Couldn't load this campaign's deliveries.</p>
                  <button
                    type="button"
                    onClick={() => void refetch()}
                    className="min-h-11 rounded-lg border border-rose-300/30 px-4 font-semibold text-foreground hover:bg-rose-300/10"
                  >
                    Retry
                  </button>
                </td>
              </tr>
            ) : isLoading ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-mist">
                  <Loader2 className="mx-auto h-4 w-4 animate-spin" />
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-mist">
                  No deliveries match this filter yet.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-t border-border/40">
                  <td className="px-3 py-2 text-pearl">{r.recipient_name}</td>
                  <td className="px-3 py-2 text-mist truncate max-w-[240px]">{r.title}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] ${
                        r.status === "failed"
                          ? "bg-rose-500/15 text-rose-300"
                          : r.clicked_at
                            ? "bg-emerald-glow/15 text-emerald-glow"
                            : r.opened_at
                              ? "bg-gold/15 text-gold"
                              : "bg-card/60 text-mist"
                      }`}
                    >
                      {r.clicked_at ? "clicked" : r.opened_at ? "opened" : r.status}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-mist">{timeAgo(r.delivered_at)}</td>
                  <td className="px-3 py-2 text-mist">{timeAgo(r.opened_at)}</td>
                  <td className="px-3 py-2 text-mist">{timeAgo(r.clicked_at)}</td>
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
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tone: "emerald" | "gold" | "rose" | "mist";
}) {
  const toneClass =
    tone === "emerald"
      ? "text-emerald-glow"
      : tone === "gold"
        ? "text-gold"
        : tone === "rose"
          ? "text-rose-300"
          : "text-mist";
  return (
    <div className="rounded-2xl border border-border bg-card/40 p-3">
      <div
        className={`flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] ${toneClass}`}
      >
        {icon}
        {label}
      </div>
      <p className="mt-1 font-display text-xl font-bold text-pearl">{value}</p>
    </div>
  );
}
