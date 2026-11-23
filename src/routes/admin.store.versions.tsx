import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { getStagingState, rollbackStoreVersion, getVersionDiff, previewRollbackVersion, getMyStorePerms } from "@/lib/store-admin.functions";
import { History, Undo2, CheckCircle2, GitCompare, X } from "lucide-react";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/store/versions")({ component: VersionsPage });

function VersionsPage() {
  const fetchState = useServerFn(getStagingState);
  const rollback = useServerFn(rollbackStoreVersion);
  const previewRollback = useServerFn(previewRollbackVersion);
  const getPerms = useServerFn(getMyStorePerms);
  const qc = useQueryClient();
  const { data: permsData } = useQuery({ queryKey: ["store-perms"], queryFn: () => getPerms() });
  const canRollback = permsData?.perms.rollback === true;
  const [rollbackTarget, setRollbackTarget] = useState<string | null>(null);
  const [confirmLabel, setConfirmLabel] = useState("");
  const rollbackPreviewQuery = useQuery({
    queryKey: ["version-rollback-preview", rollbackTarget],
    queryFn: () => previewRollback({ data: { version_id: rollbackTarget! } }),
    enabled: Boolean(rollbackTarget && canRollback),
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["staging-state"],
    queryFn: () => fetchState(),
  });
  const rollbackMut = useMutation({
    mutationFn: (id: string) => rollback({ data: { version_id: id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["staging-state"] });
      setRollbackTarget(null);
      setConfirmLabel("");
      toast.success("Version rolled back successfully");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Rollback failed");
    },
  });

  const activeId = data?.deployment?.active_version_id;
  const versions = data?.versions ?? [];
  const selectedVersion = versions.find((v: any) => v.id === rollbackTarget);
  const rollbackPreview = rollbackPreviewQuery.data;
  const restore = rollbackPreview?.restore;
  const isSafeSnapshot = Boolean(
    restore && restore.products > 0 &&
    (restore.products + restore.variants + restore.images + restore.collections + restore.homepage_sections > 0),
  );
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

      {!isLoading && !error && data?.counts && (
        <section aria-label="Publication status" className="mt-5 grid gap-2 sm:grid-cols-3">
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
            <p className="text-xs text-muted-foreground">Public products</p>
            <p className="text-lg font-semibold text-foreground">{data.counts.publicProductCount ?? "Unavailable"}</p>
          </div>
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
            <p className="text-xs text-muted-foreground">Merchant drafts · private</p>
            <p className="text-lg font-semibold text-foreground">{data.counts.merchantDraft ?? "Unavailable"}</p>
          </div>
          <div className="rounded-lg border border-border bg-card p-3">
            <p className="text-xs text-muted-foreground">QA drafts · excluded</p>
            <p className="text-lg font-semibold text-foreground">{data.counts.qaDraft ?? "Unavailable"}</p>
          </div>
        </section>
      )}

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
                  className={`flex flex-wrap items-center gap-4 rounded-2xl border bg-card p-4 ${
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
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-foreground hover:bg-emerald-500/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
                  >
                    <GitCompare className="h-3.5 w-3.5" /> Diff
                  </button>
                  {!active && (
                    <button
                      onClick={() => { setRollbackTarget(v.id); setConfirmLabel(""); }}
                      disabled={rollbackMut.isPending || !canRollback}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-amber-900/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-100 hover:bg-amber-500/20 disabled:opacity-50"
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

      {rollbackTarget && canRollback && (
        <div
          role="presentation"
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rollback-review-heading"
            onKeyDown={(event) => {
              if (event.key === "Escape" && !rollbackMut.isPending) setRollbackTarget(null);
            }}
            className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-card p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id="rollback-review-heading" className="text-lg font-bold text-foreground">Review catalog rollback</h2>
              <button type="button" aria-label="Close rollback review" disabled={rollbackMut.isPending}
                onClick={() => setRollbackTarget(null)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border text-foreground disabled:opacity-50">
                <X aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              Restore the approved public catalog snapshot <strong className="text-foreground">{selectedVersion?.label ?? "…"}</strong>.
              Live records missing from that snapshot may be archived. Private QA fixtures and merchant drafts are not published by this action.
            </p>
            {rollbackPreviewQuery.isLoading && (
              <p role="status" className="mt-4 text-sm text-muted-foreground">Checking server rollback preview…</p>
            )}
            {rollbackPreviewQuery.isError && (
              <p role="alert" className="mt-4 text-sm text-rose-300">Could not verify rollback preview. No changes will be made.</p>
            )}
            {rollbackPreview && (
              <div className="mt-4 rounded-lg border border-border p-3 text-xs text-muted-foreground">
                <p className="font-semibold text-foreground">Snapshot vs currently public</p>
                <p className="mt-1">Products: {rollbackPreview.restore.products} to restore · {rollbackPreview.live.products} currently live</p>
                <p>Variants: {rollbackPreview.restore.variants}</p>
                <p>Collections: {rollbackPreview.restore.collections} to restore · {rollbackPreview.live.collections} currently live</p>
                <p>Homepage sections: {rollbackPreview.restore.homepage_sections} to restore · {rollbackPreview.live.homepage_sections} currently live</p>
                {!isSafeSnapshot && (
                  <p role="alert" className="mt-2 font-medium text-rose-300">Snapshot is empty or unsafe. Rollback is disabled.</p>
                )}
              </div>
            )}
            <label className="mt-4 block text-xs font-semibold text-muted-foreground">
              Type the exact version label to confirm
              <input type="text" autoFocus value={confirmLabel}
                onChange={(event) => setConfirmLabel(event.target.value)}
                className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
                placeholder={selectedVersion?.label ?? ""}
              />
            </label>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setRollbackTarget(null)}
                disabled={rollbackMut.isPending}
                className="min-h-11 rounded-lg border border-border px-4 text-sm text-foreground disabled:opacity-50">Cancel</button>
              <button type="button"
                disabled={!isSafeSnapshot || !rollbackPreview || rollbackPreviewQuery.isFetching || rollbackMut.isPending || !canRollback || confirmLabel !== selectedVersion?.label}
                onClick={() => rollbackTarget && rollbackMut.mutate(rollbackTarget)}
                className="min-h-11 rounded-lg bg-amber-500 px-4 text-sm font-semibold text-black hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50">
                {rollbackMut.isPending ? "Restoring…" : "Confirm rollback"}
              </button>
            </div>
          </div>
        </div>
      )}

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="version-diff-heading" className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-border bg-card p-6">
        <button
          onClick={onClose}
          aria-label="Close version diff"
          className="absolute right-4 top-4 text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
        <h2 id="version-diff-heading" className="font-display text-xl font-bold text-foreground">Version diff</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {data?.target?.label ?? "—"}{" "}
          {data?.base ? `vs ${data.base.label}` : "(no previous version)"}
        </p>

        {isLoading && <p className="mt-4 text-sm text-muted-foreground">Loading…</p>}

        {data && (
          <div className="mt-5 overflow-x-auto rounded-xl border border-border">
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
