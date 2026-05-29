import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getAdminAnalytics, getRecentActivity, type AdminActivityItem } from "@/lib/admin.functions";
import { withLoggedAuthFallback } from "@/lib/auth-fallback-log";
import { ActivityTimeline } from "@/components/admin/ActivityTimeline";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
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
  Store,
  UserPlus,
} from "lucide-react";

export const Route = createFileRoute("/admin/")({
  component: AdminDashboardRoute,
});

function AdminDashboardRoute() {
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
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-analytics"],
    queryFn: withLoggedAuthFallback("admin-analytics", () => fn(), null),
  });
  const activityFn = useServerFn(getRecentActivity);
  const { data: activity, isLoading: activityLoading } = useQuery({
    queryKey: ["admin-activity"],
    queryFn: withLoggedAuthFallback<AdminActivityItem[]>(
      "admin-activity",
      () => activityFn(),
      [],
    ),
    refetchInterval: 30_000,
  });


  const cards = data
    ? [
        { label: "Total users", value: fmt(data.total_users), icon: Users, hint: "All-time" },
        { label: "Clubs", value: fmt(data.total_clubs), icon: Building2, hint: "Active" },
        { label: "Sessions", value: fmt(data.sessions_7d), icon: CalendarDays, hint: "Last 7 days" },
        { label: "Tournaments", value: fmt(data.total_tournaments), icon: Trophy, hint: "All-time" },
        { label: "Orders today", value: fmt(data.orders_today), icon: ShoppingBag, hint: "Past 24h" },
        { label: "GMV", value: money(data.gmv_7d_cents), icon: TrendingUp, hint: "Last 7 days" },
        {
          label: "Open reports",
          value: fmt(data.open_reports),
          icon: Flag,
          hint: "Needs review",
          accent: data.open_reports > 0,
        },
        {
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
        <div className="flex flex-wrap gap-2">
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

const KIND_ICON: Record<AdminActivityItem["kind"], any> = {
  order: ShoppingBag,
  payment: CreditCard,
  report: Flag,
  session: CalendarDays,
  user: UserPlus,
  store: Store,
};

const TONE_RING: Record<NonNullable<AdminActivityItem["tone"]>, string> = {
  default: "bg-emerald-500/10 text-emerald-200 ring-emerald-400/20",
  success: "bg-emerald-500/15 text-emerald-200 ring-emerald-400/30",
  warning: "bg-amber-500/10 text-amber-200 ring-amber-400/20",
  danger: "bg-rose-500/10 text-rose-200 ring-rose-400/20",
};

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.max(0, Math.floor(diff / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

function ActivityTimeline({
  items,
  loading,
}: {
  items: AdminActivityItem[];
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="mt-6 space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="h-12 animate-pulse rounded-xl border border-emerald-900/30 bg-emerald-500/[0.02]"
          />
        ))}
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="mt-6 grid h-32 place-items-center rounded-xl border border-dashed border-emerald-900/40 text-xs text-emerald-200/40">
        <div className="flex flex-col items-center gap-2">
          <Activity className="h-4 w-4" />
          No recent activity yet.
        </div>
      </div>
    );
  }
  return (
    <ul className="mt-6 max-h-[28rem] divide-y divide-emerald-900/30 overflow-auto rounded-xl border border-emerald-900/40">
      {items.map((it) => {
        const Icon = KIND_ICON[it.kind] ?? Activity;
        const tone = TONE_RING[it.tone ?? "default"];
        const row = (
          <div className="flex items-center gap-3 px-3 py-2.5 transition hover:bg-emerald-500/[0.04]">
            <div className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ring-1 ${tone}`}>
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-emerald-50">{it.title}</p>
              {it.detail && (
                <p className="truncate text-[11px] text-emerald-200/50">{it.detail}</p>
              )}
            </div>
            <span className="shrink-0 text-[10px] uppercase tracking-widest text-emerald-200/40">
              {timeAgo(it.ts)}
            </span>
            {it.href && <ArrowUpRight className="h-3.5 w-3.5 text-emerald-300/60" />}
          </div>
        );
        return (
          <li key={it.id}>
            {it.href ? (
              <Link to={it.href as any} className="block">
                {row}
              </Link>
            ) : (
              row
            )}
          </li>
        );
      })}
    </ul>
  );
}

