import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  upsertPromoBanner,
  deletePromoBanner,
} from "@/lib/store-offers.functions";
import { Field } from "./-field";

export function BannerSection({ banners, onChanged }: { banners: any[]; onChanged: () => void }) {
  const save = useServerFn(upsertPromoBanner);
  const del = useServerFn(deletePromoBanner);
  const active = banners.find((b) => b.active) ?? banners[0] ?? null;
  const [form, setForm] = useState<any>(() => bannerDefaults(active));
  useEffect(() => setForm(bannerDefaults(active)), [active?.id]);

  const saveMut = useMutation({
    mutationFn: () =>
      save({
        data: {
          id: form.id || undefined,
          headline: form.headline,
          subtext: form.subtext || null,
          link_url: form.link_url || null,
          link_label: form.link_label || null,
          starts_at: new Date(form.starts_at).toISOString(),
          ends_at: new Date(form.ends_at).toISOString(),
          active: !!form.active,
          dismissible: !!form.dismissible,
          variant: form.variant,
        },
      }),
    onSuccess: () => {
      toast.success("Banner saved");
      onChanged();
    },
    onError: (e: any) => toast.error(e?.message ?? "Save failed"),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => {
      toast.success("Banner removed");
      onChanged();
    },
    onError: (e: any) => toast.error(e?.message ?? "Delete failed. The banner was not changed."),
  });

  const preview = useMemo(() => {
    const s = new Date(form.starts_at).getTime();
    const e = new Date(form.ends_at).getTime();
    const now = Date.now();
    if (Number.isNaN(s) || Number.isNaN(e)) return "invalid dates";
    if (!form.active) return "off";
    if (now < s) return `scheduled — starts ${new Date(s).toLocaleString()}`;
    if (now > e) return `ended — ${new Date(e).toLocaleString()}`;
    return "live now";
  }, [form.active, form.starts_at, form.ends_at]);

  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-bold">Sitewide promo banner</h2>
        <span className="text-[10px] uppercase tracking-[0.22em] text-mist">
          Feature-flag key: <code>store_promo_banner</code> · {preview}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Headline">
          <Input
            value={form.headline}
            onChange={(e) => setForm({ ...form, headline: e.target.value })}
          />
        </Field>
        <Field label="Subtext">
          <Input
            value={form.subtext ?? ""}
            onChange={(e) => setForm({ ...form, subtext: e.target.value })}
          />
        </Field>
        <Field label="Link URL (optional)">
          <Input
            value={form.link_url ?? ""}
            onChange={(e) => setForm({ ...form, link_url: e.target.value })}
          />
        </Field>
        <Field label="Link label">
          <Input
            value={form.link_label ?? ""}
            onChange={(e) => setForm({ ...form, link_label: e.target.value })}
          />
        </Field>
        <Field label="Starts at">
          <Input
            type="datetime-local"
            value={form.starts_at}
            onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
          />
        </Field>
        <Field label="Ends at">
          <Input
            type="datetime-local"
            value={form.ends_at}
            onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
          />
        </Field>
        <Field label="Variant">
          <select
            className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-pearl"
            value={form.variant}
            onChange={(e) => setForm({ ...form, variant: e.target.value })}
          >
            <option value="obsidian">Obsidian</option>
            <option value="gold">Gold</option>
            <option value="emerald">Emerald</option>
          </select>
        </Field>
        <Field label="Options">
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={!!form.active}
                onCheckedChange={(v) => setForm({ ...form, active: !!v })}
              />
              Active
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={!!form.dismissible}
                onCheckedChange={(v) => setForm({ ...form, dismissible: !!v })}
              />
              Dismissible
            </label>
          </div>
        </Field>
      </div>

      <div className="mt-4 flex items-center justify-end gap-2">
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
          {saveMut.isPending ? "Saving…" : "Save banner"}
        </Button>
      </div>
    </section>
  );
}

function bannerDefaults(b: any) {
  const now = new Date();
  const inWeek = new Date(now.getTime() + 7 * 24 * 3600 * 1000);
  const toLocal = (d: Date) =>
    new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  return b
    ? {
        ...b,
        starts_at: toLocal(new Date(b.starts_at)),
        ends_at: toLocal(new Date(b.ends_at)),
      }
    : {
        id: "",
        headline: "New drop — real players, real gear",
        subtext: null,
        link_url: null,
        link_label: null,
        starts_at: toLocal(now),
        ends_at: toLocal(inWeek),
        active: false,
        dismissible: true,
        variant: "obsidian",
      };
}

// keep imports in one place for readability
void useQueryClient;

/**
 * Admin warning UI — surfaces when the pinned free-gift variant is out of
 * stock and shows the rotation candidate that checkout will fall back to
 * (deterministic pool[seed % pool.length]; here we show the first in-stock
 * pool member as an example fallback so admins can act before customers hit
 * checkout).
 */
/**
 * Filterable + sortable recent-evaluations audit table. All filtering is
 * client-side over the rows returned by the server; the server already
 * guards reads with has_role(admin) + RESTRICTIVE RLS.
 */
type EvalSortKey = "created_at" | "subtotal_cents" | "volume_discount_cents";
type EvalCursor = { v: number | string; id: string } | null;
