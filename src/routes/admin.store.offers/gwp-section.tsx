import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  upsertGwpOffer,
  deleteGwpOffer,
  listGiftProductVariants,
} from "@/lib/store-offers.functions";
import { formatMoney } from "@/lib/store-offers";
import { Field } from "./field";

export function GwpSection({
  offers,
  suggested,
  onChanged,
}: {
  offers: any[];
  suggested?: { aov_cents: number; threshold_cents: number };
  onChanged: () => void;
}) {
  const save = useServerFn(upsertGwpOffer);
  const del = useServerFn(deleteGwpOffer);
  const active = offers.find((o) => o.active) ?? offers[0] ?? null;

  const [form, setForm] = useState<any>(() => defaultsFrom(active, suggested));
  useEffect(() => {
    setForm(defaultsFrom(active, suggested));
  }, [active?.id, suggested?.threshold_cents]);

  const saveMut = useMutation({
    mutationFn: async () => {
      const rotation = (form.gift_variant_rotation ?? []).filter((v: string) =>
        /^[0-9a-f-]{36}$/i.test(v),
      );
      const payload: any = {
        id: form.id || undefined,
        active: !!form.active,
        title: form.title,
        reward_type: form.reward_type,
        threshold_cents: Number(form.threshold_cents),
        currency: form.currency,
        gift_product_id: form.reward_type === "product" ? form.gift_product_id || null : null,
        gift_variant_id:
          form.reward_type === "product" && form.gift_variant_id ? form.gift_variant_id : null,
        gift_variant_rotation: form.reward_type === "product" ? rotation : [],
        barakah_amount_cents:
          form.reward_type === "barakah" ? Number(form.barakah_amount_cents) : null,
        copy_progress: form.copy_progress || null,
        copy_unlocked: form.copy_unlocked || null,
      };
      return save({ data: payload });
    },
    onSuccess: () => {
      toast.success("GWP offer saved");
      onChanged();
    },
    onError: (e: any) => toast.error(e?.message ?? "Save failed"),
  });

  // Load variants for the currently selected gift product so admins can
  // pin a specific variant or build a rotation list from a picker.
  const listVariants = useServerFn(listGiftProductVariants);
  const variantsQ = useQuery({
    queryKey: ["gift-variants", form.gift_product_id],
    queryFn: () => listVariants({ data: { product_id: form.gift_product_id } }),
    enabled:
      form.reward_type === "product" &&
      !!form.gift_product_id &&
      /^[0-9a-f-]{36}$/i.test(form.gift_product_id),
    staleTime: 30_000,
  });
  const variants: any[] = variantsQ.data?.variants ?? [];

  const delMut = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => {
      toast.success("Offer removed");
      onChanged();
    },
  });

  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-bold">Gift with purchase</h2>
        <span className="text-[10px] uppercase tracking-[0.22em] text-mist">
          Suggested threshold from real AOV:{" "}
          {suggested ? formatMoney(suggested.threshold_cents) : "—"}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Title">
          <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </Field>
        <Field label="Reward type">
          <select
            className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-pearl"
            value={form.reward_type}
            onChange={(e) => setForm({ ...form, reward_type: e.target.value })}
          >
            <option value="product">Free gift (product)</option>
            <option value="barakah">Barakah — fund a newcomer&apos;s session</option>
          </select>
        </Field>
        <Field label="Threshold (cents)">
          <Input
            type="number"
            min={500}
            value={form.threshold_cents}
            onChange={(e) => setForm({ ...form, threshold_cents: e.target.value })}
          />
        </Field>
        <Field label="Currency">
          <Input
            value={form.currency}
            onChange={(e) => setForm({ ...form, currency: e.target.value })}
          />
        </Field>

        {form.reward_type === "product" ? (
          <>
            <Field label="Gift product ID (uuid)">
              <Input
                value={form.gift_product_id ?? ""}
                onChange={(e) => setForm({ ...form, gift_product_id: e.target.value })}
                placeholder="Product uuid"
              />
            </Field>
            <Field label="Pin specific variant (optional)">
              <select
                className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-pearl disabled:opacity-50"
                value={form.gift_variant_id ?? ""}
                onChange={(e) => setForm({ ...form, gift_variant_id: e.target.value || null })}
                disabled={variants.length === 0}
              >
                <option value="">Auto — cheapest in-stock variant</option>
                {variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {[v.size, v.color].filter(Boolean).join(" / ") || v.id.slice(0, 8)} · stock{" "}
                    {v.stock}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Rotation pool (hold ⌘/Ctrl to multi-select)">
              <select
                multiple
                className="h-28 w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-pearl disabled:opacity-50"
                value={form.gift_variant_rotation ?? []}
                onChange={(e) => {
                  const picks = Array.from(e.target.selectedOptions).map((o) => o.value);
                  setForm({ ...form, gift_variant_rotation: picks });
                }}
                disabled={variants.length === 0}
              >
                {variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {[v.size, v.color].filter(Boolean).join(" / ") || v.id.slice(0, 8)} · stock{" "}
                    {v.stock}
                  </option>
                ))}
              </select>
            </Field>
            <GiftStockWarning
              variants={variants}
              pinnedId={form.gift_variant_id ?? null}
              rotation={form.gift_variant_rotation ?? []}
              orderIdSeedHint={form.id ?? ""}
            />
          </>
        ) : (
          <Field label="Barakah contribution (cents)">
            <Input
              type="number"
              min={100}
              value={form.barakah_amount_cents ?? 0}
              onChange={(e) => setForm({ ...form, barakah_amount_cents: e.target.value })}
            />
          </Field>
        )}

        <Field label="Progress copy (optional)">
          <Input
            value={form.copy_progress ?? ""}
            onChange={(e) => setForm({ ...form, copy_progress: e.target.value })}
            placeholder="Add {amount} more to unlock…"
          />
        </Field>
        <Field label="Unlocked copy (optional)">
          <Input
            value={form.copy_unlocked ?? ""}
            onChange={(e) => setForm({ ...form, copy_unlocked: e.target.value })}
            placeholder="Unlocked — enjoy your gift"
          />
        </Field>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <label className="flex items-center gap-2 text-sm">
          <Switch
            checked={!!form.active}
            onCheckedChange={(v) => setForm({ ...form, active: !!v })}
          />
          Active
        </label>
        <div className="flex gap-2">
          {form.id && (
            <Button
              variant="outline"
              onClick={() => delMut.mutate(form.id)}
              disabled={delMut.isPending}
            >
              Delete
            </Button>
          )}
          <Button onClick={() => saveMut.mutate()} disabled={saveMut.isPending}>
            {saveMut.isPending ? "Saving…" : "Save offer"}
          </Button>
        </div>
      </div>
    </section>
  );
}

function defaultsFrom(offer: any, suggested?: { threshold_cents: number }) {
  return offer
    ? {
        ...offer,
        gift_variant_id: offer.gift_variant_id ?? null,
        gift_variant_rotation: Array.isArray(offer.gift_variant_rotation)
          ? offer.gift_variant_rotation
          : [],
      }
    : {
        id: "",
        active: false,
        title: "Free ILWIR gift at threshold",
        reward_type: "product",
        threshold_cents: suggested?.threshold_cents ?? 25000,
        currency: "MYR",
        gift_product_id: "",
        gift_variant_id: null,
        gift_variant_rotation: [],
        barakah_amount_cents: 2500,
        copy_progress: "",
        copy_unlocked: "",
      };
}

function GiftStockWarning({
  variants,
  pinnedId,
  rotation,
  orderIdSeedHint,
}: {
  variants: any[];
  pinnedId: string | null;
  rotation: string[];
  orderIdSeedHint?: string;
}) {
  if (!variants.length) return null;
  const byId = new Map(variants.map((v) => [v.id, v]));
  const pinned = pinnedId ? byId.get(pinnedId) : null;
  const pinnedOOS = !!pinned && (pinned.stock ?? 0) <= 0;
  const rotationInStock = rotation
    .map((id) => byId.get(id))
    .filter((v) => v && (v.stock ?? 0) > 0) as any[];
  const cheapestInStock = variants
    .filter((v) => (v.stock ?? 0) > 0)
    .sort((a, b) => (a.price_cents ?? 0) - (b.price_cents ?? 0))[0];

  if (!pinnedOOS && rotation.length === 0) return null;
  const fallback =
    (rotationInStock[0] && {
      label: `rotation → ${[rotationInStock[0].size, rotationInStock[0].color].filter(Boolean).join(" / ") || rotationInStock[0].id.slice(0, 8)}`,
      source: "rotation",
    }) ||
    (cheapestInStock && {
      label: `cheapest in-stock → ${[cheapestInStock.size, cheapestInStock.color].filter(Boolean).join(" / ") || cheapestInStock.id.slice(0, 8)}`,
      source: "auto",
    }) ||
    null;

  if (!pinnedOOS && rotation.length > 0 && rotationInStock.length === rotation.length) {
    return (
      <div className="md:col-span-2 rounded-lg border border-border bg-emerald-900/10 p-3 text-[11px] text-muted-foreground">
        Rotation pool healthy · {rotationInStock.length} variants in stock.
      </div>
    );
  }

  return (
    <div className="md:col-span-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-[12px] text-amber-100">
      <p className="font-semibold">
        {pinnedOOS
          ? "⚠ Pinned free-gift variant is out of stock"
          : "⚠ Some rotation variants are out of stock"}
      </p>
      <p className="mt-1 text-amber-100/80">
        Checkout will fall back to:{" "}
        <b>{fallback ? fallback.label : "no in-stock candidate — free gift will NOT be added"}</b>
        {orderIdSeedHint ? " (rotation pick is deterministic per order id)." : "."}
      </p>
      {rotation.length > 0 && (
        <p className="mt-1 text-[11px] text-amber-100/70">
          In stock in rotation: {rotationInStock.length} / {rotation.length}
        </p>
      )}
    </div>
  );
}
