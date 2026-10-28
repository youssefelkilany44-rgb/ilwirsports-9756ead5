/**
 * Admin · Security Findings
 *
 * Manually-maintained tracker (DB-backed, admin-only) for findings + linter
 * warnings surfaced by the external security scanner tool.
 *
 * Admin gate: inherited from /admin parent (has_role 'admin'), and every
 * server function re-checks the role before touching the DB.
 */
import { useEffect, useMemo, useState, useCallback } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Download,
  FileText,
  Plus,
  Trash2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Eye,
} from "lucide-react";
import { requireAdminSession } from "@/lib/admin-guard";
import { logSecurityFindingsAccess } from "@/lib/admin-security-access.functions";
import {
  listSecurityFindings,
  addSecurityFinding,
  updateSecurityFinding,
  deleteSecurityFinding,
  addLinterWarning,
  deleteLinterWarning,
  setSecurityScanMeta,
  type FindingRow,
  type LinterWarningRow,
  type ScanMetaRow,
} from "@/lib/admin-security-findings.functions";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";

export const Route = createFileRoute("/admin/security-findings")({
  beforeLoad: ({ location }) => requireAdminSession("/admin/security-findings", location.pathname),
  head: () => ({
    meta: [
      { title: "Security Findings · ILWIR Admin" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: SecurityFindingsScreen,
});

type Severity = FindingRow["severity"];

const SEVERITY_TONE: Record<Severity, string> = {
  critical: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  high: "bg-orange-500/15 text-orange-300 border-orange-500/30",
  medium: "bg-amber-500/15 text-amber-200 border-amber-500/30",
  low: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  info: "bg-slate-500/15 text-slate-300 border-slate-500/30",
};

function nowIso() {
  return new Date().toISOString();
}

function SecurityFindingsScreen() {
  const qc = useQueryClient();
  const fnList = useServerFn(listSecurityFindings);
  const fnAdd = useServerFn(addSecurityFinding);
  const fnUpd = useServerFn(updateSecurityFinding);
  const fnDel = useServerFn(deleteSecurityFinding);
  const fnAddW = useServerFn(addLinterWarning);
  const fnDelW = useServerFn(deleteLinterWarning);
  const fnMeta = useServerFn(setSecurityScanMeta);

  const [fPage, setFPage] = useState(1);
  const [fSort, setFSort] = useState<
    "added_at" | "updated_at" | "severity" | "status" | "title" | "scanner_name"
  >("added_at");
  const [fDir, setFDir] = useState<"asc" | "desc">("desc");
  const [fStatus, setFStatus] = useState<"all" | "open" | "fixed" | "ignored">("all");
  const [wPage, setWPage] = useState(1);
  const [wSort, setWSort] = useState<"seen_at" | "code" | "label" | "target">("seen_at");
  const [wDir, setWDir] = useState<"asc" | "desc">("desc");
  const PAGE_SIZE = 50;

  const { data, isFetching, error, refetch } = useQuery({
    queryKey: ["admin", "security-findings", fPage, fSort, fDir, fStatus, wPage, wSort, wDir],
    queryFn: () =>
      fnList({
        data: {
          findingsPage: fPage,
          findingsPageSize: PAGE_SIZE,
          findingsSort: fSort,
          findingsDir: fDir,
          findingsStatus: fStatus,
          warningsPage: wPage,
          warningsPageSize: PAGE_SIZE,
          warningsSort: wSort,
          warningsDir: wDir,
        },
      }),
    staleTime: 15_000,
  });

  useEffect(() => {
    logSecurityFindingsAccess({ data: { outcome: "granted" } }).catch(() => {});
  }, []);

  const findings = data?.findings ?? [];
  const warnings = data?.warnings ?? [];
  const findingsTotal = data?.findingsTotal ?? findings.length;
  const warningsTotal = data?.warningsTotal ?? warnings.length;
  const meta: ScanMetaRow = data?.meta ?? {
    last_scan_at: null,
    last_scan_status: "idle",
    last_scan_note: "",
  };

  const invalidate = () => qc.invalidateQueries({ queryKey: ["admin", "security-findings"] });

  const [detail, setDetail] = useState<FindingRow | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const addM = useMutation({
    mutationFn: (input: any) => fnAdd({ data: input }),
    onSuccess: () => {
      invalidate();
      toast.success("Finding tracked");
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to add finding"),
  });
  const updM = useMutation({
    mutationFn: (input: any) => fnUpd({ data: input }),
    onSuccess: invalidate,
    onError: (e: any) => toast.error(e?.message ?? "Failed to update finding"),
  });
  const delM = useMutation({
    mutationFn: (id: string) => fnDel({ data: { id } }),
    onSuccess: invalidate,
    onError: (e: any) => toast.error(e?.message ?? "Failed to delete finding"),
  });
  const addWM = useMutation({
    mutationFn: (input: any) => fnAddW({ data: input }),
    onSuccess: () => {
      invalidate();
      toast.success("Linter warning tracked");
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to add warning"),
  });
  const delWM = useMutation({
    mutationFn: (id: string) => fnDelW({ data: { id } }),
    onSuccess: invalidate,
    onError: (e: any) => toast.error(e?.message ?? "Failed to delete warning"),
  });

  const markScan = async (status: ScanMetaRow["last_scan_status"], note = "") => {
    try {
      await fnMeta({ data: { last_scan_status: status, last_scan_note: note } });
      invalidate();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to update scan marker");
    }
  };

  const counts = useMemo(() => {
    const open = findings.filter((f) => f.status === "open");
    return {
      total: findings.length,
      open: open.length,
      critical: open.filter((f) => f.severity === "critical").length,
      high: open.filter((f) => f.severity === "high").length,
      warnings: warnings.length,
    };
  }, [findings, warnings]);

  const exportReport = useCallback(() => {
    const report = {
      generated_at: nowIso(),
      app: "ILWIR Sports",
      scan_meta: meta,
      counts,
      findings,
      linter_warnings: warnings,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ilwir-security-report-${nowIso().replace(/[:.]/g, "-")}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success("Security report exported", {
      description: `${findings.length} findings · ${warnings.length} linter warnings`,
    });
  }, [findings, warnings, counts, meta]);

  const exportCsv = useCallback(() => {
    const esc = (v: unknown) => {
      const s = v == null ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows: string[] = [];
    rows.push(
      [
        "kind",
        "id",
        "internal_id",
        "scanner_name",
        "severity",
        "status",
        "title",
        "description",
        "target",
        "added_at",
        "updated_at",
      ].join(","),
    );
    for (const f of findings) {
      rows.push(
        [
          "finding",
          f.id,
          f.internal_id,
          f.scanner_name,
          f.severity,
          f.status,
          f.title,
          f.description,
          "",
          f.added_at,
          f.updated_at,
        ]
          .map(esc)
          .join(","),
      );
    }
    for (const w of warnings) {
      rows.push(
        [
          "linter",
          w.id,
          w.code,
          "supabase_linter",
          "info",
          "open",
          w.label,
          w.note ?? "",
          w.target,
          w.seen_at,
          w.seen_at,
        ]
          .map(esc)
          .join(","),
      );
    }
    if (findings.length === 0 && warnings.length === 0) {
      rows.push(
        ["empty", "", "", "", "", "", "No findings or warnings tracked", "", "", nowIso(), nowIso()]
          .map(esc)
          .join(","),
      );
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ilwir-security-report-${nowIso().replace(/[:.]/g, "-")}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success("CSV exported", {
      description: `${findings.length} findings · ${warnings.length} linter warnings`,
    });
  }, [findings, warnings]);

  const refreshScan = useCallback(async () => {
    setRefreshing(true);
    await markScan("running", "Manual refetch from database");
    try {
      await refetch();
      await markScan("ok", "Refetched from database");
      toast.success("Reloaded from database");
    } catch (e: any) {
      await markScan("failed", e?.message ?? "Refetch failed");
      toast.error("Refresh failed");
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 pb-24">
      <AdminSurfaceGuide routePattern="/admin/security-findings" />
      {error && (
        <StoreAdminSurfaceState
          surfaceId="security-findings"
          surfaceName="security findings"
          isLoading={false}
          error={error}
          onRetry={() => refetch()}
        />
      )}
      <div
        className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-amber-200"
        data-testid="class-d-demo-banner"
      >
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className="border-amber-500/50 bg-amber-500/20 text-xs font-semibold uppercase tracking-wider text-amber-300"
            data-testid="class-d-badge"
          >
            Class-D Demo / Local Register
          </Badge>
          <span className="font-semibold text-amber-100">Intentionally Local / Manual Tracker</span>
        </div>
        <p className="mt-1.5 text-xs text-amber-200/80">
          This surface is a manual tracking demonstration and register (backed by local state/manual entries).
          It does <strong>not</strong> execute live automated vulnerability scans or represent automated telemetry.
        </p>
      </div>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-300/60">
            ILWIR Admin
          </p>
          <div className="flex items-center gap-3">
            <h1 className="mt-1 font-display text-3xl font-black text-foreground">
              Security Register
            </h1>
            <Badge variant="outline" className="border-amber-500/40 bg-amber-500/20 text-amber-300">
              Demo / Local Register
            </Badge>
          </div>

          <p className="mt-1 max-w-2xl text-sm text-foreground/60">
            Manual security register — <strong>not</strong> an automated scanner. Paste findings
            from the external Supabase security tool or pen-tests, and mark them fixed as they're
            resolved. An empty list means <strong>nothing has been recorded</strong> — it is{" "}
            <strong>not</strong> proof that the app has no vulnerabilities.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={refreshScan}
            disabled={refreshing || isFetching}
            title="Reload findings and warnings from the database"
          >
            <RefreshCw
              className={`mr-2 h-4 w-4 ${refreshing || isFetching ? "animate-spin" : ""}`}
            />
            {refreshing || isFetching ? "Reloading…" : "Reload from DB"}
          </Button>
          <Button
            variant="outline"
            onClick={() => markScan("ok", "Manual marker: external scan reviewed")}
            title="Record a marker that an external scan was reviewed"
          >
            <ShieldCheck className="mr-2 h-4 w-4" /> Mark scan reviewed
          </Button>
          <Button variant="outline" onClick={exportCsv}>
            <FileText className="mr-2 h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={exportReport}>
            <Download className="mr-2 h-4 w-4" /> Export JSON
          </Button>
        </div>
      </header>

      {counts.total === 0 && counts.warnings === 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/[0.05] p-4 text-sm text-amber-100">
          <p className="font-semibold">No findings recorded.</p>
          <p className="mt-1 text-[12px] text-amber-100/80">
            This is a manual security register, not proof that the app has no vulnerabilities. Run
            the external scanner and paste results here, or record any pen-test findings.
          </p>
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
          <div>
            <CardTitle className="text-base">Latest scan marker</CardTitle>
            <CardDescription>
              {meta.last_scan_at
                ? `Last marker: ${new Date(meta.last_scan_at).toLocaleString()}${meta.last_scan_note ? ` — ${meta.last_scan_note}` : ""}`
                : "No scan marker recorded yet."}
            </CardDescription>
          </div>
          <ScanStatusBadge status={meta.last_scan_status} />
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Stat label="Total" value={counts.total} />
          <Stat label="Open" value={counts.open} tone={counts.open ? "warn" : "ok"} />
          <Stat label="Critical" value={counts.critical} tone={counts.critical ? "danger" : "ok"} />
          <Stat label="High" value={counts.high} tone={counts.high ? "warn" : "ok"} />
          <Stat label="Linter" value={counts.warnings} tone={counts.warnings ? "warn" : "ok"} />
        </CardContent>
      </Card>

      <FindingsSection
        findings={findings}
        total={findingsTotal}
        page={fPage}
        pageSize={PAGE_SIZE}
        sort={fSort}
        dir={fDir}
        status={fStatus}
        onPageChange={setFPage}
        onSortChange={(s) => {
          setFSort(s);
          setFPage(1);
        }}
        onDirChange={(d) => {
          setFDir(d);
          setFPage(1);
        }}
        onStatusChange={(s) => {
          setFStatus(s);
          setFPage(1);
        }}
        onAdd={(f) => addM.mutate(f)}
        onUpdate={(id, patch) => updM.mutate({ id, ...patch })}
        onRemove={(id) => delM.mutate(id)}
        onView={setDetail}
      />

      <LinterSection
        warnings={warnings}
        total={warningsTotal}
        page={wPage}
        pageSize={PAGE_SIZE}
        sort={wSort}
        dir={wDir}
        onPageChange={setWPage}
        onSortChange={(s) => {
          setWSort(s);
          setWPage(1);
        }}
        onDirChange={(d) => {
          setWDir(d);
          setWPage(1);
        }}
        onAdd={(w) => addWM.mutate(w)}
        onRemove={(id) => delWM.mutate(id)}
      />

      <FindingDetailDialog finding={detail} onClose={() => setDetail(null)} />
    </div>
  );
}

function FindingDetailDialog({
  finding,
  onClose,
}: {
  finding: FindingRow | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!finding} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        {finding && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Badge className={SEVERITY_TONE[finding.severity]}>{finding.severity}</Badge>
                {finding.title}
              </DialogTitle>
              <DialogDescription className="font-mono text-xs">
                {finding.scanner_name} · {finding.internal_id}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2 text-xs text-foreground/70">
                <div>
                  Status: <span className="text-foreground">{finding.status}</span>
                </div>
                <div>
                  Added:{" "}
                  <span className="text-foreground">
                    {new Date(finding.added_at).toLocaleString()}
                  </span>
                </div>
                <div>
                  Updated:{" "}
                  <span className="text-foreground">
                    {new Date(finding.updated_at).toLocaleString()}
                  </span>
                </div>
                <div>
                  ID: <span className="font-mono text-foreground">{finding.id}</span>
                </div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wider text-foreground/50">
                  Description
                </div>
                <p className="mt-1 whitespace-pre-wrap text-foreground/90">
                  {finding.description || "No description recorded."}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-500/10 bg-slate-900/40 p-3">
                <div className="text-[11px] uppercase tracking-wider text-foreground/50">
                  Remediation guidance
                </div>
                <ol className="mt-1 list-decimal space-y-1 pl-5 text-foreground/90">
                  <li>Confirm the finding is still reproducible in the latest external scan.</li>
                  <li>Apply the fix (RLS policy, GRANT, edge function check, etc.).</li>
                  <li>
                    Mark <code>{finding.internal_id}</code> as fixed here and in the external
                    scanner.
                  </li>
                  <li>Rerun the external scanner and verify the finding no longer appears.</li>
                </ol>
              </div>
              <Button
                variant="outline"
                className="w-full"
                onClick={() => {
                  navigator.clipboard?.writeText(finding.internal_id);
                  toast.success("internal_id copied");
                }}
              >
                Copy internal_id
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ScanStatusBadge({ status }: { status: ScanMetaRow["last_scan_status"] }) {
  if (status === "ok")
    return (
      <Badge className="border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
        <ShieldCheck className="mr-1 h-3 w-3" /> OK
      </Badge>
    );
  if (status === "running")
    return (
      <Badge className="border-sky-500/30 bg-sky-500/15 text-sky-300">
        <RefreshCw className="mr-1 h-3 w-3 animate-spin" /> Running
      </Badge>
    );
  if (status === "failed")
    return (
      <Badge className="border-rose-500/30 bg-rose-500/15 text-rose-300">
        <ShieldAlert className="mr-1 h-3 w-3" /> Failed
      </Badge>
    );
  return (
    <Badge variant="outline" className="text-slate-300">
      Idle
    </Badge>
  );
}

function Stat({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: number;
  tone?: "ok" | "warn" | "danger" | "neutral";
}) {
  const toneCls =
    tone === "danger"
      ? "text-rose-300"
      : tone === "warn"
        ? "text-amber-300"
        : tone === "ok"
          ? "text-emerald-300"
          : "text-foreground";
  return (
    <div className="rounded-lg border border-emerald-500/10 bg-slate-900/40 p-3">
      <div className="text-[11px] uppercase tracking-wider text-foreground/50">{label}</div>
      <div className={`mt-1 text-2xl font-bold ${toneCls}`}>{value}</div>
    </div>
  );
}

type NewFindingDraft = {
  internal_id: string;
  scanner_name: string;
  severity: Severity;
  title: string;
  description: string;
};

type FindingSortKey = "added_at" | "updated_at" | "severity" | "status" | "title" | "scanner_name";
type SortDir = "asc" | "desc";
type FindingStatusFilter = "all" | "open" | "fixed" | "ignored";

function FindingsSection({
  findings,
  total,
  page,
  pageSize,
  sort,
  dir,
  status,
  onPageChange,
  onSortChange,
  onDirChange,
  onStatusChange,
  onAdd,
  onUpdate,
  onRemove,
  onView,
}: {
  findings: FindingRow[];
  total: number;
  page: number;
  pageSize: number;
  sort: FindingSortKey;
  dir: SortDir;
  status: FindingStatusFilter;
  onPageChange: (p: number) => void;
  onSortChange: (s: FindingSortKey) => void;
  onDirChange: (d: SortDir) => void;
  onStatusChange: (s: FindingStatusFilter) => void;
  onAdd: (f: NewFindingDraft) => void;
  onUpdate: (id: string, patch: Partial<Pick<FindingRow, "status">>) => void;
  onRemove: (id: string) => void;
  onView: (f: FindingRow) => void;
}) {
  const [draft, setDraft] = useState<NewFindingDraft>({
    internal_id: "",
    scanner_name: "supabase_security_scanner",
    severity: "medium",
    title: "",
    description: "",
  });

  const submit = () => {
    if (!draft.internal_id.trim() || !draft.title.trim()) {
      toast.error("internal_id and title are required");
      return;
    }
    onAdd({
      internal_id: draft.internal_id.trim(),
      scanner_name: draft.scanner_name.trim() || "supabase_security_scanner",
      severity: draft.severity,
      title: draft.title.trim(),
      description: draft.description.trim(),
    });
    setDraft({ ...draft, internal_id: "", title: "", description: "" });
  };

  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Persisted findings ({total})</CardTitle>
        <CardDescription>
          Tracked by <code className="text-emerald-300">internal_id</code> in the database so they
          survive across devices and admins.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/10 bg-slate-900/40 p-2 text-xs text-foreground/70">
          <span className="uppercase tracking-wider text-foreground/50">Sort</span>
          <Select value={sort} onValueChange={(v) => onSortChange(v as FindingSortKey)}>
            <SelectTrigger className="h-8 w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(
                [
                  "added_at",
                  "updated_at",
                  "severity",
                  "status",
                  "title",
                  "scanner_name",
                ] as FindingSortKey[]
              ).map((k) => (
                <SelectItem key={k} value={k}>
                  {k}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={dir} onValueChange={(v) => onDirChange(v as SortDir)}>
            <SelectTrigger className="h-8 w-24">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="desc">desc</SelectItem>
              <SelectItem value="asc">asc</SelectItem>
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={(v) => onStatusChange(v as FindingStatusFilter)}>
            <SelectTrigger className="h-8 w-28">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["all", "open", "fixed", "ignored"] as FindingStatusFilter[]).map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="ml-auto flex items-center gap-1">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              Prev
            </Button>
            <span className="px-2">
              Page {page} / {pageCount}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= pageCount}
              onClick={() => onPageChange(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>

        <div className="grid gap-2 rounded-lg border border-emerald-500/10 bg-slate-900/40 p-3 sm:grid-cols-2">
          <Input
            placeholder="internal_id (e.g. profiles_payout_fields_public)"
            value={draft.internal_id}
            onChange={(e) => setDraft({ ...draft, internal_id: e.target.value })}
          />
          <Input
            placeholder="scanner_name"
            value={draft.scanner_name}
            onChange={(e) => setDraft({ ...draft, scanner_name: e.target.value })}
          />
          <Input
            placeholder="Short title"
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
          <Select
            value={draft.severity}
            onValueChange={(v) => setDraft({ ...draft, severity: v as Severity })}
          >
            <SelectTrigger>
              <SelectValue placeholder="Severity" />
            </SelectTrigger>
            <SelectContent>
              {(["critical", "high", "medium", "low", "info"] as Severity[]).map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Textarea
            className="sm:col-span-2"
            placeholder="Description / remediation notes"
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          />
          <div className="sm:col-span-2">
            <Button onClick={submit} className="w-full sm:w-auto">
              <Plus className="mr-2 h-4 w-4" /> Track finding
            </Button>
          </div>
        </div>

        {findings.length === 0 ? (
          <div className="rounded-lg border border-dashed border-emerald-500/20 bg-slate-900/30 p-6 text-center text-sm text-foreground/60">
            No findings tracked. When persisted findings exist, list them by{" "}
            <code>internal_id</code> above. Reports still export with full details when this list is
            empty.
          </div>
        ) : (
          <ul className="space-y-2">
            {findings.map((f) => (
              <li
                key={f.id}
                className="rounded-lg border border-emerald-500/10 bg-slate-900/40 p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className={SEVERITY_TONE[f.severity]}>{f.severity}</Badge>
                      <Badge variant="outline">{f.status}</Badge>
                      <span className="font-medium text-foreground">{f.title}</span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-foreground/60">
                      {f.scanner_name} · {f.internal_id}
                    </div>
                    {f.description && (
                      <p className="mt-1 text-sm text-foreground/70">{f.description}</p>
                    )}
                  </div>
                  <div className="flex gap-1">
                    <Select
                      value={f.status}
                      onValueChange={(v) => onUpdate(f.id, { status: v as FindingRow["status"] })}
                    >
                      <SelectTrigger className="h-8 w-28">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="open">open</SelectItem>
                        <SelectItem value="fixed">fixed</SelectItem>
                        <SelectItem value="ignored">ignored</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => onView(f)}
                      aria-label="View details"
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => onRemove(f.id)}
                      aria-label="Remove finding"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

type NewLinterDraft = { code: string; label: string; target: string; note?: string };

type WarningSortKey = "seen_at" | "code" | "label" | "target";

function LinterSection({
  warnings,
  total,
  page,
  pageSize,
  sort,
  dir,
  onPageChange,
  onSortChange,
  onDirChange,
  onAdd,
  onRemove,
}: {
  warnings: LinterWarningRow[];
  total: number;
  page: number;
  pageSize: number;
  sort: WarningSortKey;
  dir: SortDir;
  onPageChange: (p: number) => void;
  onSortChange: (s: WarningSortKey) => void;
  onDirChange: (d: SortDir) => void;
  onAdd: (w: NewLinterDraft) => void;
  onRemove: (id: string) => void;
}) {
  const [draft, setDraft] = useState({
    code: "rls_policy_always_true",
    label: "RLS Policy Always True",
    target: "",
    note: "",
  });

  const presets = [
    { code: "rls_policy_always_true", label: "RLS Policy Always True" },
    { code: "extension_in_public", label: "Extension in Public" },
    { code: "function_search_path", label: "Function Search Path Mutable" },
    { code: "auth_otp_long_expiry", label: "Auth OTP long expiry" },
  ];

  const submit = () => {
    if (!draft.target.trim()) {
      toast.error("Target (table / extension) is required");
      return;
    }
    onAdd({
      code: draft.code,
      label: draft.label,
      target: draft.target.trim(),
      note: draft.note.trim() || undefined,
    });
    setDraft({ ...draft, target: "", note: "" });
  };

  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <AlertTriangle className="h-4 w-4 text-amber-300" />
          Linter diagnostics ({total})
        </CardTitle>
        <CardDescription>
          Non-persisted warnings (e.g. RLS Policy Always True, Extension in Public) captured from
          the external linter.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/10 bg-slate-900/40 p-2 text-xs text-foreground/70">
          <span className="uppercase tracking-wider text-foreground/50">Sort</span>
          <Select value={sort} onValueChange={(v) => onSortChange(v as WarningSortKey)}>
            <SelectTrigger className="h-8 w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["seen_at", "code", "label", "target"] as WarningSortKey[]).map((k) => (
                <SelectItem key={k} value={k}>
                  {k}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={dir} onValueChange={(v) => onDirChange(v as SortDir)}>
            <SelectTrigger className="h-8 w-24">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="desc">desc</SelectItem>
              <SelectItem value="asc">asc</SelectItem>
            </SelectContent>
          </Select>
          <div className="ml-auto flex items-center gap-1">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              Prev
            </Button>
            <span className="px-2">
              Page {page} / {pageCount}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= pageCount}
              onClick={() => onPageChange(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>

        <div className="grid gap-2 rounded-lg border border-emerald-500/10 bg-slate-900/40 p-3 sm:grid-cols-2">
          <Select
            value={draft.code}
            onValueChange={(v) => {
              const p = presets.find((x) => x.code === v);
              setDraft({ ...draft, code: v, label: p?.label ?? draft.label });
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {presets.map((p) => (
                <SelectItem key={p.code} value={p.code}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            placeholder="Target (table / extension / function)"
            value={draft.target}
            onChange={(e) => setDraft({ ...draft, target: e.target.value })}
          />
          <Textarea
            className="sm:col-span-2"
            placeholder="Note (optional)"
            value={draft.note}
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
          />
          <div className="sm:col-span-2">
            <Button onClick={submit} variant="outline" className="w-full sm:w-auto">
              <Plus className="mr-2 h-4 w-4" /> Track warning
            </Button>
          </div>
        </div>

        {warnings.length === 0 ? (
          <div className="rounded-lg border border-dashed border-emerald-500/20 bg-slate-900/30 p-6 text-center text-sm text-foreground/60">
            No linter warnings tracked.
          </div>
        ) : (
          <ul className="space-y-2">
            {warnings.map((w) => (
              <li
                key={w.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-amber-500/10 bg-slate-900/40 p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className="border-amber-500/30 bg-amber-500/15 text-amber-200">
                      {w.label}
                    </Badge>
                    <span className="font-mono text-xs text-foreground/70">{w.target}</span>
                  </div>
                  {w.note && <p className="mt-1 text-sm text-foreground/70">{w.note}</p>}
                  <div className="mt-1 text-[11px] text-foreground/40">
                    {new Date(w.seen_at).toLocaleString()}
                  </div>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => onRemove(w.id)}
                  aria-label="Remove warning"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
