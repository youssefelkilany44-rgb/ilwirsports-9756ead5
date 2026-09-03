import { formatMoney } from "@/lib/store-offers";
import { EvaluationsTable } from "./evaluations-table";

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <p className="text-[10px] uppercase tracking-[0.2em] text-mist">{label}</p>
      <p className="mt-1 font-display text-lg font-semibold">{value}</p>
    </div>
  );
}

export function PerformanceCard({ data, loading }: { data: any; loading: boolean }) {
  if (loading || !data) {
    return (
      <div className="rounded-2xl border border-border bg-card p-5 text-sm text-mist">
        Loading real performance…
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-lg font-bold">
        Real performance · last {data.window_days}d
      </h2>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Orders" value={String(data.orders)} />
        <Metric label="Revenue" value={formatMoney(data.revenue_cents)} />
        <Metric label="AOV" value={formatMoney(data.aov_cents)} />
        <Metric
          label="Above GWP threshold"
          value={
            data.gwp_threshold_cents
              ? `${(data.gwp_above_rate * 100).toFixed(1)}% (${data.gwp_orders_above_threshold})`
              : "no active GWP"
          }
        />
        <Metric label="Barakah contributions" value={String(data.barakah_contributions)} />
        <Metric label="Barakah total" value={formatMoney(data.barakah_total_cents)} />
      </div>
      {data.recent_barakah?.length > 0 && (
        <div className="mt-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-mist">
            Recent Barakah contributions
          </p>
          <ul className="mt-2 max-h-40 overflow-y-auto text-xs">
            {data.recent_barakah.map((r: any) => (
              <li key={r.id} className="flex justify-between border-b border-white/5 py-1">
                <span>{new Date(r.created_at).toLocaleString()}</span>
                <span className="font-mono">{formatMoney(r.amount_cents, r.currency)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.banner_performance?.length > 0 && (
        <div className="mt-6">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-mist">
            Promo banner performance
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-mist">
                <tr>
                  <th className="p-1 text-left">Headline</th>
                  <th className="p-1 text-right">Impr.</th>
                  <th className="p-1 text-right">Clicks</th>
                  <th className="p-1 text-right">CTR</th>
                  <th className="p-1 text-right">Orders (win.)</th>
                  <th className="p-1 text-right">AOV (win.)</th>
                  <th className="p-1 text-right">Lift vs 60d</th>
                </tr>
              </thead>
              <tbody>
                {data.banner_performance.map((b: any) => (
                  <tr key={b.id} className="border-t border-white/5">
                    <td className="p-1">
                      <span className={b.active ? "text-pearl" : "text-mist"}>{b.headline}</span>
                    </td>
                    <td className="p-1 text-right font-mono">{b.impressions}</td>
                    <td className="p-1 text-right font-mono">{b.clicks}</td>
                    <td className="p-1 text-right font-mono">{(b.ctr * 100).toFixed(1)}%</td>
                    <td className="p-1 text-right font-mono">{b.orders_in_window}</td>
                    <td className="p-1 text-right font-mono">
                      {formatMoney(b.aov_in_window_cents)}
                    </td>
                    <td
                      className={`p-1 text-right font-mono ${b.aov_lift_vs_baseline > 0 ? "text-emerald-300" : "text-mist"}`}
                    >
                      {(b.aov_lift_vs_baseline * 100).toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <EvaluationsTable />
    </div>
  );
}
