import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  upsertVolumeTier,
  deleteVolumeTier,
} from "@/lib/store-offers.functions";
import { Field } from "./-field";

export function TiersSection({ tiers, onChanged }: { tiers: any[]; onChanged: () => void }) {
  const save = useServerFn(upsertVolumeTier);
  const del = useServerFn(deleteVolumeTier);
  const [draft, setDraft] = useState<{ product_id: string; min_qty: number; discount_pct: number }>(
    {
      product_id: "",
      min_qty: 2,
      discount_pct: 5,
    },
  );

  const saveMut = useMutation({
    mutationFn: () =>
      save({
        data: {
          product_id: draft.product_id || null,
          min_qty: Number(draft.min_qty),
          discount_pct: Number(draft.discount_pct),
          active: true,
        },
      }),
    onSuccess: () => {
      toast.success("Tier saved");
      onChanged();
    },
    onError: (e: any) => toast.error(e?.message ?? "Save failed"),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => {
      toast.success("Tier removed");
      onChanged();
    },
    onError: (e: any) => toast.error(e?.message ?? "Delete failed. The tier was not changed."),
  });

  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-lg font-bold">Volume tiers</h2>
      <p className="mt-1 text-xs text-mist">
        Leave Product ID blank for a store-wide tier that applies to overall quantity across the
        cart. Per-product tiers take priority on their product; store-wide tiers apply to the
        remaining lines.
      </p>

      <div className="mt-4 space-y-2">
        {tiers.map((t) => (
          <div
            key={t.id}
            className="flex items-center justify-between rounded-lg border border-emerald-900/20 bg-card px-3 py-2 text-sm"
          >
            <span>
              {t.products?.title ? `${t.products.title} · ` : "Store-wide · "}
              Buy {t.min_qty}+ · save {t.discount_pct}%
            </span>
            <div className="flex items-center gap-2">
              <span
                className={`text-[10px] uppercase ${t.active ? "text-emerald-300" : "text-mist"}`}
              >
                {t.active ? "Active" : "Off"}
              </span>
              <Button size="sm" variant="outline" onClick={() => delMut.mutate(t.id)}>
                Delete
              </Button>
            </div>
          </div>
        ))}
        {tiers.length === 0 && <p className="text-xs text-mist">No tiers yet — add one below.</p>}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4">
        <Field label="Product ID (blank = store-wide)">
          <Input
            value={draft.product_id}
            onChange={(e) => setDraft({ ...draft, product_id: e.target.value })}
          />
        </Field>
        <Field label="Min quantity">
          <Input
            type="number"
            min={2}
            value={draft.min_qty}
            onChange={(e) => setDraft({ ...draft, min_qty: Number(e.target.value) })}
          />
        </Field>
        <Field label="Discount %">
          <Input
            type="number"
            min={1}
            max={40}
            value={draft.discount_pct}
            onChange={(e) => setDraft({ ...draft, discount_pct: Number(e.target.value) })}
          />
        </Field>
        <div className="flex items-end">
          <Button className="w-full" onClick={() => saveMut.mutate()} disabled={saveMut.isPending}>
            Add tier
          </Button>
        </div>
      </div>
    </section>
  );
}
