import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  listAuditLog,
  getVersionDiff,
  retryScheduledPublishes,
  getMyStorePerms,
} from "@/lib/store-admin.functions";
import {
  ScrollText,
  Rocket,
  Undo2,
  Pencil,
  Plus,
  Trash2,
  Clock,
  Search,
  Download,
  X,
  GitCompare,
  AlertTriangle,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { toast } from "sonner";
import { csvCell } from "@/lib/csv";

export const Route = createFileRoute("/admin/store/audit")({ component: AuditPage });

const ICONS: Record<string, any> = {
  deploy: Rocket,
  rollback: Undo2,
  insert: Plus,
  update: Pencil,
  delete: Trash2,
  scheduled_publish: Clock,
  scheduled_publish_failed: AlertTriangle,
};
const COLORS: Record<string, string> = {
  deploy: "text-emerald-300",
  rollback: "text-amber-300",
  insert: "text-sky-300",
  update: "text-violet-300",
  delete: "text-rose-300",
  scheduled_publish: "text-teal-300",
  scheduled_publish_failed: "text-rose-300",
  order_pricing_refused: "text-amber-400 font-bold",
};
const ACTIONS = [
  "",
  "deploy",
  "rollback",
  "insert",
  "update",
  "delete",
  "scheduled_publish",
  "scheduled_publish_failed",
  "order_pricing_refused",
];
const ENTITIES = [
  "",
  "order",
  "products",
  "product_variants",
  "product_images",
  "store_collections",
  "store_homepage_sections",
  "store_versions",
  "store_deployment",
  "discount_codes",
  "product_xp_rules",
  "cron",
];

function csvEscape(v: any): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "string" ? v : JSON.stringify(v);
  // Formula-neutralised, not just quoted: product titles reach this export.
  return csvCell(s);
}

function AuditPage() {
  const fetchLog = useServerFn(listAuditLog);
  const fetchPerms = useServerFn(getMyStorePerms);
  const retryFn = useServerFn(retryScheduledPublishes);
  const qc = useQueryClient();

  const [search, setSearch] = useState("");
  const [action, setAction] = useState("");
  const [entity, setEntity] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [diffEntry, setDiffEntry] = useState<any | null>(null);

  const params = useMemo(
    () => ({
      page,
      pageSize,
      ...(search ? { search } : {}),
      ...(action ? { action } : {}),
      ...(entity ? { entity } : {}),
      ...(from ? { from: new Date(from).toISOString() } : {}),
      ...(to ? { to: new Date(to).toISOString() } : {}),
    }),
    [page, pageSize, search, action, entity, from, to],
  );

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["store-audit-log", params],
    queryFn: () => fetchLog({ data: params }),
    refetchInterval: 15000,
  });
  const { data: permsData } = useQuery({
    queryKey: ["store-perms"],
    queryFn: () => fetchPerms(),
  });

  const result = (data ?? { rows: [], total: 0, page: 1, pageSize, hasMore: false }) as {
    rows: any[];
    total: number;
    page: number;
    pageSize: number;
    hasMore: boolean;
  };
  const rows = Array.isArray(result) ? (result as any[]) : result.rows;
  const total = Array.isArray(result) ? rows.length : result.total;
  const hasMore = Array.isArray(result) ? false : result.hasMore;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const retryMut = useMutation({
    mutationFn: () => retryFn({}),
    onSuccess: () => {
      toast.success("Scheduled publish re-run queued");
      qc.invalidateQueries({ queryKey: ["store-audit-log"] });
      qc.invalidateQueries({ queryKey: ["store-schedule"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Retry failed"),
  });

  const exportCsv = () => {
    const header = [
      "created_at",
      "action",
      "entity",
      "entity_id",
      "actor",
      "label",
      "before",
      "after",
    ];
    const lines = [header.join(",")];
    for (const r of rows) {
      const label =
        r.after?.label ??
        r.after?.title ??
        r.after?.slug ??
        r.before?.label ??
        r.before?.title ??
        "";
      lines.push(
        [
          new Date(r.created_at).toISOString(),
          r.action,
          r.entity,
          r.entity_id ?? "",
          r.actor ?? "system",
          label,
          r.before,
          r.after,
        ]
          .map(csvEscape)
          .join(","),
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `store-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const clearFilters = () => {
    setSearch("");
    setAction("");
    setEntity("");
    setFrom("");
    setTo("");
    setPage(1);
  };
  const hasFilters = search || action || entity || from || to;
  const canDeploy = permsData?.perms?.deploy ?? false;

  return (
    <div className="p-6 md:p-10">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <ScrollText className="h-6 w-6 text-emerald-300" />
        <h1 className="font-display text-2xl font-bold text-foreground">Audit log</h1>
        <span className="text-xs text-muted-foreground">
          {total} {total === 1 ? "entry" : "entries"} · page {page}/{totalPages}
          {isFetching && " · syncing…"}
        </span>
        <button
          onClick={exportCsv}
          disabled={!rows.length}
          className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground hover:bg-emerald-500/10 disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" /> Export CSV
        </button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search actor, label, entity id, payload…"
            className="w-full rounded-lg border border-border bg-card py-1.5 pl-8 pr-3 text-xs text-foreground outline-none focus:border-emerald-500/50"
          />
        </div>
        <select
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-border bg-card px-2 py-1.5 text-xs text-foreground"
        >
          {ACTIONS.map((a) => (
            <option key={a} value={a}>
              {a ? `Action: ${a}` : "All actions"}
            </option>
          ))}
        </select>
        <select
          value={entity}
          onChange={(e) => {
            setEntity(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-border bg-card px-2 py-1.5 text-xs text-foreground"
        >
          {ENTITIES.map((e) => (
            <option key={e} value={e}>
              {e ? `Entity: ${e}` : "All entities"}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-border bg-card px-2 py-1.5 text-xs text-foreground"
        />
        <span className="text-xs text-muted-foreground">→</span>
        <input
          type="date"
          value={to}
          onChange={(e) => {
            setTo(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-border bg-card px-2 py-1.5 text-xs text-foreground"
        />
        <select
          value={pageSize}
          onChange={(e) => {
            setPageSize(Number(e.target.value));
            setPage(1);
          }}
          className="rounded-lg border border-border bg-card px-2 py-1.5 text-xs text-foreground"
        >
          {[25, 50, 100, 200].map((n) => (
            <option key={n} value={n}>
              {n}/page
            </option>
          ))}
        </select>
        {hasFilters && (
          <button
            onClick={clearFilters}
            className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground hover:bg-emerald-500/10"
          >
            <X className="h-3 w-3" /> Clear
          </button>
        )}
      </div>

      {isLoading && <div className="text-sm text-muted-foreground">Loading…</div>}

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5 text-sm text-rose-100"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-300" />
          <div>
            <p className="font-semibold text-rose-200">Couldn&apos;t load the audit log</p>
            <p className="mt-1 text-xs text-rose-200/80">
              The activity result is unavailable. Nothing here is being treated as an empty log.
            </p>
            <button
              onClick={() => refetch()}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
            >
              <RefreshCw className="h-3 w-3" /> Retry
            </button>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-card text-[11px] uppercase tracking-widest text-muted-foreground">
              <tr>
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Details</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row: any) => {
                const Icon = ICONS[row.action] ?? Pencil;
                const color = COLORS[row.action] ?? "text-muted-foreground";
                const isFailed = row.action === "scheduled_publish_failed";
                const errorMsg = isFailed ? row.after?.error : null;
                const label =
                  errorMsg ??
                  row.after?.label ??
                  row.after?.title ??
                  row.after?.slug ??
                  row.before?.label ??
                  row.before?.title ??
                  "—";
                const isVersionLink =
                  (row.action === "deploy" || row.action === "rollback") && row.entity_id;
                return (
                  <tr
                    key={row.id}
                    className={`border-t border-border hover:bg-emerald-500/5 ${isFailed ? "bg-rose-950/20" : ""}`}
                  >
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                      {new Date(row.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1.5 ${color}`}>
                        <Icon className="h-3.5 w-3.5" />
                        <span className="text-xs uppercase tracking-wider">{row.action}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-foreground/80">{row.entity}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                      {row.actor ? row.actor.slice(0, 8) : "system"}
                    </td>
                    <td
                      className={`px-4 py-3 text-xs ${isFailed ? "text-rose-200" : "text-foreground/70"}`}
                    >
                      {label}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {isFailed && canDeploy && (
                          <button
                            onClick={() => retryMut.mutate()}
                            disabled={retryMut.isPending}
                            className="inline-flex items-center gap-1 rounded-full border border-rose-900/40 bg-rose-950/30 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-500/10 disabled:opacity-40"
                          >
                            <RefreshCw className="h-3 w-3" />
                            {retryMut.isPending ? "Retrying…" : "Retry"}
                          </button>
                        )}
                        {(isVersionLink || isFailed) && (
                          <button
                            onClick={() => setDiffEntry(row)}
                            className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] text-foreground hover:bg-emerald-500/10"
                          >
                            <GitCompare className="h-3 w-3" /> Details
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!isLoading && rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-muted-foreground">
                    No matching activity.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
        <span>
          Showing {rows.length ? (page - 1) * pageSize + 1 : 0}–
          {(page - 1) * pageSize + rows.length} of {total}
        </span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1 || isFetching}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-foreground hover:bg-emerald-500/10 disabled:opacity-30"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Prev
          </button>
          <span className="px-2">
            {page} / {totalPages}
          </span>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={!hasMore || isFetching}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-foreground hover:bg-emerald-500/10 disabled:opacity-30"
          >
            Next <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {diffEntry && <DiffPeek entry={diffEntry} onClose={() => setDiffEntry(null)} />}
    </div>
  );
}

function DiffPeek({ entry, onClose }: { entry: any; onClose: () => void }) {
  const fetchDiff = useServerFn(getVersionDiff);
  const isVersion = (entry.action === "deploy" || entry.action === "rollback") && entry.entity_id;
  const { data, isLoading } = useQuery({
    queryKey: ["audit-version-diff", entry.entity_id, entry.id],
    queryFn: () => fetchDiff({ data: { version_id: entry.entity_id } }),
    enabled: isVersion,
  });

  const summaryRows: Array<[string, string]> = [
    ["Products", "products"],
    ["Variants", "variants"],
    ["Images", "images"],
    ["Collections", "collections"],
    ["Sections", "sections"],
    ["XP rules", "xp_rules"],
    ["Discounts", "discounts"],
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl border border-border bg-card p-6">
        <button
          onClick={onClose}
          aria-label="Close audit details"
          className="absolute right-4 top-4 text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
        <h2 className="font-display text-xl font-bold text-foreground">
          {entry.action} · {entry.entity}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {new Date(entry.created_at).toLocaleString()} ·{" "}
          {entry.actor ? `by ${entry.actor.slice(0, 8)}` : "by system"}
        </p>

        {isVersion && (
          <>
            {isLoading && <p className="mt-4 text-sm text-muted-foreground">Loading snapshot…</p>}
            {data?.target && (
              <div className="mt-5 overflow-hidden rounded-xl border border-border">
                <div className="grid grid-cols-3 border-b border-border bg-emerald-950/30 px-3 py-2 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <span>Entity</span>
                  <span className="text-right">Before ({data.base?.label ?? "—"})</span>
                  <span className="text-right">After ({data.target.label})</span>
                </div>
                <table className="w-full text-sm">
                  <tbody>
                    {summaryRows.map(([label, key]) => {
                      const a = (data.base?.summary as any)?.[key] ?? 0;
                      const b = (data.target?.summary as any)?.[key] ?? 0;
                      const changed = a !== b;
                      const ch = (data as any).changes?.[key];
                      return (
                        <tr
                          key={key}
                          className={`border-t border-border first:border-t-0 ${changed ? "bg-amber-950/10" : ""}`}
                        >
                          <td className="px-3 py-2 text-foreground/80">
                            {label}
                            {ch && (ch.added || ch.removed) ? (
                              <span className="ml-2 text-[10px] text-muted-foreground">
                                {ch.added ? `+${ch.added}` : ""}
                                {ch.added && ch.removed ? " " : ""}
                                {ch.removed ? `−${ch.removed}` : ""}
                              </span>
                            ) : null}
                          </td>
                          <td className="px-3 py-2 text-right text-muted-foreground">{a}</td>
                          <td
                            className={`px-3 py-2 text-right ${changed ? "text-amber-200" : "text-foreground"}`}
                          >
                            {b}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div>
            <h3 className="mb-2 text-[11px] uppercase tracking-wider text-muted-foreground">
              Before
            </h3>
            <pre className="max-h-72 overflow-auto rounded-lg border border-border bg-card p-3 text-[11px] text-foreground/80">
              {entry.before ? JSON.stringify(entry.before, null, 2) : "—"}
            </pre>
          </div>
          <div>
            <h3 className="mb-2 text-[11px] uppercase tracking-wider text-muted-foreground">
              After
            </h3>
            <pre className="max-h-72 overflow-auto rounded-lg border border-border bg-card p-3 text-[11px] text-foreground/80">
              {entry.after ? JSON.stringify(entry.after, null, 2) : "—"}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}

