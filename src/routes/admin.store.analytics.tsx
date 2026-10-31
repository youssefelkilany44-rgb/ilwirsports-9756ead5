import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { getStoreAnalytics } from "@/lib/store-admin.functions";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import {
  LineChart,
  TrendingUp,
  ShoppingCart,
  CreditCard,
  Eye,
  X,
  CheckCircle2,
  Download,
  Loader2,
  AlertTriangle,
} from "lucide-react";

const searchSchema = z.object({
  days: z
    .union([z.literal(7), z.literal(30), z.literal(90)])
    .catch(30)
    .default(30),
  mode: z.enum(["live", "preview"]).catch("live").default("live"),
  version_id: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/admin/store/analytics")({
  component: AnalyticsPage,
  validateSearch: searchSchema,
});

const fmtMoney = (cents: number) => `RM ${(cents / 100).toFixed(2)}`;

type Mode = "live" | "preview";

function AnalyticsPage() {
  const fetchAnalytics = useServerFn(getStoreAnalytics);
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/admin/store/analytics" });
  const days = search.days;
  const mode = search.mode as Mode;
  const versionId = search.version_id ?? "";
  const [exporting, setExporting] = useState(false);

  const setDays = (d: 7 | 30 | 90) => navigate({ search: (prev: any) => ({ ...prev, days: d }) });
  const setMode = (m: Mode) => navigate({ search: (prev: any) => ({ ...prev, mode: m }) });
  const setVersionId = (id: string) =>
    navigate({ search: (prev: any) => ({ ...prev, version_id: id || undefined }) });

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["store-analytics", days],
    queryFn: () => fetchAnalytics({ data: { days } }),
    refetchInterval: 30_000,
    retry: false,
  });

  const errMsg = (error as any)?.message ?? "";
  const unauthorized = /not authorized|unauth/i.test(errMsg);

  const funnel = data?.funnel?.[mode];
  const orders = data?.orders?.[mode];
  const versionRows: any[] = (data?.version_funnel ?? []).map((v: any) => {
    const m = v[mode] ?? {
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
    if (!data) return;
    setExporting(true);
    try {
      const header = [
        "version_id",
        "version_label",
        "mode",
        "days",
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
        String(days),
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
        String(days),
        funnel?.cart_add ?? 0,
        funnel?.checkout_start ?? 0,
        funnel?.payment_success ?? 0,
        funnel?.payment_failure ?? 0,
        funnel?.conversion_pct ?? 0,
        orders?.revenue_cents ?? 0,
      ]);
      const csv = [header, ...rows]
        .map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(","))
        .join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const stamp = new Date().toISOString().slice(0, 10);
      const vTag = versionId ? `-v${versionId.slice(0, 8)}` : "";
      a.href = url;
      a.download = `ilwir-store-funnel-${mode}-${days}d${vTag}-${stamp}.csv`;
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
    <div className="p-6 md:p-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <LineChart className="h-6 w-6 text-emerald-300" />
          <div>
            <h1 className="font-display text-2xl font-bold text-foreground">Store analytics</h1>
            <p className="text-xs text-muted-foreground">
              Live vs preview funnel · cart, checkout, payment outcomes per version
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-full border border-border bg-card p-1">
            {(["live", "preview"] as Mode[]).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`rounded-full px-3 py-1 text-xs capitalize ${
                  mode === m
                    ? m === "live"
                      ? "bg-emerald-500 text-emerald-950"
                      : "bg-amber-500 text-amber-950"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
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
          <div className="flex items-center gap-1 rounded-full border border-border bg-card p-1">
            {([7, 30, 90] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={`rounded-full px-3 py-1 text-xs ${
                  days === d
                    ? "bg-emerald-500 text-emerald-950"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
          <button
            onClick={exportCsv}
            disabled={!data || exporting}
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

      {data?.metrics && (
        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-border bg-card p-4">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">AOV</p>
            <p className="mt-1 font-display text-2xl font-bold text-foreground">
              {fmtMoney(data.metrics.aov_cents)}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Units / order</p>
            <p className="mt-1 font-display text-2xl font-bold text-foreground">
              {data.metrics.units_per_transaction}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Paid revenue orders</p>
            <p className="mt-1 font-display text-2xl font-bold text-foreground">
              {data.metrics.paid_revenue_orders}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Units sold</p>
            <p className="mt-1 font-display text-2xl font-bold text-foreground">
              {data.metrics.units_sold}
            </p>
          </div>
        </div>
      )}

      {data?.metrics && (
        <div className="mb-5 grid gap-3 lg:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-4">
            <h2 className="font-display text-sm font-semibold text-foreground">Top products</h2>
            <ul className="mt-2 space-y-2 text-xs">
              {data.metrics.top_products.length === 0 ? (
                <li className="text-muted-foreground">No paid items in this range.</li>
              ) : (
                data.metrics.top_products.map((p: any) => (
                  <li key={p.title} className="flex items-center justify-between gap-3">
                    <span className="truncate text-foreground">{p.title}</span>
                    <span className="shrink-0 text-muted-foreground">{p.units} · {fmtMoney(p.revenue_cents)}</span>
                  </li>
                ))
              )}
            </ul>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4">
            <h2 className="font-display text-sm font-semibold text-foreground">Low stock</h2>
            <ul className="mt-2 space-y-2 text-xs">
              {data.metrics.low_stock.length === 0 ? (
                <li className="text-muted-foreground">No variant at or below 5 units.</li>
              ) : (
                data.metrics.low_stock.map((v: any, i: number) => (
                  <li key={`${v.sku ?? "variant"}-${i}`} className="flex items-center justify-between gap-3">
                    <span className="truncate text-foreground">
                      {(v.products as any)?.title ?? v.sku ?? "Variant"}
                    </span>
                    <span className="shrink-0 text-amber-300">{v.stock ?? 0} left</span>
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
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
        emptyMessage="No customer orders or checkout activity recorded for this period yet. As customers browse products and complete orders, conversion metrics and revenue will appear here."
        onRetry={() => refetch()}
      >
        {data && funnel && orders && (
          <>
            <div className="grid gap-4 md:grid-cols-1">
              <FunnelCard
                title={mode === "live" ? "Live" : "Preview · sandbox"}
                tone={mode === "live" ? "emerald" : "amber"}
                funnel={funnel}
                orders={orders}
              />
            </div>

            {(data as any).guest_vs_authed && (
              <div className="mt-6 grid gap-4 md:grid-cols-2">
                <GvaCard
                  label="Guest checkouts"
                  tone="amber"
                  row={(data as any).guest_vs_authed.guest}
                  conv={(data as any).guest_vs_authed.guest_conversion_pct}
                />
                <GvaCard
                  label="Authed checkouts"
                  tone="emerald"
                  row={(data as any).guest_vs_authed.authed}
                  conv={(data as any).guest_vs_authed.authed_conversion_pct}
                />
              </div>
            )}

            <div className="mt-8 overflow-hidden rounded-2xl border border-border bg-card">
              <div className="border-b border-border px-5 py-3">
                <h2 className="font-display text-sm font-semibold text-foreground">
                  Per-version funnel · {mode}
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  store_events tagged with mode=<code className="text-muted-foreground">{mode}</code> and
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
                      <th className="px-4 py-2 text-right">Conv %</th>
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
                        <td className="px-4 py-2 text-right text-muted-foreground/80">{v.cart_add}</td>
                        <td className="px-4 py-2 text-right text-muted-foreground/80">
                          {v.checkout_start}
                        </td>
                        <td className="px-4 py-2 text-right text-emerald-300">{v.payment_success}</td>
                        <td className="px-4 py-2 text-right text-rose-300">{v.payment_failure}</td>
                        <td className="px-4 py-2 text-right font-mono text-foreground">
                          {v.conversion_pct}%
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
      <div className="flex items-center justify-between">
        <h3 className={`font-display text-sm font-bold uppercase tracking-widest ${accent}`}>
          {title}
        </h3>
        <span className="text-[11px] text-muted-foreground">last {funnel.views} views</span>
      </div>

      <div className="mt-4 space-y-2.5">
        <Stage icon={Eye} label="Views" value={funnel.views} max={funnel.views} accent={accent} />
        <Stage
          icon={ShoppingCart}
          label="Cart adds"
          value={funnel.cart_add}
          max={funnel.views}
          accent={accent}
        />
        <Stage
          icon={CreditCard}
          label="Checkout starts"
          value={funnel.checkout_start}
          max={funnel.views}
          accent={accent}
        />
        <Stage
          icon={CheckCircle2}
          label="Paid"
          value={funnel.payment_success}
          max={funnel.views}
          accent={accent}
        />
        <Stage
          icon={X}
          label="Failed"
          value={funnel.payment_failure}
          max={funnel.views}
          accent="text-rose-300"
        />
      </div>

      <div className="mt-5 grid grid-cols-3 gap-3 border-t border-border pt-4 text-center">
        <Metric label="Conversion" value={`${funnel.conversion_pct}%`} icon={TrendingUp} />
        <Metric
          label="Checkout→Paid"
          value={`${funnel.checkout_completion_pct}%`}
          icon={CheckCircle2}
        />
        <Metric
          label={tone === "emerald" ? "Revenue" : "Sandbox vol"}
          value={fmtMoney(orders.revenue_cents ?? 0)}
          icon={CreditCard}
        />
      </div>

      {(funnel.payment_success ?? 0) === 0 && (orders.revenue_cents ?? 0) === 0 && (
        <p
          data-testid="funnel-no-orders"
          className="mt-3 rounded-lg border border-border/50 bg-background/50 py-1.5 text-center text-xs text-muted-foreground"
        >
          There are no orders yet.
        </p>
      )}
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
      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Icon className={`h-3.5 w-3.5 ${accent}`} /> {label}
        </span>
        <span className="font-mono text-foreground">{value}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-emerald-950/60">
        <div className={`h-full ${accent.replace("text-", "bg-")}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Metric({ label, value, icon: Icon }: { label: string; value: string; icon: any }) {
  return (
    <div>
      <Icon className="mx-auto h-3.5 w-3.5 text-emerald-300/70" />
      <div className="mt-1 font-display text-sm text-foreground">{value}</div>
      <div className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</div>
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
  row: any;
  conv: number;
}) {
  const accent = tone === "emerald" ? "text-emerald-300" : "text-amber-300";
  const ring = tone === "emerald" ? "border-emerald-400/30" : "border-amber-400/30";
  return (
    <div className={`rounded-2xl border bg-card p-4 ${ring}`}>
      <h3 className={`font-display text-xs uppercase tracking-widest ${accent}`}>{label}</h3>
      <div className="mt-3 grid grid-cols-4 gap-2 text-center">
        <div>
          <div className="font-mono text-sm text-foreground">{row.checkout_start}</div>
          <div className="text-[10px] text-muted-foreground">Start</div>
        </div>
        <div>
          <div className="font-mono text-sm text-emerald-300">{row.payment_success}</div>
          <div className="text-[10px] text-muted-foreground">Paid</div>
        </div>
        <div>
          <div className="font-mono text-sm text-rose-300">{row.payment_failure}</div>
          <div className="text-[10px] text-muted-foreground">Failed</div>
        </div>
        <div>
          <div className="font-mono text-sm text-foreground">{conv}%</div>
          <div className="text-[10px] text-muted-foreground">Conv</div>
        </div>
      </div>
      <div className="mt-3 border-t border-border pt-2 text-center text-xs text-muted-foreground">
        Revenue{" "}
        <span className="font-mono text-foreground">{fmtMoney(row.revenue_cents ?? 0)}</span>
      </div>
    </div>
  );
}
