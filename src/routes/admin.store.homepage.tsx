import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  listHomepageSections,
  upsertHomepageSection,
  deleteHomepageSection,
} from "@/lib/store-admin.functions";
import {
  Plus,
  Trash2,
  X,
  Image as ImageIcon,
  LayoutGrid,
  Sparkles,
  Award,
  Timer,
  ListOrdered,
  FileText,
  ArrowUp,
  ArrowDown,
} from "lucide-react";

export const Route = createFileRoute("/admin/store/homepage")({ component: HomepagePage });

const inputCls =
  "w-full rounded-xl border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-500/50";

const KIND_META: Record<string, { label: string; icon: any; hint: string }> = {
  hero_banner: { label: "Hero banner", icon: ImageIcon, hint: "Full-bleed cinematic banner" },
  featured_grid: { label: "Featured grid", icon: LayoutGrid, hint: "Curated product showcase" },
  drop_teaser: { label: "Drop teaser", icon: Sparkles, hint: "Upcoming drop reveal" },
  xp_reward_strip: { label: "XP reward strip", icon: Award, hint: "Highlights XP unlocks" },
  countdown: { label: "Countdown", icon: Timer, hint: "Live launch timer" },
  collection_row: { label: "Collection row", icon: ListOrdered, hint: "Horizontal collection rail" },
  rich_text: { label: "Rich text", icon: FileText, hint: "Editorial copy block" },
};

const STATUS_BADGE: Record<string, string> = {
  draft: "bg-amber-500/15 text-amber-200 ring-amber-400/30",
  scheduled: "bg-sky-500/15 text-sky-200 ring-sky-400/30",
  published: "bg-emerald-500/15 text-emerald-200 ring-emerald-400/30",
  archived: "bg-zinc-500/15 text-zinc-300 ring-zinc-400/30",
};

function HomepagePage() {
  const list = useServerFn(listHomepageSections);
  const upsert = useServerFn(upsertHomepageSection);
  const del = useServerFn(deleteHomepageSection);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({ queryKey: ["admin-homepage"], queryFn: () => list() });
  const [editing, setEditing] = useState<any | null>(null);

  const save = useMutation({
    mutationFn: (v: any) => upsert({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-homepage"] });
      qc.invalidateQueries({ queryKey: ["staging-state"] });
      setEditing(null);
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-homepage"] }),
  });
  const move = useMutation({
    mutationFn: (v: any) => upsert({ data: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-homepage"] }),
  });

  const sections = data ?? [];

  return (
    <div className="p-6 md:p-10">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-emerald-50">Homepage builder</h1>
          <p className="text-xs text-emerald-200/50">Stack sections in the order shoppers will see them.</p>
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
          className="flex items-center gap-2 rounded-full bg-emerald-500/20 px-4 py-2 text-sm text-emerald-50 ring-1 ring-emerald-400/30 hover:bg-emerald-500/30"
        >
          <Plus className="h-4 w-4" /> Add section
        </button>
      </div>

      <div className="mt-8 space-y-3">
        {isLoading && <p className="text-emerald-200/50">Loading…</p>}
        {!isLoading && sections.length === 0 && (
          <div className="rounded-3xl border border-dashed border-emerald-900/40 p-10 text-center">
            <p className="text-sm text-emerald-200/60">
              Empty canvas. Add a hero banner to get started.
            </p>
          </div>
        )}
        {sections.map((s: any, i: number) => {
          const meta = KIND_META[s.kind] ?? KIND_META.rich_text;
          return (
            <div
              key={s.id}
              className="flex items-center gap-3 rounded-2xl border border-emerald-900/40 bg-black/40 p-4"
            >
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500/10 ring-1 ring-emerald-400/20">
                <meta.icon className="h-5 w-5 text-emerald-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-display text-sm text-emerald-50">{meta.label}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] uppercase tracking-widest ring-1 ${
                      STATUS_BADGE[s.status] ?? STATUS_BADGE.draft
                    }`}
                  >
                    {s.status}
                  </span>
                </div>
                <p className="truncate text-xs text-emerald-200/50">
                  {s.title || meta.hint} · sort {s.sort}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => move.mutate({ ...s, sort: Math.max(0, s.sort - 15) })}
                  disabled={i === 0}
                  className="rounded-full p-1.5 text-emerald-200/60 hover:bg-emerald-500/10 disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => move.mutate({ ...s, sort: s.sort + 15 })}
                  disabled={i === sections.length - 1}
                  className="rounded-full p-1.5 text-emerald-200/60 hover:bg-emerald-500/10 disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setEditing(s)}
                  className="rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs text-emerald-100 ring-1 ring-emerald-400/30"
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
    payload: editing.payload ?? {},
    sort: editing.sort ?? 0,
    status: editing.status || "draft",
  });
  const [payloadText, setPayloadText] = useState(JSON.stringify(v.payload, null, 2));
  const [payloadError, setPayloadError] = useState<string | null>(null);

  function submit() {
    try {
      const parsed = payloadText.trim() ? JSON.parse(payloadText) : {};
      setPayloadError(null);
      onSave({ ...v, payload: parsed, title: v.title || null });
    } catch (e: any) {
      setPayloadError("Invalid JSON: " + e.message);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="relative w-full max-w-2xl rounded-3xl border border-emerald-900/50 bg-[#02080a] p-6">
        <button onClick={onCancel} className="absolute right-4 top-4 text-emerald-200/60">
          <X className="h-4 w-4" />
        </button>
        <h2 className="font-display text-xl font-bold text-emerald-50">
          {v.id ? "Edit section" : "New section"}
        </h2>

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
            <p className="mt-1 text-[11px] text-emerald-200/40">{KIND_META[v.kind]?.hint}</p>
          </Field>
          <Field label="Internal title (optional)">
            <input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Payload (JSON)">
            <textarea
              rows={8}
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              className={`${inputCls} font-mono text-xs`}
              placeholder='{"headline": "Drop 01", "cta": "Shop now"}'
            />
            {payloadError && <p className="mt-1 text-xs text-rose-400">{payloadError}</p>}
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
          <button onClick={onCancel} className="rounded-full px-4 py-2 text-sm text-emerald-200/60">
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

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">{label}</span>
      {children}
    </label>
  );
}
