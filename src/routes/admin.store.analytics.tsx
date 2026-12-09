import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { getStoreAnalytics } from "@/lib/store-admin.functions";
import { getLesAnalytics } from "@/lib/admin.functions";
import { csvSpreadsheetCell } from "@/lib/csv-safe";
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
} from "lucide-react";

type AnalyticsRange = "24h" | "7d" | "30d" | "all";
type Mode = "live" | "sandbox" | "preview";

const searchSchema = z.object({
  range: z.enum(["24h", "7d", "30d", "all"]).catch("30d").default("30d"),
  days: z.number().optional().catch(undefined),
  mode: z.enum(["live", "sandbox", "preview"]).catch("live").default("live"),
  version_id: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/admin/store/analytics")({
  component: AnalyticsPage,
  validateSearch: searchSchema,
});

const fmtMoney = (cents: number) => `RM ${(cents / 100).toFixed(2)}`;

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
      className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10px] font-semibold tabular-nums font-mono ${cls}`}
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
  const rangeLabel = ({ "24h": "past 24 hours", "7d": "past 7 days", "30d": "past 30 days", all: "all recorded time" } as const)[range];
  const mode = search.mode as Mode;
  const versionId = search.version_id ?? "";
  const [exporting, setExporting] = useState(false);
  const [secondsAgo, setSecondsAgo] = useState(0);

  const setRange = (r: AnalyticsRange) =>
    navigate({ search: (prev: any) => ({ ...prev, range: r, days: undefined }) });
  const setMode = (m: Mode) => navigate({ search: (prev: any) => ({ ...prev, mode: m }) });
  const setVersionId = (id: string) =>
    navigate({ search: (prev: any) => ({ ...prev, version_id: id || undefined }) });

  const { data, isLoading, error, refetch, dataUpdatedAt, isFetching } = useQuery({
    queryKey: ["store-analytics", range, mode, versionId],
    queryFn: () => fetchAnalytics({ data: { range, mode, version_id: versionId || undefined } }),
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

  const funnelKey: "live" | "preview" = mode === "preview" ? "preview" : "live";
  const funnel = data?.funnel?.[funnelKey];
  const orders = (data?.orders as any)?.[mode];
  const sandboxOrders = (data?.orders as any)?.sandbox;
  const metrics = data?.metrics;
  const guestRegistration = metrics?.guest_registered;
  const deltas = metrics?.deltas;

  const versionRows: any[] = (data?.version_funnel ?? []).map((v: any) => {
    const m = v[funnelKey] ?? {
      cart_add: 0,
      checkout_start: 0,
      payment_success: 0,
      payment_failure: 0,
      conversion_pct: 0,
    };
    return { id: v.id, label: v.label, ...m };
  });
  const filteredRows = versionId ? versionRows.filter((r) => r.id === versionId) : versionRows;

  const exportCsv = async () => {
    if (!data || analyticsUnavailable) return;
    setExporting(true);
    try {
      const header = [
        "version_id",
        "version_label",
        "mode",
        "range",
        "cart_add",
        "checkout_start",
        "payment_success",
        "payment_failure",
        "conversion_pct",
        "revenue_cents",
      ];
      const rows = filteredRows.map((r) => [
        r.id,
        r.label ?? "",
        mode,
        range,
        r.cart_add,
        r.checkout_start,
        r.payment_success,
        r.payment_failure,
        r.conversion_pct,
        "",
      ]);
      rows.push([
        "TOTAL",
        "",
        mode,
        range,
        funnel?.cart_add ?? 0,
        funnel?.checkout_start ?? 0,
        funnel?.payment_success ?? 0,
        funnel?.payment_failure ?? 0,
        funnel?.conversion_pct ?? 0,
        orders?.revenue_cents ?? 0,
      ]);
      const csv = [header, ...rows]
        .map((r) => r.map(csvSpreadsheetCell).join(","))
        .join("\n");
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
      toast.success(`Exported ${rows.length} row(s) as ${a.download}`);
    } catch (e: any) {
      toast.error(`CSV export failed: ${e?.message ?? "unknown error"}`);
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
          {/* Live vs Sandbox vs Preview mode toggle */}
          <div className="flex items-center gap-1 rounded-full border border-border bg-card p-1">
            {([
              { id: "live", label: "Live Revenue" },
              { id: "sandbox", label: "Sandbox Volume" },
              { id: "preview", label: "Builder Preview" },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setMode(tab.id)}
                className={`rounded-full px-3 py-1 text-xs transition ${
                  mode === tab.id
                    ? tab.id === "live"
                      ? "bg-emerald-500 text-emerald-950 font-medium"
                      : "bg-amber-500 text-amber-950 font-medium"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Version filter */}
          <select
            value={versionId}
            onChange={(e) => setVersionId(e.target.value)}
            className="rounded-full border border-border bg-card px-3 py-1 text-xs text-foreground"
          >
            <option value="">All versions</option>
            {(data?.versions ?? []).map((v: any) => (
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
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin text-emerald-400" : ""}`} />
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

      {mode === "live" && (
        <div className="mb-5"><StoreLiveView /></div>
      )}

      {mode === "sandbox" && !analyticsUnavailable && sandboxOrders && (
        <div
          data-testid="sandbox-analytics-ledger"
          className="mb-5 space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-amber-300">
                Non-Financial Test Ledger
              </p>
              <h2 className="font-display text-base font-semibold text-foreground">
                Sandbox Volume ({rangeLabel})
              </h2>
            </div>
            <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase text-amber-300">
              Excluded from Live Revenue
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-3">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Sandbox Paid Volume</p>
              <p className="mt-1 font-display text-xl font-bold text-amber-300 tabular-nums font-mono">
                {fmtMoney(sandboxOrders.revenue_cents ?? 0)}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-3">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Settled Test Orders</p>
              <p className="mt-1 font-display text-xl font-bold text-foreground tabular-nums font-mono">
                {sandboxOrders.paid ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-3">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Pending Review</p>
              <p className="mt-1 font-display text-xl font-bold text-amber-200 tabular-nums font-mono">
                {sandboxOrders.pending_review ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-3">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Sandbox Orders</p>
              <p className="mt-1 font-display text-xl font-bold text-foreground tabular-nums font-mono">
                {sandboxOrders.orders ?? 0}
              </p>
            </div>
          </div>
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

      {metrics && !analyticsUnavailable && (
        <>
          {/* Main KPI cards with number tick, sparkline, and previous-period deltas */}
          <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {/* GMV */}
            <div className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">GMV (Gross)</p>
                <p className="mt-1 font-display text-2xl font-bold text-foreground tabular-nums font-mono">
                  {fmtMoney(metrics.gmv_cents)}
                </p>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <DeltaBadge delta={deltas?.gmv_pct} />
                <SvgSparkline data={metrics.sparkline} stroke="#10b981" />
              </div>
            </div>

            {/* Net GMV */}
            <div className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Net GMV</p>
                <p className="mt-1 font-display text-2xl font-bold text-emerald-400 tabular-nums font-mono">
                  {fmtMoney(metrics.net_gmv_cents)}
                </p>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <DeltaBadge delta={deltas?.net_gmv_pct} />
                <span className="text-[10px] text-muted-foreground tabular-nums font-mono whitespace-nowrap">
                  -{fmtMoney(metrics.refund_cents)} ref
                </span>
              </div>
            </div>

            {/* Paid Orders */}
            <div className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Paid orders</p>
                <p className="mt-1 font-display text-2xl font-bold text-foreground tabular-nums font-mono">
                  {metrics.paid_revenue_orders}
                </p>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <DeltaBadge delta={deltas?.orders_pct} />
                <span className="text-[10px] text-muted-foreground tabular-nums font-mono whitespace-nowrap">
                  {metrics.units_sold} units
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
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">UPT (Units / order)</p>
                <p className="mt-1 font-display text-2xl font-bold text-foreground tabular-nums font-mono">
                  {metrics.units_per_transaction}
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
                  <span>Guest &rarr; Account</span>
                </div>
                <p className="mt-1 font-display text-2xl font-bold text-amber-300 tabular-nums font-mono">
                  {guestRegistration?.state === "unavailable" ||
                  typeof guestRegistration?.conversion_pct !== "number"
                    ? "Unavailable"
                    : `${guestRegistration.conversion_pct}%`}
                </p>
              </div>
              <div className="mt-3 text-[10px] text-muted-foreground tabular-nums font-mono">
                {guestRegistration?.state === "unavailable" ||
                typeof guestRegistration?.registered_count !== "number" ||
                typeof guestRegistration?.total_guest_emails !== "number"
                  ? "Auth directory unavailable"
                  : `${guestRegistration.registered_count} of ${guestRegistration.total_guest_emails} converted`}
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
                <span className="text-[11px] text-muted-foreground">by revenue &amp; units sold</span>
              </div>
              <ul className="divide-y divide-border/20 text-xs">
                {metrics.top_products.length === 0 ? (
                  <li className="py-3 text-muted-foreground text-center">No paid items in this range.</li>
                ) : (
                  metrics.top_products.map((p: any, idx: number) => (
                    <li key={p.title} className="flex items-center justify-between gap-3 py-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[10px] text-muted-foreground w-4 text-center">
                          #{idx + 1}
                        </span>
                        <span className="truncate text-foreground font-medium">{p.title}</span>
                      </div>
                      <div className="shrink-0 flex items-center gap-3 tabular-nums font-mono">
                        <span className="text-muted-foreground">{p.units} sold</span>
                        <span className="text-emerald-400 font-semibold">{fmtMoney(p.revenue_cents)}</span>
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
                {typeof metrics.low_stock_total === "number" && metrics.low_stock_total > metrics.low_stock.length
                  ? ` Showing ${metrics.low_stock.length} of ${metrics.low_stock_total} qualifying variants.`
                  : ""}
              </p>
              <ul className="divide-y divide-border/20 text-xs">
                {metrics.low_stock.length === 0 ? (
                  <li className="py-3 text-muted-foreground text-center">
                    No published physical variants are at or below 3 on-hand units.
                  </li>
                ) : (
                  metrics.low_stock.map((v: any, i: number) => {
                    const stock = v.stock ?? 0;
                    const isCritical = stock <= 1;
                    return (
                      <li key={`${v.sku ?? "variant"}-${i}`} className="flex items-center justify-between gap-3 py-2">
                        <div className="min-w-0 flex items-center gap-2">
                          <span className="font-mono text-[10px] text-muted-foreground">{v.sku ?? `SKU-${i+1}`}</span>
                          <span className="truncate text-foreground">
                            {(v.products as any)?.title ?? v.sku ?? "Variant"}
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
                title={mode === "live" ? `Store activity · ${rangeLabel}` : `Sandbox activity · ${rangeLabel}`}
                tone={mode === "live" ? "emerald" : "amber"}
                funnel={funnel}
                orders={orders}
              />
            </div>

            {(data as any).guest_vs_authed && (
              <div className="mt-6 grid gap-4 md:grid-cols-2">
                <GvaCard
                  label="Guest checkout events"
                  tone="amber"
                  row={(data as any).guest_vs_authed.guest}
                  conv={(data as any).guest_vs_authed.guest_conversion_pct}
                />
                <GvaCard
                  label="Signed-in checkout events"
                  tone="emerald"
                  row={(data as any).guest_vs_authed.authed}
                  conv={(data as any).guest_vs_authed.authed_conversion_pct}
                />
              </div>
            )}

            <div className="mt-8 overflow-hidden rounded-2xl border border-border bg-card">
              <div className="border-b border-border px-5 py-3">
                <h2 className="font-display text-sm font-semibold text-foreground">
                  Per-version event funnel · {mode}
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  Recorded events tagged with mode=<code className="text-muted-foreground">{mode}</code> and
                  version_id.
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
                        <td colSpan={6} className="px-4 py-8 text-center text-xs text-muted-foreground">
                          No tagged {mode} events yet.
                        </td>
                      </tr>
                    )}
                    {filteredRows.map((v: any) => (
                      <tr key={v.id} className="border-t border-border">
                        <td className="px-4 py-2 text-foreground">{v.label ?? v.id.slice(0, 8)}</td>
                        <td className="px-4 py-2 text-right text-muted-foreground/80 tabular-nums font-mono">{v.cart_add}</td>
                        <td className="px-4 py-2 text-right text-muted-foreground/80 tabular-nums font-mono">
                          {v.checkout_start}
                        </td>
                        <td className="px-4 py-2 text-right text-emerald-300 tabular-nums font-mono">{v.payment_success}</td>
                        <td className="px-4 py-2 text-right text-rose-300 tabular-nums font-mono">{v.payment_failure}</td>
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

            {/* R166: Payment Rail Split, WhatsApp & DuitNow Clicks, and UTM Attribution ROI */}
            {metrics && (
              <div className="mt-5 grid gap-4 lg:grid-cols-2" data-testid="store-rail-utm-analytics">
                <div className="rounded-2xl border border-border bg-card p-4">
                  <h2 className="font-display text-sm font-semibold text-foreground">
                    Payment Rails & Manual Clicks
                  </h2>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Settled orders by payment rail plus WhatsApp &amp; DuitNow QR interaction counts.
                  </p>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                    {(["hitpay", "duitnow", "whatsapp"] as const).map((rail) => {
                      const row = (metrics as any).rail_split?.[rail] ?? { orders: 0, revenue_cents: 0 };
                      return (
                        <div key={rail} className="rounded-xl border border-border bg-card/60 p-2.5">
                          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{rail}</p>
                          <p className="mt-1 font-mono text-sm font-bold text-foreground tabular-nums">
                            {fmtMoney(row.revenue_cents)}
                          </p>
                          <p className="text-[10px] text-muted-foreground tabular-nums font-mono">
                            {row.orders} paid
                          </p>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3 text-xs sm:grid-cols-4">
                    <div>
                      <p className="text-[10px] text-muted-foreground">WhatsApp clicks</p>
                      <p className="font-mono font-bold text-foreground tabular-nums">
                        {(metrics as any).manual_rail_clicks?.whatsapp_clicks ?? 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground">QR views</p>
                      <p className="font-mono font-bold text-foreground tabular-nums">
                        {(metrics as any).manual_rail_clicks?.duitnow_qr_views ?? 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground">QR downloads</p>
                      <p className="font-mono font-bold text-foreground tabular-nums">
                        {(metrics as any).manual_rail_clicks?.duitnow_qr_downloads ?? 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground">Proof submits</p>
                      <p className="font-mono font-bold text-emerald-300 tabular-nums">
                        {(metrics as any).manual_rail_clicks?.duitnow_proof_submits ?? 0}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-border bg-card p-4">
                  <h2 className="font-display text-sm font-semibold text-foreground">
                    Campaign &amp; UTM Attribution ROI
                  </h2>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Paid orders attributed via UTM / fbclid / ttclid / gclid persisted on checkout.
                  </p>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="py-1.5 text-left">Source</th>
                          <th className="py-1.5 text-left">Campaign</th>
                          <th className="py-1.5 text-right">Orders</th>
                          <th className="py-1.5 text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(((metrics as any).utm_attribution ?? []) as any[]).length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-4 text-center text-muted-foreground">
                              No attributed paid orders in this range yet.
                            </td>
                          </tr>
                        ) : (
                          (((metrics as any).utm_attribution ?? []) as any[]).map((u, i) => (
                            <tr key={`${u.source}-${u.campaign}-${i}`} className="border-t border-border">
                              <td className="py-1.5 font-mono text-foreground">{u.source}</td>
                              <td className="py-1.5 text-muted-foreground truncate max-w-[140px]">{u.campaign}</td>
                              <td className="py-1.5 text-right font-mono tabular-nums text-foreground">{u.orders}</td>
                              <td className="py-1.5 text-right font-mono tabular-nums text-emerald-300">
                                {fmtMoney(u.revenue_cents)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </StoreAdminSurfaceState>

      <LesAnalyticsSection />
    </div>
  );
}

function LesAnalyticsSection() {
  const fetchLes = useServerFn(getLesAnalytics);
  const [lesRange, setLesRange] = useState<"24h" | "7d" | "30d" | "all">("30d");
  const [lesMode, setLesMode] = useState<"live" | "sandbox">("live");
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["les-analytics", lesRange, lesMode],
    queryFn: () => fetchLes({ data: { range: lesRange, mode: lesMode } }),
    retry: false,
    refetchInterval: 30_000,
  });
  const ranges = (data as any)?.ranges ?? {};
  const active = (data as any)?.active ?? ranges[lesRange] ?? {};
  const funnel = (data as any)?.funnel ?? {};
  const railSplit = active?.rail_split ?? { hitpay: 0, whatsapp: 0, duitnow: 0, other: 0 };
  const topDesigns: Array<{ title: string; units: number; revenue_cents: number }> = active?.top_designs ?? [];
  const fmt = (c: number) => `RM ${(c / 100).toFixed(2)}`;
  return (
    <section className="mt-10 rounded-2xl border border-[#D79C46]/40 bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-foreground">Little Egypt Shop Analytics</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Dedicated telemetry, orders, and product metrics for Little Egypt Shop (store_slug = littleegyptshop). ILWIR numbers above strictly exclude LES.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-background/60 p-0.5 text-xs">
            {(["24h", "7d", "30d", "all"] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setLesRange(r)}
                className={`rounded-md px-2.5 py-1 font-semibold uppercase ${lesRange === r ? "bg-[#D79C46]/25 text-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {r}
              </button>
            ))}
          </div>
          <div className="inline-flex rounded-lg border border-border bg-background/60 p-0.5 text-xs">
            {(["live", "sandbox"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setLesMode(m)}
                className={`rounded-md px-2.5 py-1 font-semibold capitalize ${lesMode === m ? "bg-emerald-500/20 text-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>

      {isLoading && <p className="mt-4 text-sm text-muted-foreground">Loading LES analytics…</p>}
      {error && (
        <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm">
          <p>LES analytics could not be loaded.</p>
          <button type="button" onClick={() => void refetch()} className="mt-3 min-h-11 rounded-lg border border-rose-400/40 px-3 text-xs">
            Try again
          </button>
        </div>
      )}
      {data && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
            <div className="rounded-xl border border-[#D79C46]/30 bg-background/60 p-4">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">GMV ({lesRange})</p>
              <p className="mt-1 font-display text-lg font-bold tabular-nums text-foreground">{fmt(active.revenue_cents ?? 0)}</p>
              <p className="text-xs text-muted-foreground">{active.paid_count ?? 0} paid / {active.order_count ?? 0} orders</p>
            </div>
            <div className="rounded-xl border border-border bg-background/60 p-4">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">AOV</p>
              <p className="mt-1 font-display text-lg font-bold tabular-nums text-foreground">{fmt(active.aov_cents ?? 0)}</p>
              <p className="text-xs text-muted-foreground">Paid average</p>
            </div>
            <div className="rounded-xl border border-border bg-background/60 p-4">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">WhatsApp Orders</p>
              <p className="mt-1 font-display text-lg font-bold tabular-nums text-foreground">{active.whatsapp_count ?? 0}</p>
              <p className="text-xs text-muted-foreground">Direct concierge</p>
            </div>
            <div className="rounded-xl border border-border bg-background/60 p-4">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">Custom-Size</p>
              <p className="mt-1 font-display text-lg font-bold tabular-nums text-foreground">{active.custom_size_count ?? 0}</p>
              <p className="text-xs text-muted-foreground">Bespoke W×H</p>
            </div>
            <div className="rounded-xl border border-border bg-background/60 p-4">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">Rail Split</p>
              <p className="mt-1 text-xs font-medium text-foreground">
                HitPay: {railSplit.hitpay} · WA: {railSplit.whatsapp} · DuitNow: {railSplit.duitnow}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {(data as any).products_published}/{(data as any).products_total} published
              </p>
            </div>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-border bg-background/60 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Storefront Funnel ({lesRange})</h3>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                {[
                  ["Store Views", funnel.store_view ?? 0],
                  ["Product Views", funnel.product_view ?? 0],
                  ["Cart Adds", funnel.cart_add ?? 0],
                  ["Checkout Starts", funnel.checkout_start ?? 0],
                  ["WhatsApp Clicks", funnel.store_whatsapp_click ?? 0],
                  ["Paid Orders", active.paid_count ?? 0],
                ].map(([label, val]) => (
                  <div key={String(label)} className="rounded-lg border border-border/60 p-2.5">
                    <dt className="text-[11px] text-muted-foreground">{label}</dt>
                    <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-foreground">{val}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="rounded-xl border border-border bg-background/60 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Top LES Designs ({lesRange})</h3>
              {topDesigns.length === 0 ? (
                <p className="mt-3 text-xs text-muted-foreground">No LES orders recorded in this window yet.</p>
              ) : (
                <ul className="mt-3 space-y-2 text-sm">
                  {topDesigns.map((d) => (
                    <li key={d.title} className="flex items-center justify-between gap-2 border-b border-border/50 pb-1.5 last:border-0">
                      <span className="truncate font-medium text-foreground">{d.title}</span>
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">
                        {d.units} sold · {fmt(d.revenue_cents)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </section>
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
    <div className={`rounded-3xl border bg-card p-5 ${ring}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className={`font-display text-sm font-bold uppercase tracking-widest ${accent}`}>
          {title}
        </h3>
        <span className="text-[11px] text-muted-foreground font-mono">{funnel.views} store-view events</span>
      </div>

      <div className="mt-4 space-y-2.5">
        <Stage icon={Eye} label="Store-view events" value={funnel.views} max={funnel.views} accent={accent} />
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
      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground" data-testid="checkout-metric-definition">
        Store views and cart adds count recorded events, not unique visitors or sessions.
        Payment success counts server events, not unique customers. Ratios below compare
        event counts and are not customer conversion rates. Orders created are counted only
        after server validation; opening checkout alone is not counted.
      </p>

      <div className="mt-5 grid grid-cols-2 gap-3 border-t border-border pt-4 sm:grid-cols-3">
        <div>
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
            View / pay events
          </span>
          <p className={`font-display text-lg font-bold tabular-nums font-mono ${accent}`}>
            {funnel.views > 0 ? `${funnel.conversion_pct}%` : "N/A"}
          </p>
        </div>
        <div>
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Cart / pay events
          </span>
          <p className="font-display text-lg font-bold text-foreground tabular-nums font-mono">
            {funnel.cart_add > 0
              ? `${Math.round((funnel.payment_success / funnel.cart_add) * 1000) / 10}%`
              : "N/A"}
          </p>
        </div>
        <div>
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Order / pay events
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
  icon: any;
  label: string;
  value: number;
  max: number;
  accent: string;
}) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="inline-flex items-center gap-1.5 text-foreground">
          <Icon className={`h-3.5 w-3.5 ${accent}`} /> {label}
        </span>
        <span className="font-mono text-muted-foreground tabular-nums">
          {value}{" "}
          <span className="text-[10px] text-muted-foreground/60 font-mono">({pct}%)</span>
        </span>
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted/40">
        <div
          className="h-full rounded-full bg-emerald-500 transition-all duration-500"
          style={{ width: `${Math.min(100, Math.max(2, pct))}%` }}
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
    revenue_cents: number;
  };
  conv: number;
}) {
  const accent = tone === "emerald" ? "text-emerald-300" : "text-amber-300";
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center justify-between">
        <h4 className={`font-display text-xs font-bold uppercase tracking-wider ${accent}`}>
          {label}
        </h4>
        <span className="font-mono text-xs text-foreground tabular-nums">{fmtMoney(row.revenue_cents)}</span>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
        <div className="rounded-xl bg-card/60 p-2">
          <p className="text-[10px] uppercase text-muted-foreground">Checkout</p>
          <p className="mt-0.5 font-bold text-foreground tabular-nums font-mono">{row.checkout_start}</p>
        </div>
        <div className="rounded-xl bg-card/60 p-2">
          <p className="text-[10px] uppercase text-emerald-400">Paid</p>
          <p className="mt-0.5 font-bold text-emerald-300 tabular-nums font-mono">{row.payment_success}</p>
        </div>
        <div className="rounded-xl bg-card/60 p-2">
          <p className="text-[10px] uppercase text-rose-400">Failed</p>
          <p className="mt-0.5 font-bold text-rose-300 tabular-nums font-mono">{row.payment_failure}</p>
        </div>
        <div className="rounded-xl bg-card/60 p-2">
          <p className="text-[10px] uppercase text-muted-foreground">Pay / order events</p>
          <p className="mt-0.5 font-bold text-foreground tabular-nums font-mono">{row.checkout_start > 0 ? `${conv}%` : "N/A"}</p>
        </div>
      </div>
    </div>
  );
}
