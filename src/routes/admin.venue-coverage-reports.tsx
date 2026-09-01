import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { requireAdminSession } from "@/lib/admin-guard";
import {
  listCoverageReportsFn,
  listSeedingRunsFn,
  type CoverageReportRow,
  type SeedingRunRow,
} from "@/lib/venues.functions";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { RefreshCw, CalendarClock, ListChecks } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";

/**
 * Admin: Coverage Reports history + Venue Seeding progress.
 *
 * E2E hooks:
 *   - data-testid="venue-coverage-reports-page"
 *   - data-testid="coverage-report-row"
 *   - data-testid="seeding-run-row"
 */

export const Route = createFileRoute("/admin/venue-coverage-reports")({
  head: () => ({
    meta: [
      { title: "Coverage Reports · Admin · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  beforeLoad: async ({ location }) => {
    await requireAdminSession("admin.venue-coverage-reports.beforeLoad", location.pathname);
  },
  component: AdminCoverageReportsPage,
});

function statusClass(s: string) {
  switch (s) {
    case "completed":
      return "bg-emerald-500/10 text-muted-foreground border-emerald-400/30";
    case "running":
      return "bg-blue-500/10 text-blue-200 border-blue-400/30";
    case "queued":
      return "bg-amber-500/10 text-amber-200 border-amber-400/30";
    case "failed":
      return "bg-rose-500/10 text-rose-200 border-rose-400/30";
    default:
      return "bg-white/5 text-mist border-white/10";
  }
}

function StatusPill({ s }: { s: string }) {
  return (
    <span
      className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-[0.15em] ${statusClass(s)}`}
    >
      {s}
    </span>
  );
}

function fmt(d: string | null) {
  if (!d) return "—";
  try {
    return new Date(d).toLocaleString();
  } catch {
    return d;
  }
}

function AdminCoverageReportsPage() {
  const [statusFilter, setStatusFilter] = useState<
    "all" | "queued" | "running" | "completed" | "failed"
  >("all");

  const reportsFn = useServerFn(listCoverageReportsFn);
  const runsFn = useServerFn(listSeedingRunsFn);

  const reportsQ = useQuery<{ reports: CoverageReportRow[] }>({
    queryKey: ["admin", "coverage-reports"],
    queryFn: () => reportsFn({ data: { limit: 50 } }),
  });
  const runsQ = useQuery<{ runs: SeedingRunRow[] }>({
    queryKey: ["admin", "seeding-runs", statusFilter],
    queryFn: () => runsFn({ data: { status: statusFilter, limit: 100 } }),
  });

  return (
    <div data-testid="venue-coverage-reports-page" className="space-y-8 p-6">
      <AdminSurfaceGuide entryId="venue-coverage-reports" />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Coverage Reports & Seeding Progress</h1>
          <p className="text-sm text-mist">
            Automated daily/monthly venue coverage snapshots plus per-ecosystem seeding job status.
          </p>
        </div>
        <Link to={"/admin/venue-coverage" as never} className="text-sm text-mist underline">
          ← Back to live audit
        </Link>
      </header>

      <section>
        <h2 className="mb-2 flex items-center gap-2 font-display text-lg font-semibold">
          <CalendarClock className="h-4 w-4" /> Scheduled reports
          <Button
            variant="ghost"
            size="sm"
            onClick={() => reportsQ.refetch()}
            disabled={reportsQ.isFetching}
          >
            <RefreshCw
              className={reportsQ.isFetching ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"}
            />
          </Button>
        </h2>
        <div className="overflow-x-auto rounded-2xl border border-white/10">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Kind</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Venues</TableHead>
                <TableHead>Zero countries</TableHead>
                <TableHead>Zero cities</TableHead>
                <TableHead>Last run</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(reportsQ.data?.reports ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-mist">
                    {reportsQ.isFetching
                      ? "Loading…"
                      : "No coverage reports yet — the daily snapshot runs at 02:00 UTC."}
                  </TableCell>
                </TableRow>
              ) : (
                (reportsQ.data?.reports ?? []).map((r) => (
                  <TableRow key={r.id} data-testid="coverage-report-row">
                    <TableCell className="capitalize">{r.kind}</TableCell>
                    <TableCell>
                      <StatusPill s={r.status} />
                    </TableCell>
                    <TableCell className="font-mono">{r.totals?.venues ?? "—"}</TableCell>
                    <TableCell className="font-mono">
                      {r.totals?.countries_with_zero_coverage ?? "—"}
                    </TableCell>
                    <TableCell className="font-mono">
                      {r.totals?.cities_with_zero_coverage ?? "—"}
                    </TableCell>
                    <TableCell className="text-mist">{fmt(r.generated_at)}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
            <ListChecks className="h-4 w-4" /> Venue seeding progress
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {(["all", "queued", "running", "completed", "failed"] as const).map((s) => (
              <Button
                key={s}
                variant={statusFilter === s ? "default" : "outline"}
                size="sm"
                onClick={() => setStatusFilter(s)}
                className="capitalize"
              >
                {s}
              </Button>
            ))}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => runsQ.refetch()}
              disabled={runsQ.isFetching}
            >
              <RefreshCw
                className={runsQ.isFetching ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"}
              />
            </Button>
          </div>
        </div>
        <div className="overflow-x-auto rounded-2xl border border-white/10">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ecosystem</TableHead>
                <TableHead>Country</TableHead>
                <TableHead>Sport</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Venues added</TableHead>
                <TableHead>Queued</TableHead>
                <TableHead>Finished</TableHead>
                <TableHead>Audit</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(runsQ.data?.runs ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-mist">
                    {runsQ.isFetching ? "Loading…" : "No seeding runs match this filter."}
                  </TableCell>
                </TableRow>
              ) : (
                (runsQ.data?.runs ?? []).map((r) => (
                  <TableRow key={r.id} data-testid="seeding-run-row">
                    <TableCell>{r.ecosystem ?? "—"}</TableCell>
                    <TableCell className="uppercase">{r.country ?? "—"}</TableCell>
                    <TableCell>{r.sport_slug ?? "—"}</TableCell>
                    <TableCell>
                      <StatusPill s={r.status} />
                    </TableCell>
                    <TableCell className="text-right font-mono">{r.venues_added}</TableCell>
                    <TableCell className="text-mist">{fmt(r.queued_at)}</TableCell>
                    <TableCell className="text-mist">{fmt(r.finished_at)}</TableCell>
                    <TableCell>
                      {r.report_id ? (
                        <Link to={"/admin/venue-coverage" as never} className="text-sm underline">
                          View
                        </Link>
                      ) : (
                        <span className="text-mist">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
