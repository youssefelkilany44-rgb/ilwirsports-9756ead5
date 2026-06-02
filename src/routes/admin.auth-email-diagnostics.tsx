import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  getAuthEmailDiagnostics,
  type AuthEmailRow,
} from "@/lib/admin/auth-email-diagnostics.functions";

export const Route = createFileRoute("/admin/auth-email-diagnostics")({
  head: () => ({
    meta: [
      { title: "Auth Email Diagnostics · Admin · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AuthEmailDiagnosticsPage,
});

const STATUS_COLOR: Record<string, string> = {
  sent: "bg-emerald-500/20 text-emerald-200 ring-emerald-400/30",
  pending: "bg-sky-500/20 text-sky-200 ring-sky-400/30",
  suppressed: "bg-amber-500/20 text-amber-200 ring-amber-400/30",
  failed: "bg-rose-500/20 text-rose-200 ring-rose-400/30",
  dlq: "bg-rose-600/30 text-rose-100 ring-rose-400/40",
  bounced: "bg-orange-500/20 text-orange-200 ring-orange-400/30",
};

function AuthEmailDiagnosticsPage() {
  const [windowHours, setWindowHours] = useState(24);
  const [data, setData] = useState<{
    windowHours: number;
    total: number;
    counts: Record<string, number>;
    deliveryRate: number | null;
    recent: AuthEmailRow[];
  } | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await getAuthEmailDiagnostics({
        data: { sinceHours: windowHours, limit: 100 },
      });
      setData(res);
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to load diagnostics");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [windowHours]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 text-pearl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl">Auth Email Diagnostics</h1>
          <p className="mt-1 text-sm text-pearl/70">
            OTP and password-reset emails (template{" "}
            <span className="font-mono text-xs">auth_emails</span>) — enqueued vs
            sent in the selected window.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={windowHours}
            onChange={(e) => setWindowHours(Number(e.target.value))}
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-sm"
          >
            <option value={1}>Last 1h</option>
            <option value={6}>Last 6h</option>
            <option value={24}>Last 24h</option>
            <option value={72}>Last 72h</option>
            <option value={168}>Last 7d</option>
          </select>
          <button
            onClick={() => void load()}
            disabled={loading}
            className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-sm hover:bg-white/10 disabled:opacity-50"
          >
            {loading ? "Loading…" : "Refresh"}
          </button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <StatCard label="Total" value={data?.total ?? 0} />
        <StatCard
          label="Delivery rate"
          value={data?.deliveryRate != null ? `${data.deliveryRate}%` : "—"}
        />
        <StatCard label="Sent" value={data?.counts.sent ?? 0} tone="emerald" />
        <StatCard label="Pending" value={data?.counts.pending ?? 0} tone="sky" />
        <StatCard label="Failed" value={data?.counts.failed ?? 0} tone="rose" />
        <StatCard label="DLQ" value={data?.counts.dlq ?? 0} tone="rose" />
        <StatCard
          label="Suppressed"
          value={data?.counts.suppressed ?? 0}
          tone="amber"
        />
      </div>

      <div className="mt-8 overflow-hidden rounded-2xl border border-white/10">
        <table className="w-full text-left text-sm">
          <thead className="bg-white/5 text-xs uppercase tracking-wider text-pearl/60">
            <tr>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Recipient</th>
              <th className="px-3 py-2">Error</th>
              <th className="px-3 py-2">When</th>
            </tr>
          </thead>
          <tbody>
            {(data?.recent ?? []).map((r) => (
              <tr
                key={`${r.message_id ?? r.created_at}-${r.status}`}
                className="border-t border-white/5 hover:bg-white/[0.03]"
              >
                <td className="px-3 py-2">
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${
                      STATUS_COLOR[r.status] ??
                      "bg-white/10 text-pearl ring-white/20"
                    }`}
                  >
                    {r.status}
                  </span>
                </td>
                <td className="px-3 py-2 font-mono text-[12px]">
                  {r.recipient_email ?? "—"}
                </td>
                <td className="px-3 py-2 text-[12px] text-pearl/70">
                  {r.error_message ?? "—"}
                </td>
                <td className="px-3 py-2 text-[12px] text-pearl/60">
                  {new Date(r.created_at).toLocaleString()}
                </td>
              </tr>
            ))}
            {!loading && (data?.recent ?? []).length === 0 && (
              <tr>
                <td
                  colSpan={4}
                  className="px-3 py-8 text-center text-sm text-pearl/50"
                >
                  No auth emails in the selected window.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number | string;
  tone?: "emerald" | "rose" | "amber" | "sky";
}) {
  const toneCls =
    tone === "emerald"
      ? "text-emerald-300"
      : tone === "rose"
        ? "text-rose-300"
        : tone === "amber"
          ? "text-amber-300"
          : tone === "sky"
            ? "text-sky-300"
            : "text-pearl";
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-pearl/50">
        {label}
      </div>
      <div className={`mt-1 font-display text-2xl ${toneCls}`}>{value}</div>
    </div>
  );
}
