import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import {
  listAllBundles,
  upsertBundle,
  deleteBundle,
  listBundleProductOptions,
} from "@/lib/store-bundles.functions";
import { getMyStorePerms } from "@/lib/store-admin.functions";
import { Button } from "@/components/ui/button";
import { Plus, Trash2, Save } from "lucide-react";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";

export const Route = createFileRoute("/admin/store/bundles")({
  component: BundlesAdmin,
});

type Row = {
  id: string;
  name: string;
  product_ids: string[];
  discount_pct: number;
  active: boolean;
};

function BundlesAdmin() {
  const qc = useQueryClient();
  const list = useServerFn(listAllBundles);
  const upsert = useServerFn(upsertBundle);
  const del = useServerFn(deleteBundle);
  const listProductOptions = useServerFn(listBundleProductOptions);
  const getPerms = useServerFn(getMyStorePerms);

  const permissions = useQuery({
    queryKey: ["store-perms"],
    queryFn: () => getPerms(),
  });
  const canView = permissions.data?.perms.view ?? false;
  const canEdit = permissions.data?.perms.edit ?? false;

  const bundles = useQuery({
    queryKey: ["admin-bundles"],
    queryFn: () => list({}),
    enabled: canView,
  });

  const products = useQuery({
    queryKey: ["admin-bundle-products"],
    // Was a direct browser read of the products table, authorised by nothing
    // but a table grant every signed-in user held. Now a staff-gated server
    // function.
    queryFn: () => listProductOptions({}),
    enabled: canView,
  });

  const save = useMutation({
    mutationFn: (row: Partial<Row>) => upsert({ data: row as any }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-bundles"] }),
    onError: (error: any) => toast.error(error?.message ?? "Could not save bundle"),
  });
  const remove = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-bundles"] }),
    onError: (error: any) => toast.error(error?.message ?? "Could not delete bundle"),
  });

  const [draft, setDraft] = useState<Partial<Row>>({
    name: "",
    product_ids: [],
    discount_pct: 10,
    active: true,
  });

  const loadError = permissions.error ?? (canView ? bundles.error ?? products.error : null);
  const retry = () => {
    void permissions.refetch();
    if (canView) {
      void bundles.refetch();
      void products.refetch();
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6 text-pearl">
      <header>
        <h1 className="font-display text-2xl font-bold">Product bundles</h1>
        <p className="mt-1 text-sm text-mist">
          "Complete the Kit" server-side discounts. Discount applies at checkout when a cart
          contains every product in a bundle.
        </p>
      </header>

      <StoreAdminSurfaceState
        surfaceId="admin-store-bundles"
        surfaceName="bundles"
        isLoading={permissions.isLoading || (canView && (bundles.isLoading || products.isLoading))}
        isRestricted={!permissions.isLoading && !permissions.error && !canView}
        error={loadError}
        onRetry={retry}
      >
        {canEdit ? (
          <section className="rounded-2xl border border-border bg-card p-4">
            <h2 className="mb-3 font-semibold">New bundle</h2>
            <BundleEditor value={draft} products={products.data ?? []} onChange={setDraft} />
            <Button
              className="mt-3"
              disabled={
                save.isPending ||
                products.data?.length === 0 ||
                !(draft.name && (draft.product_ids?.length ?? 0) >= 2)
              }
              onClick={() =>
                save.mutate(draft, {
                  onSuccess: () =>
                    setDraft({ name: "", product_ids: [], discount_pct: 10, active: true }),
                })
              }
            >
              <Plus className="mr-2 h-4 w-4" /> Create bundle
            </Button>
          </section>
        ) : (
          <p
            data-testid="admin-store-bundles-read-only"
            className="rounded-2xl border border-border bg-card p-4 text-sm text-mist"
          >
            Your Store role has read-only access to bundles.
          </p>
        )}

        <section className="space-y-3">
          <h2 className="font-semibold">Existing bundles</h2>
          {(bundles.data ?? []).length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-4 text-sm text-mist">
              No bundles yet. Create one when at least two products are available.
            </p>
          ) : (
            (bundles.data ?? []).map((b: any) => (
              <BundleRow
                key={b.id}
                row={b}
                products={products.data ?? []}
                onSave={(next) => save.mutate({ ...next, id: b.id })}
                onDelete={() => remove.mutate(b.id)}
                saving={save.isPending}
                canEdit={canEdit}
              />
            ))
          )}
        </section>
      </StoreAdminSurfaceState>
    </div>
  );
}

function BundleEditor({
  value,
  products,
  onChange,
  disabled = false,
}: {
  value: Partial<Row>;
  products: { id: string; title: string; slug: string }[];
  onChange: (v: Partial<Row>) => void;
  disabled?: boolean;
}) {
  const selected = useMemo(() => new Set(value.product_ids ?? []), [value.product_ids]);
  return (
    <div className="grid gap-3">
      <input
        className="rounded-xl border border-border bg-onyx p-2 text-sm"
        placeholder="Bundle name (e.g. Matchday Kit)"
        value={value.name ?? ""}
        onChange={(e) => onChange({ ...value, name: e.target.value })}
        disabled={disabled}
      />
      <div className="flex items-center gap-3">
        <label className="text-xs uppercase tracking-widest text-mist">Discount %</label>
        <input
          type="number"
          min={0}
          max={90}
          className="w-20 rounded-xl border border-border bg-onyx p-2 text-sm"
          value={value.discount_pct ?? 10}
          onChange={(e) => onChange({ ...value, discount_pct: Number(e.target.value) })}
          disabled={disabled}
        />
        <label className="ml-4 flex items-center gap-2 text-xs uppercase tracking-widest text-mist">
          <input
            type="checkbox"
            checked={!!value.active}
            onChange={(e) => onChange({ ...value, active: e.target.checked })}
            disabled={disabled}
          />
          Active
        </label>
      </div>
      <div className="max-h-48 overflow-y-auto rounded-xl border border-border bg-onyx p-2">
        {products.map((p) => {
          const on = selected.has(p.id);
          return (
            <label key={p.id} className="flex items-center gap-2 p-1 text-sm hover:bg-graphite">
              <input
                type="checkbox"
                checked={on}
                disabled={disabled}
                onChange={(e) => {
                  const next = new Set(selected);
                  if (e.target.checked) next.add(p.id);
                  else next.delete(p.id);
                  onChange({ ...value, product_ids: Array.from(next) });
                }}
              />
              <span className="line-clamp-1">{p.title}</span>
            </label>
          );
        })}
      </div>
      <p className="text-xs text-mist">Pick 2–10 products.</p>
    </div>
  );
}

function BundleRow({
  row,
  products,
  onSave,
  onDelete,
  saving,
  canEdit,
}: {
  row: Row;
  products: { id: string; title: string; slug: string }[];
  onSave: (v: Partial<Row>) => void;
  onDelete: () => void;
  saving: boolean;
  canEdit: boolean;
}) {
  const [edit, setEdit] = useState<Partial<Row>>({
    name: row.name,
    product_ids: Array.isArray(row.product_ids) ? row.product_ids : [],
    discount_pct: row.discount_pct,
    active: row.active,
  });
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <BundleEditor value={edit} products={products} onChange={setEdit} disabled={!canEdit} />
      {canEdit && (
        <div className="mt-3 flex gap-2">
          <Button size="sm" onClick={() => onSave(edit)} disabled={saving}>
            <Save className="mr-2 h-4 w-4" /> Save
          </Button>
          <Button size="sm" variant="destructive" onClick={onDelete} disabled={saving}>
            <Trash2 className="mr-2 h-4 w-4" /> Delete
          </Button>
        </div>
      )}
    </div>
  );
}
