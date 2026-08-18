/**
 * Admin — STORE PASS H offers control panel + real performance view.
 * All writes go through server functions gated by has_role(admin).
 */
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  getStoreOffersAdmin,
  upsertGwpOffer,
  deleteGwpOffer,
  upsertVolumeTier,
  deleteVolumeTier,
  upsertPromoBanner,
  deletePromoBanner,
  getOffersPerformance,
  listGiftProductVariants,
  listOfferEvaluations,
  listDiscountCodes,
  upsertDiscountCode,
  deleteDiscountCode,
} from "@/lib/store-offers.functions";
import { formatMoney } from "@/lib/store-offers";

export const Route = createFileRoute("/admin/store/offers")({
  component: AdminOffersPage,
});

function AdminOffersPage() {
  const listFn = useServerFn(getStoreOffersAdmin);
  const perfFn = useServerFn(getOffersPerformance);

  const list = useQuery({ queryKey: ["admin-offers"], queryFn: () => listFn() });
  const perf = useQuery({ queryKey: ["admin-offers-perf"], queryFn: () => perfFn() });

  return (
    <div className="mx-auto max-w-4xl space-y-8 p-6 text-pearl">
      <div>
        <h1 className="font-display text-2xl font-bold">AOV boosters</h1>
        <p className="mt-1 text-sm text-mist">
          Gift with purchase (or Barakah contribution), volume tiers, and the sitewide promo banner.
          All discounts are computed on the server — the storefront only mirrors the display.
        </p>
      </div>

      <PerformanceCard data={perf.data} loading={perf.isLoading} />

      <GwpSection
        offers={list.data?.gwp_offers ?? []}
        suggested={list.data?.suggested}
        onChanged={() => list.refetch()}
      />

      <TiersSection tiers={list.data?.tiers ?? []} onChanged={() => list.refetch()} />

      <BannerSection banners={list.data?.banners ?? []} onChanged={() => list.refetch()} />

      <PromoCodesSection />
    </div>
  );
}

/**
 * Promo codes (public.discount_codes). Percent codes issued here are
 * redeemable at checkout immediately — a customer types the code in the
 * "reward or promo code" field and the server applies the percentage via the
 * same totals trigger that powers member discounts. A code is only combinable
 * with itself: at checkout the customer gets the greater of {their member
 * discount, this promo}, never both, and it never discounts shipping.
 */
function PromoCodesSection() {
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
    <section className="rounded-2xl border border-emerald-900/30 bg-black/30 p-5">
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
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-900/20 bg-black/20 px-3 py-2 text-sm"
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
            className="h-10 w-full rounded-md border border-emerald-900/30 bg-black/40 px-3 text-sm text-pearl"
          >
            <option value="percent">Percent off</option>
            <option value="amount">Fixed amount off</option>
            <option value="free_shipping">Free shipping</option>
          </select>
        </Field>
        {form.kind === "free_shipping" ? (
          <Field label="Value">
            <div className="flex h-10 items-center rounded-md border border-emerald-900/30 bg-black/20 px-3 text-sm text-mist">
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

function PerformanceCard({ data, loading }: { data: any; loading: boolean }) {
  if (loading || !data) {
    return (
      <div className="rounded-2xl border border-emerald-900/30 bg-black/30 p-5 text-sm text-mist">
        Loading real performance…
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-emerald-900/30 bg-black/30 p-5">
      <h2 className="font-display text-lg font-bold">
        Real performance · last {data.window_days}d
      </h2>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Orders" value={String(data.orders)} />
        <Metric label="Revenue" value={formatMoney(data.revenue_cents)} />
        <Metric label="AOV" value={formatMoney(data.aov_cents)} />
        <Metric
          label="Above GWP threshold"
          value={
            data.gwp_threshold_cents
              ? `${(data.gwp_above_rate * 100).toFixed(1)}% (${data.gwp_orders_above_threshold})`
              : "no active GWP"
          }
        />
        <Metric label="Barakah contributions" value={String(data.barakah_contributions)} />
        <Metric label="Barakah total" value={formatMoney(data.barakah_total_cents)} />
      </div>
      {data.recent_barakah?.length > 0 && (
        <div className="mt-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-mist">
            Recent Barakah contributions
          </p>
          <ul className="mt-2 max-h-40 overflow-y-auto text-xs">
            {data.recent_barakah.map((r: any) => (
              <li key={r.id} className="flex justify-between border-b border-white/5 py-1">
                <span>{new Date(r.created_at).toLocaleString()}</span>
                <span className="font-mono">{formatMoney(r.amount_cents, r.currency)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.banner_performance?.length > 0 && (
        <div className="mt-6">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-mist">
            Promo banner performance
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-mist">
                <tr>
                  <th className="p-1 text-left">Headline</th>
                  <th className="p-1 text-right">Impr.</th>
                  <th className="p-1 text-right">Clicks</th>
                  <th className="p-1 text-right">CTR</th>
                  <th className="p-1 text-right">Orders (win.)</th>
                  <th className="p-1 text-right">AOV (win.)</th>
                  <th className="p-1 text-right">Lift vs 60d</th>
                </tr>
              </thead>
              <tbody>
                {data.banner_performance.map((b: any) => (
                  <tr key={b.id} className="border-t border-white/5">
                    <td className="p-1">
                      <span className={b.active ? "text-pearl" : "text-mist"}>{b.headline}</span>
                    </td>
                    <td className="p-1 text-right font-mono">{b.impressions}</td>
                    <td className="p-1 text-right font-mono">{b.clicks}</td>
                    <td className="p-1 text-right font-mono">{(b.ctr * 100).toFixed(1)}%</td>
                    <td className="p-1 text-right font-mono">{b.orders_in_window}</td>
                    <td className="p-1 text-right font-mono">
                      {formatMoney(b.aov_in_window_cents)}
                    </td>
                    <td
                      className={`p-1 text-right font-mono ${b.aov_lift_vs_baseline > 0 ? "text-emerald-300" : "text-mist"}`}
                    >
                      {(b.aov_lift_vs_baseline * 100).toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <EvaluationsTable />
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-emerald-900/30 bg-black/40 p-3">
      <p className="text-[10px] uppercase tracking-[0.2em] text-mist">{label}</p>
      <p className="mt-1 font-display text-lg font-semibold">{value}</p>
    </div>
  );
}

function GwpSection({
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
    <section className="rounded-2xl border border-emerald-900/30 bg-black/30 p-5">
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
            className="w-full rounded-md border border-emerald-900/40 bg-black/60 px-3 py-2 text-sm text-pearl"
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
                className="w-full rounded-md border border-emerald-900/40 bg-black/60 px-3 py-2 text-sm text-pearl disabled:opacity-50"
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
                className="h-28 w-full rounded-md border border-emerald-900/40 bg-black/60 px-3 py-2 text-sm text-pearl disabled:opacity-50"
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

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <Label className="text-xs uppercase tracking-[0.2em] text-mist">{label}</Label>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function TiersSection({ tiers, onChanged }: { tiers: any[]; onChanged: () => void }) {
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
    onSuccess: () => onChanged(),
  });

  return (
    <section className="rounded-2xl border border-emerald-900/30 bg-black/30 p-5">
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
            className="flex items-center justify-between rounded-lg border border-emerald-900/20 bg-black/20 px-3 py-2 text-sm"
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

function BannerSection({ banners, onChanged }: { banners: any[]; onChanged: () => void }) {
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
    onSuccess: () => onChanged(),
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
    <section className="rounded-2xl border border-emerald-900/30 bg-black/30 p-5">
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
            className="w-full rounded-md border border-emerald-900/40 bg-black/60 px-3 py-2 text-sm text-pearl"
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
type EvalSortKey = "created_at" | "subtotal_cents" | "barakah_cents" | "volume_discount_cents";
type EvalCursor = { v: number | string; id: string } | null;

function EvaluationsTable() {
  const listEvalsFn = useServerFn(listOfferEvaluations);
  const [offerId, setOfferId] = useState("");
  const [orderId, setOrderId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [outcome, setOutcome] = useState<"any" | "gift_hit" | "barakah" | "volume">("any");
  const [sortKey, setSortKey] = useState<EvalSortKey>("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [pages, setPages] = useState<any[][]>([]);
  const [cursor, setCursor] = useState<EvalCursor>(null);
  const [nextCursor, setNextCursor] = useState<EvalCursor>(null);
  const [loading, setLoading] = useState(false);

  // Debounced filter signature — resets pagination on change.
  const filterSig = useMemo(
    () => JSON.stringify({ offerId, orderId, from, to, outcome, sortKey, sortDir }),
    [offerId, orderId, from, to, outcome, sortKey, sortDir],
  );

  useEffect(() => {
    setPages([]);
    setCursor(null);
    setNextCursor(null);
  }, [filterSig]);

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res: any = await listEvalsFn({
          data: {
            limit: 25,
            sort_key: sortKey,
            sort_dir: sortDir,
            offer_id: offerId.trim() || null,
            order_id: orderId.trim() || null,
            from: from || null,
            to: to || null,
            outcome,
            cursor,
          },
        });
        if (cancelled) return;
        setPages((prev) => (cursor ? [...prev, res.items ?? []] : [res.items ?? []]));
        setNextCursor(res.next_cursor ?? null);
      } catch (e: any) {
        if (!cancelled) toast.error(e?.message ?? "Failed to load evaluations");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [filterSig, cursor, listEvalsFn, sortKey, sortDir, offerId, orderId, from, to, outcome]);

  const rows = useMemo(() => pages.flat(), [pages]);

  const th = (key: EvalSortKey, label: string, align: "left" | "right" | "center" = "left") => (
    <th
      className={`p-1 text-${align} cursor-pointer select-none hover:text-pearl`}
      onClick={() => {
        if (sortKey === key) setSortDir(sortDir === "asc" ? "desc" : "asc");
        else {
          setSortKey(key);
          setSortDir("desc");
        }
      }}
    >
      {label}
      {sortKey === key ? (sortDir === "asc" ? " ▲" : " ▼") : ""}
    </th>
  );

  return (
    <div className="mt-6">
      <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-mist">
        Offer evaluations (audit) — {rows.length} loaded{nextCursor ? " · more available" : ""}
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-5">
        <Input
          placeholder="Offer id contains…"
          value={offerId}
          onChange={(e) => setOfferId(e.target.value)}
        />
        <Input
          placeholder="Order id contains…"
          value={orderId}
          onChange={(e) => setOrderId(e.target.value)}
        />
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        <select
          className="rounded-md border border-emerald-900/40 bg-black/60 px-2 py-1 text-xs text-pearl"
          value={outcome}
          onChange={(e) => setOutcome(e.target.value as any)}
        >
          <option value="any">Any outcome</option>
          <option value="gift_hit">GWP hit only</option>
          <option value="barakah">Barakah &gt; 0</option>
          <option value="volume">Volume disc. &gt; 0</option>
        </select>
      </div>
      <div className="mt-2 max-h-96 overflow-y-auto">
        <table className="w-full text-xs">
          <thead className="text-mist">
            <tr>
              {th("created_at", "When")}
              <th className="p-1 text-left">Src</th>
              {th("subtotal_cents", "Subtotal", "right")}
              <th className="p-1 text-center">GWP hit</th>
              {th("barakah_cents", "Barakah", "right")}
              {th("volume_discount_cents", "Volume disc.", "right")}
              <th className="p-1 text-left">Gift variant</th>
              <th className="p-1 text-left">Order</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e: any) => (
              <tr key={e.id} className="border-t border-white/5">
                <td className="p-1">{new Date(e.created_at).toLocaleString()}</td>
                <td className="p-1">{e.source}</td>
                <td className="p-1 text-right font-mono">{formatMoney(e.subtotal_cents)}</td>
                <td className="p-1 text-center">{e.gwp_reached ? "✓" : "—"}</td>
                <td className="p-1 text-right font-mono">{formatMoney(e.barakah_cents)}</td>
                <td className="p-1 text-right font-mono">{formatMoney(e.volume_discount_cents)}</td>
                <td className="p-1 font-mono text-[10px] text-mist">
                  {e.gwp_gift_variant_id ? e.gwp_gift_variant_id.slice(0, 8) : "—"}
                </td>
                <td className="p-1 font-mono text-[10px] text-mist">
                  {e.order_id ? e.order_id.slice(0, 8) : "—"}
                </td>
              </tr>
            ))}
            {rows.length === 0 && !loading && (
              <tr>
                <td colSpan={8} className="p-3 text-center text-mist">
                  No rows match the filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex items-center justify-between">
        <span className="text-[10px] text-mist">{loading ? "Loading…" : ""}</span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!nextCursor || loading}
          onClick={() => setCursor(nextCursor)}
        >
          {nextCursor ? "Load more" : "End of results"}
        </Button>
      </div>
    </div>
  );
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
      <div className="md:col-span-2 rounded-lg border border-emerald-900/30 bg-emerald-900/10 p-3 text-[11px] text-emerald-200">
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
