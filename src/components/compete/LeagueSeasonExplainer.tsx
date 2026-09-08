/**
 * LeagueSeasonExplainer — a premium, animated "how a season works" walkthrough.
 *
 * Players told us leagues felt like a maze. This teaches the loop in three
 * beats — Join a division → Play rated weeks → Climb & get promoted — with a
 * living highlight that cycles the steps and a promotion celebration on the
 * final beat. Obsidian/emerald/gold, reduced-motion safe (no auto-cycle and no
 * transforms when the user prefers reduced motion).
 */
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Swords, Crown, ShieldHalf } from "lucide-react";

type Step = {
  icon: typeof Swords;
  eyebrow: string;
  title: string;
  body: string;
  accent: string; // text/border accent
  glow: string; // active glow shadow
};

const STEPS: Step[] = [
  {
    icon: ShieldHalf,
    eyebrow: "Step 1",
    title: "Join your division",
    body: "Pick a sport ladder — tennis, padel, pickleball. We place you by skill so every match is fair from day one.",
    accent: "text-emerald-glow border-emerald-core/50",
    glow: "shadow-[0_18px_50px_-20px_rgba(16,185,129,0.9)]",
  },
  {
    icon: Swords,
    eyebrow: "Step 2",
    title: "Play rated weeks",
    body: "Every QR-verified match moves your rating. Both players confirm the score — no QR, no points. Real results only.",
    accent: "text-pearl border-pearl/40",
    glow: "shadow-[0_18px_50px_-20px_rgba(255,255,255,0.35)]",
  },
  {
    icon: Crown,
    eyebrow: "Step 3",
    title: "Climb & get promoted",
    body: "Top your division to earn promotion, ILWIR Honours, and a champion takeover. Then you do it again, one tier higher.",
    accent: "text-gold border-gold/50",
    glow: "shadow-[0_20px_56px_-18px_rgba(212,175,55,1)]",
  },
];

const CYCLE_MS = 2600;

export function LeagueSeasonExplainer() {
  const reduce = useReducedMotion();
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (reduce || paused) return;
    const t = setInterval(() => setActive((i) => (i + 1) % STEPS.length), CYCLE_MS);
    return () => clearInterval(t);
  }, [reduce, paused]);

  return (
    <section
      className="mb-7 rounded-3xl border border-border/70 bg-gradient-to-b from-emerald-core/[0.06] to-transparent p-5"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      aria-label="How an ILWIR league season works"
    >
      <div className="mb-4 flex items-center justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-emerald-glow/70">
            How a season works
          </p>
          <h2 className="mt-1 font-display text-lg font-bold text-pearl">
            Join · Play · Climb
          </h2>
        </div>
        {/*
          Step dots. Measured on the deployed site at 375x812: these buttons
          were 6x6 CSS pixels — below the 24x24 minimum in WCAG 2.2 SC 2.5.8,
          and far below anything a thumb can hit. They were the only controls on
          /compete under that size.

          The dot stays 6px. The BUTTON is 24px tall with the padding doing the
          work, and -my-[9px] pulls the row back to its original height so the
          header layout is unchanged. A bigger hit area is not a bigger dot.
        */}
        <div className="-my-[9px] flex gap-1.5" role="tablist" aria-label="Season steps">
          {STEPS.map((_, i) => (
            <button
              key={i}
              role="tab"
              aria-selected={active === i}
              aria-label={`Step ${i + 1}`}
              onClick={() => setActive(i)}
              className="group flex h-6 items-center px-1 py-[9px]"
            >
              <span
                aria-hidden
                className={`block h-1.5 rounded-full transition-all duration-300 ${
                  active === i ? "w-6 bg-gold" : "w-1.5 bg-pearl/25 group-hover:bg-pearl/50"
                }`}
              />
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {STEPS.map((step, i) => {
          const on = active === i;
          const Icon = step.icon;
          return (
            <button
              key={step.title}
              type="button"
              onClick={() => setActive(i)}
              className={`relative overflow-hidden rounded-2xl border bg-card/50 p-4 text-left transition-all duration-500 ${
                on
                  ? `${step.accent} ${step.glow} ${reduce ? "" : "sm:-translate-y-1"}`
                  : "border-border/60 opacity-70 hover:opacity-100"
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`grid size-9 place-items-center rounded-xl border ${
                    on ? step.accent : "border-border/60 text-mist"
                  } bg-black/30`}
                >
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
                  {step.eyebrow}
                </span>
              </div>
              <p className="mt-2.5 font-display text-sm font-bold text-pearl">{step.title}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-mist">{step.body}</p>

              {/* Promotion celebration flourish on the final step when active */}
              {on && i === STEPS.length - 1 && !reduce && (
                <>
                  {[...Array(6)].map((_, p) => (
                    <motion.span
                      key={p}
                      aria-hidden
                      className="pointer-events-none absolute size-1 rounded-full bg-gold"
                      initial={{ opacity: 0, x: "50%", y: "60%", scale: 0 }}
                      animate={{
                        opacity: [0, 1, 0],
                        y: ["60%", `${10 + p * 8}%`],
                        x: [`50%`, `${20 + p * 12}%`],
                        scale: [0, 1, 0.4],
                      }}
                      transition={{ duration: 1.1, repeat: Infinity, delay: p * 0.12 }}
                      style={{ left: 0, top: 0 }}
                    />
                  ))}
                </>
              )}
            </button>
          );
        })}
      </div>

      {/* Animated division ladder — the rating climbing tier by tier */}
      <LadderRail active={active} reduce={!!reduce} />
    </section>
  );
}

function LadderRail({ active, reduce }: { active: number; reduce: boolean }) {
  const railRef = useRef<HTMLDivElement | null>(null);
  // Progress tracks the season beat: fills as the player advances the loop.
  const pct = [18, 58, 100][active] ?? 18;
  return (
    <div className="mt-4">
      <div className="mb-1 flex items-center justify-between text-[9px] font-semibold uppercase tracking-[0.18em] text-mist">
        <span>Bronze</span>
        <span>Silver</span>
        <span>Gold division</span>
      </div>
      <div ref={railRef} className="relative h-2 overflow-hidden rounded-full bg-white/8">
        <div
          className={`h-full rounded-full bg-gradient-to-r from-emerald-core via-emerald-glow to-gold ${
            reduce ? "" : "transition-[width] duration-700 ease-out"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default LeagueSeasonExplainer;
