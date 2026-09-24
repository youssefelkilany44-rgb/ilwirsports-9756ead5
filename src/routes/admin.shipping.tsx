import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Truck, Trash2, Plus } from "lucide-react";
import { listShippingRates, upsertShippingRate, deleteShippingRate } from "@/lib/admin.functions";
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

function ShippingPage() {
  const list = useServerFn(listShippingRates);
  const upsert = useServerFn(upsertShippingRate);
  const del = useServerFn(deleteShippingRate);
  const qc = useQueryClient();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin-shipping"],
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
      qc.invalidateQueries({ queryKey: ["admin-shipping"] });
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
      qc.invalidateQueries({ queryKey: ["admin-shipping"] });
      toast.success("Shipping rate deleted");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Failed to delete shipping rate");
    },
  });

  return (
    <div className="p-6 md:p-10">
      <div className="flex items-center gap-3">
        <Truck className="h-6 w-6 text-emerald-300" />
        <h1 className="font-display text-3xl font-bold text-foreground">Shipping rates</h1>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Region rates apply to checkout totals. Use ISO code (MY, SG, ID…).
      </p>

      <div className="mt-6 rounded-2xl border border-border bg-card p-5">
        <h2 className="font-display text-sm uppercase tracking-widest text-muted-foreground/80">
          Add / update rate
        </h2>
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
            <Plus className="h-4 w-4" /> Save
          </button>
        </div>
      </div>

      <div className="mt-6 space-y-2">
        {isLoading && <p className="text-muted-foreground">Loading…</p>}
        {isError && (
          <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm">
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
        {!isLoading && !isError && data?.length === 0 && (
          <p className="text-muted-foreground">No shipping rates yet.</p>
        )}
      </div>
    </div>
  );
}
