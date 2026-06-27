/**
 * ArenaPlayMark — 3D-luxury brand mark for "ilwirsports.app/play".
 *
 * Rendered on the Arena idle screen, the Full Time screen, and as a
 * subtle persistent corner mark, so every photo/video of the
 * scoreboard carries the brand. Uses gold/emerald with a tasteful
 * bevel + parallax depth. Reduced-motion safe — the parallax shimmer
 * is suppressed when the caller passes `reducedMotion`.
 */
import { memo } from "react";

type Variant = "hero" | "corner";

export const ArenaPlayMark = memo(function ArenaPlayMark({
  variant = "hero",
  reducedMotion = false,
  className = "",
}: {
  variant?: Variant;
  reducedMotion?: boolean;
  className?: string;
}) {
  const isHero = variant === "hero";
  return (
    <div
      className={`pointer-events-none select-none ${className}`}
      aria-label="ilwirsports.app/play"
    >
      <div
        className={`relative inline-flex items-center gap-2 rounded-full border border-yellow-400/40 bg-gradient-to-b from-black/70 via-black/50 to-black/70 px-3 py-1.5 backdrop-blur-md ${
          isHero ? "px-5 py-2.5" : ""
        }`}
        style={{
          boxShadow:
            "0 1px 0 rgba(255,255,255,0.06) inset, 0 -1px 0 rgba(0,0,0,0.6) inset, 0 8px 24px rgba(0,0,0,0.45)",
        }}
      >
        <span
          aria-hidden
          className="block h-1.5 w-1.5 rounded-full"
          style={{
            background:
              "radial-gradient(circle at 30% 30%, #fef3c7, #facc15 45%, #b45309 100%)",
            boxShadow: "0 0 8px rgba(250,204,21,0.6)",
          }}
        />
        <span
          className={`font-display font-bold tracking-tight ${
            isHero ? "text-lg sm:text-xl" : "text-[11px]"
          }`}
          style={{
            background:
              "linear-gradient(180deg, #fff8d6 0%, #fde68a 35%, #f59e0b 70%, #92400e 100%)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            backgroundClip: "text",
            textShadow: isHero
              ? "0 1px 0 rgba(0,0,0,0.4), 0 0 24px rgba(250,204,21,0.25)"
              : "0 1px 0 rgba(0,0,0,0.4)",
            letterSpacing: "-0.01em",
          }}
        >
          ilwirsports.app
          <span
            style={{
              background:
                "linear-gradient(180deg, #d1fae5 0%, #34d399 50%, #065f46 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              backgroundClip: "text",
            }}
          >
            /play
          </span>
        </span>
        {!reducedMotion && isHero && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
          >
            <span
              className="absolute inset-y-0 -left-1/3 w-1/3 opacity-40"
              style={{
                background:
                  "linear-gradient(100deg, transparent 0%, rgba(255,255,255,0.6) 50%, transparent 100%)",
                animation: "ilwir-play-shine 4.5s ease-in-out infinite",
              }}
            />
          </span>
        )}
      </div>
      {!reducedMotion && (
        <style>{`@keyframes ilwir-play-shine{0%,100%{transform:translateX(0)}50%{transform:translateX(380%)}}`}</style>
      )}
    </div>
  );
});
