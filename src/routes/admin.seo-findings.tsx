/**
 * /admin/seo-findings — admin registry of tracked SEO findings.
 *
 * Features: filters (category/severity/status/evidence/date), evidence
 * preview modal, approval workflow, CSV + PDF export, trigger CI audit.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useMemo, useState } from "react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  listSeoFindings,
  refreshSeoFindings,
  exportSeoFindingsCsv,
  approveSeoFinding,
  fetchEvidence,
  triggerCiSeoAudit,
  getCiSeoAuditStatus,
  type SeoFinding,
  type FindingApproval,
  type CiRunStatus,
} from "@/lib/seo-findings.functions";
import { AdminTabDiagnostics, AdminTabOnboarding } from "@/components/admin/AdminTabDiagnostics";
import { SeoTabsQuickLinks } from "@/components/admin/SeoTabsQuickLinks";

function CiRunPill({ run }: { run: CiRunStatus | null }) {
  if (!run) return null;
  const map: Record<string, { label: string; cls: string }> = {
    unconfigured: {
      label: "CI: not configured",
      cls: "bg-slate-800 text-slate-300 border-slate-600",
    },
    none: { label: "CI: no runs yet", cls: "bg-slate-800 text-slate-300 border-slate-600" },
    queued: { label: "CI: queued", cls: "bg-amber-900/50 text-amber-200 border-amber-700" },
    in_progress: { label: "CI: running", cls: "bg-sky-900/50 text-foreground border-sky-700" },
    completed:
      run.conclusion === "success"
        ? { label: "CI: succeeded", cls: "bg-emerald-900/50 text-muted-foreground border-emerald-700" }
        : run.conclusion === "failure"
          ? { label: "CI: failed", cls: "bg-rose-900/50 text-rose-200 border-rose-700" }
          : {
              label: `CI: ${run.conclusion ?? "completed"}`,
              cls: "bg-slate-800 text-slate-200 border-slate-600",
            },
    unknown: { label: "CI: status unknown", cls: "bg-slate-800 text-slate-300 border-slate-600" },
  };
  const m = map[run.status] ?? map.unknown;
  const ts = run.updated_at ? new Date(run.updated_at).toLocaleTimeString() : "";
  const inner = (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wide ${m.cls}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {m.label}
      {ts && <span className="font-normal normal-case opacity-70">· {ts}</span>}
    </span>
  );
  return run.html_url ? (
    <a href={run.html_url} target="_blank" rel="noopener noreferrer" title={`Run #${run.id ?? ""}`}>
      {inner}
    </a>
  ) : (
    inner
  );
}

export const Route = createFileRoute("/admin/seo-findings")({
  head: () => ({
    meta: [
      { title: "SEO Findings · ILWIR Admin" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: SeoFindingsAdmin,
});

const severityColor: Record<string, string> = {
  low: "bg-slate-700 text-slate-200",
  mid: "bg-amber-900/60 text-amber-200",
  high: "bg-orange-900/60 text-orange-200",
  critical: "bg-rose-900/60 text-rose-200",
};
const statusColor: Record<string, string> = {
  fixed: "bg-emerald-900/60 text-muted-foreground",
  failing: "bg-rose-900/60 text-rose-200",
  pending: "bg-sky-900/60 text-foreground",
  ignored: "bg-slate-700 text-slate-300",
};

type EvidenceData = {
  url: string;
  status: number;
  contentType: string;
  body: string;
  title: string | null;
  metaTags: { name: string; content: string }[];
};

function SeoFindingsAdmin() {
  const list = useServerFn(listSeoFindings);
  const refresh = useServerFn(refreshSeoFindings);
  const exportCsv = useServerFn(exportSeoFindingsCsv);
  const approve = useServerFn(approveSeoFinding);
  const getEvidence = useServerFn(fetchEvidence);
  const triggerAudit = useServerFn(triggerCiSeoAudit);
  const getCiStatus = useServerFn(getCiSeoAuditStatus);
  const [ciRun, setCiRun] = useState<CiRunStatus | null>(null);

  const [findings, setFindings] = useState<SeoFinding[]>([]);
  const [updatedAt, setUpdatedAt] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [fCategory, setFCategory] = useState("");
  const [fSeverity, setFSeverity] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [fEvidence, setFEvidence] = useState<"" | "with" | "without">("");
  const [fFrom, setFFrom] = useState("");
  const [fTo, setFTo] = useState("");

  // Modals
  const [evidenceFor, setEvidenceFor] = useState<SeoFinding | null>(null);
  const [evidence, setEvidence] = useState<EvidenceData | null>(null);
  const [evidenceLoading, setEvidenceLoading] = useState(false);

  const [approveFor, setApproveFor] = useState<SeoFinding | null>(null);
  const [approverLabel, setApproverLabel] = useState("");
  const [approverNotes, setApproverNotes] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await list();
      setFindings(res.findings);
      setUpdatedAt(res.updated_at);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load findings");
    } finally {
      setLoading(false);
    }
  }, [list]);

  useEffect(() => {
    void load();
  }, [load]);

  // Poll CI run status: every 15s when active, every 60s when idle.
  useEffect(() => {
    let cancelled = false;
    let prevId: number | null = null;
    let prevStatus = "";
    const tick = async () => {
      try {
        const s = await getCiStatus();
        if (cancelled) return;
        setCiRun(s);
        // If a run just completed (status changed to completed), refresh table.
        if (s.id && (s.id !== prevId || (prevStatus !== "completed" && s.status === "completed"))) {
          if (prevStatus && prevStatus !== "completed" && s.status === "completed") {
            void load();
          }
          prevId = s.id;
          prevStatus = s.status;
        }
      } catch {
        /* ignore */
      }
    };
    void tick();
    const active = () => ciRun && (ciRun.status === "queued" || ciRun.status === "in_progress");
    const id = setInterval(tick, active() ? 15000 : 60000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [getCiStatus, load, ciRun]);

  const categories = useMemo(
    () => Array.from(new Set(findings.map((f) => f.category))).sort(),
    [findings],
  );

  const visible = useMemo(() => {
    const fromTs = fFrom ? new Date(fFrom).getTime() : null;
    const toTs = fTo ? new Date(fTo).getTime() + 86400_000 : null;
    return findings.filter((f) => {
      if (fCategory && f.category !== fCategory) return false;
      if (fSeverity && f.severity !== fSeverity) return false;
      if (fStatus && f.status !== fStatus) return false;
      if (fEvidence === "with" && !f.evidence_url) return false;
      if (fEvidence === "without" && f.evidence_url) return false;
      if (fromTs || toTs) {
        const t = f.last_checked ? new Date(f.last_checked).getTime() : 0;
        if (fromTs && t < fromTs) return false;
        if (toTs && t > toTs) return false;
      }
      return true;
    });
  }, [findings, fCategory, fSeverity, fStatus, fEvidence, fFrom, fTo]);

  const onRefresh = async () => {
    setBusy("refresh");
    setError(null);
    try {
      const res = await refresh();
      setFindings(res.findings);
      setUpdatedAt(res.updated_at);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Refresh failed");
    } finally {
      setBusy(null);
    }
  };

  const onTriggerAudit = async () => {
    setBusy("audit");
    setError(null);
    setNotice(null);
    try {
      const res = await triggerAudit();
      setNotice(
        `CI SEO audit dispatched on ${res.ref}${res.latest ? ` — run #${res.latest.id}` : ""}.`,
      );
      // Optimistic run state; the poller will replace it shortly.
      setCiRun({
        id: res.latest?.id ?? null,
        status: "queued",
        conclusion: null,
        html_url: res.latest?.html_url ?? null,
        created_at: res.latest?.created_at ?? new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      setTimeout(
        () =>
          void getCiStatus()
            .then(setCiRun)
            .catch(() => {}),
        3000,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Trigger failed");
    } finally {
      setBusy(null);
    }
  };

  const onExportCsv = async () => {
    setBusy("csv");
    setError(null);
    try {
      const res = await exportCsv({ data: { onlyFailing: fStatus === "failing" } });
      downloadBlob(res.csv, res.filename, "text/csv;charset=utf-8");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(null);
    }
  };

  const onExportPdf = () => {
    setBusy("pdf");
    try {
      const doc = new jsPDF({ orientation: "landscape" });
      doc.setFontSize(14);
      doc.text("ILWIR — SEO Findings Report", 14, 14);
      doc.setFontSize(9);
      doc.text(
        `Generated ${new Date().toLocaleString()} · ${visible.length} of ${findings.length} findings`,
        14,
        20,
      );
      const rows = visible.map((f) => [
        f.id,
        f.category,
        f.severity,
        f.status,
        f.last_checked ? new Date(f.last_checked).toLocaleString() : "—",
        f.evidence_url ?? "",
        f.change_summary ?? "",
        (f.approvals ?? [])
          .map((a) => `${a.approver_label} @ ${new Date(a.approved_at).toLocaleDateString()}`)
          .join("; ") ||
          f.approved_by ||
          "—",
      ]);
      autoTable(doc, {
        startY: 26,
        head: [
          [
            "ID",
            "Category",
            "Severity",
            "Status",
            "Last checked",
            "Evidence",
            "Change",
            "Approvers",
          ],
        ],
        body: rows,
        styles: { fontSize: 7, cellPadding: 2, overflow: "linebreak" },
        headStyles: { fillColor: [30, 41, 59] },
        columnStyles: { 5: { cellWidth: 50 }, 6: { cellWidth: 60 }, 7: { cellWidth: 45 } },
      });
      doc.save(`seo-findings-${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "PDF export failed");
    } finally {
      setBusy(null);
    }
  };

  const openEvidence = async (f: SeoFinding) => {
    setEvidenceFor(f);
    setEvidence(null);
    setEvidenceLoading(true);
    try {
      const res = await getEvidence({ data: { url: f.evidence_url } });
      setEvidence(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load evidence");
      setEvidenceFor(null);
    } finally {
      setEvidenceLoading(false);
    }
  };

  const submitApproval = async () => {
    if (!approveFor || !approverLabel.trim()) return;
    setBusy("approve");
    try {
      const a = await approve({
        data: {
          finding_id: approveFor.id,
          approver_label: approverLabel.trim(),
          notes: approverNotes.trim() || undefined,
        },
      });
      setFindings((prev) =>
        prev.map((f) =>
          f.id === approveFor.id ? { ...f, approvals: [a, ...(f.approvals ?? [])] } : f,
        ),
      );
      setApproveFor(null);
      setApproverLabel("");
      setApproverNotes("");
      setNotice("Approval recorded.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Approval failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl p-6 text-pearl">
      <SeoTabsQuickLinks current="/admin/seo-findings" />
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">SEO Findings Registry</h1>
          <p className="mt-1 text-sm text-mist">
            Last updated {updatedAt ? new Date(updatedAt).toLocaleString() : "—"} ·{" "}
            {findings.length} tracked · {findings.filter((f) => f.status === "failing").length}{" "}
            failing
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onTriggerAudit}
            disabled={busy !== null}
            className="rounded-full border border-sky-700 bg-sky-900/40 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-foreground disabled:opacity-50"
          >
            {busy === "audit" ? "Dispatching…" : "Trigger CI audit"}
          </button>
          <CiRunPill run={ciRun} />

          <button
            onClick={onRefresh}
            disabled={busy !== null}
            className="rounded-full border border-emerald-700 bg-emerald-900/40 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground disabled:opacity-50"
          >
            {busy === "refresh" ? "Refreshing…" : "Refresh"}
          </button>
          <button
            onClick={onExportCsv}
            disabled={busy !== null || findings.length === 0}
            className="rounded-full border border-border bg-card px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-pearl disabled:opacity-50"
          >
            {busy === "csv" ? "Exporting…" : "Export CSV"}
          </button>
          <button
            onClick={onExportPdf}
            disabled={busy !== null || visible.length === 0}
            className="rounded-full border border-border bg-card px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-pearl disabled:opacity-50"
          >
            {busy === "pdf" ? "Building…" : "Export PDF"}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl border border-border bg-card p-3 md:grid-cols-6">
        <Select
          label="Category"
          value={fCategory}
          onChange={setFCategory}
          options={["", ...categories]}
        />
        <Select
          label="Severity"
          value={fSeverity}
          onChange={setFSeverity}
          options={["", "low", "mid", "high", "critical"]}
        />
        <Select
          label="Status"
          value={fStatus}
          onChange={setFStatus}
          options={["", "fixed", "failing", "pending", "ignored"]}
        />
        <Select
          label="Evidence"
          value={fEvidence}
          onChange={(v) => setFEvidence(v as "" | "with" | "without")}
          options={["", "with", "without"]}
        />
        <DateInput label="From" value={fFrom} onChange={setFFrom} />
        <DateInput label="To" value={fTo} onChange={setFTo} />
      </div>

      <AdminTabDiagnostics
        tabName="SEO Findings"
        filters={{
          category: fCategory,
          severity: fSeverity,
          status: fStatus,
          evidence: fEvidence,
          from: fFrom,
          to: fTo,
        }}
        lastFetchedAt={updatedAt || null}
        hasData={findings.length > 0}
        visibleCount={visible.length}
        totalCount={findings.length}
        isFetching={loading || busy === "refresh"}
        error={error}
        onReload={() => void load()}
      />

      {error && (
        <div className="mb-3 mt-3 rounded-lg border border-rose-700 bg-rose-900/30 px-4 py-2 text-sm text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-3 mt-3 rounded-lg border border-emerald-700 bg-emerald-900/30 px-4 py-2 text-sm text-muted-foreground">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="mt-4 rounded-xl border border-border bg-card p-8 text-center text-mist">
          Loading…
        </div>
      ) : findings.length === 0 ? (
        <AdminTabOnboarding
          title="No SEO findings tracked yet"
          description="Findings are produced by the CI SEO audit. Once a run completes, every failing check (missing meta, thin pages, broken canonical, etc.) appears here with severity, evidence and an approval workflow."
          steps={[
            {
              title: "Trigger CI audit",
              body: "Click Trigger CI audit (top right) to dispatch a workflow run. It usually finishes in 2–4 minutes.",
            },
            {
              title: "Wait for the run",
              body: "The CI pill shows queued → running → succeeded. The table auto-refreshes when the run completes.",
            },
            {
              title: "Triage findings",
              body: "Open Evidence to see the offending HTML, then Approve once a finding is fixed in code.",
            },
          ]}
          actions={[
            { label: "Trigger CI audit", onClick: () => void onTriggerAudit(), primary: true },
            { label: "Refresh now", onClick: () => void onRefresh() },
            { label: "Open SEO Insights", href: "/admin/seo-insights" },
          ]}
        />
      ) : visible.length === 0 ? (
        <div className="mt-4 rounded-xl border border-border bg-card p-8 text-center text-sm text-mist">
          No findings match these filters.{" "}
          <button
            type="button"
            onClick={() => {
              setFCategory("");
              setFSeverity("");
              setFStatus("");
              setFEvidence("");
              setFFrom("");
              setFTo("");
            }}
            className="ml-1 text-sky-300 underline hover:text-foreground"
          >
            Clear all filters ({findings.length} total)
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-card text-xs uppercase tracking-wide text-mist">
              <tr>
                <th className="px-3 py-2">Finding</th>
                <th className="px-3 py-2">Category</th>
                <th className="px-3 py-2">Sev</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Last checked</th>
                <th className="px-3 py-2">Approvals</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((f) => (
                <tr key={f.id} className="border-t border-border align-top">
                  <td className="px-3 py-3">
                    <div className="font-semibold">{f.name}</div>
                    <div className="mt-0.5 text-[11px] text-mist">{f.id}</div>
                    {f.change_summary && (
                      <div className="mt-1 text-[11px] text-mist">{f.change_summary}</div>
                    )}
                  </td>
                  <td className="px-3 py-3 text-xs text-mist">{f.category}</td>
                  <td className="px-3 py-3">
                    <Pill className={severityColor[f.severity]}>{f.severity}</Pill>
                  </td>
                  <td className="px-3 py-3">
                    <Pill className={statusColor[f.status]}>{f.status}</Pill>
                  </td>
                  <td className="px-3 py-3 text-xs text-mist">
                    {f.last_checked ? new Date(f.last_checked).toLocaleString() : "—"}
                  </td>
                  <td className="px-3 py-3 text-xs">
                    {(f.approvals ?? []).length === 0 ? (
                      <span className="text-mist">—</span>
                    ) : (
                      <ul className="space-y-0.5">
                        {(f.approvals ?? []).slice(0, 3).map((a) => (
                          <li key={a.id}>
                            <span className="text-pearl">{a.approver_label}</span>
                            <span className="text-mist">
                              {" "}
                              · {new Date(a.approved_at).toLocaleDateString()}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      <button
                        onClick={() => openEvidence(f)}
                        disabled={!f.evidence_url}
                        className="rounded-md border border-border bg-background px-2 py-1 text-[11px] text-pearl disabled:opacity-40"
                      >
                        Evidence
                      </button>
                      <button
                        onClick={() => {
                          setApproveFor(f);
                          setApproverLabel("");
                          setApproverNotes("");
                        }}
                        className="rounded-md border border-emerald-700 bg-emerald-900/30 px-2 py-1 text-[11px] text-muted-foreground"
                      >
                        Approve
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Evidence modal */}
      <Dialog open={!!evidenceFor} onOpenChange={(o) => !o && setEvidenceFor(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Evidence · {evidenceFor?.name}</DialogTitle>
            <DialogDescription>
              {evidenceFor?.evidence_url && (
                <a
                  href={evidenceFor.evidence_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-emerald-300 underline-offset-2 hover:underline"
                >
                  {evidenceFor.evidence_url} ↗
                </a>
              )}
            </DialogDescription>
          </DialogHeader>
          {evidenceLoading ? (
            <div className="py-8 text-center text-mist">Fetching evidence…</div>
          ) : evidence ? (
            <div className="space-y-3 text-sm">
              <div className="text-xs text-mist">
                HTTP {evidence.status} · {evidence.contentType}
                {evidence.title ? ` · ${evidence.title}` : ""}
              </div>
              {evidence.metaTags.length > 0 && (
                <details open className="rounded-md border border-border bg-background p-2">
                  <summary className="cursor-pointer text-xs font-semibold text-mist">
                    Meta tags ({evidence.metaTags.length})
                  </summary>
                  <ul className="mt-2 max-h-40 space-y-1 overflow-auto text-[11px]">
                    {evidence.metaTags.map((m, i) => (
                      <li key={i}>
                        <span className="text-emerald-300">{m.name}</span>:{" "}
                        <span className="text-pearl">{m.content}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <details className="rounded-md border border-border bg-background p-2">
                <summary className="cursor-pointer text-xs font-semibold text-mist">
                  Raw response (truncated)
                </summary>
                <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-all text-[10px] text-pearl">
                  {evidence.body}
                </pre>
              </details>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Approval modal */}
      <Dialog open={!!approveFor} onOpenChange={(o) => !o && setApproveFor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Approve fix · {approveFor?.name}</DialogTitle>
            <DialogDescription>
              Recorded approver, timestamp, and optional notes. Required before this fix is treated
              as passing.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <label className="block text-xs">
              <span className="text-mist">Approver name / role</span>
              <input
                value={approverLabel}
                onChange={(e) => setApproverLabel(e.target.value)}
                placeholder="e.g. Yusuf (Tech Lead)"
                className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-pearl"
              />
            </label>
            <label className="block text-xs">
              <span className="text-mist">Notes (optional)</span>
              <textarea
                value={approverNotes}
                onChange={(e) => setApproverNotes(e.target.value)}
                rows={4}
                className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-pearl"
              />
            </label>
            <ApprovalsList approvals={approveFor?.approvals ?? []} />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setApproveFor(null)}
                className="rounded-md border border-border bg-background px-3 py-1.5 text-xs text-pearl"
              >
                Cancel
              </button>
              <button
                onClick={submitApproval}
                disabled={!approverLabel.trim() || busy === "approve"}
                className="rounded-md border border-emerald-700 bg-emerald-900/40 px-3 py-1.5 text-xs font-semibold text-muted-foreground disabled:opacity-50"
              >
                {busy === "approve" ? "Saving…" : "Save approval"}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <p className="mt-4 text-[11px] text-mist">
        Source of truth: <code>public/seo-findings.json</code>. CI trigger requires{" "}
        <code>GITHUB_TOKEN</code> and <code>GITHUB_REPO</code> secrets.
      </p>
    </div>
  );
}

function Pill({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${className ?? ""}`}
    >
      {children}
    </span>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
}) {
  return (
    <label className="block text-[11px] uppercase tracking-wide text-mist">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs text-pearl"
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {o === "" ? "All" : o}
          </option>
        ))}
      </select>
    </label>
  );
}

function DateInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block text-[11px] uppercase tracking-wide text-mist">
      {label}
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs text-pearl"
      />
    </label>
  );
}

function ApprovalsList({ approvals }: { approvals: FindingApproval[] }) {
  if (approvals.length === 0) return null;
  return (
    <div className="rounded-md border border-border bg-background p-2">
      <div className="mb-1 text-[11px] font-semibold uppercase text-mist">
        Prior approvals ({approvals.length})
      </div>
      <ul className="space-y-1 text-[11px]">
        {approvals.map((a) => (
          <li key={a.id} className="text-pearl">
            {a.approver_label}
            <span className="text-mist"> · {new Date(a.approved_at).toLocaleString()}</span>
            {a.notes && <div className="text-mist">“{a.notes}”</div>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function downloadBlob(data: string, filename: string, type: string) {
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
