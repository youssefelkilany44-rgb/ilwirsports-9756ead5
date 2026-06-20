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
              Idempotent fixture for the flex-feed-reactions cross-account spec. Provisions two
              confirmed users, a tennis-singles league, season, division, and one confirmed match.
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
