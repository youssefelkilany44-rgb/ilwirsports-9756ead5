import * as React from "react";
import { Crown } from "lucide-react";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { haptic } from "@/lib/haptics";
import { playPop } from "@/lib/pop-sound";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

/**
 * Premium Golden Session hero strip.
 *
 * Rendered on the session detail page ONLY when `sessions.is_golden = true`.
 * Pass-through view of the real `is_golden` + `golden_source` columns.
 *
 * Motion:
 *  - one-shot shimmer + crown flare on mount (motion-safe)
 *  - reduced-motion users see a static gold gradient
 *
 * Feedback (only when helpers exist — they do): soft pop chime + tiny
 * haptic on first appearance. Fires once per mount, gated by
 * reduced-motion (so silent for those users).
 *
 * Copy tone (ILWIR pillars): honest source line, no scarcity, no
 * fake exclusivity. Also surfaces the existing scan-in bonus text
 * (no XP math change).
 */
export function GoldenHeroStrip({
  goldenSource,
  isHost,
  canScanIn = false,
}: {
  goldenSource: string | null;
  isHost: boolean;
  /** true once scan-in eligibility is detected (window open, RSVP ok) */
  canScanIn?: boolean;
}) {
  const { reduced } = useMotionPreference();

  // Fire chime + haptic once when the strip mounts (golden state shown).
  const firedRef = React.useRef(false);
  React.useEffect(() => {
    if (firedRef.current) return;
    firedRef.current = true;
    if (reduced) return;
    // Safe runtime checks — if the helpers were tree-shaken or replaced with
    // no-ops, we degrade silently to a visual-only golden reveal.
    try {
      if (typeof playPop === "function") playPop();
    } catch {
      /* noop */
    }
    try {
      if (typeof haptic === "function") haptic([10, 30, 14]);
    } catch {
      /* noop */
    }
  }, [reduced]);

  const sourceLine =
    goldenSource === "admin" || goldenSource === "staff"
      ? "Marked Golden by ILWIR staff this week."
      : goldenSource === "auto"
        ? "Automatic weekly selection by verified region."
        : "Chosen by the weekly auto-pick.";

  const roleLine = isHost
    ? "Golden attendance XP is for verified non-host players."
    : "Join and verify attendance: QR check-in, or an eligible player review after the match.";

  return (
    <section className="px-4 pt-4 sm:px-5" aria-labelledby="golden-hero-title">
      <div
        className="relative overflow-hidden rounded-3xl border border-amber-200/55 p-4 shadow-elegant motion-safe:animate-fade-in motion-reduce:animate-none"
        style={{
          animationDuration: "480ms",
          background:
            "linear-gradient(118deg, #10161b 0%, #29251e 37%, #5b4525 74%, #1b1711 100%)",
          boxShadow:
            "inset 0 1px 0 rgba(255,240,191,.40), inset 0 -2px 0 rgba(110,73,20,.34), 0 12px 28px rgba(0,0,0,.26)",
        }}
      >
        {/* One-shot gold sheen — motion-safe only. Kept inside overflow-hidden
            so it never bleeds past the border at 320–390px widths. */}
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

        <div className="relative grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
          <div
            className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-gold/50 bg-gradient-to-br from-gold/30 to-gold-soft/10 text-gold motion-safe:animate-scale-in"
            style={{ animationDuration: "520ms" }}
            aria-hidden
          >
            <Crown className="h-5 w-5" />
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2
                id="golden-hero-title"
                className="min-w-0 truncate font-display text-[14px] font-bold uppercase tracking-[0.2em] text-gold sm:text-[15px] sm:tracking-[0.22em]"
              >
                Golden Session
              </h2>
              <span
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-2 py-[2px] text-[9px] font-bold uppercase tracking-[0.2em] text-gold-soft"
                aria-label={`Golden source: ${goldenSource ?? "auto"}`}
              >
                <DiamondIcon className="h-2.5 w-2.5" aria-hidden />
                {goldenSource === "admin" || goldenSource === "staff" ? "Staff pick" : "Auto pick"}
              </span>
            </div>
            <p className="mt-1 text-[12.5px] leading-snug text-pearl/90">{sourceLine}</p>
            <p className="mt-1 text-[12px] leading-relaxed text-pearl/85">{roleLine}</p>
            <div
              className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-amber-200/25 bg-black/20 px-2.5 py-2"
              aria-label="Golden Session attendance rewards"
            >
              <span className="font-display text-[16px] font-bold tabular-nums text-amber-100">+60 XP</span>
              <span className="text-[11px] text-pearl/90">after verified attendance · awarded after session end</span>
              <span className="text-[11px] text-amber-200/85">Plus / Pro / Elite: +30 additional XP if eligible</span>
            </div>

            {canScanIn && !isHost && (
              <p
                role="status"
                className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full border border-gold/50 bg-gold/10 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-gold"
              >
                <DiamondIcon className="h-3 w-3 shrink-0" aria-hidden />
                <span className="truncate">Scan in now — bonus active</span>
              </p>
            )}

            <p className="mt-2 text-[10.5px] font-semibold uppercase tracking-[0.22em] text-gold/80">
              Show up. Earn it.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
