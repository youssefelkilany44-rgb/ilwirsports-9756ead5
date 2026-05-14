import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { listAuditLog } from "@/lib/store-admin.functions";
import { ScrollText, Rocket, Undo2, Pencil, Plus, Trash2, Clock } from "lucide-react";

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

function AuditPage() {
  const fetchLog = useServerFn(listAuditLog);
  const { data, isLoading } = useQuery({
    queryKey: ["store-audit-log"],
    queryFn: () => fetchLog({ data: { limit: 100 } }),
    refetchInterval: 15000,
  });

  return (
    <div className="p-6 md:p-10">
      <div className="mb-6 flex items-center gap-3">
        <ScrollText className="h-6 w-6 text-emerald-300" />
        <h1 className="font-display text-2xl font-bold text-emerald-50">Audit log</h1>
      </div>
      <p className="mb-6 max-w-2xl text-sm text-emerald-200/60">
        Every admin write to the store catalog, every deploy, rollback, and scheduled publish is recorded here. Read-only.
      </p>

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
            </tr>
          </thead>
          <tbody>
            {(data ?? []).map((row: any) => {
              const Icon = ICONS[row.action] ?? Pencil;
              const color = COLORS[row.action] ?? "text-emerald-200";
              const label =
                row.after?.label ??
                row.after?.title ??
                row.after?.slug ??
                row.before?.label ??
                row.before?.title ??
                "—";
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
                </tr>
              );
            })}
            {!isLoading && (data ?? []).length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-xs text-emerald-200/40">
                  No activity yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
