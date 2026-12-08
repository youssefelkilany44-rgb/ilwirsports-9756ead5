import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Truck, Trash2, Plus } from "lucide-react";
import {
  listShippingRates,
  upsertShippingRate,
  deleteShippingRate,
  listLesShippingRates,
  upsertLesShippingRate,
  deleteLesShippingRate,
} from "@/lib/admin.functions";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/shipping")({ component: ShippingPage });

type Row = {
  id?: string;
  region: string;
  rate_cents: number;
  free_above_cents: number | null;
  currency: string;
  label: string | null;
};

function money(c: number) {
  return (c / 100).toFixed(2);
}

function ShippingSection({
  title,
  description,
  queryKey,
  listFn,
  upsertFn,
  delFn,
}: {
  title: string;
  description: string;
  queryKey: string;
  listFn: any;
  upsertFn: any;
  delFn: any;
}) {
  const list = useServerFn(listFn);
  const upsert = useServerFn(upsertFn);
  const del = useServerFn(delFn);
  const qc = useQueryClient();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: [queryKey],
    queryFn: () => list({}),
  });

  const [draft, setDraft] = useState<Row>({
    region: "MY",
    rate_cents: 0,
    free_above_cents: null,
    currency: "MYR",
    label: "",
  });

  const save = useMutation({
    mutationFn: (r: Row) => upsert({ data: r as any }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [queryKey] });
      setDraft({ region: "MY", rate_cents: 0, free_above_cents: null, currency: "MYR", label: "" });
      toast.success("Shipping rate saved successfully");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Failed to save shipping rate");
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [queryKey] });
      toast.success("Shipping rate deleted");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Failed to delete shipping rate");
    },
  });

  return (
    <section className="mt-8">
      <h2 className="font-display text-xl font-bold text-foreground">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>

      <div className="mt-4 rounded-2xl border border-border bg-card p-5">
        <h3 className="font-display text-sm uppercase tracking-widest text-muted-foreground/80">
          Add / update rate
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-5">
          <input
            placeholder="Label (e.g. Standard)"
            value={draft.label ?? ""}
            onChange={(e) => setDraft({ ...draft, label: e.target.value })}
            className="rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
          />
          <input
            placeholder="Region"
            value={draft.region}
            onChange={(e) => setDraft({ ...draft, region: e.target.value.toUpperCase() })}
            className="rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
          />
          <input
            placeholder="Currency"
            value={draft.currency}
            onChange={(e) => setDraft({ ...draft, currency: e.target.value.toUpperCase() })}
            className="rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
          />
          <input
            type="number"
            placeholder="Rate (cents)"
            value={draft.rate_cents}
            onChange={(e) => setDraft({ ...draft, rate_cents: Number(e.target.value) || 0 })}
            className="rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
          />
          <input
            type="number"
            placeholder="Free above (cents)"
            value={draft.free_above_cents ?? ""}
            onChange={(e) =>
              setDraft({
                ...draft,
                free_above_cents: e.target.value === "" ? null : Number(e.target.value),
              })
            }
            className="rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
          />
          <button
            onClick={() => save.mutate(draft)}
            disabled={save.isPending}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500/20 px-4 py-2 text-sm font-medium text-foreground ring-1 ring-emerald-400/40 hover:bg-emerald-500/30"
          >
            <Plus className="h-4 w-4" /> {save.isPending ? "Saving…" : "Save rate"}
          </button>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {isLoading && <p className="text-sm text-muted-foreground">Loading rates…</p>}
        {isError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm">
            <p>Shipping rates could not be loaded. No rate data was changed.</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-3 min-h-11 rounded-lg border border-rose-400/40 px-3 text-xs"
            >
              Try again
            </button>
          </div>
        )}
        {!isLoading && !isError && (data ?? []).map((r: any) => (
          <div
            key={r.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4"
          >
            <div className="flex flex-wrap items-center gap-4 text-sm text-foreground/80">
              <span className="font-display tracking-widest text-muted-foreground">
                {r.label ?? r.region}
              </span>
              <span className="text-muted-foreground">{r.region}</span>
              <span>{r.currency}</span>
              <span>Rate {money(r.rate_cents)}</span>
              <span>Free above {r.free_above_cents == null ? "—" : money(r.free_above_cents)}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                title="Edit"
                onClick={() =>
                  setDraft({
                    id: r.id,
                    region: r.region,
                    rate_cents: r.rate_cents,
                    free_above_cents: r.free_above_cents,
                    currency: r.currency,
                    label: r.label ?? "",
                  })
                }
                className="rounded-lg bg-emerald-500/10 px-3 py-1.5 text-xs text-foreground ring-1 ring-emerald-400/30"
              >
                Edit
              </button>
              <button
                onClick={() => remove.mutate(r.id)}
                className="rounded-lg bg-rose-500/10 p-2 text-rose-200 ring-1 ring-rose-400/30 hover:bg-rose-500/20"
                title="Delete"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
        {!isLoading && !isError && (data ?? []).length === 0 && (
          <p className="text-sm text-muted-foreground">No shipping rates yet.</p>
        )}
      </div>
    </section>
  );
}

function ShippingPage() {
  return (
    <div className="p-6 md:p-10">
      <div className="flex items-center gap-3">
        <Truck className="h-6 w-6 text-emerald-300" />
        <h1 className="font-display text-3xl font-bold text-foreground">Shipping rates</h1>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Region rates apply to checkout totals. Use ISO code (MY, SG, ID…).
      </p>

      <ShippingSection
        title="ILWIR Sports"
        description="Rates for ILWIR physical-product checkout."
        queryKey="admin-shipping"
        listFn={listShippingRates}
        upsertFn={upsertShippingRate}
        delFn={deleteShippingRate}
      />
      <ShippingSection
        title="Little Egypt Shop"
        description="Separate rates for Little Egypt Shop orders. Starts from the same values as ILWIR; edit independently."
        queryKey="admin-shipping-les"
        listFn={listLesShippingRates}
        upsertFn={upsertLesShippingRate}
        delFn={deleteLesShippingRate}
      />
    </div>
  );
}
