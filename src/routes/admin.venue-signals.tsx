import { csvSpreadsheetCell } from "@/lib/csv-safe";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { requireAdminSession } from "@/lib/admin-guard";
import {
  listVenueSignalsRunsFn,
  previewVenueRerankFn,
  refreshVenueSignalsFn,
  listVenueSignalsAlertsFn,
} from "@/lib/venues.functions";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  SkipForward,
  Loader2,
  Download,
  Eye,
} from "lucide-react";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";

export const Route = createFileRoute("/admin/venue-signals")({
  head: () => ({
    meta: [
      { title: "Venue Signals · Admin · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  beforeLoad: async ({ location }) => {
    await requireAdminSession("admin.venue-signals.beforeLoad", location.pathname);
  },
  component: AdminVenueSignalsPage,
});

type RunStatus = "all" | "success" | "failure" | "skipped" | "running";

const ECOSYSTEMS = ["", "sea", "apac", "na", "latam", "europe", "emea", "mena", "africa", "global"];

function StatusBadge({ s }: { s: string }) {
  const map: Record<string, { cls: string; Icon: typeof CheckCircle2 }> = {
    success: { cls: "bg-emerald-100 text-emerald-800", Icon: CheckCircle2 },
    failure: { cls: "bg-red-100 text-red-800", Icon: AlertCircle },
    skipped: { cls: "bg-amber-100 text-amber-800", Icon: SkipForward },
    running: { cls: "bg-blue-100 text-blue-800", Icon: Loader2 },
  };
  const conf = map[s] ?? { cls: "bg-muted text-muted-foreground", Icon: CheckCircle2 };
  const { Icon, cls } = conf;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium ${cls}`}
    >
      <Icon className="h-3 w-3" />
      {s}
    </span>
  );
}

function csvEscape(v: unknown): string {
  return csvSpreadsheetCell(v);
}
function _legacyCsvEscape(v: unknown): string {
  if (v == null) return "";
  const s = String(v);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function downloadRerankCsv(diff: any[], scope: { ecosystem: string; country: string }) {
  const header = [
    "proposed_rank",
    "current_rank",
    "delta",
    "venue_id",
    "name",
    "city",
    "country",
    "ecosystem",
    "featured",
    "verified",
    "trending_score",
    "popularity_score",
  ];
  const rows = diff.map((d) => [
    d.proposedRank,
    d.currentRank ?? "",
    d.delta ?? "NEW",
    d.id,
    d.name,
    d.city ?? "",
    d.country ?? "",
    d.ecosystem ?? "",
    d.featured,
    d.verified,
    d.trending_score,
    d.popularity_score,
  ]);
  const csv = [header, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  a.href = url;
  a.download = `venue-rerank-${scope.ecosystem || "any"}-${scope.country || "any"}-${stamp}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function AdminVenueSignalsPage() {
  const [status, setStatus] = useState<RunStatus>("all");
  const [ecosystem, setEcosystem] = useState("");
  const [country, setCountry] = useState("");
  const [errorRun, setErrorRun] = useState<any | null>(null);
  const [alertSample, setAlertSample] = useState<any | null>(null);

  const listFn = useServerFn(listVenueSignalsRunsFn);
  const refreshFn = useServerFn(refreshVenueSignalsFn);
  const previewFn = useServerFn(previewVenueRerankFn);
  const alertsFn = useServerFn(listVenueSignalsAlertsFn);
  const qc = useQueryClient();

  const runsQuery = useQuery({
    queryKey: ["admin", "venue-signals-runs", status],
    queryFn: () => listFn({ data: { status, limit: 50 } }),
  });

  const alertsQuery = useQuery({
    queryKey: ["admin", "venue-signals-alerts"],
    queryFn: () => alertsFn({ data: {} }),
  });

  const previewMut = useMutation({
    mutationFn: () =>
      previewFn({
        data: {
          ecosystem: ecosystem || null,
          country: country || null,
          limit: 30,
        },
      }),
    onError: (e: any) => {
      toast.error(e?.message ?? "Preview failed");
    },
  });

  const refreshMut = useMutation({
    mutationFn: () => refreshFn({ data: {} }),
    onSuccess: async (res: any) => {
      toast.success(`Refreshed ${res?.rowsUpserted ?? 0} venues`);
      await qc.invalidateQueries({ queryKey: ["admin", "venue-signals-runs"] });
      await qc.invalidateQueries({ queryKey: ["admin", "venue-signals-alerts"] });
      runsQuery.refetch();
    },
    onError: (e: any) => toast.error(e?.message ?? "Refresh failed"),
  });

  const runs = runsQuery.data?.runs ?? [];
  const alerts = alertsQuery.data?.alerts ?? [];
  const latestRun = runs[0];

  return (
    <div className="space-y-8 p-6">
      <AdminSurfaceGuide entryId="venue-signals" />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Venue Signals</h1>
          <p className="text-sm text-muted-foreground">
            Cron run history, failures, and preview rerank tooling for the discovery pipeline.
          </p>
          {latestRun && (
            <p className="mt-1 text-xs text-muted-foreground">
              Latest: <StatusBadge s={latestRun.status} />{" "}
              <span className="ml-1">{new Date(latestRun.started_at).toLocaleString()}</span>
              {" · "}
              {latestRun.rows_upserted ?? 0} rows
            </p>
          )}
        </div>
        <button
          onClick={() => refreshMut.mutate()}
          disabled={refreshMut.isPending}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${refreshMut.isPending ? "animate-spin" : ""}`} />
          Refresh signals
        </button>
      </header>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-medium">Recent runs</h2>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as RunStatus)}
            className="rounded border bg-background px-2 py-1 text-sm"
          >
            <option value="all">All statuses</option>
            <option value="success">Success</option>
            <option value="failure">Failure</option>
            <option value="skipped">Skipped</option>
            <option value="running">Running</option>
          </select>
        </div>

        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Started</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Trigger</TableHead>
                <TableHead className="text-right">Rows</TableHead>
                <TableHead className="text-right">Duration</TableHead>
                <TableHead>Error</TableHead>
                <TableHead className="w-16"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {runsQuery.isLoading && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground">
                    Loading…
                  </TableCell>
                </TableRow>
              )}
              {!runsQuery.isLoading && runs.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground">
                    No runs recorded yet.
                  </TableCell>
                </TableRow>
              )}
              {runs.map((r: any) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs">
                    {new Date(r.started_at).toLocaleString()}
                  </TableCell>
                  <TableCell>
                    <StatusBadge s={r.status} />
                  </TableCell>
                  <TableCell className="text-xs">{r.triggered_by}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.rows_upserted ?? 0}</TableCell>
                  <TableCell className="text-right tabular-nums text-xs text-muted-foreground">
                    {r.duration_ms != null ? `${r.duration_ms} ms` : "—"}
                  </TableCell>
                  <TableCell
                    className="max-w-md truncate text-xs text-red-700"
                    title={r.error ?? ""}
                  >
                    {r.error ?? ""}
                  </TableCell>
                  <TableCell>
                    {r.error || r.status === "failure" ? (
                      <button
                        onClick={() => setErrorRun(r)}
                        className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-accent"
                        aria-label="View error details"
                      >
                        <Eye className="h-3 w-3" /> Details
                      </button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-medium">Preview rerank</h2>
          {previewMut.data && (
            <button
              onClick={() =>
                downloadRerankCsv(previewMut.data.diff, {
                  ecosystem: ecosystem || "any",
                  country: country || "any",
                })
              }
              className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-accent"
            >
              <Download className="h-4 w-4" /> Export CSV
            </button>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          Recalculates the proposed ordering (featured → trending → popularity) for the selected
          scope. No writes — review the diff before applying via the cron refresh.
        </p>

        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col text-xs">
            <span className="mb-1 text-muted-foreground">Ecosystem</span>
            <select
              value={ecosystem}
              onChange={(e) => setEcosystem(e.target.value)}
              className="rounded border bg-background px-2 py-1 text-sm"
            >
              {ECOSYSTEMS.map((e) => (
                <option key={e} value={e}>
                  {e || "(any)"}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col text-xs">
            <span className="mb-1 text-muted-foreground">Country (ISO-2)</span>
            <input
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              maxLength={2}
              placeholder="my"
              className="w-24 rounded border bg-background px-2 py-1 text-sm"
            />
          </label>
          <button
            onClick={() => previewMut.mutate()}
            disabled={previewMut.isPending}
            className="rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-accent disabled:opacity-50"
          >
            {previewMut.isPending ? "Computing…" : "Preview rerank"}
          </button>
        </div>

        {previewMut.data && (
          <div className="space-y-2 rounded-md border p-3">
            <div className="text-xs text-muted-foreground">
              {previewMut.data.totalCandidates} candidates · {previewMut.data.summary.movedCount}{" "}
              moved · {previewMut.data.summary.enteredCount} newly entered top{" "}
              {previewMut.data.summary.sampleSize}
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">New</TableHead>
                  <TableHead className="w-16">Was</TableHead>
                  <TableHead className="w-16">Δ</TableHead>
                  <TableHead>Venue</TableHead>
                  <TableHead>Country</TableHead>
                  <TableHead className="text-right">Trend</TableHead>
                  <TableHead className="text-right">Pop</TableHead>
                  <TableHead>Flags</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {previewMut.data.diff.map((d: any) => (
                  <TableRow key={d.id}>
                    <TableCell className="tabular-nums">{d.proposedRank}</TableCell>
                    <TableCell className="tabular-nums text-muted-foreground">
                      {d.currentRank ?? "—"}
                    </TableCell>
                    <TableCell
                      className={`tabular-nums ${d.delta == null ? "text-emerald-600" : d.delta > 0 ? "text-emerald-600" : d.delta < 0 ? "text-red-600" : "text-muted-foreground"}`}
                    >
                      {d.delta == null
                        ? "NEW"
                        : d.delta > 0
                          ? `▲${d.delta}`
                          : d.delta < 0
                            ? `▼${-d.delta}`
                            : "·"}
                    </TableCell>
                    <TableCell className="font-medium">{d.name}</TableCell>
                    <TableCell className="text-xs uppercase">{d.country ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {d.trending_score.toFixed(1)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {d.popularity_score.toFixed(1)}
                    </TableCell>
                    <TableCell className="text-xs">
                      {d.featured && (
                        <span className="mr-1 rounded bg-amber-100 px-1 text-amber-800">F</span>
                      )}
                      {d.verified && (
                        <span className="rounded bg-blue-100 px-1 text-blue-800">V</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {previewMut.error && (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {(previewMut.error as any)?.message ?? "Preview failed"}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Notification delivery log</h2>
        <p className="text-sm text-muted-foreground">
          Every webhook/email alert raised by the venue_signals cron — including response status and
          payload sample.
        </p>
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead>Message</TableHead>
                <TableHead className="text-right">Fails</TableHead>
                <TableHead>Ack</TableHead>
                <TableHead className="w-16"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {alertsQuery.isLoading && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground">
                    Loading…
                  </TableCell>
                </TableRow>
              )}
              {!alertsQuery.isLoading && alerts.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground">
                    No alerts recorded.
                  </TableCell>
                </TableRow>
              )}
              {alerts.map((a: any) => (
                <TableRow key={a.id}>
                  <TableCell className="font-mono text-xs">
                    {new Date(a.created_at).toLocaleString()}
                  </TableCell>
                  <TableCell>
                    <span
                      className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${
                        a.severity === "critical"
                          ? "bg-red-100 text-red-800"
                          : a.severity === "warning"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {a.severity}
                    </span>
                  </TableCell>
                  <TableCell className="max-w-md truncate text-xs" title={a.message}>
                    {a.message}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{a.failure_count}</TableCell>
                  <TableCell className="text-xs">{a.acknowledged_at ? "✓" : "—"}</TableCell>
                  <TableCell>
                    {a.sample ? (
                      <button
                        onClick={() => setAlertSample(a)}
                        className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-accent"
                      >
                        <Eye className="h-3 w-3" /> Payload
                      </button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <Dialog open={!!errorRun} onOpenChange={(open) => !open && setErrorRun(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Run error details</DialogTitle>
            <DialogDescription>
              {errorRun && (
                <>
                  Started {new Date(errorRun.started_at).toLocaleString()} · trigger{" "}
                  {errorRun.triggered_by}
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          {errorRun && (
            <div className="space-y-3">
              <div>
                <div className="mb-1 text-xs font-medium uppercase text-muted-foreground">
                  Error message
                </div>
                <pre className="max-h-48 overflow-auto rounded bg-muted p-3 text-xs">
                  {errorRun.error ?? "(none)"}
                </pre>
              </div>
              <div>
                <div className="mb-1 text-xs font-medium uppercase text-muted-foreground">
                  Full payload
                </div>
                <pre className="max-h-96 overflow-auto rounded bg-muted p-3 text-xs">
                  {JSON.stringify(errorRun, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!alertSample} onOpenChange={(open) => !open && setAlertSample(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Alert payload</DialogTitle>
            <DialogDescription>{alertSample?.message}</DialogDescription>
          </DialogHeader>
          {alertSample && (
            <pre className="max-h-96 overflow-auto rounded bg-muted p-3 text-xs">
              {JSON.stringify(alertSample.sample, null, 2)}
            </pre>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
