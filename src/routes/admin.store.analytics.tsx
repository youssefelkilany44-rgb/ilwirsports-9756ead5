import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getStoreAnalytics } from "@/lib/store-admin.functions";
import { LineChart, TrendingUp, ShoppingCart, CreditCard, Eye, X, CheckCircle2 } from "lucide-react";

export const Route = createFileRoute("/admin/store/analytics")({ component: AnalyticsPage });

const fmtMoney = (cents: number) => `RM ${(cents / 100).toFixed(2)}`;

function AnalyticsPage() {
  const fetchAnalytics = useServerFn(getStoreAnalytics);
  const [days, setDays] = useState(30);

  const { data, isLoading } = useQuery({
    queryKey: ["store-analytics", days],
    queryFn: () => fetchAnalytics({ data: { days } }),
    refetchInterval: 30_000,
  });

  return (
    <div className="p-6 md:p-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <LineChart className="h-6 w-6 text-emerald-300" />
          <div>
            <h1 className="font-display text-2xl font-bold text-emerald-50">Store analytics</h1>
            <p className="text-xs text-emerald-200/50">
              Live vs preview funnel · cart, checkout, payment outcomes per version
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-emerald-900/40 bg-black/40 p-1">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`rounded-full px-3 py-1 text-xs ${
                days === d
                  ? "bg-emerald-500 text-emerald-950"
                  : "text-emerald-200/70 hover:text-emerald-50"
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      {isLoading && <p className="text-sm text-emerald-200/50">Loading…</p>}

      {data && (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <FunnelCard title="Live" tone="emerald" funnel={data.funnel.live} orders={data.orders.live} />
            <FunnelCard title="Preview · sandbox" tone="amber" funnel={data.funnel.preview} orders={{ ...data.orders.preview, failed: data.orders.preview.failed }} />
          </div>

          <div className="mt-8 overflow-hidden rounded-2xl border border-emerald-900/40 bg-black/30">
            <div className="border-b border-emerald-900/40 px-5 py-3">
              <h2 className="font-display text-sm font-semibold text-emerald-50">Per-version funnel</h2>
              <p className="text-[11px] text-emerald-200/50">
                Tagged events that include a version_id roll up here.
              </p>
            </div>
            <table className="w-full text-sm">
              <thead className="bg-emerald-950/40 text-[11px] uppercase tracking-widest text-emerald-200/60">
                <tr>
                  <th className="px-4 py-2 text-left">Version</th>
                  <th className="px-4 py-2 text-right">Cart add</th>
                  <th className="px-4 py-2 text-right">Checkout start</th>
                  <th className="px-4 py-2 text-right">Paid</th>
                  <th className="px-4 py-2 text-right">Failed</th>
                  <th className="px-4 py-2 text-right">Conv %</th>
                </tr>
              </thead>
              <tbody>
                {data.version_funnel.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-emerald-200/40">
                      No tagged events yet. Emit analytics events with{" "}
                      <code className="text-emerald-200">props.version_id</code> to compare versions.
                    </td>
                  </tr>
                )}
                {data.version_funnel.map((v: any) => (
                  <tr key={v.id} className="border-t border-emerald-900/30">
                    <td className="px-4 py-2 text-emerald-100">{v.label ?? v.id.slice(0, 8)}</td>
                    <td className="px-4 py-2 text-right text-emerald-200/80">{v.cart_add}</td>
                    <td className="px-4 py-2 text-right text-emerald-200/80">{v.checkout_start}</td>
                    <td className="px-4 py-2 text-right text-emerald-300">{v.payment_success}</td>
                    <td className="px-4 py-2 text-right text-rose-300">{v.payment_failure}</td>
                    <td className="px-4 py-2 text-right font-mono text-emerald-50">{v.conversion_pct}%</td>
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

function FunnelCard({
  title,
  tone,
  funnel,
  orders,
}: {
  title: string;
  tone: "emerald" | "amber";
  funnel: any;
  orders: any;
}) {
  const ring =
    tone === "emerald"
      ? "border-emerald-400/30 shadow-[0_0_30px_rgba(52,211,153,0.12)]"
      : "border-amber-400/30 shadow-[0_0_30px_rgba(251,191,36,0.12)]";
  const accent = tone === "emerald" ? "text-emerald-300" : "text-amber-300";
  return (
    <div className={`rounded-3xl border bg-black/40 p-5 ${ring}`}>
      <div className="flex items-center justify-between">
        <h3 className={`font-display text-sm font-bold uppercase tracking-widest ${accent}`}>{title}</h3>
        <span className="text-[11px] text-emerald-200/50">last {funnel.views} views</span>
      </div>

      <div className="mt-4 space-y-2.5">
        <Stage icon={Eye} label="Views" value={funnel.views} max={funnel.views} accent={accent} />
        <Stage icon={ShoppingCart} label="Cart adds" value={funnel.cart_add} max={funnel.views} accent={accent} />
        <Stage icon={CreditCard} label="Checkout starts" value={funnel.checkout_start} max={funnel.views} accent={accent} />
        <Stage icon={CheckCircle2} label="Paid" value={funnel.payment_success} max={funnel.views} accent={accent} />
        <Stage icon={X} label="Failed" value={funnel.payment_failure} max={funnel.views} accent="text-rose-300" />
      </div>

      <div className="mt-5 grid grid-cols-3 gap-3 border-t border-emerald-900/30 pt-4 text-center">
        <Metric label="Conversion" value={`${funnel.conversion_pct}%`} icon={TrendingUp} />
        <Metric label="Checkout→Paid" value={`${funnel.checkout_completion_pct}%`} icon={CheckCircle2} />
        <Metric
          label={tone === "emerald" ? "Revenue" : "Sandbox vol"}
          value={fmtMoney(orders.revenue_cents ?? 0)}
          icon={CreditCard}
        />
      </div>
    </div>
  );
}

function Stage({
  icon: Icon,
  label,
  value,
  max,
  accent,
}: {
  icon: any;
  label: string;
  value: number;
  max: number;
  accent: string;
}) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div>
      <div className="flex items-center justify-between text-[11px] text-emerald-200/70">
        <span className="inline-flex items-center gap-1.5">
          <Icon className={`h-3.5 w-3.5 ${accent}`} /> {label}
        </span>
        <span className="font-mono text-emerald-50">{value}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-emerald-950/60">
        <div
          className={`h-full ${accent.replace("text-", "bg-")}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function Metric({ label, value, icon: Icon }: { label: string; value: string; icon: any }) {
  return (
    <div>
      <Icon className="mx-auto h-3.5 w-3.5 text-emerald-300/70" />
      <div className="mt-1 font-display text-sm text-emerald-50">{value}</div>
      <div className="text-[10px] uppercase tracking-widest text-emerald-200/50">{label}</div>
    </div>
  );
}
