import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  listHomepageSections,
  upsertHomepageSection,
  deleteHomepageSection,
} from "@/lib/store-admin.functions";
import { Plus, Trash2, X, Image as ImageIcon, LayoutGrid, Award, Timer, ListOrdered, FileText, ArrowUp, ArrowDown } from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import { toast } from "sonner";
import { listProducts } from "@/lib/admin.functions";

export const Route = createFileRoute("/admin/store/homepage")({ component: HomepagePage });

const inputCls =
  "w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground outline-none focus:border-emerald-500/50";

const KIND_META: Record<string, { label: string; icon: any; hint: string }> = {
  hero_banner: { label: "Hero banner", icon: ImageIcon, hint: "Full-bleed cinematic banner" },
  featured_grid: { label: "Featured grid", icon: LayoutGrid, hint: "Curated product showcase" },
  drop_teaser: { label: "Drop teaser", icon: DiamondIcon, hint: "Upcoming drop reveal" },
  xp_reward_strip: { label: "XP reward strip", icon: Award, hint: "Highlights XP unlocks" },
  countdown: { label: "Countdown", icon: Timer, hint: "Live launch timer" },
  collection_row: {
    label: "Collection row",
    icon: ListOrdered,
    hint: "Horizontal collection rail",
  },
  rich_text: { label: "Rich text", icon: FileText, hint: "Editorial copy block" },
};

const STATUS_BADGE: Record<string, string> = {
  draft: "bg-amber-500/15 text-amber-200 ring-amber-400/30",
  scheduled: "bg-sky-500/15 text-foreground ring-sky-400/30",
  published: "bg-emerald-500/15 text-muted-foreground ring-emerald-400/30",
  archived: "bg-zinc-500/15 text-zinc-300 ring-zinc-400/30",
};

function HomepagePage() {
  const list = useServerFn(listHomepageSections);
  const upsert = useServerFn(upsertHomepageSection);
  const del = useServerFn(deleteHomepageSection);
  const qc = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["admin-homepage"], queryFn: () => list() });
  const [editing, setEditing] = useState<any | null>(null);

  const save = useMutation({
    mutationFn: (v: any) => upsert({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-homepage"] });
      qc.invalidateQueries({ queryKey: ["staging-state"] });
      setEditing(null);
      toast.success("Homepage section saved successfully");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Failed to save homepage section");
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-homepage"] });
      toast.success("Homepage section removed");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Failed to remove homepage section");
    },
  });
  const move = useMutation({
    mutationFn: (v: any) => upsert({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-homepage"] });
      toast.success("Order updated");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Failed to reorder homepage section");
    },
  });

  const sections = data ?? [];

  return (
    <div className="p-6 md:p-10">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground">Homepage builder</h1>
          <p className="text-xs text-muted-foreground">
            Stack sections in the order shoppers will see them.
          </p>
        </div>
        <button
          onClick={() =>
            setEditing({
              kind: "hero_banner",
              title: "",
              payload: {},
              sort: sections.length * 10,
              status: "draft",
            })
          }
          className="flex items-center gap-2 rounded-full bg-emerald-500/20 px-4 py-2 text-sm text-foreground ring-1 ring-emerald-400/30 hover:bg-emerald-500/30"
        >
          <Plus className="h-4 w-4" /> Add section
        </button>
      </div>

      <div className="mt-8">
        <StoreAdminSurfaceState
          surfaceId="admin-store-homepage"
          surfaceName="Homepage sections"
          isLoading={isLoading}
          error={error}
          isEmpty={sections.length === 0}
          emptyTitle="Empty canvas"
          emptyMessage="Add a hero banner, featured grid, or teaser to build your homepage."
          onRetry={() => refetch()}
        >
          <div className="space-y-3">
            {sections.map((s: any, i: number) => {
              const meta = KIND_META[s.kind] ?? KIND_META.rich_text;
              return (
                <div
                  key={s.id}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4"
                >
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500/10 ring-1 ring-emerald-400/20">
                    <meta.icon className="h-5 w-5 text-emerald-300" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm text-foreground">{meta.label}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] uppercase tracking-widest ring-1 ${
                          STATUS_BADGE[s.status] ?? STATUS_BADGE.draft
                        }`}
                      >
                        {s.status}
                      </span>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {s.title || meta.hint} · sort {s.sort}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => move.mutate({ ...s, sort: Math.max(0, s.sort - 15) })}
                      disabled={i === 0}
                      className="rounded-full p-1.5 text-muted-foreground hover:bg-emerald-500/10 disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => move.mutate({ ...s, sort: s.sort + 15 })}
                      disabled={i === sections.length - 1}
                      className="rounded-full p-1.5 text-muted-foreground hover:bg-emerald-500/10 disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setEditing(s)}
                      className="rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs text-foreground ring-1 ring-emerald-400/30"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => confirm("Delete section?") && remove.mutate(s.id)}
                      className="rounded-full bg-rose-500/15 p-1.5 text-rose-200 ring-1 ring-rose-400/30"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </StoreAdminSurfaceState>
      </div>

      {editing && (
        <SectionDialog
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

function SectionDialog({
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
  const [v, setV] = useState({
    id: editing.id,
    kind: editing.kind || "hero_banner",
    title: editing.title || "",
    payload: (editing.payload ?? {}) as Record<string, any>,
    sort: editing.sort ?? 0,
    status: editing.status || "draft",
  });
  const getProducts = useServerFn(listProducts);
  const { data: catalog, isLoading: catalogLoading, error: catalogError } = useQuery({ queryKey: ["admin-products"], queryFn: () => getProducts(), enabled: v.kind === "hero_banner" });
  const featuredChoices = (catalog ?? []).filter((p) => p.is_active === true && p.status !== "archived" && p.status !== "draft");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [payloadText, setPayloadText] = useState(JSON.stringify(v.payload, null, 2));
  const [payloadError, setPayloadError] = useState<string | null>(null);

  function setField(key: string, val: any) {
    const next = { ...v.payload, [key]: val };
    setV({ ...v, payload: next });
    setPayloadText(JSON.stringify(next, null, 2));
  }

  function submit() {
    let finalPayload = v.payload;
    if (showAdvanced) {
      try {
        finalPayload = payloadText.trim() ? JSON.parse(payloadText) : {};
        setPayloadError(null);
      } catch (e: any) {
        setPayloadError("Invalid JSON: " + e.message);
        return;
      }
    }
    // Friendly required-field validation
    if (v.kind === "hero_banner" && !((finalPayload as any).headline || v.title || (finalPayload as any).featured_product_id)) {
      setPayloadError("Add a headline (or an internal title) so shoppers see something.");
      return;
    }
    if (v.kind === "rich_text" && !(finalPayload as any).body) {
      setPayloadError("Add body copy for the rich text block.");
      return;
    }
    onSave({ ...v, payload: finalPayload, title: v.title || null });
  }

  return (
    <div className="fixed inset-0 z-[var(--z-dialog,110)] flex items-end sm:items-center justify-center bg-card p-0 sm:p-4">
      <div className="relative max-h-[95dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-border bg-card p-5 sm:p-6">
        <button onClick={onCancel} aria-label="Close section editor" className="absolute right-4 top-4 text-muted-foreground">
          <X className="h-4 w-4" aria-hidden />
        </button>
        <h2 className="font-display text-xl font-bold text-foreground">
          {v.id ? "Edit section" : "New section"}
        </h2>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Structured fields save cleanly. Advanced JSON is optional.
        </p>

        <div className="mt-4 grid gap-3">
          <Field label="Section type">
            <select
              value={v.kind}
              onChange={(e) => setV({ ...v, kind: e.target.value })}
              className={inputCls}
            >
              {Object.entries(KIND_META).map(([k, m]) => (
                <option key={k} value={k}>
                  {m.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-muted-foreground">{KIND_META[v.kind]?.hint}</p>
          </Field>
          <Field label="Internal title (optional)">
            <input
              value={v.title}
              onChange={(e) => setV({ ...v, title: e.target.value })}
              className={inputCls}
            />
          </Field>

          {/* Kind-specific structured fields */}
          {v.kind === "hero_banner" && (
            <div className="grid gap-3">
              <Field label="Featured product (published catalog)">
                <select className={inputCls} value={v.payload.featured_product_id ?? ""} onChange={e => setField("featured_product_id", e.target.value || null)} disabled={catalogLoading || !!catalogError}>
                  <option value="">Default: ILWIR Obsidian Energy</option>
                  {featuredChoices.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
                <p className="mt-1 text-xs text-muted-foreground">Uses the selected product’s current title, image, price and link when the homepage version is published. Draft and unavailable items are excluded.</p>
                {catalogError && <p role="alert" className="text-xs text-red-300">Could not load products. Try reopening the editor.</p>}
              </Field>
              <Field label="Eyebrow (small tag above headline)">
                <input
                  value={v.payload.eyebrow ?? ""}
                  onChange={(e) => setField("eyebrow", e.target.value)}
                  className={inputCls}
                  placeholder="New drop"
                />
              </Field>
              <Field label="Headline">
                <input
                  value={v.payload.headline ?? ""}
                  onChange={(e) => setField("headline", e.target.value)}
                  className={inputCls}
                  placeholder="Built for the ILWIR player"
                />
              </Field>
              <Field label="Subtitle">
                <textarea
                  rows={2}
                  value={v.payload.subtitle ?? ""}
                  onChange={(e) => setField("subtitle", e.target.value)}
                  className={inputCls}
                />
              </Field>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="CTA label">
                  <input
                    value={v.payload.cta_label ?? ""}
                    onChange={(e) => setField("cta_label", e.target.value)}
                    className={inputCls}
                    placeholder="Shop now"
                  />
                </Field>
                <Field label="CTA URL">
                  <input
                    value={v.payload.cta_url ?? ""}
                    onChange={(e) => setField("cta_url", e.target.value)}
                    className={inputCls}
                    placeholder="/store"
                  />
                </Field>
              </div>
              <Field label="Image URL">
                <input
                  value={v.payload.image_url ?? ""}
                  onChange={(e) => setField("image_url", e.target.value)}
                  className={inputCls}
                  placeholder="https://…"
                />
              </Field>
              <Field label="Alignment">
                <select
                  value={v.payload.alignment ?? "left"}
                  onChange={(e) => setField("alignment", e.target.value)}
                  className={inputCls}
                >
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              </Field>
            </div>
          )}

          {v.kind === "rich_text" && (
            <Field label="Body copy">
              <textarea
                rows={6}
                value={v.payload.body ?? ""}
                onChange={(e) => setField("body", e.target.value)}
                className={inputCls}
                placeholder="Editorial copy — shown as-is."
              />
            </Field>
          )}

          {v.kind === "featured_grid" && (
            <div className="grid gap-3">
              <Field label="Title">
                <input
                  value={v.payload.title ?? ""}
                  onChange={(e) => setField("title", e.target.value)}
                  className={inputCls}
                  placeholder="Trending now"
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Max items">
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={v.payload.max_items ?? 6}
                    onChange={(e) => setField("max_items", Number(e.target.value) || 6)}
                    className={inputCls}
                  />
                </Field>
                <Field label="Collection slug">
                  <input
                    value={v.payload.collection_slug ?? ""}
                    onChange={(e) => setField("collection_slug", e.target.value)}
                    className={inputCls}
                    placeholder="drops"
                  />
                </Field>
              </div>
              <Field label="CTA label (optional)">
                <input
                  value={v.payload.cta_label ?? ""}
                  onChange={(e) => setField("cta_label", e.target.value)}
                  className={inputCls}
                  placeholder="See all"
                />
              </Field>
            </div>
          )}

          {v.kind === "countdown" && (
            <div className="grid gap-3">
              <Field label="Title">
                <input
                  value={v.payload.title ?? ""}
                  onChange={(e) => setField("title", e.target.value)}
                  className={inputCls}
                />
              </Field>
              <Field label="Ends at (ISO date/time)">
                <input
                  value={v.payload.ends_at ?? ""}
                  onChange={(e) => setField("ends_at", e.target.value)}
                  className={inputCls}
                  placeholder="2026-07-15T18:00:00Z"
                />
              </Field>
            </div>
          )}

          {v.kind === "collection_row" && (
            <div className="grid gap-3">
              <Field label="Title">
                <input
                  value={v.payload.title ?? ""}
                  onChange={(e) => setField("title", e.target.value)}
                  className={inputCls}
                />
              </Field>
              <Field label="Collection slug">
                <input
                  value={v.payload.collection_slug ?? ""}
                  onChange={(e) => setField("collection_slug", e.target.value)}
                  className={inputCls}
                  placeholder="essentials"
                />
              </Field>
            </div>
          )}

          {/* Kinds without a structured form yet fall through to Advanced JSON */}

          <div className="rounded-2xl border border-border bg-card">
            <button
              type="button"
              onClick={() => setShowAdvanced((s) => !s)}
              className="flex w-full items-center justify-between px-3 py-2 text-[11px] uppercase tracking-widest text-muted-foreground"
            >
              Advanced JSON{" "}
              <span className="text-emerald-300">{showAdvanced ? "Hide" : "Show"}</span>
            </button>
            {showAdvanced && (
              <div className="px-3 pb-3">
                <textarea
                  rows={8}
                  value={payloadText}
                  onChange={(e) => setPayloadText(e.target.value)}
                  className={`${inputCls} font-mono text-xs`}
                  placeholder='{"headline": "Drop 01"}'
                />
                <p className="mt-1 text-[10px] text-muted-foreground">
                  Overrides structured fields on save.
                </p>
              </div>
            )}
          </div>

          {payloadError && <p className="text-xs text-rose-400">{payloadError}</p>}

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

        {/* Mobile preview */}
        <div className="mt-5 rounded-2xl border border-border bg-card p-3">
          <p className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
            Preview (mobile)
          </p>
          <SectionPreview kind={v.kind} payload={v.payload} title={v.title} />
        </div>
        {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}

        <div className="sticky bottom-0 z-10 -mx-5 -mb-5 sm:-mx-6 sm:-mb-6 mt-5 border-t border-border bg-card/95 px-5 sm:px-6 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-md flex justify-end gap-2">
          <button onClick={onCancel} className="rounded-full px-4 py-2 text-sm text-muted-foreground">
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={saving}
            className="rounded-full bg-emerald-500 px-5 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}

function SectionPreview({ kind, payload, title }: { kind: string; payload: any; title: string }) {
  const p = payload ?? {};
  if (kind === "hero_banner") {
    return (
      <div className="mx-auto w-full max-w-[320px] overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-900/50 to-black">
        {p.image_url ? (
          <img src={p.image_url} alt="" className="h-32 w-full object-cover" loading="lazy" />
        ) : (
          <div className="grid h-32 w-full place-items-center text-[10px] text-emerald-300/40">
            no image
          </div>
        )}
        <div
          className={`p-3 ${p.alignment === "center" ? "text-center" : p.alignment === "right" ? "text-right" : "text-left"}`}
        >
          {p.eyebrow && (
            <p className="text-[9px] uppercase tracking-widest text-amber-300">{p.eyebrow}</p>
          )}
          <p className="font-display text-sm font-bold text-foreground">
            {p.headline || title || "Headline"}
          </p>
          {p.subtitle && <p className="mt-1 text-[11px] text-muted-foreground">{p.subtitle}</p>}
          {p.cta_label && (
            <span className="mt-2 inline-block rounded-full bg-emerald-500 px-3 py-1 text-[10px] font-semibold text-emerald-950">
              {p.cta_label}
            </span>
          )}
        </div>
      </div>
    );
  }
  if (kind === "rich_text") {
    return (
      <p className="mx-auto max-w-[320px] whitespace-pre-wrap text-[11px] text-foreground/80">
        {p.body || "Rich text body preview…"}
      </p>
    );
  }
  if (kind === "featured_grid") {
    return (
      <div className="mx-auto max-w-[320px]">
        <p className="mb-2 font-display text-xs font-bold text-foreground">
          {p.title || title || "Featured"}
        </p>
        <div className="grid grid-cols-2 gap-2">
          {Array.from({ length: Math.min(4, p.max_items ?? 4) }).map((_, i) => (
            <div key={i} className="aspect-square rounded-lg bg-emerald-900/30" />
          ))}
        </div>
      </div>
    );
  }
  if (kind === "countdown") {
    return (
      <div className="mx-auto max-w-[320px] rounded-xl bg-emerald-900/30 p-3 text-center">
        <p className="text-[11px] text-foreground">{p.title || title || "Launch"}</p>
        <p className="mt-1 font-mono text-xs text-amber-300">{p.ends_at || "—"}</p>
      </div>
    );
  }
  if (kind === "collection_row") {
    return (
      <div className="mx-auto max-w-[320px]">
        <p className="mb-2 text-xs text-foreground">{p.title || title || "Collection"}</p>
        <div className="flex gap-2 overflow-x-auto">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-16 w-16 shrink-0 rounded bg-emerald-900/30" />
          ))}
        </div>
      </div>
    );
  }
  return (
    <p className="text-[11px] text-muted-foreground">
      No structured preview for this kind yet — payload will be applied.
    </p>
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
