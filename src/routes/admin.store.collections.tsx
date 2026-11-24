import {StoreShareDiagnostics} from "@/components/admin/StoreShareDiagnostics";
import {safeThemeMedia} from "@/lib/store/homepage-theme";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  getMyStorePerms,
  listCollections,
  upsertCollection,
  deleteCollection,
} from "@/lib/store-admin.functions";
import { getStoreAssetUploadUrl } from "@/lib/admin.functions";
import { Plus, Trash2, X, LayoutGrid } from "lucide-react";
import { StoreImageDrop } from "@/components/admin/StoreImageDrop";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/store/collections")({ component: CollectionsPage });

const inputCls =
  "w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground outline-none focus:border-emerald-500/50";

const STATUS_BADGE: Record<string, string> = {
  draft: "bg-amber-500/15 text-amber-200 ring-amber-400/30",
  scheduled: "bg-sky-500/15 text-foreground ring-sky-400/30",
  published: "bg-emerald-500/15 text-muted-foreground ring-emerald-400/30",
  archived: "bg-zinc-500/15 text-zinc-300 ring-zinc-400/30",
};

function CollectionsPage() {
  const list = useServerFn(listCollections);
  const upsert = useServerFn(upsertCollection);
  const del = useServerFn(deleteCollection);
  const getPerms = useServerFn(getMyStorePerms);
  const qc = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["admin-collections"], queryFn: () => list() });
  const permsQ = useQuery({ queryKey: ["store-perms"], queryFn: () => getPerms() });
  const canEdit = permsQ.data?.perms.edit === true;
  const [editing, setEditing] = useState<any | null>(null);

  const save = useMutation({
    mutationFn: (v: any) => upsert({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-collections"] });
      qc.invalidateQueries({ queryKey: ["staging-state"] });
      setEditing(null);
      toast.success("Collection saved successfully");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Failed to save collection");
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-collections"] });
      toast.success("Collection removed");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Failed to remove collection");
    },
  });

  return (
    <div className="min-w-0 p-3 sm:p-6 md:p-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground">Collections</h1>
          <p className="text-xs text-muted-foreground">Group drops, capsules, and themes.</p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() =>
              setEditing({
                slug: "",
                title: "",
                subtitle: "",
                hero_url: "",
                sort: 0,
                status: "draft",
              })
            }
            className="flex items-center gap-2 rounded-full bg-emerald-500/20 px-4 py-2 text-sm text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/30"
          >
            <Plus className="h-4 w-4" /> New collection
          </button>
        )}
      </div>

      <div className="mt-8">
        <StoreAdminSurfaceState
          surfaceId="admin-store-collections"
          surfaceName="Collections"
          isLoading={isLoading}
          error={error}
          isEmpty={(data ?? []).length === 0}
          emptyTitle="No collections yet"
          emptyMessage="Create your first capsule or theme to group products for seasonal drops."
          emptyIcon={<LayoutGrid className="mx-auto h-8 w-8 text-emerald-300/50" />}
          onRetry={() => refetch()}
        >
          <div className="grid gap-3 md:grid-cols-2">
            {(data ?? []).map((c: any) => (
              <div
                key={c.id}
                className="group relative overflow-hidden rounded-2xl border border-border bg-card"
              >
                {safeThemeMedia(c.hero_url)&&<img src={safeThemeMedia(c.hero_url)!} alt={c.title+" collection artwork"} loading="lazy" className="h-32 w-full object-contain"/>}
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words font-display text-base text-foreground">{c.title}</p>
                      <p className="break-all text-xs text-muted-foreground">/{c.slug}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] uppercase tracking-widest ring-1 ${
                        STATUS_BADGE[c.status] ?? STATUS_BADGE.draft
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                  {c.subtitle && (
                    <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{c.subtitle}</p>
                  )}
                  {c.status==="published"&&c.slug&&<div className="mt-3"><StoreShareDiagnostics key={c.id+":"+c.updated_at} kind="collection" slug={c.slug}/></div>}
                  {canEdit && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setEditing(c)}
                        className="rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/25"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => confirm(`Delete ${c.title}?`) && remove.mutate(c.id)}
                        className="rounded-full bg-rose-500/15 p-1.5 text-rose-200 ring-1 ring-rose-400/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </StoreAdminSurfaceState>
      </div>

      {editing && (
        <CollectionDialog
          editing={editing}
          onCancel={() => setEditing(null)}
          onSave={(v) => save.mutate(v)}
          saving={save.isPending}
          error={(save.error as any)?.message}
        />
      )}
    </div>
  );
}

function CollectionDialog({
  editing,
  onCancel,
  onSave,
  saving,
  error,
}: {
  editing: any;
  onCancel: () => void;
  onSave: (v: any) => void;
  saving: boolean;
  error?: string;
}) {
  const getUpload = useServerFn(getStoreAssetUploadUrl);
  const [v, setV] = useState({
    id: editing.id,
    slug: editing.slug || "",
    title: editing.title || "",
    subtitle: editing.subtitle || "",
    hero_url: editing.hero_url || "",
    sort: editing.sort ?? 0,
    status: editing.status || "draft",
  });
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-card p-4">
      <div className="relative w-full max-w-lg rounded-3xl border border-border bg-card p-6">
        <button onClick={onCancel} aria-label="Close collection editor" className="absolute right-4 top-4 text-muted-foreground">
          <X className="h-4 w-4" aria-hidden />
        </button>
        <h2 className="font-display text-xl font-bold text-foreground">
          {v.id ? "Edit collection" : "New collection"}
        </h2>
        <div className="mt-4 grid gap-3">
          <Field label="Title">
            <input
              value={v.title}
              onChange={(e) => setV({ ...v, title: e.target.value })}
              className={inputCls}
            />
          </Field>
          <Field label="Slug (lowercase, dashes)">
            <input
              value={v.slug}
              onChange={(e) =>
                setV({ ...v, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })
              }
              className={inputCls}
            />
          </Field>
          <Field label="Subtitle">
            <input
              value={v.subtitle}
              onChange={(e) => setV({ ...v, subtitle: e.target.value })}
              className={inputCls}
            />
          </Field>
          <Field label="Hero image">
            {v.hero_url && (
              <div className="mb-2 overflow-hidden rounded-lg ring-1 ring-emerald-900/40">
                <img src={v.hero_url} alt="" className="h-32 w-full object-cover" />
              </div>
            )}
            <StoreImageDrop
              multiple={false}
              label="Drop hero image"
              getSignedUrl={(ext) => getUpload({ data: { folder: "collections", ext } })}
              onUploaded={({ publicUrl }) => setV({ ...v, hero_url: publicUrl })}
            />
            <input
              value={v.hero_url}
              onChange={(e) => setV({ ...v, hero_url: e.target.value })}
              className={`${inputCls} mt-2`}
              placeholder="…or paste URL (fallback)"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Sort">
              <input
                type="number"
                value={v.sort}
                onChange={(e) => setV({ ...v, sort: Number(e.target.value) || 0 })}
                className={inputCls}
              />
            </Field>
            <Field label="Status">
              <select
                value={v.status}
                onChange={(e) => setV({ ...v, status: e.target.value })}
                className={inputCls}
              >
                <option value="draft">Draft</option>
                <option value="scheduled">Scheduled</option>
                <option value="published">Published</option>
                <option value="archived">Archived</option>
              </select>
            </Field>
          </div>
        </div>
        {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onCancel} className="rounded-full px-4 py-2 text-sm text-muted-foreground">
            Cancel
          </button>
          <button
            onClick={() =>
              onSave({
                ...v,
                subtitle: v.subtitle || null,
                hero_url: v.hero_url || null,
              })
            }
            disabled={saving || !v.title || !v.slug}
            className="rounded-full bg-emerald-500 px-5 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
        {label}
      </span>
      {children}
    </label>
  );
}
