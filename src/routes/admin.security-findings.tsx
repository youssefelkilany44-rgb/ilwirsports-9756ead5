/**
 * Admin · Security Findings
 *
 * Operator console for tracking the latest security scan status, persisted
 * internal_id findings, and non-persisted linter warnings (e.g. "RLS Policy
 * Always True", "Extension in Public") across refreshes via localStorage.
 *
 * Admin gate: inherited from /admin parent (has_role 'admin').
 */
import { useEffect, useMemo, useState, useCallback } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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

export const Route = createFileRoute("/admin/security-findings")({
  beforeLoad: ({ location }) =>
    requireAdminSession("/admin/security-findings", location.pathname),
  head: () => ({
    meta: [
      { title: "Security Findings · ILWIR Admin" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: SecurityFindingsScreen,
});

type Severity = "critical" | "high" | "medium" | "low" | "info";

type Finding = {
  id: string;
  internal_id: string;
  scanner_name: string;
  severity: Severity;
  title: string;
  description: string;
  status: "open" | "fixed" | "ignored";
  added_at: string;
  updated_at: string;
};

type LinterWarning = {
  id: string;
  code: string; // e.g. "rls_policy_always_true"
  label: string; // e.g. "RLS Policy Always True"
  target: string; // table/extension name
  note?: string;
  seen_at: string;
};

type ScanMeta = {
  last_scan_at: string | null;
  last_scan_status: "idle" | "running" | "ok" | "failed";
  last_scan_note: string;
};

const KEY_FINDINGS = "ilwir:admin:security-findings:v1";
const KEY_LINTER = "ilwir:admin:linter-warnings:v1";
const KEY_META = "ilwir:admin:security-scan-meta:v1";

const SEVERITY_TONE: Record<Severity, string> = {
  critical: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  high: "bg-orange-500/15 text-orange-300 border-orange-500/30",
  medium: "bg-amber-500/15 text-amber-200 border-amber-500/30",
  low: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  info: "bg-slate-500/15 text-slate-300 border-slate-500/30",
};

function readJSON<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJSON<T>(key: string, value: T) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* noop */
  }
}

function nowIso() {
  return new Date().toISOString();
}

function uid() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function SecurityFindingsScreen() {
  const [findings, setFindings] = useState<Finding[]>([]);
  const [warnings, setWarnings] = useState<LinterWarning[]>([]);
  const [detail, setDetail] = useState<Finding | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [meta, setMeta] = useState<ScanMeta>({
    last_scan_at: null,
    last_scan_status: "idle",
    last_scan_note: "",
  });

  // Audit page access (best-effort).
  useEffect(() => {
    logSecurityFindingsAccess({ data: { outcome: "granted" } }).catch(() => {});
  }, []);


  // Hydrate from localStorage
  useEffect(() => {
    setFindings(readJSON<Finding[]>(KEY_FINDINGS, []));
    setWarnings(readJSON<LinterWarning[]>(KEY_LINTER, []));
    setMeta(
      readJSON<ScanMeta>(KEY_META, {
        last_scan_at: null,
        last_scan_status: "idle",
        last_scan_note: "",
      }),
    );
  }, []);

  // Persist
  useEffect(() => writeJSON(KEY_FINDINGS, findings), [findings]);
  useEffect(() => writeJSON(KEY_LINTER, warnings), [warnings]);
  useEffect(() => writeJSON(KEY_META, meta), [meta]);

  const markScan = (status: ScanMeta["last_scan_status"], note = "") => {
    setMeta({ last_scan_at: nowIso(), last_scan_status: status, last_scan_note: note });
  };

  // Counts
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

  // Export full JSON report (includes all details even when empty)
  const exportReport = useCallback(() => {
    const report = {
      generated_at: nowIso(),
      app: "ILWIR Sports",
      scan_meta: meta,
      counts,
      findings, // full detail, never truncated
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

  // CSV export — flat row per finding plus linter warnings appended.
  const exportCsv = useCallback(() => {
    const esc = (v: unknown) => {
      const s = v == null ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows: string[] = [];
    rows.push(
      ["kind", "id", "internal_id", "scanner_name", "severity", "status", "title", "description", "target", "added_at", "updated_at"]
        .join(","),
    );
    for (const f of findings) {
      rows.push([
        "finding", f.id, f.internal_id, f.scanner_name, f.severity, f.status,
        f.title, f.description, "", f.added_at, f.updated_at,
      ].map(esc).join(","));
    }
    for (const w of warnings) {
      rows.push([
        "linter", w.id, w.code, "supabase_linter", "info", "open",
        w.label, w.note ?? "", w.target, w.seen_at, w.seen_at,
      ].map(esc).join(","));
    }
    if (findings.length === 0 && warnings.length === 0) {
      rows.push(["empty", "", "", "", "", "", "No findings or warnings tracked", "", "", nowIso(), nowIso()].map(esc).join(","));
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

  // Manual "Refresh scan" — re-hydrates state from localStorage so other tabs
  // / scanner runs are picked up without a full page reload.
  const refreshScan = useCallback(async () => {
    setRefreshing(true);
    markScan("running", "Manual refresh requested");
    try {
      setFindings(readJSON<Finding[]>(KEY_FINDINGS, []));
      setWarnings(readJSON<LinterWarning[]>(KEY_LINTER, []));
      const fresh = readJSON<ScanMeta>(KEY_META, meta);
      setMeta({ ...fresh, last_scan_at: nowIso(), last_scan_status: "ok", last_scan_note: "Refreshed from storage" });
      toast.success("Scan status refreshed");
    } catch (e) {
      markScan("failed", e instanceof Error ? e.message : "Refresh failed");
      toast.error("Refresh failed");
    } finally {
      setRefreshing(false);
    }
  }, [meta]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 pb-24">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-300/60">
            ILWIR Admin
          </p>
          <h1 className="mt-1 font-display text-3xl font-black text-emerald-50">
            Security Findings
          </h1>
          <p className="mt-1 text-sm text-emerald-100/60">
            Latest scan status, persisted findings, and live linter warnings.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={refreshScan} disabled={refreshing}>
            <RefreshCw className={`mr-2 h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            {refreshing ? "Refreshing…" : "Refresh scan"}
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              markScan("running", "Manual scan started from admin console");
              setTimeout(() => markScan("ok", "Manual scan acknowledged"), 600);
              toast.message("Scan marker updated", {
                description: "Trigger the security scanner tool to ingest fresh data.",
              });
            }}
          >
            <ShieldCheck className="mr-2 h-4 w-4" /> Mark scan
          </Button>
          <Button variant="outline" onClick={exportCsv}>
            <FileText className="mr-2 h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={exportReport}>
            <Download className="mr-2 h-4 w-4" /> Export JSON
          </Button>
        </div>
      </header>

      {/* Scan status */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
          <div>
            <CardTitle className="text-base">Latest scan</CardTitle>
            <CardDescription>
              {meta.last_scan_at
                ? `Last marker: ${new Date(meta.last_scan_at).toLocaleString()}`
                : "No scan recorded yet."}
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

      {/* Findings */}
      <FindingsSection
        findings={findings}
        onAdd={(f) => setFindings((prev) => [f, ...prev])}
        onUpdate={(id, patch) =>
          setFindings((prev) =>
            prev.map((f) =>
              f.id === id ? { ...f, ...patch, updated_at: nowIso() } : f,
            ),
          )
        }
        onRemove={(id) => setFindings((prev) => prev.filter((f) => f.id !== id))}
        onView={setDetail}
      />

      {/* Linter diagnostics */}
      <LinterSection
        warnings={warnings}
        onAdd={(w) => setWarnings((prev) => [w, ...prev])}
        onRemove={(id) => setWarnings((prev) => prev.filter((w) => w.id !== id))}
      />

      <FindingDetailDialog finding={detail} onClose={() => setDetail(null)} />
    </div>
  );
}

function FindingDetailDialog({
  finding,
  onClose,
}: {
  finding: Finding | null;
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
              <div className="grid grid-cols-2 gap-2 text-xs text-emerald-100/70">
                <div>Status: <span className="text-emerald-50">{finding.status}</span></div>
                <div>Added: <span className="text-emerald-50">{new Date(finding.added_at).toLocaleString()}</span></div>
                <div>Updated: <span className="text-emerald-50">{new Date(finding.updated_at).toLocaleString()}</span></div>
                <div>ID: <span className="font-mono text-emerald-50">{finding.id}</span></div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wider text-emerald-100/50">Description</div>
                <p className="mt-1 whitespace-pre-wrap text-emerald-50/90">
                  {finding.description || "No description recorded."}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-500/10 bg-slate-900/40 p-3">
                <div className="text-[11px] uppercase tracking-wider text-emerald-100/50">Remediation guidance</div>
                <ol className="mt-1 list-decimal space-y-1 pl-5 text-emerald-50/90">
                  <li>Confirm the finding is still reproducible in the latest scan.</li>
                  <li>Apply the fix (RLS policy, GRANT, edge function check, etc.).</li>
                  <li>Mark <code>{finding.internal_id}</code> as fixed via the security tool with a short note.</li>
                  <li>Rerun the scanner and verify the finding no longer appears.</li>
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

function ScanStatusBadge({ status }: { status: ScanMeta["last_scan_status"] }) {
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
          : "text-emerald-50";
  return (
    <div className="rounded-lg border border-emerald-500/10 bg-slate-900/40 p-3">
      <div className="text-[11px] uppercase tracking-wider text-emerald-100/50">{label}</div>
      <div className={`mt-1 text-2xl font-bold ${toneCls}`}>{value}</div>
    </div>
  );
}

function FindingsSection({
  findings,
  onAdd,
  onUpdate,
  onRemove,
  onView,
}: {
  findings: Finding[];
  onAdd: (f: Finding) => void;
  onUpdate: (id: string, patch: Partial<Finding>) => void;
  onRemove: (id: string) => void;
  onView: (f: Finding) => void;
}) {
  const [draft, setDraft] = useState({
    internal_id: "",
    scanner_name: "supabase_security_scanner",
    severity: "medium" as Severity,
    title: "",
    description: "",
  });

  const submit = () => {
    if (!draft.internal_id.trim() || !draft.title.trim()) {
      toast.error("internal_id and title are required");
      return;
    }
    const f: Finding = {
      id: uid(),
      internal_id: draft.internal_id.trim(),
      scanner_name: draft.scanner_name.trim() || "supabase_security_scanner",
      severity: draft.severity,
      title: draft.title.trim(),
      description: draft.description.trim(),
      status: "open",
      added_at: nowIso(),
      updated_at: nowIso(),
    };
    onAdd(f);
    setDraft({ ...draft, internal_id: "", title: "", description: "" });
    toast.success("Finding tracked");
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Persisted findings ({findings.length})</CardTitle>
        <CardDescription>
          Track by <code className="text-emerald-300">internal_id</code> so they survive scans and refreshes.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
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
          <div className="rounded-lg border border-dashed border-emerald-500/20 bg-slate-900/30 p-6 text-center text-sm text-emerald-100/60">
            No findings tracked. When persisted findings exist, list them by{" "}
            <code>internal_id</code> above. Reports still export with full details when this list is empty.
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
                      <span className="font-medium text-emerald-50">{f.title}</span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-emerald-100/60">
                      {f.scanner_name} · {f.internal_id}
                    </div>
                    {f.description && (
                      <p className="mt-1 text-sm text-emerald-100/70">{f.description}</p>
                    )}
                  </div>
                  <div className="flex gap-1">
                    <Select
                      value={f.status}
                      onValueChange={(v) =>
                        onUpdate(f.id, { status: v as Finding["status"] })
                      }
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

function LinterSection({
  warnings,
  onAdd,
  onRemove,
}: {
  warnings: LinterWarning[];
  onAdd: (w: LinterWarning) => void;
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
      id: uid(),
      code: draft.code,
      label: draft.label,
      target: draft.target.trim(),
      note: draft.note.trim() || undefined,
      seen_at: nowIso(),
    });
    setDraft({ ...draft, target: "", note: "" });
    toast.success("Linter warning tracked");
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <AlertTriangle className="h-4 w-4 text-amber-300" />
          Linter diagnostics ({warnings.length})
        </CardTitle>
        <CardDescription>
          Non-persisted warnings (e.g. RLS Policy Always True, Extension in Public). Tracked across
          refreshes so they don't get lost between scans.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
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
          <div className="rounded-lg border border-dashed border-emerald-500/20 bg-slate-900/30 p-6 text-center text-sm text-emerald-100/60">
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
                    <span className="font-mono text-xs text-emerald-100/70">{w.target}</span>
                  </div>
                  {w.note && (
                    <p className="mt-1 text-sm text-emerald-100/70">{w.note}</p>
                  )}
                  <div className="mt-1 text-[11px] text-emerald-100/40">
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
