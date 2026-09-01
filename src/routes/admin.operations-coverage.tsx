/**
 * Admin Operations Coverage — SLICE A internal diagnostics surface.
 *
 * This is NOT a business dashboard. It is a truth check for the
 * ADMIN_OPERATIONS_REGISTRY: every reachable /admin route must be
 * registered, every sidebar/quick-action link must resolve, and unverified
 * fields must be visible amber/red — not hidden.
 */
import { createFileRoute, useRouter, Link } from "@tanstack/react-router";
import { requireAdminSession } from "@/lib/admin-guard";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { useMemo } from "react";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import {
  ADMIN_OPERATIONS_REGISTRY,
  ADMIN_SIDEBAR_PATHS,
  ADMIN_QUICK_ACTION_PATHS,
  buildCoverageReport,
  resolveAdminRoute,
} from "@/lib/admin-operations-registry";

export const Route = createFileRoute("/admin/operations-coverage")({
  beforeLoad: ({ location }) => requireAdminSession("admin.operations-coverage", location.pathname),
  head: () => ({
    meta: [
      { title: "Admin Operations Coverage · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: OperationsCoveragePage,
});

function OperationsCoveragePage() {
  const router = useRouter();
  const reachable = useMemo(() => {
    const flat =
      (router as unknown as { flatRoutes?: Array<{ fullPath?: string; id?: string }> })
        .flatRoutes ?? [];
    const paths = flat
      .map((r) => r.fullPath ?? r.id ?? "")
      .filter((p) => typeof p === "string" && p.startsWith("/admin"))
      .map((p) => p.replace(/\/$/, "") || "/admin");
    return Array.from(new Set(paths));
  }, [router]);

  const report = useMemo(() => buildCoverageReport(reachable), [reachable]);

  const unregisteredReachable = reachable.filter((p) => !resolveAdminRoute(p));

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 text-pearl">
      <header className="mb-6">
        <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber-400">
          Admin · Diagnostics · Not a business dashboard
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold">Admin Operations Coverage</h1>
        <p className="mt-1 text-sm text-mist">
          Truth check for the canonical admin registry. Amber/red = gap. No fake green.
        </p>
      </header>

      <AdminSurfaceGuide routePattern="/admin/operations-coverage" />

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Reachable /admin routes" value={reachable.length} />
        <Stat label="Registry entries" value={report.registryCount} />
        <Stat
          label="Reachable but unregistered"
          value={unregisteredReachable.length}
          tone={unregisteredReachable.length > 0 ? "amber" : "ok"}
        />
        <Stat
          label="Sidebar links w/o registry"
          value={report.sidebarWithoutRegistry.length}
          tone={report.sidebarWithoutRegistry.length > 0 ? "amber" : "ok"}
        />
      </section>

      <Gap title="Reachable routes not in registry" items={unregisteredReachable} />
      <Gap title="Sidebar links with no registry match" items={report.sidebarWithoutRegistry} />
      <Gap title="Sidebar links whose route is unreachable" items={report.sidebarUnresolvedRoute} />
      <Gap
        title="Quick actions with no reachable route"
        items={report.quickActionUnresolvedRoute}
      />
      <Gap
        title="Quick actions pointing at a redirect entry"
        items={report.quickActionRedirectDuplicated}
      />
      <Gap title="Duplicate canonical route mappings" items={report.duplicateCanonical} />
      <Gap
        title="Contextual children with no valid parent"
        items={report.contextualChildrenWithoutParent}
      />
      <Gap
        title="Redirect entries with no canonical destination"
        items={report.redirectsWithoutCanonical}
      />
      <Gap
        title="Registry entries with unverified source"
        items={report.unverifiedSource}
        tone="info"
      />
      <Gap
        title="Registry entries with unverified action trace"
        items={report.unverifiedActionTrace}
        tone="info"
      />
      <Gap
        title="Registry entries with guide status not_started"
        items={report.guideNotStarted}
        tone="info"
      />

      <section className="mt-8">
        <h2 className="font-display text-lg font-bold">By classification</h2>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {Object.entries(report.byClassification).map(([k, ids]) => (
            <div key={k} className="rounded-lg border border-border/60 bg-card/30 p-3 text-xs">
              <div className="font-mono uppercase tracking-widest text-mist">{k}</div>
              <div className="mt-1 text-pearl">{ids.length} entries</div>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="font-display text-lg font-bold">By guide-rollout batch</h2>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {Object.entries(report.byBatch)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, ids]) => (
              <div key={k} className="rounded-lg border border-border/60 bg-card/30 p-3 text-xs">
                <div className="font-mono uppercase tracking-widest text-mist">Batch {k}</div>
                <div className="mt-1 text-pearl">{ids.length} entries</div>
              </div>
            ))}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="font-display text-lg font-bold">Full registry</h2>
        <div className="mt-2 overflow-x-auto rounded-lg border border-border/60">
          <table className="w-full text-left text-[11px]">
            <thead className="bg-card/40 font-mono uppercase tracking-widest text-mist">
              <tr>
                <th className="px-2 py-1.5">Route</th>
                <th className="px-2 py-1.5">Title</th>
                <th className="px-2 py-1.5">Class</th>
                <th className="px-2 py-1.5">Source</th>
                <th className="px-2 py-1.5">Action trace</th>
                <th className="px-2 py-1.5">Guide</th>
                <th className="px-2 py-1.5">Batch</th>
              </tr>
            </thead>
            <tbody>
              {ADMIN_OPERATIONS_REGISTRY.map((e) => (
                <tr key={e.id} className="border-t border-border/40">
                  <td className="px-2 py-1 font-mono text-pearl">
                    {e.routePattern.includes("#") ? (
                      <span>{e.routePattern}</span>
                    ) : (
                      <Link to={e.routePattern as never} className="hover:text-emerald-glow">
                        {e.routePattern}
                      </Link>
                    )}
                  </td>
                  <td className="px-2 py-1">{e.title}</td>
                  <td className="px-2 py-1 text-mist">{e.classification}</td>
                  <td
                    className={
                      "px-2 py-1 " +
                      (e.sourceCategory === "unverified" ? "text-amber-400" : "text-mist")
                    }
                  >
                    {e.sourceCategory}
                  </td>
                  <td
                    className={
                      "px-2 py-1 " +
                      (e.actionTrace === "unverified" ? "text-amber-400" : "text-mist")
                    }
                  >
                    {e.actionTrace}
                  </td>
                  <td
                    className={
                      "px-2 py-1 " +
                      (e.guideStatus === "not_started" ? "text-amber-400" : "text-mist")
                    }
                  >
                    {e.guideStatus}
                  </td>
                  <td className="px-2 py-1 text-mist">{String(e.batch)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-mist">
          Sidebar tracked: {ADMIN_SIDEBAR_PATHS.length}. Quick actions tracked:{" "}
          {ADMIN_QUICK_ACTION_PATHS.length}. Reachable admin routes discovered from router:{" "}
          {reachable.length}.
        </p>
      </section>

      <section className="mt-10 rounded-xl border border-sky-500/25 bg-sky-950/20 p-4">
        <div className="flex items-center gap-2 text-foreground">
          <Info className="h-4 w-4" />
          <h2 className="font-display text-lg font-bold">Host Operations (scope: host_operator)</h2>
        </div>
        <p className="mt-1 text-xs text-foreground/80">
          Separate from /admin totals. Host-side session tools under{" "}
          <code className="font-mono">sessions_.$sessionId.*</code>. Entries are honest —{" "}
          <code className="font-mono">needs_live_proof</code> stays amber until each surface is
          audited against session_participants / attendance_audit_log / participant_payments.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <Stat label="Host entries" value={report.hostOperations.registryCount} />
          <Stat
            label="Host full_guide"
            value={report.hostOperations.guideStatusCounts.full_guide}
            tone={report.hostOperations.guideStatusCounts.full_guide > 0 ? "ok" : "info"}
          />
          <Stat
            label="Host compact_only"
            value={report.hostOperations.guideStatusCounts.compact_only}
            tone="info"
          />
          <Stat
            label="Host unverified source"
            value={report.hostOperations.unverifiedSource.length}
            tone={report.hostOperations.unverifiedSource.length > 0 ? "amber" : "ok"}
          />
        </div>
        <div className="mt-4 overflow-x-auto rounded-lg border border-sky-500/20">
          <table className="w-full text-left text-[11px]">
            <thead className="bg-sky-950/40 font-mono uppercase tracking-widest text-foreground/80">
              <tr>
                <th className="px-2 py-1.5">Route</th>
                <th className="px-2 py-1.5">Title</th>
                <th className="px-2 py-1.5">Host class</th>
                <th className="px-2 py-1.5">Source</th>
                <th className="px-2 py-1.5">Action trace</th>
                <th className="px-2 py-1.5">Guide</th>
                <th className="px-2 py-1.5">Evidence</th>
              </tr>
            </thead>
            <tbody>
              {report.hostOperations.entries.map((e) => (
                <tr key={e.id} className="border-t border-sky-500/10">
                  <td className="px-2 py-1 font-mono text-pearl">{e.routePattern}</td>
                  <td className="px-2 py-1">{e.title}</td>
                  <td className="px-2 py-1 text-mist">{e.hostClassification}</td>
                  <td
                    className={
                      "px-2 py-1 " +
                      (e.sourceCategory === "unverified" ? "text-amber-400" : "text-mist")
                    }
                  >
                    {e.sourceCategory}
                  </td>
                  <td
                    className={
                      "px-2 py-1 " +
                      (e.actionTrace === "unverified" ? "text-amber-400" : "text-mist")
                    }
                  >
                    {e.actionTrace}
                  </td>
                  <td
                    className={
                      "px-2 py-1 " +
                      (e.guideStatus === "not_started" ? "text-amber-400" : "text-mist")
                    }
                  >
                    {e.guideStatus}
                  </td>
                  <td
                    className={
                      "px-2 py-1 " +
                      (e.evidenceStatus === "needs_live_proof" ? "text-amber-400" : "text-mist")
                    }
                  >
                    {e.evidenceStatus}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Stat({
  label,
  value,
  tone = "info",
}: {
  label: string;
  value: number;
  tone?: "ok" | "amber" | "info";
}) {
  const color =
    tone === "amber" ? "text-amber-400" : tone === "ok" ? "text-emerald-glow" : "text-pearl";
  return (
    <div className="rounded-lg border border-border/60 bg-card/30 p-3">
      <div className="font-mono text-[10px] uppercase tracking-widest text-mist">{label}</div>
      <div className={"mt-1 font-display text-2xl font-bold " + color}>{value}</div>
    </div>
  );
}

function Gap({
  title,
  items,
  tone = "amber",
}: {
  title: string;
  items: string[];
  tone?: "amber" | "info";
}) {
  const empty = items.length === 0;
  const Icon = empty ? CheckCircle2 : tone === "info" ? Info : AlertTriangle;
  const color = empty ? "text-emerald-glow" : tone === "info" ? "text-sky-400" : "text-amber-400";
  return (
    <section className="mt-6">
      <div className={"flex items-center gap-2 " + color}>
        <Icon className="h-4 w-4" />
        <h3 className="font-display text-sm font-bold">
          {title} <span className="text-mist">({items.length})</span>
        </h3>
      </div>
      {!empty && (
        <ul className="mt-1 max-h-56 overflow-auto rounded-md border border-border/60 bg-card/20 p-2 font-mono text-[11px] text-pearl">
          {items.map((it) => (
            <li key={it} className="py-0.5">
              {it}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
