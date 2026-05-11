import { createFileRoute, redirect, useNavigate, Link } from "@tanstack/react-router";
import { ALLOWED_SPORTS } from "@/lib/allowed-sports";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, ArrowRight, Loader2, Flame } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createSession } from "@/lib/sessions.functions";
import { VenueMapPicker } from "@/components/sessions/VenueMapPicker";
import { CompletionScene } from "@/components/ui/ilwir";

export const Route = createFileRoute("/sessions/new")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Host a session — ILWIR" }] }),
  component: NewSessionPage,
});

const SKILL = ["beginner", "intermediate", "advanced", "pro"] as const;
const VIS = ["public", "private", "club"] as const;

function NewSessionPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [completion, setCompletion] = useState<{ id: string; title: string } | null>(null);
  const [form, setForm] = useState<any>({
    title: "",
    description: "",
    sport_id: null,
    start_at: "",
    end_at: "",
    venue_name: "",
    venue_address: "",
    lat: null,
    lng: null,
    capacity: 12,
    fee_cents: 0,
    visibility: "public",
    min_skill: null,
    recurrence_rule: null,
  });
  const update = (p: Partial<typeof form>) => setForm((f: any) => ({ ...f, ...p }));

  const { data: sports } = useQuery({
    queryKey: ["sports"],
    queryFn: async () => {
      const { data } = await supabase.from("sports").select("id,name").in("name", ALLOWED_SPORTS as unknown as string[]).order("name");
      return data ?? [];
    },
  });

  const create = useServerFn(createSession);

  async function submit() {
    if (!form.title || !form.start_at) {
      toast.error("Title and start time are required");
      return;
    }
    setSubmitting(true);
    try {
      const row: any = await create({
        data: {
          ...form,
          start_at: new Date(form.start_at).toISOString(),
          end_at: form.end_at ? new Date(form.end_at).toISOString() : null,
          fee_cents: Number(form.fee_cents) || 0,
          capacity: Number(form.capacity) || 10,
        },
      });
      toast.success("Session created");
      setCompletion({ id: row.id, title: form.title });
    } catch (e: any) {
      toast.error(e.message ?? "Failed to create");
    } finally {
      setSubmitting(false);
    }
  }

  const steps = ["Basics", "Venue", "Capacity", "Review"];
  const next = () => setStep((s) => Math.min(steps.length - 1, s + 1));
  const back = () => setStep((s) => Math.max(0, s - 1));

  return (
    <div className="min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+7.5rem)]">
      <CompletionScene
        open={!!completion}
        tone="emerald"
        eyebrow="Session live"
        title={completion ? `${completion.title} is on.` : ""}
        subtitle="Your matchday is locked in. Rally your squad and step on."
        icon={Flame}
        autoCloseMs={1700}
        onDone={() => completion && navigate({ to: "/sessions/$sessionId", params: { sessionId: completion.id } })}
      />
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/80 px-5 py-3 backdrop-blur">
        <Link to="/sessions" className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
            Step {step + 1} / {steps.length}
          </p>
          <h1 className="font-display text-lg font-bold text-pearl">{steps[step]}</h1>
        </div>
      </header>

      <div className="mx-2 mt-3 flex gap-1">
        {steps.map((_, i) => (
          <div
            key={i}
            className={
              "h-1 flex-1 rounded-full transition " +
              (i <= step ? "bg-gradient-emerald" : "bg-muted")
            }
          />
        ))}
      </div>

      <div className="px-5 pt-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            {step === 0 && (
              <>
                <Field label="Title">
                  <input
                    value={form.title}
                    onChange={(e) => update({ title: e.target.value })}
                    placeholder="Sunday Futsal — Brotherhood League"
                    className="input"
                  />
                </Field>
                <Field label="Sport">
                  <div className="flex flex-wrap gap-2">
                    {sports?.map((s: any) => (
                      <button
                        type="button"
                        key={s.id}
                        onClick={() => update({ sport_id: s.id })}
                        className={
                          "rounded-full border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] transition " +
                          (form.sport_id === s.id
                            ? "border-emerald-core bg-emerald-core/15 text-emerald-glow"
                            : "border-border bg-card text-mist")
                        }
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label="Description (optional)">
                  <textarea
                    rows={3}
                    value={form.description}
                    onChange={(e) => update({ description: e.target.value })}
                    className="input"
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Start">
                    <input
                      type="datetime-local"
                      value={form.start_at}
                      onChange={(e) => update({ start_at: e.target.value })}
                      className="input"
                    />
                  </Field>
                  <Field label="End">
                    <input
                      type="datetime-local"
                      value={form.end_at}
                      onChange={(e) => update({ end_at: e.target.value })}
                      className="input"
                    />
                  </Field>
                </div>
              </>
            )}

            {step === 1 && (
              <>
                <Field label="Venue name">
                  <input
                    value={form.venue_name}
                    onChange={(e) => update({ venue_name: e.target.value })}
                    placeholder="Padang Astaka"
                    className="input"
                  />
                </Field>
                <VenueMapPicker
                  value={{ lat: form.lat, lng: form.lng, address: form.venue_address }}
                  onChange={(v) =>
                    update({ lat: v.lat, lng: v.lng, venue_address: v.address ?? form.venue_address })
                  }
                />
                <Field label="Address">
                  <input
                    value={form.venue_address}
                    onChange={(e) => update({ venue_address: e.target.value })}
                    className="input"
                  />
                </Field>
              </>
            )}

            {step === 2 && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Capacity">
                    <input
                      type="number"
                      min={2}
                      max={200}
                      value={form.capacity}
                      onChange={(e) => update({ capacity: e.target.value })}
                      className="input"
                    />
                  </Field>
                  <Field label="Fee (MYR)">
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={form.fee_cents / 100}
                      onChange={(e) =>
                        update({ fee_cents: Math.round(parseFloat(e.target.value || "0") * 100) })
                      }
                      className="input"
                    />
                  </Field>
                </div>
                <Field label="Visibility">
                  <div className="flex gap-2">
                    {VIS.map((v) => (
                      <button
                        type="button"
                        key={v}
                        onClick={() => update({ visibility: v })}
                        className={
                          "flex-1 rounded-full border px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] " +
                          (form.visibility === v
                            ? "border-emerald-core bg-emerald-core/15 text-emerald-glow"
                            : "border-border bg-card text-mist")
                        }
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label="Minimum skill (optional)">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => update({ min_skill: null })}
                      className={
                        "rounded-full border px-3 py-1.5 text-[11px] font-semibold uppercase " +
                        (!form.min_skill
                          ? "border-emerald-core bg-emerald-core/15 text-emerald-glow"
                          : "border-border bg-card text-mist")
                      }
                    >
                      Any
                    </button>
                    {SKILL.map((s) => (
                      <button
                        type="button"
                        key={s}
                        onClick={() => update({ min_skill: s })}
                        className={
                          "rounded-full border px-3 py-1.5 text-[11px] font-semibold uppercase " +
                          (form.min_skill === s
                            ? "border-emerald-core bg-emerald-core/15 text-emerald-glow"
                            : "border-border bg-card text-mist")
                        }
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label="Recurrence (optional)">
                  <div className="flex flex-wrap gap-2">
                    {[
                      { v: null, l: "One-off" },
                      { v: "FREQ=DAILY", l: "Daily" },
                      { v: "FREQ=WEEKLY", l: "Weekly" },
                      { v: "FREQ=WEEKLY;INTERVAL=2", l: "Biweekly" },
                    ].map((o) => (
                      <button
                        type="button"
                        key={o.l}
                        onClick={() => update({ recurrence_rule: o.v })}
                        className={
                          "rounded-full border px-3 py-1.5 text-[11px] font-semibold uppercase " +
                          (form.recurrence_rule === o.v
                            ? "border-emerald-core bg-emerald-core/15 text-emerald-glow"
                            : "border-border bg-card text-mist")
                        }
                      >
                        {o.l}
                      </button>
                    ))}
                  </div>
                </Field>
              </>
            )}

            {step === 3 && (
              <div className="space-y-3 rounded-3xl border border-border bg-card p-5">
                <ReviewRow k="Title" v={form.title || "—"} />
                <ReviewRow
                  k="When"
                  v={
                    form.start_at
                      ? new Date(form.start_at).toLocaleString()
                      : "—"
                  }
                />
                <ReviewRow k="Venue" v={form.venue_name || form.venue_address || "—"} />
                <ReviewRow
                  k="Capacity / Fee"
                  v={`${form.capacity} · ${
                    form.fee_cents > 0 ? `MYR ${(form.fee_cents / 100).toFixed(2)}` : "Free"
                  }`}
                />
                <ReviewRow k="Visibility" v={form.visibility} />
                <ReviewRow k="Skill" v={form.min_skill ?? "Any"} />
                <ReviewRow k="Recurrence" v={form.recurrence_rule ?? "One-off"} />
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="fixed inset-x-0 bottom-[var(--bottom-nav-h)] z-30 flex gap-2 border-t border-border bg-background/90 p-4 backdrop-blur">
        {step > 0 && (
          <button
            onClick={back}
            className="flex-1 rounded-full border border-border bg-card py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-mist"
          >
            <ArrowLeft className="mr-1 inline h-3 w-3" /> Back
          </button>
        )}
        {step < 3 ? (
          <button
            onClick={next}
            className="flex-1 rounded-full bg-gradient-emerald py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft"
          >
            Next <ArrowRight className="ml-1 inline h-3 w-3" />
          </button>
        ) : (
          <button
            disabled={submitting}
            onClick={submit}
            className="flex-1 rounded-full bg-gradient-emerald py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft disabled:opacity-60"
          >
            {submitting ? <Loader2 className="inline h-4 w-4 animate-spin" /> : "Create session"}
          </button>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.2em] text-mist">
        {label}
      </span>
      {children}
    </label>
  );
}

function ReviewRow({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-mist">{k}</span>
      <span className="text-right text-sm text-pearl">{v}</span>
    </div>
  );
}
