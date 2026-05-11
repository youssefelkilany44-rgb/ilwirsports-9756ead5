import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowRight, Check, Loader2,
  Trophy, Goal, CircleDot, Target, Dribbble, Hand,
  Footprints, Bike, Volleyball, Dumbbell, Mountain,
  Waves, Swords, Crosshair, Flag, Snowflake, Anchor,
  Gamepad2, Heart, TrendingUp, Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { track, trackOnce, type AnalyticsEvent } from "@/lib/analytics";

export const Route = createFileRoute("/onboarding")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Welcome — ILWIR" }] }),
  component: OnboardingPage,
});

type SportMeta = { name: string; icon: LucideIcon; desc: string };
const sportsList: SportMeta[] = [
  { name: "Football",      icon: Trophy,     desc: "11-a-side. The beautiful game." },
  { name: "Futsal",        icon: Goal,       desc: "Fast 5-a-side indoor." },
  { name: "Badminton",     icon: CircleDot,  desc: "Smashes & rallies." },
  { name: "Pickleball",    icon: Target,     desc: "Paddle court craze." },
  { name: "Basketball",    icon: Dribbble,   desc: "Hoops & fastbreaks." },
  { name: "Netball",       icon: Hand,       desc: "Pass, pivot, shoot." },
  { name: "Running",       icon: Footprints, desc: "Roads, parks, dawns." },
  { name: "Cycling",       icon: Bike,       desc: "Long rides & sprints." },
  { name: "Volleyball",    icon: Volleyball, desc: "Sets, spikes, blocks." },
  { name: "Gym/Fitness",   icon: Dumbbell,   desc: "Lift, train, recover." },
  { name: "Hiking",        icon: Mountain,   desc: "Trails & summits." },
  { name: "Tennis",        icon: CircleDot,  desc: "Serves & baseline duels." },
  { name: "Table Tennis",  icon: Target,     desc: "Quick paddles, quicker points." },
  { name: "Swimming",      icon: Waves,      desc: "Laps, strokes, stamina." },
  { name: "Padel",         icon: CircleDot,  desc: "Glass-walled doubles." },
  { name: "Squash",        icon: CircleDot,  desc: "Four walls, fast feet." },
  { name: "Cricket",       icon: Target,     desc: "Bat, ball, boundary." },
  { name: "Rugby",         icon: Goal,       desc: "Brotherhood through contact." },
  { name: "Boxing",        icon: Swords,     desc: "Sweet science, hard rounds." },
  { name: "MMA",           icon: Swords,     desc: "Stand-up to the ground." },
  { name: "Archery",       icon: Crosshair,  desc: "Bow, breath, bullseye." },
  { name: "Equestrian",    icon: Trophy,     desc: "Horse & rider as one." },
  { name: "Golf",          icon: Flag,       desc: "Fairways & focus." },
  { name: "Bowling",       icon: Target,     desc: "Strikes & spares." },
  { name: "Skating",       icon: Snowflake,  desc: "Glide, edge, flow." },
  { name: "Martial Arts",  icon: Swords,     desc: "Discipline of the body." },
  { name: "Yoga",          icon: Heart,      desc: "Breath, balance, calm." },
  { name: "Climbing",      icon: TrendingUp, desc: "Hold, reach, send." },
  { name: "Surfing",       icon: Anchor,     desc: "Read the wave, ride it." },
  { name: "Skateboarding", icon: Zap,        desc: "Tricks, lines, flow." },
  { name: "Esports",       icon: Gamepad2,   desc: "Compete at the keyboard." },
];
const skills = ["beginner", "intermediate", "advanced", "pro"] as const;
const positions = ["GK", "DF", "MF", "FW", "Any"];
const sizes = ["XS", "S", "M", "L", "XL", "XXL"];

const code = [
  { l: "Iman", d: "Faith & discipline." },
  { l: "Leadership", d: "Lead by example." },
  { l: "Workrate", d: "Consistency over flash." },
  { l: "Ikhlas", d: "Pure intentions." },
  { l: "Respect", d: "Respect everyone." },
];

function OnboardingPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<{
    sports: string[];
    skill: typeof skills[number] | "";
    position: string;
    size: string;
  }>({ sports: [], skill: "", position: "", size: "" });

  // Per-sport dedupe so rapid double-taps don't double-fire the same event.
  const sportEventGuard = useRef<Map<string, number>>(new Map());
  const toggleSport = (v: string) =>
    setPicked((p) => {
      const isOn = p.sports.includes(v);
      const evt = isOn ? "onboarding_sport_deselected" : "onboarding_sport_selected";
      const key = `${evt}:${v}`;
      const now = Date.now();
      const last = sportEventGuard.current.get(key) ?? 0;
      if (now - last > 300) {
        sportEventGuard.current.set(key, now);
        track(evt, {
          sport: v,
          total_selected: isOn ? p.sports.length - 1 : p.sports.length + 1,
        });
      }
      return {
        ...p,
        sports: isOn ? p.sports.filter((x) => x !== v) : [...p.sports, v],
      };
    });

  const total = 5;
  const progress = ((step + 1) / total) * 100;

  // Dedupe step views and sports_shown across re-renders/back-forward navs.
  const seenSteps = useRef<Set<number>>(new Set());
  const shownSports = useRef(false);
  useEffect(() => {
    if (!seenSteps.current.has(step)) {
      seenSteps.current.add(step);
      track("onboarding_step_viewed", { step });
    }
    if (step === 1 && !shownSports.current) {
      shownSports.current = true;
      track("onboarding_sports_shown", { sports: sportsList.map((s) => s.name) });
    }
  }, [step]);

  // Idempotency for completion: ref guards same-tab double-taps, the
  // `onboarded` profile flag guards reloads / different devices, and
  // `trackOnce` provides a localStorage backstop keyed by user id.
  const completing = useRef(false);
  const finish = async () => {
    if (completing.current) return;
    if (picked.sports.length === 0 || !picked.skill || !picked.size) {
      toast.error("Complete every step first.");
      return;
    }
    completing.current = true;
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    const userId = u.user?.id;
    if (!userId) {
      completing.current = false;
      setBusy(false);
      navigate({ to: "/login" });
      return;
    }

    // If the user is somehow already onboarded, skip the work and the event.
    const { data: existing } = await supabase
      .from("profiles")
      .select("onboarded")
      .eq("id", userId)
      .maybeSingle();
    if (existing?.onboarded) {
      setBusy(false);
      navigate({ to: "/" });
      return;
    }

    const { error: pErr } = await supabase
      .from("profiles")
      .update({ jersey_size: picked.size, onboarded: true })
      .eq("id", userId);
    if (pErr) {
      completing.current = false;
      setBusy(false);
      return toast.error(pErr.message);
    }
    const { data: sports } = await supabase
      .from("sports")
      .select("id,name,slug")
      .in("name", picked.sports);
    if (sports?.length) {
      const rows = sports.map((s) => ({
        user_id: userId,
        sport_id: s.id,
        skill_level: picked.skill || "beginner",
        positions: picked.position ? [picked.position] : [],
      }));
      await supabase.from("user_sports").upsert(rows, { onConflict: "user_id,sport_id" });
    }
    setBusy(false);
    trackOnce(`onboarding_completed:${userId}`, "onboarding_completed", {
      sports: picked.sports,
      sport_count: picked.sports.length,
      skill: picked.skill,
      position: picked.position || null,
      jersey_size: picked.size,
    });
    toast.success("Bismillah — welcome to ILWIR.");
    navigate({ to: "/" });
  };

  return (
    <div className="relative flex min-h-dvh flex-col bg-background">
      <AnalyticsDebugOverlay />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[40vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.35), transparent 70%)",
        }}
      />

      <header className="relative z-10 flex items-center gap-4 px-5 pt-5">
        <div className="grid h-9 w-9 place-items-center rounded-lg bg-gradient-emerald shadow-emerald-soft">
          <span className="font-display text-sm font-bold text-primary-foreground">I</span>
        </div>
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-gradient-emerald transition-all" style={{ width: `${progress}%` }} />
        </div>
        <span className="text-[10px] uppercase tracking-[0.3em] text-mist">{step + 1}/{total}</span>
      </header>

      <main className="relative z-10 flex flex-1 flex-col px-5 py-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1"
          >
            {step === 0 && (
              <>
                <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">Welcome</p>
                <h1 className="mt-2 font-display text-[32px] font-bold leading-[1.05] text-pearl">
                  No Ego.<br />Just <span className="text-gradient-emerald">ILWIR</span>.
                </h1>
                <p className="mt-3 text-sm leading-relaxed text-mist">
                  The first premium Islamic sports super-app. Sessions, clubs, tournaments, deen — one ecosystem for the Muslim athlete.
                </p>
                <div className="mt-8 space-y-3">
                  {code.map((c) => (
                    <div key={c.l} className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4">
                      <span className="mt-0.5 grid h-7 w-7 place-items-center rounded-full bg-gradient-emerald text-[11px] font-bold text-primary-foreground">
                        {c.l[0]}
                      </span>
                      <div>
                        <p className="font-display text-sm font-bold text-pearl">{c.l}</p>
                        <p className="text-[12px] text-mist">{c.d}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {step === 1 && (
              <Step title="Pick your sports" sub="Select all that you play.">
                <div className="grid grid-cols-2 gap-2">
                  {sportsList.map((s) => {
                    const on = picked.sports.includes(s.name);
                    const Icon = s.icon;
                    return (
                      <button
                        key={s.name}
                        onClick={() => toggleSport(s.name)}
                        className={cn(
                          "flex items-start gap-3 rounded-2xl border px-3.5 py-3 text-left transition",
                          on
                            ? "border-emerald-core bg-emerald-core/15"
                            : "border-border bg-card",
                        )}
                      >
                        <span
                          className={cn(
                            "mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl",
                            on ? "bg-emerald-core/25 text-emerald-glow" : "bg-muted text-mist",
                          )}
                        >
                          <Icon className="h-4.5 w-4.5" strokeWidth={2.2} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className={cn("text-sm font-semibold", on ? "text-emerald-glow" : "text-pearl")}>
                              {s.name}
                            </span>
                            {on && <Check className="h-4 w-4 text-emerald-glow" />}
                          </span>
                          <span className="mt-0.5 block text-[11px] leading-snug text-mist">
                            {s.desc}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </Step>
            )}

            {step === 2 && (
              <Step title="Skill level" sub="Be honest. Workrate beats hype.">
                <div className="space-y-2">
                  {skills.map((s) => {
                    const on = picked.skill === s;
                    return (
                      <button
                        key={s}
                        onClick={() => setPicked({ ...picked, skill: s })}
                        className={cn(
                          "w-full rounded-2xl border px-4 py-4 text-left text-sm font-semibold capitalize transition",
                          on ? "border-emerald-core bg-emerald-core/15 text-emerald-glow" : "border-border bg-card text-pearl",
                        )}
                      >
                        {s}
                      </button>
                    );
                  })}
                </div>
              </Step>
            )}

            {step === 3 && (
              <Step title="Preferred position" sub="Where do you play best?">
                <div className="grid grid-cols-3 gap-2">
                  {positions.map((p) => {
                    const on = picked.position === p;
                    return (
                      <button
                        key={p}
                        onClick={() => setPicked({ ...picked, position: p })}
                        className={cn(
                          "rounded-2xl border py-5 font-display text-lg font-bold transition",
                          on ? "border-emerald-core bg-emerald-core/15 text-emerald-glow" : "border-border bg-card text-pearl",
                        )}
                      >
                        {p}
                      </button>
                    );
                  })}
                </div>
              </Step>
            )}

            {step === 4 && (
              <Step title="Jersey size" sub="So your club drop fits right.">
                <div className="grid grid-cols-3 gap-2">
                  {sizes.map((s) => {
                    const on = picked.size === s;
                    return (
                      <button
                        key={s}
                        onClick={() => setPicked({ ...picked, size: s })}
                        className={cn(
                          "rounded-2xl border py-5 font-display text-lg font-bold transition",
                          on ? "border-gold bg-gold/15 text-gold" : "border-border bg-card text-pearl",
                        )}
                      >
                        {s}
                      </button>
                    );
                  })}
                </div>
              </Step>
            )}
          </motion.div>
        </AnimatePresence>

        <div className="mt-6 flex items-center gap-2">
          {step > 0 && (
            <button
              onClick={() => setStep((s) => s - 1)}
              className="rounded-full border border-border bg-card px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.18em] text-mist"
            >
              Back
            </button>
          )}
          {step < total - 1 ? (
            <button
              onClick={() => setStep((s) => s + 1)}
              className="flex flex-1 items-center justify-center gap-2 rounded-full bg-gradient-emerald px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-primary-foreground shadow-emerald-soft"
            >
              Continue <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              onClick={finish}
              disabled={busy}
              className="flex flex-1 items-center justify-center gap-2 rounded-full bg-gradient-gold px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-onyx shadow-gold-soft disabled:opacity-60"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Bismillah · enter ILWIR
            </button>
          )}
        </div>
      </main>
    </div>
  );
}

function Step({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <>
      <h1 className="font-display text-[28px] font-bold leading-tight text-pearl">{title}</h1>
      <p className="mt-2 text-sm text-mist">{sub}</p>
      <div className="mt-6">{children}</div>
    </>
  );
}

/**
 * Debug overlay — surfaces the last tracked analytics event + payload.
 * Activates when the URL has `?debug=1` or localStorage `ilwir.debug=1`.
 */
function AnalyticsDebugOverlay() {
  const [enabled, setEnabled] = useState(false);
  const [last, setLast] = useState<AnalyticsEvent | null>(null);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const on =
      params.get("debug") === "1" ||
      (() => {
        try { return localStorage.getItem("ilwir.debug") === "1"; } catch { return false; }
      })();
    setEnabled(on);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<AnalyticsEvent>).detail;
      if (detail) setLast(detail);
    };
    window.addEventListener("ilwir:analytics", handler);
    return () => window.removeEventListener("ilwir:analytics", handler);
  }, [enabled]);

  const toggle = () => {
    const next = !enabled;
    try {
      if (next) localStorage.setItem("ilwir.debug", "1");
      else localStorage.removeItem("ilwir.debug");
    } catch {
      // ignore
    }
    setEnabled(next);
    if (!next) setLast(null);
  };

  return (
    <div className="fixed bottom-3 left-3 right-3 z-50 max-w-md mx-auto">
      {!enabled ? (
        <div className="flex justify-end">
          <button
            onClick={toggle}
            className="rounded-full border border-emerald-core/30 bg-onyx/70 backdrop-blur-md px-3 py-1.5 text-[10px] font-mono uppercase tracking-[0.2em] text-mist hover:text-emerald-glow"
          >
            ▸ debug
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-core/40 bg-onyx/90 backdrop-blur-md p-3 text-[11px] font-mono text-pearl shadow-emerald-soft">
          <div className="flex w-full items-center justify-between gap-2">
            <button
              onClick={() => setOpen((o) => !o)}
              className="flex items-center gap-2"
            >
              <span className="text-emerald-glow uppercase tracking-[0.2em] text-[10px]">
                ▸ Analytics Debug
              </span>
              <span className="text-mist">{open ? "hide" : "show"}</span>
            </button>
            <button
              onClick={toggle}
              className="text-[10px] uppercase tracking-[0.18em] text-rose-300/80 hover:text-rose-200"
            >
              off
            </button>
          </div>
          {open && (
            <div className="mt-2 space-y-1">
              {last ? (
                <>
                  <div>
                    <span className="text-mist">event:</span>{" "}
                    <span className="text-emerald-glow">{last.name}</span>
                  </div>
                  <div className="text-mist">
                    ts: {new Date(last.ts).toLocaleTimeString()}
                  </div>
                  <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-background/60 p-2 text-[10px] leading-tight text-pearl">
{JSON.stringify(last.props ?? {}, null, 2)}
                  </pre>
                </>
              ) : (
                <div className="text-mist">Waiting for events…</div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
