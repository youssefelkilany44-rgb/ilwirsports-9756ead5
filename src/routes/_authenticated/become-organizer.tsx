/**
 * /become-organizer — apply to run leagues + tournaments on ILWIR.
 *
 * Auth-required (lives under _authenticated/). Shows:
 *   - eligibility checklist (account age, sessions joined, profile fields)
 *   - 2-step application form (identity → credentials)
 *   - status card if an application is already open
 *   - success screen with deep-link to the auto-opened support thread
 */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Award, BadgeCheck, Check, Loader2, MessageCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { submitOrganizerApplication, withdrawOrganizerApplication } from "@/lib/organizer.functions";
import { VerifiedTick } from "@/components/identity/VerifiedTick";

export const Route = createFileRoute("/_authenticated/become-organizer")({
  head: () => ({
    meta: [
      { title: "Become an ILWIR Organizer" },
      {
        name: "description",
        content:
          "Run leagues and tournaments on ILWIR. Keep 90–95% of entry fees and get a verified blue tick.",
      },
    ],
  }),
  component: BecomeOrganizerPage,
});

type Eligibility = {
  accountAgeDays: number;
  ageOk: boolean;
  sessionsJoined: number;
  sessionsOk: boolean;
  hasCity: boolean;
  hasSport: boolean;
  isAlreadyOrganizer: boolean;
  existingApp: { id: string; status: string; support_thread_id: string | null } | null;
  userId: string;
};

async function loadEligibility(): Promise<Eligibility | null> {
  const { data: u } = await supabase.auth.getUser();
  const userId = u.user?.id;
  if (!userId) return null;

  const [profileRes, sessionsRes, sportsRes, appRes] = await Promise.all([
    supabase.from("profiles").select("created_at, can_organize, city").eq("id", userId).maybeSingle(),
    supabase
      .from("session_participants")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("status", "joined"),
    supabase.from("user_sports").select("sport_id", { count: "exact", head: true }).eq("user_id", userId),
    supabase
      .from("organizer_applications")
      .select("id,status,support_thread_id")
      .eq("user_id", userId)
      .in("status", ["pending", "needs_info"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const profile = (profileRes.data ?? null) as any;
  const created = profile?.created_at ? new Date(profile.created_at) : new Date();
  const ageDays = Math.floor((Date.now() - created.getTime()) / (1000 * 60 * 60 * 24));
  const joined = sessionsRes.count ?? 0;

  return {
    accountAgeDays: ageDays,
    ageOk: ageDays >= 14,
    sessionsJoined: joined,
    sessionsOk: joined >= 5,
    hasCity: !!profile?.city,
    hasSport: (sportsRes.count ?? 0) > 0,
    isAlreadyOrganizer: !!profile?.can_organize,
    existingApp: (appRes.data as any) ?? null,
    userId,
  };
}

function BecomeOrganizerPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: el, isLoading } = useQuery({
    queryKey: ["organizer-eligibility"],
    queryFn: loadEligibility,
    staleTime: 30_000,
  });

  const submit = useServerFn(submitOrganizerApplication);
  const withdraw = useServerFn(withdrawOrganizerApplication);

  const [step, setStep] = useState<1 | 2>(1);
  const [form, setForm] = useState({
    sport: "",
    city: "",
    igHandle: "",
    whatsapp: "",
    venuesText: "",
    pitchText: "",
  });
  const [done, setDone] = useState<{ applicationId: string; threadId: string | null } | null>(null);

  const submitMut = useMutation({
    mutationFn: () =>
      submit({
        data: {
          sport: form.sport,
          city: form.city,
          igHandle: form.igHandle || null,
          whatsapp: form.whatsapp,
          venuesText: form.venuesText,
          pitchText: form.pitchText,
        },
      }),
    onSuccess: (r: any) => {
      setDone({ applicationId: r.applicationId, threadId: r.threadId ?? null });
      qc.invalidateQueries({ queryKey: ["organizer-eligibility"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to submit"),
  });

  const withdrawMut = useMutation({
    mutationFn: (applicationId: string) => withdraw({ data: { applicationId } }),
    onSuccess: () => {
      toast.success("Application withdrawn");
      qc.invalidateQueries({ queryKey: ["organizer-eligibility"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  if (isLoading || !el) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-glow" />
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-background pb-24">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md">
        <button
          onClick={() => navigate({ to: "/" })}
          aria-label="Back"
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card/60 text-pearl"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">Organizer</p>
          <h1 className="font-display text-xl font-bold text-pearl">Become an Organizer</h1>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-5 px-4 pt-5">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-3xl border border-gold/30 bg-gradient-to-b from-gold/10 to-transparent p-6">
          <Award className="h-7 w-7 text-gold" />
          <h2 className="mt-3 font-display text-2xl font-bold text-pearl">
            Run leagues + tournaments on ILWIR
          </h2>
          <p className="mt-2 text-sm text-mist">
            Keep <strong className="text-pearl">90–95% of entry fees</strong>. Get a
            <span className="ml-1 inline-flex items-center gap-1">
              verified <VerifiedTick size="sm" /> blue tick
            </span>{" "}
            visible across the app, plus your own organizer support channel with our team.
          </p>
        </section>

        {/* Already organizer */}
        {el.isAlreadyOrganizer ? (
          <section className="rounded-2xl border border-emerald-core/40 bg-emerald-core/10 p-5 text-pearl">
            <BadgeCheck className="h-6 w-6 text-emerald-glow" />
            <p className="mt-2 font-semibold">You're already an ILWIR Organizer.</p>
            <p className="mt-1 text-sm text-mist">
              League and tournament creation tools land in Batch 2. Hold tight.
            </p>
          </section>
        ) : done ? (
          <SuccessScreen threadId={done.threadId} />
        ) : el.existingApp ? (
          <StatusCard
            status={el.existingApp.status}
            threadId={el.existingApp.support_thread_id}
            onWithdraw={() => withdrawMut.mutate(el.existingApp!.id)}
            withdrawing={withdrawMut.isPending}
          />
        ) : (
          <>
            <Checklist el={el} />
            <FormStepper
              step={step}
              setStep={setStep}
              form={form}
              setForm={setForm}
              onSubmit={() => submitMut.mutate()}
              submitting={submitMut.isPending}
              disabled={!el.ageOk || !el.sessionsOk}
            />
          </>
        )}
      </main>
    </div>
  );
}

function Row({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2 text-sm">
      <span
        className={`grid h-5 w-5 place-items-center rounded-full border ${
          ok ? "border-emerald-glow/60 bg-emerald-glow/10 text-emerald-glow" : "border-mist/40 text-mist"
        }`}
      >
        {ok ? <Check className="h-3 w-3" /> : null}
      </span>
      <span className={ok ? "text-pearl" : "text-mist"}>{label}</span>
    </li>
  );
}

function Checklist({ el }: { el: Eligibility }) {
  return (
    <section className="rounded-2xl border border-border/60 bg-card/40 p-5">
      <h3 className="text-sm font-semibold uppercase tracking-wider text-mist">Eligibility</h3>
      <ul className="mt-3 space-y-2">
        <Row ok={el.ageOk} label={`Account at least 14 days old (currently ${el.accountAgeDays}d)`} />
        <Row ok={el.sessionsOk} label={`Joined at least 5 sessions (currently ${el.sessionsJoined})`} />
        <Row ok={el.hasCity} label="City set on your profile (recommended)" />
        <Row ok={el.hasSport} label="At least one sport added to your profile (recommended)" />
      </ul>
      {(!el.ageOk || !el.sessionsOk) && (
        <p className="mt-3 text-[12px] text-mist">
          Hard requirements must be met before you can submit. Recommended items help us approve faster.
        </p>
      )}
    </section>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  textarea,
  required,
  min,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  textarea?: boolean;
  required?: boolean;
  min?: number;
}) {
  return (
    <label className="block">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-mist">
        {label}
        {required ? " *" : ""}
      </span>
      {textarea ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          rows={4}
          minLength={min}
          className="mt-1 w-full rounded-xl border border-border bg-card/40 p-3 text-sm text-pearl placeholder:text-mist/60"
        />
      ) : (
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          minLength={min}
          className="mt-1 w-full rounded-xl border border-border bg-card/40 px-3 py-2 text-sm text-pearl placeholder:text-mist/60"
        />
      )}
    </label>
  );
}

function FormStepper({
  step,
  setStep,
  form,
  setForm,
  onSubmit,
  submitting,
  disabled,
}: {
  step: 1 | 2;
  setStep: (s: 1 | 2) => void;
  form: any;
  setForm: (f: any) => void;
  onSubmit: () => void;
  submitting: boolean;
  disabled: boolean;
}) {

  const step1Ok = form.sport.trim() && form.city.trim() && form.whatsapp.trim().length >= 5;
  const step2Ok = form.venuesText.trim().length >= 5 && form.pitchText.trim().length >= 20;

  return (
    <section className="rounded-2xl border border-border/60 bg-card/40 p-5">
      <div className="mb-4 flex items-center gap-2 text-[11px] uppercase tracking-wider">
        <span className={step === 1 ? "text-pearl" : "text-mist"}>1. Identity</span>
        <span className="text-mist">→</span>
        <span className={step === 2 ? "text-pearl" : "text-mist"}>2. Credentials</span>
      </div>

      {step === 1 ? (
        <div className="space-y-3">
          <Field
            label="Primary sport"
            value={form.sport}
            onChange={(v: string) => setForm({ ...form, sport: v })}
            placeholder="Padel, Football, Futsal…"
            required
          />
          <Field
            label="City"
            value={form.city}
            onChange={(v: string) => setForm({ ...form, city: v })}
            placeholder="Kuala Lumpur"
            required
          />
          <Field
            label="Instagram handle (optional)"
            value={form.igHandle}
            onChange={(v: string) => setForm({ ...form, igHandle: v })}
            placeholder="@yourhandle"
          />
          <Field
            label="WhatsApp number"
            value={form.whatsapp}
            onChange={(v: string) => setForm({ ...form, whatsapp: v })}
            placeholder="+60 12 345 6789"
            required
          />
          <button
            onClick={() => setStep(2)}
            disabled={!step1Ok || disabled}
            className="mt-2 w-full rounded-xl bg-gold px-4 py-3 text-sm font-semibold text-onyx disabled:opacity-40"
          >
            Continue
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <Field
            label="Venues you'll organize at"
            value={form.venuesText}
            onChange={(v: string) => setForm({ ...form, venuesText: v })}
            placeholder="Padel Star KLCC, Padel Society USJ…"
            textarea
            required
            min={5}
          />
          <Field
            label="Why ILWIR — tell us about your community"
            value={form.pitchText}
            onChange={(v: string) => setForm({ ...form, pitchText: v })}
            placeholder="How many active players, your hosting experience, what leagues you want to run…"
            textarea
            required
            min={20}
          />
          <div className="flex gap-2">
            <button
              onClick={() => setStep(1)}
              className="rounded-xl border border-border px-4 py-3 text-sm text-mist"
            >
              Back
            </button>
            <button
              onClick={onSubmit}
              disabled={!step2Ok || submitting || disabled}
              className="flex-1 rounded-xl bg-gold px-4 py-3 text-sm font-semibold text-onyx disabled:opacity-40"
            >
              {submitting ? "Submitting…" : "Submit application"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function StatusCard({
  status,
  threadId,
  onWithdraw,
  withdrawing,
}: {
  status: string;
  threadId: string | null;
  onWithdraw: () => void;
  withdrawing: boolean;
}) {
  const isNeedsInfo = status === "needs_info";
  return (
    <section className="rounded-2xl border border-gold/30 bg-gold/5 p-5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
        {isNeedsInfo ? "Needs more info" : "Pending review"}
      </p>
      <h3 className="mt-1 font-display text-xl font-bold text-pearl">
        {isNeedsInfo ? "We replied in your thread" : "Application received"}
      </h3>
      <p className="mt-2 text-sm text-mist">
        {isNeedsInfo
          ? "Open the thread to see what our team needs and reply there."
          : "Typical decision in 7 days. We'll continue any clarifying questions in your support thread."}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {threadId && (
          <Link
            to="/_tabs/chats"
            className="inline-flex items-center gap-2 rounded-xl bg-gold px-4 py-2.5 text-sm font-semibold text-onyx"
          >
            <MessageCircle className="h-4 w-4" /> Open thread
          </Link>
        )}
        <button
          onClick={onWithdraw}
          disabled={withdrawing}
          className="rounded-xl border border-border px-4 py-2.5 text-sm text-mist hover:text-pearl disabled:opacity-50"
        >
          {withdrawing ? "Withdrawing…" : "Withdraw"}
        </button>
      </div>
    </section>
  );
}

function SuccessScreen({ threadId }: { threadId: string | null }) {
  return (
    <section className="rounded-2xl border border-emerald-core/40 bg-emerald-core/10 p-6 text-center">
      <BadgeCheck className="mx-auto h-10 w-10 text-emerald-glow" />
      <h3 className="mt-3 font-display text-xl font-bold text-pearl">Application received</h3>
      <p className="mt-2 text-sm text-mist">
        We've opened a chat thread with our team to help you set up. Reply there with any
        questions — most decisions land within 7 days.
      </p>
      {threadId && (
        <Link
          to="/_tabs/chats"
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-gold px-4 py-2.5 text-sm font-semibold text-onyx"
        >
          <MessageCircle className="h-4 w-4" /> Open thread
        </Link>
      )}
    </section>
  );
}
