import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { getStoreAnalytics } from "@/lib/store-admin.functions";
import {
  formatStoreAnalyticsMoney,
  storeAnalyticsCsv,
  STORE_ANALYTICS_MODES,
  type StoreAnalyticsMode,
  type StoreAnalyticsFunnel,
} from "@/lib/store-analytics-report";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import { StoreLiveView } from "@/components/admin/StoreLiveView";
import {
  LineChart,
  ShoppingCart,
  CreditCard,
  Eye,
  Download,
  Loader2,
  RefreshCw,
  Clock,
  UserCheck,
  type LucideIcon,
} from "lucide-react";

type AnalyticsRange = "24h" | "7d" | "30d" | "all";
type Mode = StoreAnalyticsMode;

const searchSchema = z.object({
  range: z.enum(["24h", "7d", "30d", "all"]).catch("30d").default("30d"),
  days: z.number().optional().catch(undefined),
  mode: z.enum(["live", "preview", "free", "unknown"]).catch("live").default("live"),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional()
    .catch(undefined),
  version_id: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/admin/store/analytics")({
  component: AnalyticsPage,
  validateSearch: searchSchema,
});

function SvgSparkline({
  data,
  stroke = "#10b981",
  height = 36,
}: {
  data: number[];
  stroke?: string;
  height?: number;
}) {
  if (!data || data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const width = 120;
  const points = data
    .map((val, idx) => {
      const x = (idx / (data.length - 1)) * width;
      const y = height - ((val - min) / range) * (height - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const firstX = 0;
  const lastX = width;
  const areaPoints = `${points} ${lastX},${height} ${firstX},${height}`;
  const gradId = `sparkGrad-${stroke.replace(/[^a-zA-Z0-9]/g, "")}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-8 w-full max-w-[130px] shrink-0 overflow-visible"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.25" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <polygon points={areaPoints} fill={`url(#${gradId})`} />
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

function DeltaBadge({ delta }: { delta: number | null | undefined }) {
  if (delta === null || delta === undefined) {
    return <span className="text-[10px] text-muted-foreground/60">— vs prev</span>;
  }
  const isPositive = delta > 0;
  const isNeutral = delta === 0;
  const cls = isNeutral
    ? "bg-muted/30 text-muted-foreground border-border/40"
    : isPositive
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
      : "bg-rose-500/15 text-rose-300 border-rose-500/30";
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.2 text-[10px] font-semibold tabular-nums font-mono ${cls}`}
    >
      {isPositive ? `+${delta}%` : `${delta}%`} vs prev
    </span>
  );
}

function AnalyticsPage() {
  const fetchAnalytics = useServerFn(getStoreAnalytics);
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/admin/store/analytics" });
  const range = (search.range ?? "30d") as AnalyticsRange;
  const rangeLabel = (
    {
      "24h": "past 24 hours",
      "7d": "past 7 days",
      "30d": "past 30 days",
      all: "all recorded time",
    } as const
  )[range];
  const mode = search.mode as Mode;
  const versionId = search.version_id ?? "";
  const currency = search.currency;
  const [exporting, setExporting] = useState(false);
  const [secondsAgo, setSecondsAgo] = useState(0);

  const setRange = (r: AnalyticsRange) =>
    navigate({ search: (prev) => ({ ...prev, range: r, days: undefined }) });
  const setMode = (m: Mode) => navigate({ search: (prev) => ({ ...prev, mode: m }) });
  const setCurrency = (value: string) =>
    navigate({ search: (prev) => ({ ...prev, currency: value || undefined }) });
  const setVersionId = (id: string) =>
    navigate({ search: (prev) => ({ ...prev, version_id: id || undefined }) });

  const { data, isLoading, error, refetch, dataUpdatedAt, isFetching } = useQuery({
    queryKey: ["store-analytics", range, mode, versionId, currency],
    queryFn: () =>
      fetchAnalytics({ data: { range, mode, version_id: versionId || undefined, currency } }),
    refetchInterval: 60_000,
    retry: false,
  });

  useEffect(() => {
    const timer = setInterval(() => {
      if (dataUpdatedAt) {
        setSecondsAgo(Math.max(0, Math.floor((Date.now() - dataUpdatedAt) / 1000)));
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [dataUpdatedAt]);

  const errMsg = error instanceof Error ? error.message : String(error ?? "");
  const unauthorized = /not authorized|unauth/i.test(errMsg);
  const analyticsUnavailable = Boolean(error);

  const funnel = data?.funnel?.[mode];
  const orders = data?.orders?.[mode];
  const metrics = data?.metrics;
  const guestRegistration = metrics?.guest_registered;
  const deltas = metrics?.deltas;
  const fmtMoney = (cents: number | null | undefined) =>
    formatStoreAnalyticsMoney(cents, metrics?.currency);

  const versionRows = (data?.version_funnel ?? []).map((version) => ({
    id: version.id,
    label: version.label,
    ...version[mode],
  }));
  const filteredRows = versionId ? versionRows.filter((r) => r.id === versionId) : versionRows;

  const exportCsv = async () => {
    if (!data || analyticsUnavailable) return;
    setExporting(true);
    try {
      if (!funnel || !orders) return;
      const csv = storeAnalyticsCsv({
        mode,
        range,
        versions: filteredRows,
        funnel,
        revenueCents: orders.revenue_cents,
        currency: orders.currency,
        financialState: orders.financial_state,
        financeRows: mode === "live" ? data.finance.by_currency : [],
        netRevenueCents: mode === "live" ? data.orders.live.net_revenue_cents : null,
        refundCents: mode === "live" ? data.orders.live.refund_cents : null,
      });
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const stamp = new Date().toISOString().slice(0, 10);
      const vTag = versionId ? `-v${versionId.slice(0, 8)}` : "";
      a.href = url;
      a.download = `ilwir-store-analytics-${mode}-${range}${vTag}-${stamp}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${filteredRows.length + 1} row(s) as ${a.download}`);
    } catch (e: unknown) {
      toast.error(`CSV export failed: ${e instanceof Error ? e.message : "unknown error"}`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="p-3 sm:p-6 md:p-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <LineChart className="h-6 w-6 text-emerald-400" />
          <div>
            <h1 className="font-display text-2xl font-bold text-foreground">Store analytics</h1>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>Live map · historical totals below</span>
              <span className="text-muted-foreground/40">·</span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                <Clock className="h-3 w-3 text-muted-foreground/70" />
                updated {secondsAgo}s ago
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Explicit event modes; missing mode is never inferred as live. */}
          <div className="flex flex-wrap items-center gap-1 rounded-2xl border border-border bg-card p-1">
            {STORE_ANALYTICS_MODES.map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`rounded-full px-3 py-1 text-xs capitalize transition ${
                  mode === m
                    ? m === "live"
                      ? "bg-emerald-500 text-emerald-950 font-medium"
                      : "bg-amber-500 text-amber-950 font-medium"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {m === "preview" ? "Sandbox / preview" : m}
              </button>
            ))}
          </div>

          {/* Currency scopes the live financial report, independently of event mode/version. */}
          <select
            aria-label="Report currency"
            value={currency ?? ""}
            onChange={(event) => setCurrency(event.target.value)}
            className="rounded-full border border-border bg-card px-3 py-1 text-xs text-foreground"
          >
            <option value="">
              {data?.finance?.currencies.length === 1 ? "Automatic currency" : "Select currency"}
            </option>
            {[
              ...new Set([
                ...(data?.finance?.currencies ?? []),
                ...(data?.orders?.preview?.currencies ?? []),
              ]),
            ].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>

          {/* Version filter */}
          <select
            value={versionId}
            onChange={(e) => setVersionId(e.target.value)}
            className="rounded-full border border-border bg-card px-3 py-1 text-xs text-foreground"
          >
            <option value="">All versions</option>
            {(data?.versions ?? []).map((v) => (
              <option key={v.id} value={v.id}>
                {v.label ?? v.id.slice(0, 8)}
              </option>
            ))}
          </select>

          {/* Range picker chips: 24h, 7d, 30d, all */}
          <div className="flex items-center gap-1 rounded-full border border-border bg-card p-1">
            {(["24h", "7d", "30d", "all"] as const).map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`rounded-full px-3 py-1 text-xs transition ${
                  range === r
                    ? "bg-emerald-500 text-emerald-950 font-medium"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          {/* Manual Refresh */}
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground hover:text-foreground hover:border-emerald-500/40 disabled:opacity-40"
            title="Refresh analytics (auto refreshes every 60s)"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isFetching ? "animate-spin text-emerald-400" : ""}`}
            />
            Refresh
          </button>

          {/* Export CSV */}
          <button
            onClick={exportCsv}
            disabled={!data || analyticsUnavailable || exporting}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs text-foreground hover:bg-emerald-500/20 disabled:opacity-40"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {exporting ? "Exporting…" : "Export CSV"}
          </button>
        </div>
      </div>

      <p className="mb-4 text-xs text-muted-foreground">
        Live requires an explicit original mode. Sandbox / preview shows recorded test activity;
        free and unknown modes remain separate. Version filters apply to the per-version table.
      </p>

      {mode === "live" && (
        <div className="mb-5">
          <StoreLiveView />
        </div>
      )}

      {analyticsUnavailable && !unauthorized && (
        <div
          role="alert"
          data-testid="store-analytics-unavailable"
          className="mb-5 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100"
        >
          <p className="font-semibold">Store analytics unavailable</p>
          <p className="mt-1 text-xs text-amber-100/80">
            Financial and conversion figures are hidden until every source read succeeds. Refresh to
            retry.
          </p>
        </div>
      )}

      {data?.finance && mode === "live" && !analyticsUnavailable && (
        <section
          className="mb-5 rounded-2xl border border-border bg-card p-4"
          data-testid="analytics-finance-context"
        >
          <h2 className="font-display text-sm font-semibold">
            Captured live sales{data.finance.currency ? ` · ${data.finance.currency}` : ""}
          </h2>
          <p className="mt-2 text-xs text-muted-foreground">
            Money follows the original live order and its reconciled capture/refund ledger, grouped
            by currency. These are order-creation cohorts, not cash-flow totals. AOV, units and top
            products use active paid orders; gross and net also retain verified fully refunded
            captures. No currency conversion is applied. Event mode and version filters apply to
            event counts below. Guest/account matches use all explicit live orders.
          </p>
          {data.finance.state !== "reconciled" && (
            <p role="status" className="mt-2 text-xs text-amber-300">
              {data.finance.state === "select_currency"
                ? "Select a currency to view its financial metrics. A combined total is unavailable."
                : data.finance.state === "empty"
                  ? "No recorded live order currency in this period. Monetary totals are unavailable."
                  : "Financial metrics unavailable: original mode, currency or capture/refund evidence requires reconciliation."}
            </p>
          )}
          <p className="mt-2 text-xs text-muted-foreground" data-testid="analytics-order-coverage">
            Current / previous order records: {data.finance.coverage.currentOrders} /{" "}
            {data.finance.coverage.previousOrders}. Across both periods:{" "}
            {data.finance.coverage.explicitLiveOrders} live,{" "}
            {data.finance.coverage.excludedSandboxOrders} sandbox,{" "}
            {data.finance.coverage.excludedFreeOrders} free,{" "}
            {data.finance.coverage.unknownModeOrders} unknown original mode;{" "}
            {data.finance.coverage.unknownCurrencyOrders} unverified currency.
          </p>
          {data.finance.by_currency.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-xs">
                <caption className="sr-only">Live finance by original currency</caption>
                <thead>
                  <tr>
                    <th className="p-2 text-left">Currency</th>
                    <th className="p-2 text-right">Gross</th>
                    <th className="p-2 text-right">Refunds</th>
                    <th className="p-2 text-right">Net</th>
                    <th className="p-2 text-left">Evidence</th>
                  </tr>
                </thead>
                <tbody>
                  {data.finance.by_currency.map((row) => (
                    <tr key={row.currency} className="border-t border-border">
                      <td className="p-2">{row.currency}</td>
                      <td className="p-2 text-right whitespace-nowrap">
                        {formatStoreAnalyticsMoney(row.grossCents, row.currency)}
                      </td>
                      <td className="p-2 text-right whitespace-nowrap">
                        {formatStoreAnalyticsMoney(row.refundCents, row.currency)}
                      </td>
                      <td className="p-2 text-right whitespace-nowrap">
                        {formatStoreAnalyticsMoney(row.netCents, row.currency)}
                      </td>
                      <td className="p-2">
                        {row.state === "reconciled"
                          ? "Reconciled"
                          : (row.reason?.replaceAll("_", " ") ?? "Unavailable")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-2 text-[11px] text-muted-foreground">
            Percent changes need a nonzero previous baseline. An empty denominator is N/A.
          </p>
        </section>
      )}

      {metrics && mode === "live" && !analyticsUnavailable && (
        <>
          {/* Main KPI cards with number tick, sparkline, and previous-period deltas */}
          <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {/* GMV */}
            <div className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  GMV (Gross)
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-foreground tabular-nums font-mono">
                  {fmtMoney(metrics.gmv_cents)}
                </p>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                <DeltaBadge delta={deltas?.gmv_pct} />
                <SvgSparkline data={metrics.sparkline} stroke="#10b981" />
              </div>
            </div>

            {/* Net GMV */}
            <div className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Net GMV
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-emerald-400 tabular-nums font-mono">
                  {fmtMoney(metrics.net_gmv_cents)}
                </p>
              </div>
              <div className="mt-3 flex items-center justify-between gap-1">
                <DeltaBadge delta={deltas?.net_gmv_pct} />
                <span className="text-[10px] text-muted-foreground tabular-nums font-mono">
                  -{fmtMoney(metrics.refund_cents)} ref
                </span>
              </div>
            </div>

            {/* Paid Orders */}
            <div className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Paid orders
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-foreground tabular-nums font-mono">
                  {metrics.paid_revenue_orders ?? "Unavailable"}
                </p>
              </div>
              <div className="mt-3 flex items-center justify-between">
                <DeltaBadge delta={deltas?.orders_pct} />
                <span className="text-[10px] text-muted-foreground tabular-nums font-mono">
                  {metrics.units_sold ?? "Unavailable"} units
                </span>
              </div>
            </div>

            {/* AOV */}
            <div className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">AOV</p>
                <p className="mt-1 font-display text-2xl font-bold text-foreground tabular-nums font-mono">
                  {fmtMoney(metrics.aov_cents)}
                </p>
              </div>
              <div className="mt-3">
                <DeltaBadge delta={deltas?.aov_pct} />
              </div>
            </div>

            {/* UPT */}
            <div className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  UPT (Units / order)
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-foreground tabular-nums font-mono">
                  {metrics.units_per_transaction ?? "N/A"}
                </p>
              </div>
              <div className="mt-3">
                <DeltaBadge delta={deltas?.upt_pct} />
              </div>
            </div>

            {/* Guest -> Registered Conversion */}
            <div
              data-testid="guest-registration-kpi"
              className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                  <UserCheck className="h-3.5 w-3.5 text-amber-300" />
                  <span>Guest emails with accounts</span>
                </div>
                <p className="mt-1 font-display text-2xl font-bold text-amber-300 tabular-nums font-mono">
                  {guestRegistration?.state === "unavailable" ||
                  typeof guestRegistration?.conversion_pct !== "number"
                    ? guestRegistration?.state === "available" &&
                      guestRegistration.total_guest_emails === 0
                      ? "N/A"
                      : "Unavailable"
                    : `${guestRegistration.conversion_pct}%`}
                </p>
              </div>
              <div className="mt-3 text-[10px] text-muted-foreground tabular-nums font-mono">
                {guestRegistration?.state === "unavailable" ||
                typeof guestRegistration?.registered_count !== "number" ||
                typeof guestRegistration?.total_guest_emails !== "number"
                  ? "Auth directory unavailable"
                  : `${guestRegistration.registered_count} of ${guestRegistration.total_guest_emails} currently match accounts`}
              </div>
            </div>
          </div>

          {/* Top 10 Products and Low Stock (stock <= 3) */}
          <div className="mb-5 grid gap-3 lg:grid-cols-2">
            {/* Top 10 Products */}
            <div className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center justify-between border-b border-border/40 pb-2 mb-2">
                <h2 className="font-display text-sm font-semibold text-foreground">
                  Top 10 products
                </h2>
                <span className="text-[11px] text-muted-foreground">
                  by gross line value &amp; units
                </span>
              </div>
              <ul className="divide-y divide-border/20 text-xs">
                {metrics.top_products.length === 0 ? (
                  <li className="py-3 text-muted-foreground text-center">
                    {metrics.item_state === "unavailable"
                      ? "Item metrics unavailable for this currency."
                      : "No paid items in this range."}
                  </li>
                ) : (
                  metrics.top_products.map((p, idx) => (
                    <li key={p.title} className="flex items-center justify-between gap-3 py-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[10px] text-muted-foreground w-4 text-center">
                          #{idx + 1}
                        </span>
                        <span className="truncate text-foreground font-medium">{p.title}</span>
                      </div>
                      <div className="shrink-0 flex items-center gap-3 tabular-nums font-mono">
                        <span className="text-muted-foreground">{p.units} sold</span>
                        <span className="text-emerald-400 font-semibold">
                          {fmtMoney(p.revenue_cents)}
                        </span>
                      </div>
                    </li>
                  ))
                )}
              </ul>
            </div>

            {/* Low Stock (stock <= 3) */}
            <div className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center justify-between border-b border-border/40 pb-2 mb-2">
                <h2 className="font-display text-sm font-semibold text-foreground">
                  Published physical stock alerts
                </h2>
                <span className="text-[11px] text-rose-300 font-mono">on-hand &le; 3</span>
              </div>
              <p className="mb-2 text-[11px] text-muted-foreground">
                On-hand units only. A preorder product may still accept orders at zero stock.
                {typeof metrics.low_stock_total === "number" &&
                metrics.low_stock_total > metrics.low_stock.length
                  ? ` Showing ${metrics.low_stock.length} of ${metrics.low_stock_total} qualifying variants.`
                  : ""}
              </p>
              <ul className="divide-y divide-border/20 text-xs">
                {metrics.low_stock.length === 0 ? (
                  <li className="py-3 text-muted-foreground text-center">
                    No published physical variants are at or below 3 on-hand units.
                  </li>
                ) : (
                  metrics.low_stock.map((v, i) => {
                    const stock = v.stock ?? 0;
                    const isCritical = stock <= 1;
                    return (
                      <li
                        key={`${v.sku ?? "variant"}-${i}`}
                        className="flex items-center justify-between gap-3 py-2"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {v.sku ?? `SKU-${i + 1}`}
                          </span>
                          <span className="truncate text-foreground">
                            {v.products?.title ?? v.sku ?? "Variant"}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-mono font-semibold tabular-nums border ${
                            isCritical
                              ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                              : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                          }`}
                        >
                          {stock} left
                        </span>
                      </li>
                    );
                  })
                )}
              </ul>
            </div>
          </div>
        </>
      )}

      <StoreAdminSurfaceState
        surfaceId="admin-store-analytics"
        surfaceName="Store Analytics"
        isLoading={isLoading}
        isRestricted={unauthorized}
        error={error}
        isEmpty={Boolean(
          data &&
          (orders?.orders ?? funnel?.payment_success ?? 0) === 0 &&
          (funnel?.views ?? 0) === 0,
        )}
        emptyTitle="There are no orders yet"
        emptyMessage="No recorded store-view or server checkout events in this period. Event counts are not unique visitor counts."
        onRetry={() => refetch()}
      >
        {data && funnel && orders && (
          <>
            <div className="grid gap-4 md:grid-cols-1">
              <FunnelCard
                title={`${mode === "preview" ? "Sandbox / preview" : mode === "unknown" ? "Unknown mode" : mode === "free" ? "Free" : "Live store"} activity · ${rangeLabel}`}
                tone={mode === "live" ? "emerald" : "amber"}
                funnel={funnel}
              />
            </div>

            {data.guest_vs_authed && (
              <div className="mt-6 grid gap-4 md:grid-cols-2">
                <GvaCard
                  label="Guest checkout events"
                  tone="amber"
                  row={data.guest_vs_authed.guest}
                  conv={data.guest_vs_authed.guest_conversion_pct}
                />
                <GvaCard
                  label="Signed-in checkout events"
                  tone="emerald"
                  row={data.guest_vs_authed.authed}
                  conv={data.guest_vs_authed.authed_conversion_pct}
                />
              </div>
            )}

            <div className="mt-8 overflow-hidden rounded-2xl border border-border bg-card">
              <div className="border-b border-border px-5 py-3">
                <h2 className="font-display text-sm font-semibold text-foreground">
                  Per-version event funnel · {mode}
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  Recorded events tagged with mode=
                  <code className="text-muted-foreground">{mode}</code> and version_id.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="bg-card text-[11px] uppercase tracking-widest text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2 text-left">Version</th>
                      <th className="px-4 py-2 text-right">Cart add</th>
                      <th className="px-4 py-2 text-right">Checkout start</th>
                      <th className="px-4 py-2 text-right">Paid</th>
                      <th className="px-4 py-2 text-right">Failed</th>
                      <th className="px-4 py-2 text-right">Pay / cart events</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-8 text-center text-xs text-muted-foreground"
                        >
                          No tagged {mode} events yet.
                        </td>
                      </tr>
                    )}
                    {filteredRows.map((v) => (
                      <tr key={v.id} className="border-t border-border">
                        <td className="px-4 py-2 text-foreground">{v.label ?? v.id.slice(0, 8)}</td>
                        <td className="px-4 py-2 text-right text-muted-foreground/80 tabular-nums font-mono">
                          {v.cart_add}
                        </td>
                        <td className="px-4 py-2 text-right text-muted-foreground/80 tabular-nums font-mono">
                          {v.checkout_start}
                        </td>
                        <td className="px-4 py-2 text-right text-emerald-300 tabular-nums font-mono">
                          {v.payment_success}
                        </td>
                        <td className="px-4 py-2 text-right text-rose-300 tabular-nums font-mono">
                          {v.payment_failure}
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-foreground tabular-nums">
                          {v.cart_add > 0 ? `${v.conversion_pct}%` : "N/A"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="border-t border-border px-4 py-2 text-[10px] text-muted-foreground sm:hidden">
                Swipe sideways to see all columns.
              </p>
            </div>
          </>
        )}
      </StoreAdminSurfaceState>
    </div>
  );
}

function FunnelCard({
  title,
  tone,
  funnel,
}: {
  title: string;
  tone: "emerald" | "amber";
  funnel: StoreAnalyticsFunnel;
}) {
  const ring =
    tone === "emerald"
      ? "border-emerald-400/30 shadow-[0_0_30px_rgba(52,211,153,0.12)]"
      : "border-amber-400/30 shadow-[0_0_30px_rgba(251,191,36,0.12)]";
  const accent = tone === "emerald" ? "text-emerald-300" : "text-amber-300";
  return (
    <div className={`rounded-3xl border bg-card p-5 ${ring}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className={`font-display text-sm font-bold uppercase tracking-widest ${accent}`}>
          {title}
        </h3>
        <span className="text-[11px] text-muted-foreground font-mono">
          {funnel.views} store-view events
        </span>
      </div>

      <div className="mt-4 space-y-2.5">
        <Stage
          icon={Eye}
          label="Store-view events"
          value={funnel.views}
          max={funnel.views}
          accent={accent}
        />
        <Stage
          icon={ShoppingCart}
          label="Cart-add events"
          value={funnel.cart_add}
          max={funnel.views}
          accent={accent}
        />
        <Stage
          icon={CreditCard}
          label="Orders created"
          value={funnel.checkout_start}
          max={funnel.views}
          accent={accent}
        />
        <Stage
          icon={CreditCard}
          label="Payment-success events"
          value={funnel.payment_success}
          max={funnel.views}
          accent={accent}
        />
      </div>
      <p
        className="mt-3 text-[11px] leading-relaxed text-muted-foreground"
        data-testid="checkout-metric-definition"
      >
        Store views and cart adds count recorded events, not unique visitors or sessions. Payment
        success counts server events, not unique customers. Ratios below compare event counts and
        are not customer conversion rates. Orders created are counted only after server validation;
        opening checkout alone is not counted.
      </p>

      <div className="mt-5 grid grid-cols-2 gap-3 border-t border-border pt-4 sm:grid-cols-3">
        <div>
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Pay / view events
          </span>
          <p className={`font-display text-lg font-bold tabular-nums font-mono ${accent}`}>
            {funnel.views > 0 ? `${funnel.conversion_pct}%` : "N/A"}
          </p>
        </div>
        <div>
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Pay / cart events
          </span>
          <p className="font-display text-lg font-bold text-foreground tabular-nums font-mono">
            {funnel.cart_add > 0
              ? `${Math.round((funnel.payment_success / funnel.cart_add) * 1000) / 10}%`
              : "N/A"}
          </p>
        </div>
        <div>
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Pay / order events
          </span>
          <p className="font-display text-lg font-bold text-foreground tabular-nums font-mono">
            {funnel.checkout_start > 0 ? `${funnel.checkout_completion_pct}%` : "N/A"}
          </p>
        </div>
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
  icon: LucideIcon;
  label: string;
  value: number;
  max: number;
  accent: string;
}) {
  const pct = max > 0 ? Math.round((value / max) * 100) : null;
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="inline-flex items-center gap-1.5 text-foreground">
          <Icon className={`h-3.5 w-3.5 ${accent}`} /> {label}
        </span>
        <span className="font-mono text-muted-foreground tabular-nums">
          {value}{" "}
          <span className="text-[10px] text-muted-foreground/60 font-mono">
            ({pct === null ? "N/A" : `${pct}%`})
          </span>
        </span>
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted/40">
        <div
          className="h-full rounded-full bg-emerald-500 transition-all duration-500"
          style={{ width: `${Math.min(100, Math.max(0, pct ?? 0))}%` }}
        />
      </div>
    </div>
  );
}

function GvaCard({
  label,
  tone,
  row,
  conv,
}: {
  label: string;
  tone: "emerald" | "amber";
  row: {
    checkout_start: number;
    payment_success: number;
    payment_failure: number;
    revenue_cents: number | null;
  };
  conv: number | null;
}) {
  const accent = tone === "emerald" ? "text-emerald-300" : "text-amber-300";
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center justify-between">
        <h4 className={`font-display text-xs font-bold uppercase tracking-wider ${accent}`}>
          {label}
        </h4>
        <span className="text-[10px] text-muted-foreground">Recorded events only</span>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
        <div className="rounded-xl bg-card/60 p-2">
          <p className="text-[10px] uppercase text-muted-foreground">Checkout</p>
          <p className="mt-0.5 font-bold text-foreground tabular-nums font-mono">
            {row.checkout_start}
          </p>
        </div>
        <div className="rounded-xl bg-card/60 p-2">
          <p className="text-[10px] uppercase text-emerald-400">Paid</p>
          <p className="mt-0.5 font-bold text-emerald-300 tabular-nums font-mono">
            {row.payment_success}
          </p>
        </div>
        <div className="rounded-xl bg-card/60 p-2">
          <p className="text-[10px] uppercase text-rose-400">Failed</p>
          <p className="mt-0.5 font-bold text-rose-300 tabular-nums font-mono">
            {row.payment_failure}
          </p>
        </div>
        <div className="rounded-xl bg-card/60 p-2">
          <p className="text-[10px] uppercase text-muted-foreground">Pay / order events</p>
          <p className="mt-0.5 font-bold text-foreground tabular-nums font-mono">
            {row.checkout_start > 0 ? `${conv}%` : "N/A"}
          </p>
        </div>
      </div>
    </div>
  );
}
