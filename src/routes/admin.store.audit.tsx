import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { listAuditLog, getVersionDiff } from "@/lib/store-admin.functions";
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
  Filter,
} from "lucide-react";

export const Route = createFileRoute("/admin/store/audit")({ component: AuditPage });

const ICONS: Record<string, any> = {
  deploy: Rocket,
  rollback: Undo2,
  insert: Plus,
  update: Pencil,
  delete: Trash2,
  scheduled_publish: Clock,
};
const COLORS: Record<string, string> = {
  deploy: "text-emerald-300",
  rollback: "text-amber-300",
  insert: "text-sky-300",
  update: "text-violet-300",
  delete: "text-rose-300",
  scheduled_publish: "text-teal-300",
};
const ACTIONS = ["", "deploy", "rollback", "insert", "update", "delete", "scheduled_publish"];
const ENTITIES = [
  "",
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
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function AuditPage() {
  const fetchLog = useServerFn(listAuditLog);
  const [search, setSearch] = useState("");
  const [action, setAction] = useState("");
  const [entity, setEntity] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [diffVersion, setDiffVersion] = useState<string | null>(null);

  const params = useMemo(
    () => ({
      limit: 500,
      ...(search ? { search } : {}),
      ...(action ? { action } : {}),
      ...(entity ? { entity } : {}),
      ...(from ? { from: new Date(from).toISOString() } : {}),
      ...(to ? { to: new Date(to).toISOString() } : {}),
    }),
    [search, action, entity, from, to],
  );

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["store-audit-log", params],
    queryFn: () => fetchLog({ data: params }),
    refetchInterval: 15000,
  });

  const rows = data ?? [];

  const exportCsv = () => {
    const header = ["created_at", "action", "entity", "entity_id", "actor", "label", "before", "after"];
    const lines = [header.join(",")];
    for (const r of rows as any[]) {
      const label =
        r.after?.label ?? r.after?.title ?? r.after?.slug ?? r.before?.label ?? r.before?.title ?? "";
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
  };

  const hasFilters = search || action || entity || from || to;

  return (
    <div className="p-6 md:p-10">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <ScrollText className="h-6 w-6 text-emerald-300" />
        <h1 className="font-display text-2xl font-bold text-emerald-50">Audit log</h1>
        <span className="text-xs text-emerald-200/40">
          {rows.length} {rows.length === 1 ? "entry" : "entries"}
          {isFetching && " · syncing…"}
        </span>
        <button
          onClick={exportCsv}
          disabled={!rows.length}
          className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-emerald-900/40 bg-black/40 px-3 py-1.5 text-xs text-emerald-100 hover:bg-emerald-500/10 disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" /> Export CSV
        </button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-900/40 bg-black/30 p-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-200/40" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search actor, label, entity id, payload…"
            className="w-full rounded-lg border border-emerald-900/40 bg-black/40 py-1.5 pl-8 pr-3 text-xs text-emerald-50 outline-none focus:border-emerald-500/50"
          />
        </div>
        <select
          value={action}
          onChange={(e) => setAction(e.target.value)}
          className="rounded-lg border border-emerald-900/40 bg-black/40 px-2 py-1.5 text-xs text-emerald-50"
        >
          {ACTIONS.map((a) => (
            <option key={a} value={a}>
              {a ? `Action: ${a}` : "All actions"}
            </option>
          ))}
        </select>
        <select
          value={entity}
          onChange={(e) => setEntity(e.target.value)}
          className="rounded-lg border border-emerald-900/40 bg-black/40 px-2 py-1.5 text-xs text-emerald-50"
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
          onChange={(e) => setFrom(e.target.value)}
          className="rounded-lg border border-emerald-900/40 bg-black/40 px-2 py-1.5 text-xs text-emerald-50"
        />
        <span className="text-xs text-emerald-200/40">→</span>
        <input
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className="rounded-lg border border-emerald-900/40 bg-black/40 px-2 py-1.5 text-xs text-emerald-50"
        />
        {hasFilters && (
          <button
            onClick={clearFilters}
            className="inline-flex items-center gap-1 rounded-full border border-emerald-900/40 px-2.5 py-1 text-[11px] text-emerald-200/70 hover:bg-emerald-500/10"
          >
            <X className="h-3 w-3" /> Clear
          </button>
        )}
        <Filter className="hidden h-3.5 w-3.5 text-emerald-200/30 sm:block" />
      </div>

      {isLoading && <div className="text-sm text-emerald-200/50">Loading…</div>}

      <div className="overflow-hidden rounded-2xl border border-emerald-900/40 bg-black/30">
        <table className="w-full text-left text-sm">
          <thead className="bg-emerald-950/40 text-[11px] uppercase tracking-widest text-emerald-200/60">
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
              const color = COLORS[row.action] ?? "text-emerald-200";
              const label =
                row.after?.label ??
                row.after?.title ??
                row.after?.slug ??
                row.before?.label ??
                row.before?.title ??
                "—";
              const isVersionLink =
                (row.action === "deploy" || row.action === "rollback") && row.entity_id;
              return (
                <tr key={row.id} className="border-t border-emerald-900/30 hover:bg-emerald-500/5">
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-emerald-200/60">
                    {new Date(row.created_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1.5 ${color}`}>
                      <Icon className="h-3.5 w-3.5" />
                      <span className="text-xs uppercase tracking-wider">{row.action}</span>
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-emerald-100/80">{row.entity}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-emerald-200/50">
                    {row.actor ? row.actor.slice(0, 8) : "system"}
                  </td>
                  <td className="px-4 py-3 text-xs text-emerald-100/70">{label}</td>
                  <td className="px-4 py-3 text-right">
                    {isVersionLink && (
                      <button
                        onClick={() => setDiffVersion(row.entity_id)}
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-900/40 bg-black/40 px-2.5 py-1 text-[11px] text-emerald-100 hover:bg-emerald-500/10"
                      >
                        <GitCompare className="h-3 w-3" /> Diff
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {!isLoading && rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-xs text-emerald-200/40">
                  No matching activity.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {diffVersion && <DiffPeek versionId={diffVersion} onClose={() => setDiffVersion(null)} />}
    </div>
  );
}

function DiffPeek({ versionId, onClose }: { versionId: string; onClose: () => void }) {
  const fetchDiff = useServerFn(getVersionDiff);
  const { data, isLoading } = useQuery({
    queryKey: ["audit-version-diff", versionId],
    queryFn: () => fetchDiff({ data: { version_id: versionId } }),
  });
  const rows: Array<[string, string]> = [
    ["Products", "products"],
    ["Variants", "variants"],
    ["Images", "images"],
    ["Collections", "collections"],
    ["Sections", "sections"],
    ["XP rules", "xp_rules"],
    ["Discounts", "discounts"],
  ];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="relative w-full max-w-md rounded-3xl border border-emerald-900/50 bg-[#02080a] p-6">
        <button onClick={onClose} className="absolute right-4 top-4 text-emerald-200/60 hover:text-emerald-100">
          <X className="h-4 w-4" />
        </button>
        <h2 className="font-display text-xl font-bold text-emerald-50">Version snapshot</h2>
        <p className="mt-1 text-xs text-emerald-200/60">
          {data?.target?.label ?? "—"}
          {data?.target?.created_at && ` · ${new Date(data.target.created_at).toLocaleString()}`}
        </p>
        {isLoading && <p className="mt-4 text-sm text-emerald-200/50">Loading…</p>}
        {data?.target && (
          <div className="mt-5 overflow-hidden rounded-xl border border-emerald-900/30">
            <table className="w-full text-sm">
              <tbody>
                {rows.map(([label, key]) => (
                  <tr key={key} className="border-t border-emerald-900/30 first:border-t-0">
                    <td className="px-3 py-2 text-emerald-100/80">{label}</td>
                    <td className="px-3 py-2 text-right text-emerald-50">
                      {(data.target?.summary as any)?.[key] ?? 0}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
