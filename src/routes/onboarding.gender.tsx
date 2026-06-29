/**
 * Onboarding · Gender step (Step 5 of 6).
 *
 * Writes profiles.gender as 'male' or 'female'. Neutral framing — the reason
 * is shown beneath: "We use this to match you to men's and women's sessions."
 * Session matching reads profiles.gender against sessions.gender_restriction
 * (see src/lib/session-gender-match.ts).
 *
 * Editable later in settings → account/edit.
 */
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { Loader2, Users, ChevronRight, ShieldCheck, Check } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { isSafeInternalPath } from "@/lib/redirect-allowlist";
import { track } from "@/lib/analytics";
import { cn } from "@/lib/utils";

const searchSchema = z.object({ next: z.string().optional() }).partial();

export const Route = createFileRoute("/onboarding/gender")({
  ssr: false,
  validateSearch: (s) => searchSchema.parse(s),
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/login" });
    return { user: data.user };
  },
  head: () => ({
    meta: [
      { title: "Pick your category · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: GenderOnboardingPage,
});

type Choice = "male" | "female";

function GenderOnboardingPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const next = useMemo(() => {
    const n = search.next?.trim();
    return n && isSafeInternalPath(n) ? n : "/";
  }, [search.next]);

  const [choice, setChoice] = useState<Choice | null>(null);
  const [busy, setBusy] = useState(false);
  const [hydrating, setHydrating] = useState(true);

  // Pre-fill if a gender is already stored, so a re-entry skips ahead.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id;
      if (!uid) { setHydrating(false); return; }
      const { data: prof } = await supabase
        .from("profiles")
        .select("gender")
        .eq("id", uid)
        .maybeSingle();
      if (cancelled) return;
      const g = (prof as any)?.gender;
      if (g === "male" || g === "female") setChoice(g);
      setHydrating(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const goNext = () => navigate({ to: "/onboarding/phone", search: { next } as never });

  const save = async () => {
    if (!choice) return;
    setBusy(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id;
      if (!uid) throw new Error("Lost session — please sign in again.");
      const { error } = await supabase
        .from("profiles")
        .update({ gender: choice })
        .eq("id", uid);
      if (error) throw error;
      track("onboarding_gender_saved" as any, { gender: choice });
      toast.success(choice === "male" ? "Welcome, brother." : "Welcome, sister.");
      goNext();
    } catch (e: any) {
      toast.error(e?.message ?? "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (hydrating) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background text-pearl">
        <Loader2 className="h-6 w-6 animate-spin opacity-60" />
      </div>
    );
  }

  return (
    <div className="relative flex min-h-dvh flex-col bg-background text-pearl">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[40vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.35), transparent 70%)",
        }}
      />
      <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-5 py-10">
        {/* Progress */}
        <div className="flex items-center gap-1.5" aria-label="Onboarding progress">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <span
              key={n}
              className={cn(
                "h-1 flex-1 rounded-full",
                n <= 5 ? "bg-emerald-400/80" : "bg-white/10",
              )}
            />
          ))}
        </div>

        <header className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-300/70">
            Required · Step 5 of 6
          </p>
          <h1 className="font-display text-3xl font-black leading-tight">
            Men's or women's sessions?
          </h1>
          <p className="text-sm text-mist">
            We use this to match you to men's and women's sessions — so you only see games you can
            actually play.
          </p>
          <p className="flex items-start gap-2 rounded-xl border border-emerald-500/15 bg-emerald-500/5 p-3 text-xs text-emerald-100/80">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
            <span>
              Stored privately on your profile. Editable anytime in Settings → Edit profile.
            </span>
          </p>
        </header>

        <section className="grid grid-cols-2 gap-3">
          <GenderCard
            label="Male"
            sub="Brother"
            selected={choice === "male"}
            onClick={() => setChoice("male")}
          />
          <GenderCard
            label="Female"
            sub="Sister"
            selected={choice === "female"}
            onClick={() => setChoice("female")}
          />
        </section>

        <Button className="w-full" disabled={!choice || busy} onClick={save}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Continue
          <ChevronRight className="ml-1 h-4 w-4" />
        </Button>

        <p className="text-center text-[11px] text-mist/60">
          Iman · Leadership · Workrate · Ikhlās · Respect
        </p>
      </main>
    </div>
  );
}

function GenderCard({
  label,
  sub,
  selected,
  onClick,
}: {
  label: string;
  sub: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "group relative flex flex-col items-center gap-2 rounded-2xl border p-5 text-left transition",
        selected
          ? "border-emerald-400/60 bg-emerald-500/10 shadow-[0_0_0_1px_oklch(0.78_0.18_160_/_0.35)_inset]"
          : "border-white/10 bg-white/5 hover:border-white/20",
      )}
    >
      <Users
        className={cn("h-6 w-6", selected ? "text-emerald-300" : "text-mist")}
        aria-hidden
      />
      <span className="font-display text-lg font-bold">{label}</span>
      <span className="text-[11px] uppercase tracking-[0.2em] text-mist/80">{sub}</span>
      {selected && (
        <span className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-emerald-400/90 text-background">
          <Check className="h-3.5 w-3.5" />
        </span>
      )}
    </button>
  );
}
