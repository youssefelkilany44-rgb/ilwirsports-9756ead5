import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { getStagingState, rollbackStoreVersion, getVersionDiff } from "@/lib/store-admin.functions";
import { History, Undo2, CheckCircle2, GitCompare, X } from "lucide-react";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/store/versions")({ component: VersionsPage });

function VersionsPage() {
  const fetchState = useServerFn(getStagingState);
  const rollback = useServerFn(rollbackStoreVersion);
  const qc = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["staging-state"],
    queryFn: () => fetchState(),
  });
  const rollbackMut = useMutation({
    mutationFn: (id: string) => rollback({ data: { version_id: id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["staging-state"] });
      toast.success("Version rolled back successfully");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Rollback failed");
    },
  });

  const activeId = data?.deployment?.active_version_id;
  const versions = data?.versions ?? [];
  const [diffOpen, setDiffOpen] = useState<{ id: string; compareTo?: string } | null>(null);

  return (
    <div className="p-6 md:p-10">
      <div className="flex items-center gap-3">
        <History className="h-5 w-5 text-emerald-300" />
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground">Version history</h1>
          <p className="text-xs text-muted-foreground">
            A version captures approved public products, collections and homepage sections. Draft products remain private.
          </p>
        </div>
      </div>

      <div className="mt-8">
        <StoreAdminSurfaceState
          surfaceId="admin-store-versions"
          surfaceName="Store versions"
          isLoading={isLoading}
          error={error}
          isEmpty={versions.length === 0}
          emptyTitle="No deployments yet"
          emptyMessage="Publish ready products through the product editor, then create your first catalog version from the store toolbar."
          emptyIcon={<History className="mx-auto h-8 w-8 text-emerald-300/50" />}
          onRetry={() => refetch()}
        >
          <div className="space-y-3">
            {versions.map((v: any, idx: number) => {
              const active = v.id === activeId;
              const previous = versions[idx + 1];
              return (
                <div
                  key={v.id}
                  className={`flex items-center gap-4 rounded-2xl border bg-card p-4 ${
                    active
                      ? "border-emerald-400/40 shadow-[0_0_30px_rgba(52,211,153,0.15)]"
                      : "border-border"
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
                      <span className="font-display text-sm text-foreground">{v.label}</span>
                      {active && (
                        <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] uppercase tracking-widest text-muted-foreground ring-1 ring-emerald-400/30">
                          Live
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {new Date(v.created_at).toLocaleString()}
                      {v.notes ? ` · ${v.notes}` : ""}
                    </p>
                  </div>
                  <button
                    onClick={() => setDiffOpen({ id: v.id, compareTo: previous?.id })}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground hover:bg-emerald-500/10"
                  >
                    <GitCompare className="h-3.5 w-3.5" /> Diff
                  </button>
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
        </StoreAdminSurfaceState>
      </div>

      {diffOpen && (
        <DiffModal
          versionId={diffOpen.id}
          compareTo={diffOpen.compareTo}
          onClose={() => setDiffOpen(null)}
        />
      )}
    </div>
  );
}

function DiffModal({
  versionId,
  compareTo,
  onClose,
}: {
  versionId: string;
  compareTo?: string;
  onClose: () => void;
}) {
  const fetchDiff = useServerFn(getVersionDiff);
  const { data, isLoading } = useQuery({
    queryKey: ["version-diff", versionId, compareTo ?? null],
    queryFn: () => fetchDiff({ data: { version_id: versionId, compare_to: compareTo ?? null } }),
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-card p-4">
      <div className="relative w-full max-w-lg rounded-3xl border border-border bg-card p-6">
        <button
          onClick={onClose}
          aria-label="Close version diff"
          className="absolute right-4 top-4 text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
        <h2 className="font-display text-xl font-bold text-foreground">Version diff</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {data?.target?.label ?? "—"}{" "}
          {data?.base ? `vs ${data.base.label}` : "(no previous version)"}
        </p>

        {isLoading && <p className="mt-4 text-sm text-muted-foreground">Loading…</p>}

        {data && (
          <div className="mt-5 overflow-hidden rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead className="bg-card text-[11px] uppercase tracking-widest text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Entity</th>
                  <th className="px-3 py-2 text-right">{data.base?.label ?? "—"}</th>
                  <th className="px-3 py-2 text-right">{data.target?.label}</th>
                  <th className="px-3 py-2 text-right">Δ</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([label, key]) => {
                  const t = (data.target?.summary as any)?.[key] ?? 0;
                  const b = (data.base?.summary as any)?.[key] ?? 0;
                  const delta = t - b;
                  return (
                    <tr key={key} className="border-t border-border">
                      <td className="px-3 py-2 text-foreground/80">{label}</td>
                      <td className="px-3 py-2 text-right text-muted-foreground">{b}</td>
                      <td className="px-3 py-2 text-right text-foreground">{t}</td>
                      <td
                        className={`px-3 py-2 text-right font-mono text-xs ${
                          delta > 0
                            ? "text-emerald-300"
                            : delta < 0
                              ? "text-rose-300"
                              : "text-muted-foreground"
                        }`}
                      >
                        {delta > 0 ? `+${delta}` : delta}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
