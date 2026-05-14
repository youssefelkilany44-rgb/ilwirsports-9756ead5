import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getStagingState,
  rollbackStoreVersion,
} from "@/lib/store-admin.functions";
import { History, Undo2, CheckCircle2 } from "lucide-react";

export const Route = createFileRoute("/admin/store/versions")({ component: VersionsPage });

function VersionsPage() {
  const fetchState = useServerFn(getStagingState);
  const rollback = useServerFn(rollbackStoreVersion);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({ queryKey: ["staging-state"], queryFn: () => fetchState() });
  const rollbackMut = useMutation({
    mutationFn: (id: string) => rollback({ data: { version_id: id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staging-state"] }),
  });

  const activeId = data?.deployment?.active_version_id;
  const versions = data?.versions ?? [];

  return (
    <div className="p-6 md:p-10">
      <div className="flex items-center gap-3">
        <History className="h-5 w-5 text-emerald-300" />
        <div>
          <h1 className="font-display text-2xl font-bold text-emerald-50">Version history</h1>
          <p className="text-xs text-emerald-200/50">
            Every Deploy Live snapshots the catalog. Rollback flips the active deployment instantly.
          </p>
        </div>
      </div>

      <div className="mt-8 space-y-3">
        {isLoading && <p className="text-emerald-200/50">Loading…</p>}
        {!isLoading && versions.length === 0 && (
          <div className="rounded-3xl border border-dashed border-emerald-900/40 p-10 text-center">
            <p className="text-sm text-emerald-200/60">
              No deployments yet. Use the staging bar to deploy your first version.
            </p>
          </div>
        )}
        {versions.map((v: any) => {
          const active = v.id === activeId;
          return (
            <div
              key={v.id}
              className={`flex items-center gap-4 rounded-2xl border bg-black/40 p-4 ${
                active
                  ? "border-emerald-400/40 shadow-[0_0_30px_rgba(52,211,153,0.15)]"
                  : "border-emerald-900/40"
              }`}
            >
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-500/10 ring-1 ring-emerald-400/20">
                {active ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-300" />
                ) : (
                  <History className="h-5 w-5 text-emerald-300/60" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-display text-sm text-emerald-50">{v.label}</span>
                  {active && (
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] uppercase tracking-widest text-emerald-200 ring-1 ring-emerald-400/30">
                      Live
                    </span>
                  )}
                </div>
                <p className="truncate text-xs text-emerald-200/50">
                  {new Date(v.created_at).toLocaleString()}
                  {v.notes ? ` · ${v.notes}` : ""}
                </p>
              </div>
              {!active && (
                <button
                  onClick={() => confirm(`Rollback to "${v.label}"?`) && rollbackMut.mutate(v.id)}
                  disabled={rollbackMut.isPending}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-900/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-100 hover:bg-amber-500/20 disabled:opacity-50"
                >
                  <Undo2 className="h-3.5 w-3.5" /> Make active
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
