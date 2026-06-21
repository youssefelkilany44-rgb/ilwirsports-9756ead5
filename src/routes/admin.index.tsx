/**
 * Admin Mission Control — Phase 1 hub.
 *
 * Replaces the prior dashboard at /admin (preserved at /admin/legacy).
 * Function-first grid of every admin area, admin-gated by the parent
 * /admin route (see src/routes/admin.tsx beforeLoad → has_role 'admin').
 */
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { listRecentAdminActivity } from "@/lib/admin-audit-list.functions";
import { StaffLensKillSwitchCard } from "@/components/staff/StaffLensKillSwitchCard";
import { ThirdPartyVisibilityCard } from "@/components/admin/ThirdPartyVisibilityCard";
import {
  LayoutDashboard,
  Trophy,
  Swords,
  Building2,
  ShoppingBag,
  CreditCard,
  Receipt,
  Users,
  Megaphone,
  Bell,
  ArrowUpRight,
  Sparkles,
  FlaskConical,
  Copy,
  ScrollText,
  BadgeCheck,
  Gavel,
} from "lucide-react";
import { seedFlexE2EUsers } from "@/lib/admin-e2e-seed.functions";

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
  status: "live" | "soon";
};

const TILES: Tile[] = [
  { to: "/admin/legacy", title: "Dashboard", desc: "KPIs, recent activity, SEO coverage.", icon: LayoutDashboard, status: "live" },
  { to: "/admin/leagues", title: "Leagues", desc: "Create leagues, manage seasons, set entry fees.", icon: Trophy, status: "live" },
  { to: "/admin/tournaments", title: "Tournaments", desc: "Brackets, fixtures, prize pools.", icon: Swords, status: "soon" },
  { to: "/admin/clubs", title: "Clubs", desc: "Verify, suspend, manage club ownership.", icon: Building2, status: "soon" },
  { to: "/admin/orders", title: "Store", desc: "Products, orders, fulfilment.", icon: ShoppingBag, status: "live" },
  { to: "/admin/memberships", title: "Memberships", desc: "Tiers, subscribers, expiries.", icon: CreditCard, status: "live" },
  { to: "/admin/payments", title: "Payments", desc: "HitPay events, refunds, reconciliation.", icon: Receipt, status: "live" },
  { to: "/admin/users", title: "Users", desc: "Roles, suspensions, profile audit.", icon: Users, status: "live" },
  { to: "/admin/organizers", title: "Organizers", desc: "Review applications, approve verified hosts.", icon: BadgeCheck, status: "live" },
  { to: "/admin/competitions-queue", title: "Review queue", desc: "Approve community-organized leagues & tournaments.", icon: Gavel, status: "live" },
  { to: "/admin/announcements", title: "Announcements", desc: "Broadcast updates to the app.", icon: Megaphone, status: "live" },
  { to: "/admin/notifications", title: "Notifications", desc: "Push campaigns and segments.", icon: Bell, status: "live" },
  { to: "/admin/audit", title: "Audit Log", desc: "Every admin mutation with before/after snapshots.", icon: ScrollText, status: "live" },
];

function AdminMissionControl() {
  const live = TILES.filter((t) => t.status === "live");
  const soon = TILES.filter((t) => t.status === "soon");
  return (
    <div className="mx-auto max-w-6xl space-y-8 p-6 pb-24">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-300/60">
          ILWIR Admin
        </p>
        <h1 className="mt-1 font-display text-3xl font-black text-emerald-50">
          Mission Control
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-emerald-100/60">
          Every operator surface in one place. Use the legacy dashboard for KPIs and activity.
        </p>
      </header>

      <RecentActivityFeed />

      <section>
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-200/50">Live surfaces</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {live.map((t) => <HubTile key={t.to} tile={t} />)}
        </div>
      </section>

      {soon.length > 0 && (
        <section>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-200/50">Coming soon</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {soon.map((t) => <HubTile key={t.to} tile={t} />)}
          </div>
        </section>
      )}

      <StaffLensKillSwitchCard />
      <div className="mt-3"><ThirdPartyVisibilityCard /></div>

      <E2ESeedPanel />
    </div>
  );
}

function E2ESeedPanel() {
  const run = useServerFn(seedFlexE2EUsers);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);

  const onClick = async () => {
    setBusy(true);
    try {
      const r = await run();
      setResult(r);
      toast.success("E2E seed complete");
      (r as any)?.warnings?.forEach((w: string) => toast.warning(w));
    } catch (e: any) {
      toast.error(e?.message ?? "Seed failed");
    } finally {
      setBusy(false);
    }
  };

  const json = result ? JSON.stringify(result, null, 2) : "";
  const copy = async () => {
    if (!json) return;
    await navigator.clipboard.writeText(json);
    toast.success("Copied JSON");
  };

  return (
    <section>
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-200/50">
        Developer tools
      </h2>
      <div className="rounded-2xl border border-emerald-500/15 bg-gradient-to-br from-[#04100c] to-[#02080a] p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-emerald-300" />
              <h3 className="font-display text-lg font-bold text-emerald-50">Seed E2E test data</h3>
            </div>
            <p className="mt-1 text-sm text-emerald-100/60">
              Provisions four users (admin-alpha, regular-beta, moderator, plain-user), a
              tennis-singles league with one confirmed match — all idempotent.
            </p>
          </div>
          <button
            onClick={onClick}
            disabled={busy}
            data-testid="seed-flex-e2e-users"
            className="rounded-full bg-emerald-500/20 px-4 py-2 text-sm font-semibold text-emerald-100 ring-1 ring-emerald-400/30 transition-colors hover:bg-emerald-500/30 disabled:opacity-60"
          >
            {busy ? "Seeding…" : "Run seed"}
          </button>
        </div>
        {result && (
          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-200/60">
                Copy into GitHub secrets
              </p>
              <button
                onClick={copy}
                className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-1 text-xs text-emerald-200 ring-1 ring-emerald-400/20"
              >
                <Copy className="h-3 w-3" /> Copy
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg bg-black/40 p-3 text-[11px] leading-relaxed text-emerald-100/80 ring-1 ring-emerald-500/10">
{json}
            </pre>
          </div>
        )}
      </div>
    </section>
  );
}

function HubTile({ tile }: { tile: Tile }) {
  const Body = (
    <>
      <div className="flex items-start justify-between">
        <div className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-500/10 text-emerald-200 ring-1 ring-emerald-400/20">
          <tile.icon className="h-5 w-5" />
        </div>
        {tile.status === "live" ? (
          <ArrowUpRight className="h-4 w-4 text-emerald-300/40" />
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-200 ring-1 ring-amber-400/20">
            <Sparkles className="h-3 w-3" /> Soon
          </span>
        )}
      </div>
      <h3 className="mt-4 font-display text-lg font-bold text-emerald-50">{tile.title}</h3>
      <p className="mt-1 text-sm text-emerald-100/60">{tile.desc}</p>
    </>
  );
  const cls =
    "block rounded-2xl border border-emerald-500/15 bg-gradient-to-br from-[#04100c] to-[#02080a] p-5 transition-colors";
  if (tile.status === "soon") {
    return <div className={`${cls} opacity-70`} data-tile={tile.title}>{Body}</div>;
  }
  return (
    <Link to={tile.to as any} className={`${cls} hover:border-emerald-400/40`} data-tile={tile.title}>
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
    return "bg-emerald-500/10 text-emerald-200 ring-emerald-400/30";
  if (/\.(update|tier_change|price_update|rollback|resolve|homepage_update|collection_update|product_update|extend|unsuspend|unpublish|role_revoke)$/.test(action))
    return "bg-amber-500/10 text-amber-200 ring-amber-400/30";
  if (/\.(delete|archive|suspend|reject|cancel|revoke|product_archive|collection_delete|homepage_delete)$/.test(action))
    return "bg-rose-500/10 text-rose-200 ring-rose-400/30";
  return "bg-emerald-500/10 text-emerald-200 ring-emerald-400/30";
}

function RecentActivityFeed() {
  const fn = useServerFn(listRecentAdminActivity);
  const { data } = useQuery({
    queryKey: ["admin-hub-recent-activity"],
    queryFn: () => fn(),
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
  const rows = data?.rows ?? [];
  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-200/50">Recent admin activity</h2>
        <Link to="/admin/audit" className="text-[11px] text-emerald-300/70 hover:text-emerald-200">View all →</Link>
      </div>
      {rows.length === 0 ? (
        <div className="rounded-2xl border border-emerald-500/15 bg-[#02080a] p-5 text-sm text-emerald-200/50">
          Admin actions will appear here as you make changes.
        </div>
      ) : (
        <ul className="space-y-1.5 rounded-2xl border border-emerald-500/15 bg-[#02080a] p-3">
          {rows.map((r: any) => {
            const actorLabel = r.actor?.display_name ?? r.actor?.username ?? r.actor_email ?? r.actor_id?.slice(0, 8) ?? "—";
            return (
              <li key={r.id}>
                <Link
                  to="/admin/audit"
                  search={{ focus: r.id } as any}
                  className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-emerald-500/[0.04]"
                  data-testid="admin-hub-activity-row"
                >
                  <Avatar url={r.actor?.avatar_url} label={actorLabel} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-emerald-50">{actorLabel}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${actionTone(r.action)}`}>{r.action}</span>
                    </div>
                    <div className="truncate text-[11px] text-emerald-200/50">
                      {r.target_table ?? "—"}{r.target_id ? ` · ${String(r.target_id).slice(0, 12)}` : ""}
                    </div>
                  </div>
                  <span className="shrink-0 text-[11px] text-emerald-200/40">{relativeTime(r.created_at)}</span>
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
    return <img src={url} alt={label} className="h-8 w-8 rounded-full object-cover ring-1 ring-emerald-400/20" />;
  }
  const initial = label.charAt(0).toUpperCase();
  return (
    <div className="grid h-8 w-8 place-items-center rounded-full bg-emerald-500/10 text-xs font-semibold text-emerald-200 ring-1 ring-emerald-400/20">
      {initial}
    </div>
  );
}
