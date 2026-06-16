/**
 * ActivationProgress — centered, tier-unique progress bar shown on
 * /membership/success while we confirm payment + activate. Reduced-motion
 * safe (falls back to a static state). SSR-safe.
 */
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { useMotionPreference } from "@/hooks/use-motion-preference";

type Tier = "plus" | "pro" | "elite";

const STEPS = [
  "Confirming payment",
  "Activating your membership",
  "Building your card",
] as const;

const TIER_BG: Record<Tier | "unknown", string> = {
  plus:
    "linear-gradient(90deg, oklch(0.55 0.10 82) 0%, oklch(0.88 0.16 84) 50%, oklch(0.72 0.14 82) 100%)",
  pro:
    "linear-gradient(90deg, oklch(0.62 0.14 200) 0%, oklch(0.78 0.17 156) 35%, oklch(0.82 0.14 320) 70%, oklch(0.88 0.16 84) 100%)",
  elite:
    "linear-gradient(90deg, oklch(0.55 0.14 30) 0%, oklch(0.92 0.16 84) 50%, oklch(0.78 0.17 156) 100%)",
  unknown:
    "linear-gradient(90deg, oklch(0.55 0.10 82) 0%, oklch(0.88 0.16 84) 50%, oklch(0.72 0.14 82) 100%)",
};

const TIER_LABEL: Record<Tier | "unknown", string> = {
  plus: "ILWIR+",
  pro: "Pro",
  elite: "Elite",
  unknown: "Membership",
};

export function ActivationProgress({ tier }: { tier?: Tier | null }) {
  const t: Tier | "unknown" = tier ?? "unknown";
  const { reduced } = useMotionPreference();
  const [step, setStep] = useState(0);
  const [pct, setPct] = useState(reduced ? 60 : 8);

  useEffect(() => {
    if (reduced) return;
    const stepTimer = setInterval(() => {
      setStep((s) => (s + 1) % STEPS.length);
    }, 1600);
    let raf = 0;
    let start = performance.now();
    const tick = (now: number) => {
      const elapsed = (now - start) / 1000;
      // Asymptotic curve to ~92% so it never visually completes before the
      // real confirmation hands off.
      const target = 92 * (1 - Math.exp(-elapsed / 4));
      setPct(target);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      clearInterval(stepTimer);
      cancelAnimationFrame(raf);
    };
  }, [reduced]);

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col items-center justify-center px-6 py-12 text-center">
      <div className="flex flex-col items-center gap-2">
        <p className="font-display text-[10px] font-black uppercase tracking-[0.3em] text-gold/80">
          {TIER_LABEL[t]}
        </p>
        <h1 className="font-display text-3xl font-black leading-tight text-pearl sm:text-4xl">
          Setting up your membership
        </h1>
        <p className="max-w-xs text-sm text-mist">
          Hang tight — locking everything in for you.
        </p>
      </div>

      <div className="mt-8 w-full">
        <div
          className="relative h-2.5 w-full overflow-hidden rounded-full bg-white/[0.06] ring-1 ring-white/10"
          aria-label="Activation progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pct)}
        >
          <div
            className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-300 ease-out"
            style={{
              width: `${pct}%`,
              backgroundImage: TIER_BG[t],
              backgroundSize: "200% 100%",
              animation: reduced ? undefined : "ilwirActivationSweep 1.6s linear infinite",
              boxShadow:
                t === "elite"
                  ? "0 0 18px oklch(0.92 0.16 84 / 0.55)"
                  : t === "pro"
                    ? "0 0 16px oklch(0.78 0.17 156 / 0.45)"
                    : "0 0 14px oklch(0.88 0.16 84 / 0.4)",
            }}
          />
        </div>
        <div className="mt-4 flex items-center justify-center gap-2 text-[12px] font-semibold text-pearl">
          {!reduced ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-gold" />
          ) : null}
          <span key={step} className="animate-fade-in">
            {STEPS[step]}…
          </span>
        </div>
      </div>

      <style>{`
        @keyframes ilwirActivationSweep {
          0% { background-position: 0% 50%; }
          100% { background-position: 200% 50%; }
        }
      `}</style>
    </main>
  );
}
