import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { listReports, resolveReport } from "@/lib/admin.functions";
import { AdminTabGuide } from "@/components/admin/AdminTabGuide";
import { Button } from "@/components/ui/button";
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, Flag } from "lucide-react";

export const Route = createFileRoute("/admin/reports")({
  head: () => ({
    meta: [
      { title: "Reports · Admin · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: ReportsPage,
});

const STATUSES = ["open", "reviewing", "resolved", "dismissed"] as const;
type Status = (typeof STATUSES)[number];

// DB enum: user,club,session,tournament,product,message,gallery_item
const TYPE_FILTERS = [
  { value: "all", label: "All types" },
  { value: "session", label: "Session" },
  { value: "user", label: "Profile" },
  { value: "gallery_item", label: "Comment / Media" },
  { value: "message", label: "DM" },
  { value: "club", label: "Club" },
  { value: "tournament", label: "Tournament" },
  { value: "product", label: "Product" },
] as const;

type Severity = "Low" | "Medium" | "High" | "Critical";

const SEV_STYLES: Record<Severity, string> = {
  Low: "bg-emerald-900/40 text-emerald-200 ring-emerald-700/40",
  Medium: "bg-amber-900/40 text-amber-200 ring-amber-700/40",
  High: "bg-orange-900/40 text-orange-200 ring-orange-700/40",
  Critical: "bg-red-900/50 text-red-200 ring-red-700/50",
};

function deriveSeverity(r: any): Severity {
  const txt = `${r.reason ?? ""} ${r.details ?? ""}`.toLowerCase();
  if (/(csam|child|terror|weapon|suicide|self.?harm|threat|violence|doxx|gore)/.test(txt))
    return "Critical";
  if (/(harass|hate|racist|stalk|impersonat|scam|fraud|nud|sex)/.test(txt))
    return "High";
  if (r.target_type === "user" || /(spam|abuse|inappropriate|offensive)/.test(txt))
    return "Medium";
  return "Low";
}

const PAGE_SIZE = 20;

function ReportsPage() {
  const [status, setStatus] = useState<Status | "all">("open");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<Record<string, boolean>>({});

  // resolve dialog state
  const [dialog, setDialog] = useState<{
    open: boolean;
    ids: string[];
    next: "reviewing" | "resolved" | "dismissed";
  }>({ open: false, ids: [], next: "resolved" });
  const [note, setNote] = useState("");

  const listFn = useServerFn(listReports);
  const resolveFn = useServerFn(resolveReport);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["admin-reports", status],
    queryFn: () =>
      listFn({ data: status === "all" ? {} : { status: status as Status } }),
  });

  const filtered = useMemo(() => {
    const rows = (data ?? []) as any[];
    if (typeFilter === "all") return rows;
    return rows.filter((r) => r.target_type === typeFilter);
  }, [data, typeFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageRows = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  const mut = useMutation({
    mutationFn: async (v: { ids: string[]; status: Status; note?: string }) => {
      for (const id of v.ids) {
        await resolveFn({ data: { id, status: v.status, note: v.note } });
      }
    },
    onSuccess: (_d, v) => {
      toast.success(`Updated ${v.ids.length} report${v.ids.length === 1 ? "" : "s"}`);
      setSelected({});
      qc.invalidateQueries({ queryKey: ["admin-reports"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const selectedIds = Object.entries(selected)
    .filter(([, v]) => v)
    .map(([k]) => k);

  function openDialog(ids: string[], next: "reviewing" | "resolved" | "dismissed") {
    setNote("");
    setDialog({ open: true, ids, next });
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 md:px-8">
      <div className="flex items-center gap-3">
        <Flag className="h-6 w-6 text-emerald-300" />
        <h1 className="font-display text-2xl font-bold text-emerald-50">Reports</h1>
      </div>
      <p className="-mt-2 text-xs text-emerald-200/60">
        Triage flagged content: review the reported item, mark Reviewing while you
        investigate, then Resolve (action taken) or Dismiss (no violation) with a
        moderator note. Bulk-actions apply the same decision to every selected row.
      </p>

      <AdminTabGuide
        storageKey="reports"
        title="Moderation workflow"
        summary="Open → Reviewing → Resolved/Dismissed. Severity is auto-derived from the report's reason text; treat Critical as same-day."
        bullets={[
          "Click a row to expand the reported content and the reporter's note.",
          "Use type and status filters to focus a queue; pagination is 20/page.",
          "Bulk resolve/dismiss writes one row at a time via the same server function as single actions.",
        ]}
      />

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-900/40 bg-emerald-950/30 p-3">
        <div className="flex flex-wrap gap-1">
          {(["all", ...STATUSES] as const).map((s) => (
            <button
              key={s}
              onClick={() => { setStatus(s as any); setPage(0); }}
              className={`rounded-full px-3 py-1 text-[11px] uppercase tracking-wider ${
                status === s
                  ? "bg-emerald-500/20 text-emerald-100 ring-1 ring-emerald-400/40"
                  : "bg-black/30 text-emerald-200/60 ring-1 ring-emerald-900/40"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
        <select
          value={typeFilter}
          onChange={(e) => { setTypeFilter(e.target.value); setPage(0); }}
          className="ml-auto h-8 rounded-md border bg-background px-2 text-xs"
        >
          {TYPE_FILTERS.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {selectedIds.length > 0 && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-700/40 bg-emerald-900/20 px-3 py-2 text-xs">
          <span className="text-emerald-100">
            {selectedIds.length} selected
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => openDialog(selectedIds, "resolved")}
            >
              Bulk Resolve
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => openDialog(selectedIds, "dismissed")}
            >
              Bulk Dismiss
            </Button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-emerald-900/40 bg-emerald-950/20">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8">
                <input
                  type="checkbox"
                  aria-label="Select all on page"
                  checked={pageRows.length > 0 && pageRows.every((r) => selected[r.id])}
                  onChange={(e) => {
                    const next = { ...selected };
                    for (const r of pageRows) next[r.id] = e.target.checked;
                    setSelected(next);
                  }}
                />
              </TableHead>
              <TableHead className="w-6" />
              <TableHead>Severity</TableHead>
              <TableHead>Type · Reason</TableHead>
              <TableHead>Reporter</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>When</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-emerald-200/50">
                  Loading…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && pageRows.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-emerald-200/50">
                  No reports.
                </TableCell>
              </TableRow>
            )}
            {pageRows.map((r) => {
              const isOpen = !!expanded[r.id];
              const sev = deriveSeverity(r);
              return (
                <FragmentRow key={r.id} isOpen={isOpen}>
                  <TableRow>
                    <TableCell>
                      <input
                        type="checkbox"
                        aria-label={`Select report ${r.id}`}
                        checked={!!selected[r.id]}
                        onChange={(e) =>
                          setSelected((s) => ({ ...s, [r.id]: e.target.checked }))
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        onClick={() =>
                          setExpanded((s) => ({ ...s, [r.id]: !s[r.id] }))
                        }
                        className="text-emerald-200/70 hover:text-emerald-100"
                        aria-label={isOpen ? "Collapse" : "Expand"}
                      >
                        {isOpen ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </button>
                    </TableCell>
                    <TableCell>
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ring-1 ${SEV_STYLES[sev]}`}
                      >
                        {sev}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="text-sm text-emerald-50">
                        <span className="text-amber-300/80">{r.target_type}</span>
                        <span className="text-emerald-200/40"> · </span>
                        {r.reason}
                      </div>
                      <div className="text-[11px] text-emerald-200/40">
                        target {String(r.target_id).slice(0, 8)}…
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-emerald-200/70">
                      {r.reporter?.display_name ||
                        r.reporter?.username ||
                        String(r.reporter_id).slice(0, 8)}
                    </TableCell>
                    <TableCell className="text-xs">{r.status}</TableCell>
                    <TableCell className="text-xs text-emerald-200/60">
                      {new Date(r.created_at).toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        {(["reviewing", "resolved", "dismissed"] as const).map(
                          (next) => (
                            <Button
                              key={next}
                              size="sm"
                              variant="outline"
                              disabled={mut.isPending}
                              onClick={() => {
                                if (next === "reviewing") {
                                  mut.mutate({ ids: [r.id], status: next });
                                } else {
                                  openDialog([r.id], next);
                                }
                              }}
                            >
                              {next}
                            </Button>
                          ),
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                  {isOpen && (
                    <TableRow key={`${r.id}-exp`}>
                      <TableCell colSpan={8} className="bg-black/30">
                        <div className="space-y-2 px-2 py-3 text-xs text-emerald-100/80">
                          <div>
                            <span className="font-semibold text-emerald-200/80">
                              Reporter note:
                            </span>{" "}
                            {r.details || (
                              <span className="text-emerald-200/40">(none)</span>
                            )}
                          </div>
                          <div>
                            <span className="font-semibold text-emerald-200/80">
                              Target:
                            </span>{" "}
                            <code className="rounded bg-emerald-950/60 px-1 py-0.5">
                              {r.target_type}:{r.target_id}
                            </code>
                          </div>
                          {r.resolution_note && (
                            <div>
                              <span className="font-semibold text-emerald-200/80">
                                Moderator note:
                              </span>{" "}
                              {r.resolution_note}
                            </div>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between text-xs text-emerald-200/60">
        <div>
          {filtered.length > 0
            ? `Showing ${page * PAGE_SIZE + 1}–${Math.min(
                (page + 1) * PAGE_SIZE,
                filtered.length,
              )} of ${filtered.length}`
            : "0 results"}
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={page === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            Previous
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={page + 1 >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      </div>

      <Dialog
        open={dialog.open}
        onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialog.next === "resolved" ? "Resolve" : "Dismiss"}{" "}
              {dialog.ids.length} report{dialog.ids.length === 1 ? "" : "s"}
            </DialogTitle>
            <DialogDescription>
              Add an optional moderator note. It's stored on each report and visible
              to other moderators.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What did you decide and why? (optional)"
            rows={4}
            maxLength={500}
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDialog((d) => ({ ...d, open: false }))}
            >
              Cancel
            </Button>
            <Button
              disabled={mut.isPending}
              onClick={() => {
                mut.mutate({
                  ids: dialog.ids,
                  status: dialog.next,
                  note: note.trim() || undefined,
                });
                setDialog((d) => ({ ...d, open: false }));
              }}
            >
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
