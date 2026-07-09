import * as React from "react";
import { Crown, Sparkles } from "lucide-react";
import { useMotionPreference } from "@/hooks/use-motion-preference";

/**
 * Premium Golden Session hero strip.
 *
 * Rendered on the session detail page ONLY when `sessions.is_golden = true`.
 * No decorative "fake gold" — the strip is a pass-through view of the real
 * `is_golden` + `golden_source` columns already selected by the picker cron
 * or admin override.
 *
 * Motion:
 *  - one-shot shimmer on mount (motion-safe)
 *  - reduced-motion users see a static gold gradient — no infinite loops
 *
 * Copy tone (ILWIR pillars):
 *  - No "lucky winner", no scarcity, no fake exclusivity.
 *  - Honest about the auto-pick vs. staff override.
 */
export function GoldenHeroStrip({
  goldenSource,
  isHost,
}: {
  goldenSource: string | null;
  isHost: boolean;
}) {
  const { reduced } = useMotionPreference();

  // Honest source line. `golden_source` is set by:
  //   - 'auto'  → weekly cron picker (one public session per city)
  //   - 'admin' / 'staff' → manual staff override
  //   - null    → legacy / unknown → still shown honestly
  const sourceLine =
    goldenSource === "admin" || goldenSource === "staff"
      ? "Marked Golden by ILWIR staff this week."
      : goldenSource === "auto"
        ? "Random weekly auto-pick. One per city."
        : "Chosen by the weekly auto-pick.";

  const roleLine = isHost
    ? "Host this session with discipline — show up, run it clean."
    : "Attend and scan in to earn the Golden Session bonus.";

  return (
    <section className="px-5 pt-4" aria-labelledby="golden-hero-title">
      <div
        className="relative overflow-hidden rounded-3xl border border-gold/50 p-4 shadow-elegant motion-safe:animate-fade-in motion-reduce:animate-none"
        style={{
          animationDuration: "480ms",
          background:
            "linear-gradient(135deg, oklch(0.16 0.02 260) 0%, oklch(0.22 0.04 250) 45%, oklch(0.20 0.06 90 / 0.55) 100%)",
        }}
      >
        {/* One-shot gold sheen — motion-safe only */}
        {!reduced && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/2"
            style={{
              background:
                "linear-gradient(100deg, transparent 0%, color-mix(in oklab, var(--gold) 45%, transparent) 50%, transparent 100%)",
              animation: "ilwir-shimmer-sweep 1.6s ease-out 1 forwards",
            }}
          />
        )}

        <div className="relative flex items-start gap-3">
          <div
            className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-gold/50 bg-gradient-to-br from-gold/30 to-gold-soft/10 text-gold"
            aria-hidden
          >
            <Crown className="h-5 w-5" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="golden-hero-title"
                className="font-display text-[15px] font-bold uppercase tracking-[0.22em] text-gold"
              >
                Golden Session
              </h2>
              <span
                className="inline-flex items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-2 py-[2px] text-[9px] font-bold uppercase tracking-[0.2em] text-gold-soft"
                aria-label={`Golden source: ${goldenSource ?? "auto"}`}
              >
                <Sparkles className="h-2.5 w-2.5" aria-hidden />
                {goldenSource === "admin" || goldenSource === "staff"
                  ? "Staff pick"
                  : "Auto pick"}
              </span>
            </div>
            <p className="mt-1 text-[12.5px] leading-snug text-pearl/90">{sourceLine}</p>
            <p className="mt-1 text-[11.5px] leading-snug text-mist">{roleLine}</p>
            <p className="mt-2 text-[10.5px] font-semibold uppercase tracking-[0.22em] text-gold/80">
              Show up. Earn it.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
