import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { listAdminAuditLog } from "@/lib/admin/login-audit.functions";
import { ScrollText, RefreshCw } from "lucide-react";

export const Route = createFileRoute("/admin/audit-log")({
  head: () => ({ meta: [{ title: "Admin Audit Log · ILWIR" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: AdminAuditLogPage,
});

function AdminAuditLogPage() {
  const fn = useServerFn(listAdminAuditLog);
  const [filter, setFilter] = useState<string>("admin_login_attempt");
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-audit-log", filter],
    queryFn: () => fn({ data: { action: filter || undefined, limit: 300 } }),
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const rows = data?.rows ?? [];

  return (
    <div className="p-5 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-300/60">Security</p>
          <h1 className="mt-1 flex items-center gap-2 font-display text-2xl font-bold text-emerald-50">
            <ScrollText className="h-5 w-5" /> Admin audit log
          </h1>
          <p className="mt-1 text-sm text-emerald-200/50">
            Records admin login attempts, role checks, and redirect outcomes.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="rounded-md border border-emerald-900/40 bg-black/40 px-2 py-1.5 text-xs text-emerald-100"
          >
            <option value="">All actions</option>
            <option value="admin_login_attempt">admin_login_attempt</option>
          </select>
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-900/40 bg-black/40 px-3 py-1.5 text-xs text-emerald-100 hover:border-emerald-400/40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </div>

      {error && (
        <p className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 text-sm text-rose-300">
          {(error as Error).message}
        </p>
      )}
      {isLoading ? (
        <div className="mt-8 h-40 rounded-xl border border-emerald-900/30 bg-emerald-500/[0.02]" />
      ) : (
        <div className="mt-6 overflow-x-auto rounded-2xl border border-emerald-900/40 bg-black/40">
          <table className="min-w-full text-left text-xs text-emerald-100/80">
            <thead className="bg-emerald-500/[0.04] text-[10px] uppercase tracking-widest text-emerald-200/50">
              <tr>
                <th className="px-3 py-2">When</th>
                <th className="px-3 py-2">Actor</th>
                <th className="px-3 py-2">Action</th>
                <th className="px-3 py-2">Outcome</th>
                <th className="px-3 py-2">Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-emerald-200/40">
                    No entries.
                  </td>
                </tr>
              ) : (
                rows.map((r: any) => {
                  const m = r.metadata ?? {};
                  const outcome = m.outcome ?? "—";
                  const tone =
                    outcome === "success"
                      ? "text-emerald-300"
                      : outcome === "access_denied" || outcome === "role_check_failed"
                      ? "text-rose-300"
                      : "text-emerald-200/70";
                  return (
                    <tr key={r.id} className="border-t border-emerald-900/30">
                      <td className="whitespace-nowrap px-3 py-2 text-emerald-200/60">
                        {new Date(r.created_at).toLocaleString()}
                      </td>
                      <td className="px-3 py-2">
                        <div>{r.actor_email ?? "—"}</div>
                        <div className="text-[10px] text-emerald-200/40">{r.actor_id?.slice(0, 8)}</div>
                      </td>
                      <td className="px-3 py-2">{r.action}</td>
                      <td className={`px-3 py-2 font-medium ${tone}`}>{outcome}</td>
                      <td className="px-3 py-2">
                        <code className="text-[10px] text-emerald-200/60">
                          {JSON.stringify({ method: m.method, isStaff: m.isStaff, roles: m.roles, redirectedTo: m.redirectedTo })}
                        </code>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
