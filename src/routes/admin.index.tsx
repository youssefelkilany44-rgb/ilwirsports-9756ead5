/**
 * Admin Mission Control — the one canonical admin home.
 *
 * Folds in the KPI cards + recent-activity feed that used to live at
 * /admin/legacy. The stub routes /admin/legacy and /admin/control-center
 * have been removed; every surface is reachable via the sidebar nav.
 */
import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  getAdminDashboardKpis,
  getAdminDashboardActivity,
} from "@/lib/admin-dashboard.functions";
import { type AdminHealthTiles, type HealthTileValue } from "@/lib/admin-health-tiles.functions";
import { logAuthFallback } from "@/lib/auth-fallback-log";
import { isAuthLapsed, markAuthLapse } from "@/lib/auth-lapse";
import { isAuthError } from "@/lib/query-client";
import { kpiFromFailure, type KpiResult } from "@/lib/admin-kpi-state";
import { useSignInSearch } from "@/components/auth/SignInToContinue";
import { StaffLensKillSwitchCard } from "@/components/staff/StaffLensKillSwitchCard";
import { ThirdPartyVisibilityCard } from "@/components/admin/ThirdPartyVisibilityCard";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";

import {
  Trophy,
  Building2,
  ShoppingBag,
  CreditCard,
  Receipt,
  Users,
  Megaphone,
  Bell,
  ArrowUpRight,
  ScrollText,
  BadgeCheck,
  Gavel,
  CalendarDays,
  TrendingUp,
  Flag,
  RefreshCw,
} from "lucide-react";

export const Route = createFileRoute("/admin/")({
  head: () => ({
    meta: [
      { title: "Mission Control · ILWIR Admin" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AdminMissionControl,
});

type Tile = {
  to: string;
  title: string;
  desc: string;
  icon: typeof Trophy;
};

const TILES: Tile[] = [
  {
    to: "/admin/leagues",
    title: "Leagues",
    desc: "Create leagues, manage seasons, set entry fees.",
    icon: Trophy,
  },
  {
    to: "/admin/store",
    title: "Store",
    desc: "Products, collections, offers, storefront.",
    icon: ShoppingBag,
  },
  {
    to: "/admin/orders",
    title: "Orders & Dispatch",
    desc: "Order fulfilment, receipts, tracking, refunds.",
    icon: Receipt,
  },
  {
    to: "/admin/memberships",
    title: "Memberships",
    desc: "Tiers, subscribers, expiries.",
    icon: CreditCard,
  },
  {
    to: "/admin/payments",
    title: "Payments",
    desc: "HitPay events, refunds, reconciliation.",
    icon: Receipt,
  },
  {
    to: "/admin/users",
    title: "Users",
    desc: "Roles, suspensions, profile audit.",
    icon: Users,
  },
  {
    to: "/admin/organizers",
    title: "Organizers",
    desc: "Review applications, approve verified hosts.",
    icon: BadgeCheck,
  },
  {
    to: "/admin/competitions-queue",
    title: "Review queue",
    desc: "Approve community-organized leagues & tournaments.",
    icon: Gavel,
  },
  {
    to: "/admin/announcements",
    title: "Announcements",
    desc: "Broadcast updates to the app.",
    icon: Megaphone,
  },
  {
    to: "/admin/notifications/campaigns",
    title: "Notifications",
    desc: "Push campaigns and segments.",
    icon: Bell,
  },
  {
    to: "/admin/audit-log",
    title: "Audit Log",
    desc: "Every admin mutation with before/after snapshots.",
    icon: ScrollText,
  },
];

function fmt(n: number) {
  return new Intl.NumberFormat("en-MY").format(n);
}
function money(c: number) {
  return new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" }).format(c / 100);
}

type DashboardKpisQueryResult = {
  analytics: KpiResult<unknown>;
  healthTiles: AdminHealthTiles | null;
  healthTilesError: boolean;
};

/**
 * One round trip for the 60-second dashboard pair (KPI cards + health
 * tiles). The auth-lapse synthesis the KPI grid depends on (021 T031:
 * never a silent null) lives in this shared queryFn; both observers read
 * their slice with select.
 */
function useDashboardKpisQuery() {
  const fn = useServerFn(getAdminDashboardKpis);
  return {
    queryKey: ["admin-dashboard-kpis"] as const,
    queryFn: async (): Promise<DashboardKpisQueryResult> => {
      if (isAuthLapsed()) {
        logAuthFallback("admin-analytics", "lapsed");
        return {
          analytics: kpiFromFailure(null, { authLapsed: true, online: true }),
          healthTiles: null,
          healthTilesError: true,
        };
      }
      try {
        // The server decides ok or empty and stamps the read (021 T031). The typed result passes through unchanged.
        const b = await fn();
        return { analytics: b.analytics, healthTiles: b.healthTiles, healthTilesError: false };
      } catch (err) {
        const authError = isAuthError(err);
        if (authError) {
          markAuthLapse();
          logAuthFallback("admin-analytics", "auth-error", undefined, err);
        }
        const online = typeof navigator === "undefined" ? true : navigator.onLine;
        return {
          analytics: kpiFromFailure(err, { authLapsed: authError, online }),
          healthTiles: null,
          healthTilesError: true,
        };
      }
    },
  };
}

/** One round trip for the 30-second dashboard pair (user + admin activity). */
function useDashboardActivityQuery() {
  const fn = useServerFn(getAdminDashboardActivity);
  return {
    queryKey: ["admin-dashboard-activity"] as const,
    queryFn: () => fn(),
  };
}

function KpiCards() {
  // A lapsed session here returns the admin to this dashboard after sign-in, not to Home.
  const signInSearch = useSignInSearch();
  // 021 T031 / FR-017: the query never resolves to a silent null. Every outcome is a typed KPI state, and the
  // page renders a distinct state for each, so a failed or lapsed read is never a blank grid or a zero.
  const { data: kpi, isLoading, refetch, isFetching, dataUpdatedAt } = useQuery({
    ...useDashboardKpisQuery(),
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
    select: (r) => r.analytics,
  });

  const data = kpi?.state === "ok" ? (kpi.value as any) : null;
  const statByKey: Record<string, { ms: number; rows: number | null; error: string | null }> = {};
  for (const s of (data as any)?.stats ?? []) statByKey[s.key] = s;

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
    if (failing.length === 0 && toastedRef.current.size) toastedRef.current.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataUpdatedAt]);

  const cards = data
    ? [
        {
          key: "total_users",
          label: "Total users",
          value: fmt(data.total_users),
          icon: Users,
          hint: "All-time",
        },
        {
          key: "total_clubs",
          label: "Clubs",
          value: fmt(data.total_clubs),
          icon: Building2,
          hint: "Active",
        },
        {
          key: "sessions_7d",
          label: "Sessions created",
          value: fmt(data.sessions_7d),
          icon: CalendarDays,
          hint: "Created in last 7 days",
        },
        {
          key: "total_tournaments",
          label: "Tournaments",
          value: fmt(data.total_tournaments),
          icon: Trophy,
          hint: "All-time",
        },
        {
          key: "orders_today",
          label: "Orders today",
          value: fmt(data.orders_today),
          icon: ShoppingBag,
          hint: "Today (MYT)",
        },
        {
          key: "gmv_7d_cents",
          label: "GMV",
          value: money(data.gmv_7d_cents),
          icon: TrendingUp,
          hint: "Last 7 days",
        },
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

  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Platform KPIs
        </h2>
        <button
          onClick={() => refetch()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-medium text-foreground/80 transition hover:border-emerald-400/40 hover:text-foreground"
        >
          <RefreshCw className={`h-3 w-3 ${isFetching ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>
      {isLoading && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-2xl border border-border bg-emerald-500/[0.02]"
            />
          ))}
        </div>
      )}
      {!isLoading && kpi?.state === "auth_lapse" && (
        <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-200">
          Your session has expired, so these figures are hidden.{" "}
          <Link to="/login" search={signInSearch} className="underline underline-offset-4">Sign in again</Link> to see them.
        </p>
      )}
      {!isLoading && kpi?.state === "offline" && (
        <p role="status" className="rounded-xl border border-border bg-black/40 p-4 text-sm text-muted-foreground">
          You are offline. Figures are hidden because they may be out of date. Reconnect to refresh.
        </p>
      )}
      {!isLoading && kpi?.state === "error" && (
        <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 text-sm text-rose-300">
          {kpi.message ?? "Analytics could not be loaded."}{" "}
          <button type="button" onClick={() => refetch()} className="underline underline-offset-4">
            Retry
          </button>
        </p>
      )}
      {!isLoading && kpi?.state === "empty" && (
        <p className="rounded-xl border border-border bg-black/40 p-4 text-sm text-muted-foreground">
          No analytics recorded yet.
        </p>
      )}
      {!isLoading && kpi?.state === "ok" && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((c) => (
            <div
              key={c.label}
              className={`group relative overflow-hidden rounded-2xl border p-5 transition hover:-translate-y-0.5 hover:border-emerald-400/30 ${
                c.accent
                  ? "border-amber-500/30 bg-amber-500/[0.04]"
                  : "border-border bg-gradient-to-br from-black/60 to-emerald-950/10"
              }`}
            >
              <div className="flex items-start justify-between">
                <div
                  className={`grid h-9 w-9 place-items-center rounded-lg ring-1 ${
                    c.accent
                      ? "bg-amber-500/10 text-amber-200 ring-amber-400/20"
                      : "bg-emerald-500/10 text-muted-foreground ring-emerald-400/20"
                  }`}
                >
                  <c.icon className="h-4 w-4" />
                </div>
                <span className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                  {c.hint}
                </span>
              </div>
              <p className="mt-4 text-[11px] uppercase tracking-widest text-muted-foreground">
                {c.label}
              </p>
              <p className="mt-1 font-display text-2xl font-bold text-foreground md:text-3xl">
                {c.value}
              </p>
              {statByKey[c.key]?.error ? (
                <p
                  className="mt-2 truncate text-[10px] text-rose-300"
                  title={statByKey[c.key].error ?? undefined}
                >
                  {statByKey[c.key].error}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function AdminMissionControl() {
  return (
    <div className="mx-auto max-w-6xl space-y-8 p-6 pb-24">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-300/60">
          ILWIR Admin
        </p>
        <h1 className="mt-1 font-display text-3xl font-black text-foreground">Mission Control</h1>
        <p className="mt-2 max-w-2xl text-sm text-foreground/60">
          Every operator surface in one place — KPIs, activity, and every admin tool.
        </p>
      </header>

      <AdminSurfaceGuide routePattern="/admin" />

      <KpiCards />

      <HealthTiles />

      <RecentActivityFeed />
      <RecentUserActivityFeed />

      <section>
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Live surfaces
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {TILES.map((t) => (
            <HubTile key={t.to} tile={t} />
          ))}
        </div>
      </section>

      <StaffLensKillSwitchCard />
      <div className="mt-3">
        <ThirdPartyVisibilityCard />
      </div>
    </div>
  );
}

function HubTile({ tile }: { tile: Tile }) {
  const Body = (
    <>
      <div className="flex items-start justify-between">
        <div className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-500/10 text-muted-foreground ring-1 ring-emerald-400/20">
          <tile.icon className="h-5 w-5" />
        </div>
        <ArrowUpRight className="h-4 w-4 text-emerald-300/40" />
      </div>
      <h3 className="mt-4 font-display text-lg font-bold text-foreground">{tile.title}</h3>
      <p className="mt-1 text-sm text-foreground/60">{tile.desc}</p>
    </>
  );
  const cls =
    "block rounded-2xl border border-emerald-500/15 bg-gradient-to-br from-card to-background p-5 transition-colors";
  return (
    <Link
      to={tile.to as any}
      className={`${cls} hover:border-emerald-400/40`}
      data-tile={tile.title}
    >
      {Body}
    </Link>
  );
}

function relativeTime(iso: string): string {
  const t = new Date(iso).getTime();
  const diff = Math.max(0, Date.now() - t);
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

function actionTone(action: string): string {
  if (/\.(create|grant|broadcast|set_featured|publish|deploy|approve|reset|e2e_seed)$/.test(action))
    return "bg-emerald-500/10 text-muted-foreground ring-emerald-400/30";
  if (
    /\.(update|tier_change|price_update|rollback|resolve|homepage_update|collection_update|product_update|extend|unsuspend|unpublish|role_revoke)$/.test(
      action,
    )
  )
    return "bg-amber-500/10 text-amber-200 ring-amber-400/30";
  if (
    /\.(delete|archive|suspend|reject|cancel|revoke|product_archive|collection_delete|homepage_delete)$/.test(
      action,
    )
  )
    return "bg-rose-500/10 text-rose-200 ring-rose-400/30";
  return "bg-emerald-500/10 text-muted-foreground ring-emerald-400/30";
}

function healthText(v: HealthTileValue | undefined): string {
  if (!v || v.state !== "ready") return "\u2014";
  return `${v.value.toLocaleString()}${v.truncated ? "+" : ""}`;
}

/** What broke for users and who is using the app, last 24 hours. */
function HealthTiles() {
  const { data: slice, isLoading, isError } = useQuery({
    ...useDashboardKpisQuery(),
    staleTime: 30_000,
    refetchInterval: 60_000,
    select: (r) => ({ tiles: r.healthTiles, failed: r.healthTilesError }),
  });
  const data = slice?.tiles ?? undefined;
  const failed = isError || (slice?.failed ?? false);
  const err = data?.clientErrors24h;
  const hasErrors = err?.state === "ready" && err.value > 0;
  const tiles: Array<{ label: string; value: string; hint: string; to: string; urgent?: boolean }> = [
    { label: "Client errors", value: healthText(data?.clientErrors24h), hint: "Last 24 hours", to: "/admin/errors", urgent: hasErrors },
    { label: "Users hit by errors", value: healthText(data?.usersAffected24h), hint: "Signed-in users, last 24 hours", to: "/admin/errors" },
    { label: "Active users", value: healthText(data?.activeUsers24h), hint: "Signed-in, last 24 hours", to: "/admin/analytics" },
  ];
  return (
    <section className="mt-8" data-testid="admin-health-tiles">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        Health, last 24 hours
      </h2>
      {failed && (
        <p role="alert" className="mb-2 text-xs text-amber-200">
          Could not load health numbers. Refresh to retry.
        </p>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {tiles.map((t) => (
          <Link
            key={t.label}
            to={t.to as any}
            className={`rounded-2xl border bg-card p-4 transition hover:border-emerald-400/40 ${t.urgent ? "border-amber-400/40" : "border-emerald-500/15"}`}
          >
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{t.label}</p>
            <p className="mt-1 text-2xl font-bold text-foreground">{isLoading ? "\u2026" : t.value}</p>
            <p className="text-[11px] text-muted-foreground">{t.hint}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}

/**
 * What USERS are doing, from analytics_events. The hub previously showed only
 * what admins did, which tells you nothing about the app being used.
 */
function RecentUserActivityFeed() {
  const { data, isLoading, isError } = useQuery({
    ...useDashboardActivityQuery(),
    staleTime: 15_000,
    refetchInterval: 30_000,
    select: (b) => b.recentUserActivity,
  });
  const rows = data?.rows ?? [];

  return (
    <section className="mt-8">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Recent user activity
        </h2>
        <Link
          to="/admin/users"
          search={(prev: any) => ({ ...prev, tab: "directory" }) as any}
          className="text-[11px] text-emerald-300/70 hover:text-muted-foreground"
        >
          All users →
        </Link>
      </div>
      {isLoading ? (
        <div className="h-24 animate-pulse rounded-2xl border border-emerald-500/15 bg-card" />
      ) : isError ? (
        <div className="rounded-2xl border border-amber-500/25 bg-card p-5 text-sm text-amber-200/70">
          Couldn&apos;t load user activity.
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-emerald-500/15 bg-card p-5 text-sm text-muted-foreground">
          No user events recorded yet — this fills as people use the app.
        </div>
      ) : (
        <ul className="space-y-1.5 rounded-2xl border border-emerald-500/15 bg-card p-3">
          {rows.map((r) => {
            const who = r.displayName ?? (r.username ? `@${r.username}` : null) ?? "Guest";
            return (
              <li
                key={r.id}
                className="flex items-center gap-3 rounded-lg px-2 py-2"
                data-testid="admin-hub-user-activity-row"
              >
                <Avatar url={r.avatarUrl ?? undefined} label={who} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium text-foreground">{who}</span>
                    <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground ring-1 ring-emerald-500/25">
                      {r.name}
                    </span>
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground">
                    {[r.path, r.detail].filter(Boolean).join(" · ") || "—"}
                  </div>
                </div>
                <time
                  dateTime={r.at}
                  className="shrink-0 text-[10px] tabular-nums text-muted-foreground"
                >
                  {new Date(r.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </time>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function RecentActivityFeed() {
  const { data } = useQuery({
    ...useDashboardActivityQuery(),
    staleTime: 15_000,
    refetchInterval: 30_000,
    select: (b) => b.recentAdminActivity,
  });
  const rows = data?.rows ?? [];
  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Recent admin activity
        </h2>
        <Link
          to="/admin/audit-log"
          className="text-[11px] text-emerald-300/70 hover:text-muted-foreground"
        >
          View all →
        </Link>
      </div>
      {rows.length === 0 ? (
        <div className="rounded-2xl border border-emerald-500/15 bg-card p-5 text-sm text-muted-foreground">
          Admin actions will appear here as you make changes.
        </div>
      ) : (
        <ul className="space-y-1.5 rounded-2xl border border-emerald-500/15 bg-card p-3">
          {rows.map((r: any) => {
            const actorLabel =
              r.actor?.display_name ??
              r.actor?.username ??
              r.actor_email ??
              r.actor_id?.slice(0, 8) ??
              "—";
            return (
              <li key={r.id}>
                <Link
                  to="/admin/audit-log"
                  search={{ focus: r.id } as any}
                  className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-emerald-500/[0.04]"
                  data-testid="admin-hub-activity-row"
                >
                  <Avatar url={r.actor?.avatar_url} label={actorLabel} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-foreground">
                        {actorLabel}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${actionTone(r.action)}`}
                      >
                        {r.action}
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {r.target_table ?? "—"}
                      {r.target_id ? ` · ${String(r.target_id).slice(0, 12)}` : ""}
                    </div>
                  </div>
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {relativeTime(r.created_at)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Avatar({ url, label }: { url?: string | null; label: string }) {
  if (url) {
    return (
      <img
        src={url}
        alt={label}
        className="h-8 w-8 rounded-full object-cover ring-1 ring-emerald-400/20"
      />
    );
  }
  const initial = label.charAt(0).toUpperCase();
  return (
    <div className="grid h-8 w-8 place-items-center rounded-full bg-emerald-500/10 text-xs font-semibold text-muted-foreground ring-1 ring-emerald-400/20">
      {initial}
    </div>
  );
}
