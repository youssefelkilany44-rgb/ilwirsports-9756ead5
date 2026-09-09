import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  listDiscountCodes,
  upsertDiscountCode,
  deleteDiscountCode,
} from "@/lib/store-offers.functions";
import { formatMoney } from "@/lib/store-offers";
import { Field } from "./-field";

export function PromoCodesSection() {
  const listFn = useServerFn(listDiscountCodes);
  const saveFn = useServerFn(upsertDiscountCode);
  const delFn = useServerFn(deleteDiscountCode);
  const q = useQuery({ queryKey: ["admin-discount-codes"], queryFn: () => listFn() });

  const [form, setForm] = useState({
    code: "",
    kind: "percent" as "percent" | "amount" | "free_shipping",
    value: 10,
    status: "draft" as "draft" | "published",
    max_uses: "" as string,
    min_subtotal_cents: 0,
    starts_at: "",
    ends_at: "",
    notes: "",
  });

  const saveMut = useMutation({
    mutationFn: () =>
      saveFn({
        data: {
          code: form.code,
          kind: form.kind,
          // free_shipping carries no value; the server stores 0 regardless.
          value: form.kind === "free_shipping" ? 0 : Number(form.value),
          status: form.status,
          max_uses: form.max_uses.trim() ? Number(form.max_uses) : null,
          min_subtotal_cents: Number(form.min_subtotal_cents) || 0,
          starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : null,
          ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : null,
          notes: form.notes || null,
        },
      }),
    onSuccess: () => {
      toast.success("Promo code saved");
      setForm((f) => ({ ...f, code: "", notes: "" }));
      q.refetch();
    },
    onError: (e: any) => toast.error(e?.message ?? "Save failed"),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => delFn({ data: { id } }),
    onSuccess: () => q.refetch(),
    onError: (e: any) => toast.error(e?.message ?? "Delete failed"),
  });

  const togglePublish = useMutation({
    mutationFn: (row: any) =>
      saveFn({
        data: {
          id: row.id,
          code: row.code,
          kind: (row.kind ?? "percent") as "percent" | "amount" | "free_shipping",
          value: row.value,
          status: row.status === "published" ? "draft" : "published",
          max_uses: row.max_uses ?? null,
          min_subtotal_cents: row.min_subtotal_cents ?? 0,
          starts_at: row.starts_at ?? null,
          ends_at: row.ends_at ?? null,
          notes: row.notes ?? null,
        },
      }),
    onSuccess: () => q.refetch(),
    onError: (e: any) => toast.error(e?.message ?? "Update failed"),
  });

  const codes: any[] = q.data?.codes ?? [];

  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-bold">Promo codes</h2>
        <span className="text-[10px] uppercase tracking-[0.22em] text-mist">
          Percent · amount · free-ship · redeemable at checkout
        </span>
      </div>
      <p className="mt-1 text-xs text-mist">
        Only <b>published</b> codes work at checkout, and only within their date window / usage
        limit. Percent codes give the greater of the member discount or this promo. Amount /
        free-shipping codes replace the member perk for that order (one benefit, margin-safe) — an
        amount is capped so the total never goes below the shipping fee.
      </p>

      <div className="mt-4 space-y-2">
        {codes.map((c) => {
          const live =
            c.status === "published" &&
            (!c.starts_at || new Date(c.starts_at).getTime() <= Date.now()) &&
            (!c.ends_at || new Date(c.ends_at).getTime() > Date.now()) &&
            (c.max_uses == null || (c.used_count ?? 0) < c.max_uses);
          return (
            <div
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-900/20 bg-card px-3 py-2 text-sm"
            >
              <span className="font-mono">
                {c.code} ·{" "}
                {c.kind === "amount"
                  ? `${formatMoney(c.value)} off`
                  : c.kind === "free_shipping"
                    ? "free shipping"
                    : `${c.value}% off`}
                {c.min_subtotal_cents ? ` · min ${formatMoney(c.min_subtotal_cents)}` : ""}
                {c.max_uses != null ? ` · ${c.used_count ?? 0}/${c.max_uses} used` : ` · ${c.used_count ?? 0} used`}
              </span>
              <div className="flex items-center gap-2">
                <span
                  className={`text-[10px] uppercase ${live ? "text-emerald-300" : "text-mist"}`}
                >
                  {live ? "Live" : c.status === "published" ? "Published (inactive)" : "Draft"}
                </span>
                <Button size="sm" variant="outline" onClick={() => togglePublish.mutate(c)}>
                  {c.status === "published" ? "Unpublish" : "Publish"}
                </Button>
                <Button size="sm" variant="outline" onClick={() => delMut.mutate(c.id)}>
                  Delete
                </Button>
              </div>
            </div>
          );
        })}
        {codes.length === 0 && (
          <p className="text-xs text-mist">No promo codes yet — create one below.</p>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <Field label="Code (e.g. RAYA25)">
          <Input
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            placeholder="RAYA25"
          />
        </Field>
        <Field label="Type">
          <select
            value={form.kind}
            onChange={(e) =>
              setForm({
                ...form,
                kind: e.target.value as "percent" | "amount" | "free_shipping",
              })
            }
            className="h-10 w-full rounded-md border border-border bg-card px-3 text-sm text-pearl"
          >
            <option value="percent">Percent off</option>
            <option value="amount">Fixed amount off</option>
            <option value="free_shipping">Free shipping</option>
          </select>
        </Field>
        {form.kind === "free_shipping" ? (
          <Field label="Value">
            <div className="flex h-10 items-center rounded-md border border-border bg-card px-3 text-sm text-mist">
              Waives shipping — no value needed
            </div>
          </Field>
        ) : (
          <Field label={form.kind === "amount" ? "Amount off (cents)" : "Percent off (1–100)"}>
            <Input
              type="number"
              min={1}
              max={form.kind === "amount" ? undefined : 100}
              value={form.value}
              onChange={(e) => setForm({ ...form, value: Number(e.target.value) })}
              placeholder={form.kind === "amount" ? "e.g. 1000 = RM10" : "e.g. 25"}
            />
          </Field>
        )}
        <Field label="Max uses (blank = unlimited)">
          <Input
            type="number"
            min={1}
            value={form.max_uses}
            onChange={(e) => setForm({ ...form, max_uses: e.target.value })}
            placeholder="e.g. 100"
          />
        </Field>
        <Field label="Min subtotal (cents)">
          <Input
            type="number"
            min={0}
            value={form.min_subtotal_cents}
            onChange={(e) => setForm({ ...form, min_subtotal_cents: Number(e.target.value) })}
          />
        </Field>
        <Field label="Starts at (optional)">
          <Input
            type="datetime-local"
            value={form.starts_at}
            onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
          />
        </Field>
        <Field label="Ends at (optional)">
          <Input
            type="datetime-local"
            value={form.ends_at}
            onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
          />
        </Field>
        <Field label="Internal note (optional)">
          <Input
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Raya campaign"
          />
        </Field>
        <div className="flex items-end">
          <label className="flex items-center gap-2 text-sm">
            <Switch
              checked={form.status === "published"}
              onCheckedChange={(v) => setForm({ ...form, status: v ? "published" : "draft" })}
            />
            Publish now
          </label>
        </div>
        <div className="flex items-end">
          <Button
            className="w-full"
            onClick={() => saveMut.mutate()}
            disabled={saveMut.isPending || !form.code.trim()}
          >
            {saveMut.isPending ? "Saving…" : "Create code"}
          </Button>
        </div>
      </div>
    </section>
  );
}
