import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { getAdminAnalytics, getRecentActivity, type AdminActivityItem } from "@/lib/admin.functions";
import { withLoggedAuthFallback } from "@/lib/auth-fallback-log";
import { ActivityTimeline } from "@/components/admin/ActivityTimeline";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import { SeoNavCoverageWarning } from "@/components/admin/SeoNavCoverageWarning";
import { TabGuide } from "@/components/admin/TabGuide";

/** Mirrors the SEO entries currently registered in src/routes/admin.tsx sidebar. */
const SIDEBAR_SEO_ROUTES = [
  "/admin/articles",
  "/admin/article-clusters",
  "/admin/entity-backfill",
  "/admin/seo-insights",
  "/admin/seo-findings",
  "/admin/seo-audit",
  "/admin/seo-scan",
  "/admin/seo-hub-qa",
  "/admin/seo-dispatch",
];
import {
  Users,
  Building2,
  CalendarDays,
  Trophy,
  ShoppingBag,
  TrendingUp,
  Flag,
  CreditCard,
  ArrowUpRight,
  Plus,
  Megaphone,
  Receipt,
  Activity,
  RefreshCw,
} from "lucide-react";

export const Route = createFileRoute("/admin/legacy")({
  component: AdminLegacyDashboardRoute,
});

function AdminLegacyDashboardRoute() {
  return (
    <ReportingErrorBoundary
      source="admin-dashboard"
      fallback={({ error, reset }) => (
        <div className="p-6">
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-6 text-rose-100">
            <h2 className="font-display text-lg font-bold">Dashboard hit an error</h2>
            <p className="mt-2 text-sm text-rose-200/80">
              {error?.message || "Something unexpected happened while rendering the admin dashboard."}
            </p>
            <button
              onClick={reset}
              className="mt-4 rounded-md border border-rose-400/40 px-3 py-1.5 text-xs text-rose-50 hover:bg-rose-500/10"
            >
              Retry
            </button>
          </div>
        </div>
      )}
    >
      <AdminDashboard />
    </ReportingErrorBoundary>
  );
}

function fmt(n: number) {
  return new Intl.NumberFormat("en-MY").format(n);
}
function money(c: number) {
  return new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" }).format(c / 100);
}

function AdminDashboard() {
  const fn = useServerFn(getAdminAnalytics);
  const { data, isLoading, error, refetch, isFetching, dataUpdatedAt } = useQuery({
    queryKey: ["admin-analytics"],
    queryFn: withLoggedAuthFallback("admin-analytics", () => fn(), null),
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });
  const activityFn = useServerFn(getRecentActivity);
  const { data: activity, isLoading: activityLoading, refetch: refetchActivity } = useQuery({
    queryKey: ["admin-activity"],
    queryFn: withLoggedAuthFallback<AdminActivityItem[]>(
      "admin-activity",
      () => activityFn(),
      [],
    ),
    refetchInterval: 30_000,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });


  const statByKey: Record<string, { ms: number; rows: number | null; error: string | null }> = {};
  for (const s of (data as any)?.stats ?? []) statByKey[s.key] = s;

  // Surface per-card failures as a dismissible toast (once per error signature),
  // with a Retry action that re-runs the analytics query.
  const toastedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const failing = Object.values(statByKey).filter((s) => s?.error);
    for (const s of failing) {
      const sig = `${(s as any).key ?? s.error}:${s.error}`;
      if (toastedRef.current.has(sig)) continue;
      toastedRef.current.add(sig);
      toast.error(`Analytics query failed: ${s.error}`, {
        description: `${s.ms}ms · ${s.rows ?? "?"} rows`,
        action: { label: "Retry", onClick: () => refetch() },
      });
    }
    // Clear memo when all errors resolve so future failures retoast.
    if (failing.length === 0 && toastedRef.current.size) toastedRef.current.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataUpdatedAt]);

  const cards = data
    ? [
        { key: "total_users", label: "Total users", value: fmt(data.total_users), icon: Users, hint: "All-time" },
        { key: "total_clubs", label: "Clubs", value: fmt(data.total_clubs), icon: Building2, hint: "Active" },
        { key: "sessions_7d", label: "Sessions", value: fmt(data.sessions_7d), icon: CalendarDays, hint: "Last 7 days" },
        { key: "total_tournaments", label: "Tournaments", value: fmt(data.total_tournaments), icon: Trophy, hint: "All-time" },
        { key: "orders_today", label: "Orders today", value: fmt(data.orders_today), icon: ShoppingBag, hint: "Past 24h" },
        { key: "gmv_7d_cents", label: "GMV", value: money(data.gmv_7d_cents), icon: TrendingUp, hint: "Last 7 days" },
        {
          key: "open_reports",
          label: "Open reports",
          value: fmt(data.open_reports),
          icon: Flag,
          hint: "Needs review",
          accent: data.open_reports > 0,
        },
        {
          key: "pending_payments",
          label: "Pending payments",
          value: fmt(data.pending_payments),
          icon: CreditCard,
          hint: "Awaiting approval",
          accent: data.pending_payments > 0,
        },
      ]
    : [];

  const quickActions = [
    { to: "/admin/store", label: "New product", icon: Plus },
    { to: "/admin/announcements", label: "Announcement", icon: Megaphone },
    { to: "/admin/payments", label: "Review payments", icon: Receipt },
    { to: "/admin/reports", label: "Open reports", icon: Flag },
  ];

  return (
    <div className="p-5 md:p-8 lg:p-10">
      <TabGuide tab="dashboard" />

      {/* Page header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-300/60">
            Operations
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-emerald-50 md:text-3xl">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-emerald-200/50">
            A calm overview of the ILWIR platform.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] uppercase tracking-widest text-emerald-200/40">
            {dataUpdatedAt ? `Updated ${new Date(dataUpdatedAt).toLocaleTimeString()}` : "—"}
          </span>
          <button
            onClick={() => {
              refetch();
              refetchActivity();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/40 bg-black/40 px-3 py-2 text-xs font-medium text-emerald-100/80 transition hover:border-emerald-400/40 hover:bg-emerald-500/10 hover:text-emerald-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} /> Refresh
          </button>
          {quickActions.map((q) => (
            <Link
              key={q.to}
              to={q.to as any}
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-900/40 bg-black/40 px-3 py-2 text-xs font-medium text-emerald-100/80 transition hover:-translate-y-0.5 hover:border-emerald-400/40 hover:bg-emerald-500/10 hover:text-emerald-50"
            >
              <q.icon className="h-3.5 w-3.5" />
              {q.label}
            </Link>
          ))}
        </div>
      </div>

      <SeoNavCoverageWarning sidebarRoutes={SIDEBAR_SEO_ROUTES} />

      {/* States */}
      {isLoading && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-2xl border border-emerald-900/30 bg-emerald-500/[0.02]"
            />
          ))}
        </div>
      )}
      {error && (
        <p className="mt-10 rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 text-sm text-rose-300">
          {(error as any).message}
        </p>
      )}

      {/* Metric cards */}
      {!isLoading && !error && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((c) => (
            <div
              key={c.label}
              className={`group relative overflow-hidden rounded-2xl border p-5 transition hover:-translate-y-0.5 hover:border-emerald-400/30 ${
                c.accent
                  ? "border-amber-500/30 bg-amber-500/[0.04]"
                  : "border-emerald-900/40 bg-gradient-to-br from-black/60 to-emerald-950/10"
              }`}
            >
              <div className="flex items-start justify-between">
                <div
                  className={`grid h-9 w-9 place-items-center rounded-lg ring-1 ${
                    c.accent
                      ? "bg-amber-500/10 text-amber-200 ring-amber-400/20"
                      : "bg-emerald-500/10 text-emerald-200 ring-emerald-400/20"
                  }`}
                >
                  <c.icon className="h-4 w-4" />
                </div>
                <span className="text-[10px] uppercase tracking-[0.18em] text-emerald-200/40">
                  {c.hint}
                </span>
              </div>
              <p className="mt-4 text-[11px] uppercase tracking-widest text-emerald-200/50">
                {c.label}
              </p>
              <p className="mt-1 font-display text-2xl font-bold text-emerald-50 md:text-3xl">
                {c.value}
              </p>
              {statByKey[c.key]?.error ? (
                <div className="mt-2 rounded-md border border-rose-500/30 bg-rose-500/5 p-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-rose-300">
                    Query failed
                  </p>
                  <p
                    className="mt-1 line-clamp-2 text-[10px] text-rose-200/80"
                    title={statByKey[c.key].error ?? undefined}
                  >
                    {statByKey[c.key].error}
                  </p>
                  <p className="mt-1 text-[10px] text-rose-200/50">
                    {statByKey[c.key].ms}ms · {statByKey[c.key].rows ?? "?"} rows
                  </p>
                  <button
                    onClick={() => refetch()}
                    className="mt-2 inline-flex items-center gap-1 rounded border border-rose-400/40 px-2 py-0.5 text-[10px] text-rose-100 transition hover:bg-rose-500/10"
                  >
                    <RefreshCw className={`h-2.5 w-2.5 ${isFetching ? "animate-spin" : ""}`} /> Retry
                  </button>
                </div>
              ) : statByKey[c.key] ? (
                <p className="mt-2 text-[10px] tracking-wide text-emerald-200/40">
                  {statByKey[c.key].ms}ms · {statByKey[c.key].rows ?? "?"} rows
                </p>
              ) : null}
              <div className="pointer-events-none absolute -bottom-12 -right-12 h-32 w-32 rounded-full bg-emerald-500/[0.04] blur-2xl transition group-hover:bg-emerald-400/10" />
            </div>
          ))}
        </div>
      )}

      {/* Secondary panels */}
      <div className="mt-8 grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-emerald-900/40 bg-black/40 p-6 lg:col-span-2">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-300/60">
                Activity
              </p>
              <h2 className="mt-1 font-display text-lg font-bold text-emerald-50">
                Recent platform pulse
              </h2>
            </div>
            <Link
              to={"/admin/analytics" as any}
              className="inline-flex items-center gap-1 text-xs text-emerald-300 hover:text-emerald-200"
            >
              View analytics <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
          <ReportingErrorBoundary
            source="admin-activity-timeline"
            fallback={({ reset }) => (
              <div className="mt-6 grid h-32 place-items-center rounded-xl border border-dashed border-rose-500/40 text-xs text-rose-200/70">
                <div className="flex flex-col items-center gap-2">
                  <Activity className="h-4 w-4" />
                  Activity timeline failed to load.
                  <button
                    onClick={reset}
                    className="rounded-md border border-rose-400/40 px-2 py-1 text-[11px] text-rose-100 hover:bg-rose-500/10"
                  >
                    Retry
                  </button>
                </div>
              </div>
            )}
          >
            <ActivityTimeline
              items={Array.isArray(activity) ? activity : []}
              loading={activityLoading}
            />
          </ReportingErrorBoundary>


        </div>

        <div className="rounded-2xl border border-emerald-900/40 bg-black/40 p-6">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-300/60">
            Shortcuts
          </p>
          <h2 className="mt-1 font-display text-lg font-bold text-emerald-50">Jump in</h2>
          <div className="mt-4 flex flex-col gap-2">
            {[
              { to: "/admin/users", label: "Manage users" },
              { to: "/admin/sponsors", label: "Sponsors" },
              { to: "/admin/orders", label: "Orders queue" },
              { to: "/admin/roles", label: "Staff roles" },
            ].map((s) => (
              <Link
                key={s.to}
                to={s.to as any}
                className="flex items-center justify-between rounded-lg border border-emerald-900/30 bg-emerald-500/[0.02] px-3 py-2 text-sm text-emerald-100/80 transition hover:border-emerald-400/30 hover:bg-emerald-500/10 hover:text-emerald-50"
              >
                {s.label}
                <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}


